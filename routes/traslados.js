const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAdmin, requireSellerOrAdmin } = require('../middleware/roles');

function getAuditUser(req) {
    const userId = req.user.id;
    const userName = req.user.nombre;
    return { userId, userName };
}

// Igual que en productos.js: los costos y márgenes solo los ve el admin.
function sanitizeTraslado(traslado, req) {
    if (req.user.role === 'admin') return traslado;
    const { costo_unidad, valor_traslado, ...publicTraslado } = traslado;
    return publicTraslado;
}

function buildTrasladoObservacion(puntoOrigen, puntoDestino, observacion) {
    const obs = (observacion || '').trim();
    const parts = [];
    parts.push(`Origen:${puntoOrigen || 'Sin especificar'}`);
    parts.push(`Destino:${puntoDestino || 'Sin especificar'}`);
    if (obs) {
        parts.push(`Observación:${obs}`);
    }
    return `TRASLADO|${parts.join('|')}`;
}

function parseTrasladoObservacion(observaciones) {
    if (!observaciones || typeof observaciones !== 'string') {
        return { punto_origen: null, punto_destino: null, observacion: null };
    }
    const fields = observaciones.split('|').reduce((acc, part) => {
        const idx = part.indexOf(':');
        if (idx > -1) {
            const key = part.substring(0, idx).toLowerCase();
            const val = part.substring(idx + 1);
            acc[key] = val;
        }
        return acc;
    }, {});
    return {
        punto_origen: fields.origen || null,
        punto_destino: fields.destino || null,
        observacion: fields.observación || null,
    };
}

// Normaliza el destino para agrupar las variantes que el cliente usa para Conga.
// En su historial hay traslados viejos con destino "c" (abreviatura de Conga).
function normalizarDestino(puntoDestino) {
    if (puntoDestino === null || puntoDestino === undefined) return null;
    const limpio = String(puntoDestino).trim();
    if (!limpio) return null;
    if (/^c$/i.test(limpio) || /conga/i.test(limpio)) return 'Conga';
    return limpio;
}

// El cliente llama "efectivo" a la suma en dinero de lo que sale con destino Conga.
// Se agrupa por destino normalizado para tolerar variantes como "c", "Conga", "CONGA" o "Bodega Conga".
function sumarEfectivoConga(porDestino = []) {
    return porDestino.reduce((acc, item) => {
        const destino = String(item?.punto_destino || '');
        if (!/conga/i.test(destino)) return acc;
        acc.total_traslados += parseInt(item.total_traslados, 10) || 0;
        acc.total_unidades += parseInt(item.total_unidades, 10) || 0;
        acc.total_valor += parseFloat(item.total_valor) || 0;
        return acc;
    }, { total_traslados: 0, total_unidades: 0, total_valor: 0 });
}

async function syncEntradasSequence(client) {
    try {
        const seqResult = await client.query(
            "SELECT pg_get_serial_sequence('entradas_stock', 'id') AS seq_name"
        );
        const seqName = seqResult.rows[0]?.seq_name;
        if (!seqName) return;
        const maxResult = await client.query('SELECT COALESCE(MAX(id), 0) AS max_id FROM entradas_stock');
        const maxId = parseInt(maxResult.rows[0]?.max_id || '0', 10);
        await client.query('SELECT setval($1, $2, true)', [seqName, maxId + 1]);
    } catch (error) {
        console.warn('⚠️ No se pudo sincronizar la secuencia de entradas_stock:', error.message);
    }
}

// =============================
// POST /api/traslados
// Registrar un traslado de productos de un punto a otro
// Disponible para admin y vendedor.
// =============================
router.post('/', requireSellerOrAdmin, async (req, res) => {
    const { producto_id, cantidad, observacion } = req.body;
    // Por defecto todo traslado sale de Millo y va para Conga.
    const punto_origen = req.body.punto_origen || 'Millo';
    const punto_destino = req.body.punto_destino || 'Conga';
    const auditUser = getAuditUser(req);

    if (!producto_id || !cantidad) {
        return res.status(400).json({
            error: 'Faltan campos obligatorios: producto_id, cantidad',
        });
    }

    const cantidadNum = parseInt(cantidad, 10);
    if (!Number.isInteger(cantidadNum) || cantidadNum <= 0) {
        return res.status(400).json({ error: 'La cantidad debe ser un número entero positivo' });
    }

    const puntoOrigenLimpio = String(punto_origen).trim() || 'Millo';
    const puntoDestinoNormalizado = normalizarDestino(punto_destino) || 'Conga';

    if (puntoOrigenLimpio.toLowerCase() === puntoDestinoNormalizado.toLowerCase()) {
        return res.status(400).json({ error: 'El punto de origen y destino no pueden ser iguales' });
    }

    let client;
    try {
        client = await db.pool.connect();
        await client.query('BEGIN');

        const productResult = await client.query(
            'SELECT * FROM productos WHERE id = $1 FOR UPDATE',
            [parseInt(producto_id, 10)]
        );

        if (productResult.rows.length === 0) {
            if (client) await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        const producto = productResult.rows[0];
        const stockActual = parseInt(producto.stock_total, 10) || 0;

        if (stockActual < cantidadNum) {
            if (client) await client.query('ROLLBACK');
            return res.status(400).json({
                error: `Stock insuficiente. Stock actual: ${stockActual} unidades, se requieren ${cantidadNum}.`,
            });
        }

        const costoAnterior = parseFloat(producto.costo_unidad) || 0;
        const nuevoStock = stockActual - cantidadNum;

        await client.query(
            'UPDATE productos SET stock_total = $1, fecha_modificacion = NOW(), modificado_por = $2 WHERE id = $3',
            [nuevoStock, auditUser.userName, producto.id]
        );

        const observacionesEstructuradas = buildTrasladoObservacion(puntoOrigenLimpio, puntoDestinoNormalizado, observacion);
        const costoEntrada = costoAnterior;
        const valorTraslado = cantidadNum * costoEntrada;

        await syncEntradasSequence(client);

        const entradaQuery =
            'INSERT INTO entradas_stock ' +
            '(producto_id, cantidad_entrada, fecha_entrada, costo_unidad_entrada, ' +
            'proveedor, numero_factura, observaciones, usuario_id, ' +
            'costo_anterior, costo_nuevo) ' +
            'VALUES ($1, $2, NOW(), $3, NULL, NULL, $4, $5, $6, $7) RETURNING id';

        const entradaResult = await client.query(entradaQuery, [
            producto.id,
            -cantidadNum,
            costoEntrada,
            observacionesEstructuradas,
            auditUser.userId,
            costoAnterior,
            costoAnterior,
        ]);

        await client.query('COMMIT');

        const traslado = {
            id: entradaResult.rows[0].id,
            producto_id: producto.id,
            codigo_producto: producto.codigo_producto,
            nombre_producto: producto.nombre,
            cantidad: cantidadNum,
            costo_unidad: costoAnterior,
            valor_traslado: valorTraslado,
            punto_origen: puntoOrigenLimpio,
            punto_destino: puntoDestinoNormalizado,
            observacion: observacion || null,
            stock_anterior: stockActual,
            stock_actual: nuevoStock,
            usuario_id: auditUser.userId,
            usuario_nombre: auditUser.userName,
            fecha_entrada: new Date(),
        };

        res.status(201).json({
            message: 'Traslado registrado exitosamente',
            traslado: sanitizeTraslado(traslado, req),
        });
    } catch (error) {
        if (client) await client.query('ROLLBACK');
        console.error('Error registrando traslado:', error);
        res.status(500).json({ error: 'Error interno del servidor: ' + error.message });
    } finally {
        if (client) client.release();
    }
});

// =============================
// GET /api/traslados
// Listar todos los traslados con filtros
// Disponible para admin y vendedor (sin costos para el vendedor).
// =============================
router.get('/', requireSellerOrAdmin, async (req, res) => {
    const { fecha_desde, fecha_hasta, producto_id, page = 1, limit = 20 } = req.query;

    const params = [];
    const conditions = ["es.observaciones ILIKE 'TRASLADO%'"];
    let paramCount = 1;

    if (fecha_desde) {
        conditions.push(`es.fecha_entrada >= $${paramCount}`);
        params.push(`${fecha_desde} 00:00:00`);
        paramCount++;
    }

    if (fecha_hasta) {
        conditions.push(`es.fecha_entrada <= $${paramCount}`);
        params.push(`${fecha_hasta} 23:59:59`);
        paramCount++;
    }

    if (producto_id) {
        conditions.push(`es.producto_id = $${paramCount}`);
        params.push(parseInt(producto_id, 10));
        paramCount++;
    }

    const countQuery =
        `SELECT COUNT(*) as total FROM entradas_stock es WHERE ${conditions.join(' AND ')}`;

    const query =
        `SELECT es.*, ` +
        `p.codigo_producto, p.nombre AS producto_nombre, ` +
        `u.nombre_usuario AS usuario_nombre ` +
        `FROM entradas_stock es ` +
        `LEFT JOIN productos p ON es.producto_id = p.id ` +
        `LEFT JOIN usuarios u ON es.usuario_id = u.id ` +
        `WHERE ${conditions.join(' AND ')} ` +
        `ORDER BY es.fecha_entrada DESC, es.id DESC ` +
        `LIMIT $${paramCount} OFFSET $${paramCount + 1}`;

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const queryParams = [...params, parseInt(limit, 10), offset];

    try {
        const countResult = await db.query(countQuery, params);
        const result = await db.query(query, queryParams);

        const traslados = result.rows.map((row) => {
            const parsed = parseTrasladoObservacion(row.observaciones);
            return {
                id: row.id,
                producto_id: row.producto_id,
                codigo_producto: row.codigo_producto,
                nombre_producto: row.producto_nombre,
                cantidad: Math.abs(parseInt(row.cantidad_entrada, 10) || 0),
                costo_unidad: parseFloat(row.costo_unidad_entrada) || 0,
                valor_traslado: Math.abs(
                    (parseInt(row.cantidad_entrada, 10) || 0) *
                    (parseFloat(row.costo_unidad_entrada) || 0)
                ),
                punto_origen: parsed.punto_origen || row.proveedor || null,
                punto_destino: normalizarDestino(parsed.punto_destino) || parsed.punto_destino || null,
                observacion: parsed.observacion,
                anulado: row.anulado || false,
                motivo_anulacion: row.motivo_anulacion || null,
                fecha_anulacion: row.fecha_anulacion || null,
                usuario_id: row.usuario_id,
                usuario_nombre: row.usuario_nombre || 'Sistema',
                fecha_entrada: row.fecha_entrada,
            };
        });

        const total = parseInt(countResult.rows[0]?.total || '0', 10);
        const totalPages = Math.ceil(total / parseInt(limit, 10));

        res.json({
            traslados: traslados.map((traslado) => sanitizeTraslado(traslado, req)),
            paginacion: {
                pagina_actual: parseInt(page, 10),
                total_paginas: totalPages,
                total_registros: total,
                por_pagina: parseInt(limit, 10),
            },
        });
    } catch (err) {
        console.error('Error al listar traslados:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================
// GET /api/traslados/estadisticas
// Estadísticas de traslados
// El valor trasladado (costos) solo se expone al admin.
// =============================
router.get('/estadisticas', requireSellerOrAdmin, async (req, res) => {
    const { fecha_desde, fecha_hasta } = req.query;

    const params = [];
    const conditions = [
        "observaciones ILIKE 'TRASLADO%'",
        'COALESCE(anulado, false) = false',
    ];
    let paramCount = 1;

    if (fecha_desde) {
        conditions.push(`fecha_entrada >= $${paramCount}`);
        params.push(`${fecha_desde} 00:00:00`);
        paramCount++;
    }

    if (fecha_hasta) {
        conditions.push(`fecha_entrada <= $${paramCount}`);
        params.push(`${fecha_hasta} 23:59:59`);
        paramCount++;
    }

    const query =
        `SELECT ` +
        `COUNT(*) AS total_traslados, ` +
        `SUM(ABS(cantidad_entrada)) AS total_unidades, ` +
        `SUM(ABS(cantidad_entrada * costo_unidad_entrada)) AS total_valor_trasladado, ` +
        `COUNT(DISTINCT producto_id) AS productos_diferentes ` +
        `FROM entradas_stock ` +
        `WHERE ${conditions.join(' AND ')}`;

    // Resumen por punto de destino para saber cuanto debe cada punto.
    // El destino se guarda dentro de observaciones: TRASLADO|Origen:X|Destino:Y
    const porDestinoQuery =
        `SELECT ` +
        `COALESCE(NULLIF(TRIM(substring(observaciones from 'Destino:([^|]*)')), ''), 'Sin especificar') AS punto_destino, ` +
        `COUNT(*) AS total_traslados, ` +
        `SUM(ABS(cantidad_entrada)) AS total_unidades, ` +
        `SUM(ABS(cantidad_entrada * costo_unidad_entrada)) AS total_valor ` +
        `FROM entradas_stock ` +
        `WHERE ${conditions.join(' AND ')} ` +
        `GROUP BY 1 ` +
        `ORDER BY total_valor DESC, punto_destino ASC`;

    try {
        const result = await db.query(query, params);
        const row = result.rows[0] || {};

        const payload = {
            total_traslados: parseInt(row.total_traslados) || 0,
            total_unidades: parseInt(row.total_unidades) || 0,
            productos_diferentes: parseInt(row.productos_diferentes) || 0,
        };

        if (req.user.role === 'admin') {
            payload.total_valor_trasladado = parseFloat(row.total_valor_trasladado) || 0;

            const porDestino = await db.query(porDestinoQuery, params);
            const destinosAgrupados = new Map();
            for (const destino of porDestino.rows) {
                const nombre = normalizarDestino(destino.punto_destino) || 'Sin especificar';
                const acumulado = destinosAgrupados.get(nombre) || {
                    punto_destino: nombre,
                    total_traslados: 0,
                    total_unidades: 0,
                    total_valor: 0,
                };
                acumulado.total_traslados += parseInt(destino.total_traslados) || 0;
                acumulado.total_unidades += parseInt(destino.total_unidades) || 0;
                acumulado.total_valor += parseFloat(destino.total_valor) || 0;
                destinosAgrupados.set(nombre, acumulado);
            }
            payload.por_destino = [...destinosAgrupados.values()].sort((a, b) =>
                (b.total_valor - a.total_valor) || a.punto_destino.localeCompare(b.punto_destino)
            );
            payload.efectivo_conga = sumarEfectivoConga(payload.por_destino);
        }

        res.json(payload);
    } catch (err) {
        console.error('Error al obtener estadísticas de traslados:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================
// PATCH /api/traslados/:id/anular
// Anular (revertir) un traslado. Solo admin: revierte stock y costos.
// =============================
router.patch('/:id/anular', requireAdmin, async (req, res) => {
    const trasladoId = parseInt(req.params.id, 10);
    const { motivo_anulacion } = req.body;
    const auditUser = getAuditUser(req);

    if (!motivo_anulacion || !motivo_anulacion.trim()) {
        return res.status(400).json({ error: 'Se requiere un motivo de anulación.' });
    }

    let client;
    try {
        client = await db.pool.connect();
        await client.query('BEGIN');

        const trasladoResult = await client.query(
            'SELECT * FROM entradas_stock WHERE id = $1 FOR UPDATE',
            [trasladoId]
        );

        if (trasladoResult.rows.length === 0) {
            if (client) await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Traslado no encontrado.' });
        }

        const traslado = trasladoResult.rows[0];

        if (!(traslado.observaciones || '').includes('TRASLADO')) {
            if (client) await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El registro no es un traslado.' });
        }

        if (traslado.anulado) {
            if (client) await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El traslado ya fue anulado previamente.' });
        }

        const cantidadOriginal = Math.abs(parseInt(traslado.cantidad_entrada, 10) || 0);

        await client.query(
            'UPDATE productos SET stock_total = stock_total + $1, fecha_modificacion = NOW(), modificado_por = $2 WHERE id = $3',
            [cantidadOriginal, auditUser.userName, traslado.producto_id]
        );

        await client.query(
            'UPDATE entradas_stock SET anulado = true, motivo_anulacion = $1, fecha_anulacion = NOW() WHERE id = $2',
            [motivo_anulacion.trim(), trasladoId]
        );

        await client.query('COMMIT');

        res.json({
            message: 'Traslado anulado correctamente. Stock restaurado.',
            cantidad_restaurada: cantidadOriginal,
        });
    } catch (error) {
        if (client) await client.query('ROLLBACK');
        console.error('Error anulando traslado:', error);
        res.status(500).json({ error: 'Error interno al anular el traslado.' });
    } finally {
        if (client) client.release();
    }
});

module.exports = router;
module.exports.buildTrasladoObservacion = buildTrasladoObservacion;
module.exports.parseTrasladoObservacion = parseTrasladoObservacion;
module.exports.sanitizeTraslado = sanitizeTraslado;
module.exports.normalizarDestino = normalizarDestino;
module.exports.sumarEfectivoConga = sumarEfectivoConga;
