const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAdmin } = require('../middleware/roles');

async function syncSequenceByName(client, tableName) {
    const maxResult = await client.query(`SELECT COALESCE(MAX(id), 0) AS max_id FROM ${tableName}`);
    const maxId = parseInt(maxResult.rows[0]?.max_id || '0', 10);
    const sequenceName = `public.${tableName}_id_seq`;
    await client.query('SELECT setval($1, $2, true)', [sequenceName, maxId]);
}

async function syncVentaSequence(client) {
    await syncSequenceByName(client, 'ventas');
}

async function syncDetalleVentaSequence(client) {
    await syncSequenceByName(client, 'detalle_venta');
}

async function insertDetalleVenta(client, ventaId, productoId, cantidadVendida, precioVentaPorItem, tipoVenta, costoUnitario) {
    const attempts = [
        {
            sql: `INSERT INTO detalle_venta (venta_id, producto_id, cantidad_vendida, precio_venta, tipo_venta, costo_unitario)
                  VALUES ($1, $2, $3, $4, $5, $6)`,
            params: [ventaId, productoId, cantidadVendida, precioVentaPorItem, tipoVenta, costoUnitario],
        },
        {
            sql: `INSERT INTO detalle_venta (venta_id, producto_id, cantidad_vendida, precio_venta, tipo_venta)
                  VALUES ($1, $2, $3, $4, $5)`,
            params: [ventaId, productoId, cantidadVendida, precioVentaPorItem, tipoVenta],
        },
    ];

    let useCosto = true;
    for (let i = 0; i < 3; i += 1) {
        const attempt = useCosto ? attempts[0] : attempts[1];
        await client.query('SAVEPOINT dv_ins');
        try {
            await client.query(attempt.sql, attempt.params);
            await client.query('RELEASE SAVEPOINT dv_ins');
            return;
        } catch (error) {
            await client.query('ROLLBACK TO SAVEPOINT dv_ins');

            // Compatibilidad: BD sin migración de costo_unitario (evita bloquear ventas).
            if (useCosto && error?.code === '42703' && /costo_unitario/i.test(error.message || '')) {
                useCosto = false;
                continue;
            }
            if (error?.code === '23505' && /detalle_venta_pkey/i.test(error.message || '')) {
                await syncDetalleVentaSequence(client);
                continue;
            }
            throw error;
        }
    }

    const attempt = useCosto ? attempts[0] : attempts[1];
    await client.query(attempt.sql, attempt.params);
}

function calcularDetalleVenta(producto, item) {
    const cantidadVendida = Number(item.cantidad_vendida) || 0;
    const tipoVenta = item.tipo_venta;
    const tiposExclusivos = [];
    if (producto.venta_exclusiva_sobre === true) tiposExclusivos.push('Solo Sobre');
    if (producto.venta_exclusiva_caja === true) tiposExclusivos.push('Solo Caja');

    if (tiposExclusivos.length > 0 && !tiposExclusivos.includes(tipoVenta)) {
        throw new Error(`El producto solo puede venderse por ${tiposExclusivos.join(' o ')}`);
    }

    if (!Number.isInteger(cantidadVendida) || cantidadVendida <= 0) {
        throw new Error('La cantidad vendida debe ser un entero positivo');
    }

    let precioVentaPorItem = 0;
    let unidadesADescontar = 0;
    let costoUnitario = 0;
    const costoBase = Number(producto.costo_unidad) || 0;

    switch (tipoVenta) {
        case 'Unidad':
            precioVentaPorItem = Number(producto.precio_unidad) || 0;
            unidadesADescontar = cantidadVendida;
            costoUnitario = costoBase;
            break;
        case 'Sobre':
            precioVentaPorItem = Number(producto.precio_por_sobre) || 0;
            unidadesADescontar = cantidadVendida * (Number(producto.unidades_por_sobre) || 0);
            costoUnitario = costoBase * (Number(producto.unidades_por_sobre) || 0);
            break;
        case 'Caja':
            precioVentaPorItem = Number(producto.precio_por_caja) || 0;
            unidadesADescontar = cantidadVendida * (Number(producto.unidades_por_caja) || 0);
            costoUnitario = costoBase * (Number(producto.unidades_por_caja) || 0);
            break;
        case 'Solo Sobre':
            precioVentaPorItem = Number(producto.precio_solo_sobre) || 0;
            // En modo exclusivo por sobre, el stock se maneja en sobres, no en unidades internas.
            unidadesADescontar = cantidadVendida;
            costoUnitario = costoBase;
            break;
        case 'Solo Caja':
            precioVentaPorItem = Number(producto.precio_solo_caja) || 0;
            // En modo exclusivo por caja, el stock se maneja en cajas.
            unidadesADescontar = cantidadVendida;
            costoUnitario = costoBase;
            break;
        default:
            throw new Error('Tipo de venta no válido');
    }

    if (!Number.isFinite(precioVentaPorItem) || precioVentaPorItem <= 0) {
        throw new Error(`El producto no tiene un precio válido para venta por ${tipoVenta}`);
    }
    if (!Number.isFinite(unidadesADescontar) || unidadesADescontar <= 0) {
        throw new Error(`El producto no tiene una cantidad válida para venta por ${tipoVenta}`);
    }

    return { precioVentaPorItem, unidadesADescontar, costoUnitario };
}

function validarDesglosePago(metodoPago, montoTotal, montoEfectivo, montoTransferencia) {
    const total = Math.round(Number(montoTotal) * 100);
    const efectivo = Math.round((Number(montoEfectivo) || 0) * 100);
    const transferencia = Math.round((Number(montoTransferencia) || 0) * 100);

    if (!['Efectivo', 'Transferencia', 'Mixto'].includes(metodoPago)) {
        throw new Error('Método de pago no válido');
    }
    if (metodoPago === 'Mixto' && (efectivo <= 0 || transferencia <= 0)) {
        throw new Error('Un pago mixto debe incluir efectivo y transferencia');
    }
    if (metodoPago !== 'Mixto' && efectivo + transferencia !== total) {
        throw new Error('El desglose del pago no coincide con el total de la venta');
    }
    if (metodoPago === 'Mixto' && efectivo + transferencia !== total) {
        throw new Error('La suma de efectivo y transferencia debe ser igual al total');
    }
}

function calcularConsumoPorProducto(productos_db, productos) {
    let montoTotal = 0;
    const consumoPorProducto = new Map();
    const itemsCalculados = [];

    for (const item of productos) {
        const productoId = Number(item.producto_id);
        const producto = productos_db.find(p => p.id === productoId);
        if (!producto) {
            throw new Error(`Producto con ID ${item.producto_id} no encontrado.`);
        }

        const { precioVentaPorItem, unidadesADescontar, costoUnitario } = calcularDetalleVenta(producto, item);
        montoTotal += precioVentaPorItem * Number(item.cantidad_vendida || 0);

        const acumulado = consumoPorProducto.get(productoId) || { producto, unidades: 0 };
        acumulado.unidades += unidadesADescontar;
        consumoPorProducto.set(productoId, acumulado);

        itemsCalculados.push({
            item,
            productoId,
            precioVentaPorItem,
            unidadesADescontar,
            costoUnitario,
        });
    }

    // Validar el stock contra la suma de todas las líneas del mismo producto.
    // Ejemplo: 1 sobre (10 unidades) + 1 unidad consumen 11, no 10.
    for (const { producto, unidades } of consumoPorProducto.values()) {
        const stockDisponible = Number(producto.stock_total) || 0;
        if (stockDisponible < unidades) {
            throw new Error(`Stock insuficiente para el producto: ${producto.nombre}. Se requieren ${unidades} unidades y hay ${stockDisponible} disponibles.`);
        }
    }

    return {
        montoTotal,
        consumoPorProducto,
        itemsCalculados,
    };
}

// Ruta para crear una nueva venta
router.post('/', async (req, res) => {
    const { metodo_pago, monto_efectivo, monto_transferencia, productos } = req.body;
    const usuario_id = req.user.id;

    if (!Array.isArray(productos) || productos.length === 0) {
        return res.status(400).json({ error: 'La venta debe incluir al menos un producto.' });
    }

    // Obtener un cliente de la conexión para la transacción
    const client = await db.pool.connect();

    try {
        // Iniciar la transacción
        await client.query('BEGIN');

        // Sincronizar las secuencias que alimentan las PK para evitar IDs duplicados por desfasaje del SERIAL
        await syncVentaSequence(client);
        await syncDetalleVentaSequence(client);

        // 1. Calcular el monto total y agrupar el consumo por producto
        const productIds = [...new Set(productos.map(p => Number(p.producto_id)))];
        if (productIds.some((id) => !Number.isInteger(id) || id <= 0)) {
            throw new Error('Uno o más productos tienen un ID inválido.');
        }

        // Bloquear las filas para que dos ventas simultáneas no vendan el mismo stock.
        const productosResult = await client.query(
            'SELECT * FROM productos WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE',
            [productIds]
        );
        const productos_db = productosResult.rows;

        const {
            montoTotal: montoTotalCalculado,
            consumoPorProducto,
            itemsCalculados
        } = calcularConsumoPorProducto(productos_db, productos);

        const monto_total = Math.round(montoTotalCalculado);

        validarDesglosePago(metodo_pago, monto_total, monto_efectivo, monto_transferencia);
        
        // 2. Insertar la venta en la tabla `ventas`
        let ventaResult;
        try {
            ventaResult = await client.query(
                `INSERT INTO ventas (usuario_id, fecha_venta, metodo_pago, monto_total, monto_efectivo, monto_transferencia) 
                 VALUES ($1, NOW(), $2, $3, $4, $5) 
                 RETURNING id`,
                [usuario_id, metodo_pago, monto_total, monto_efectivo, monto_transferencia]
            );
        } catch (error) {
            if (error?.code === '23505' && /ventas_pkey/i.test(error.message || '')) {
                await syncVentaSequence(client);
                ventaResult = await client.query(
                    `INSERT INTO ventas (usuario_id, fecha_venta, metodo_pago, monto_total, monto_efectivo, monto_transferencia) 
                     VALUES ($1, NOW(), $2, $3, $4, $5) 
                     RETURNING id`,
                    [usuario_id, metodo_pago, monto_total, monto_efectivo, monto_transferencia]
                );
            } else {
                throw error;
            }
        }
        const ventaId = ventaResult.rows[0].id;

        // 3. Insertar cada línea en `detalle_venta` y actualizar el stock una vez por producto
        for (const { item, productoId, precioVentaPorItem, costoUnitario } of itemsCalculados) {
            const cantidadVendida = Number(item.cantidad_vendida);
            await insertDetalleVenta(client, ventaId, productoId, cantidadVendida, precioVentaPorItem, item.tipo_venta, costoUnitario);
        }

        for (const { producto, unidades } of consumoPorProducto.values()) {
            await client.query(
                `UPDATE productos SET stock_total = stock_total - $1 WHERE id = $2`,
                [unidades, producto.id]
            );
        }

        // 4. Confirmar la transacción
        await client.query('COMMIT');
        res.status(201).json({ message: 'Venta procesada exitosamente', venta_id: ventaId });

    } catch (error) {
        // 5. Revertir la transacción si hay un error
        await client.query('ROLLBACK');
        console.error('Error en la transacción de venta:', error);
        res.status(400).json({ error: error.message });
    } finally {
        // 6. Liberar la conexión
        client.release();
    }
});

// Ruta para anular una venta con rollback de stock y auditoría
router.put('/:id/anular', requireAdmin, async (req, res) => {
    const ventaId = req.params.id;
    const motivoAnulacion = (req.body.motivo_anulacion || '').trim();
    const usuarioAnulacionId = req.user.id;

    if (!motivoAnulacion) {
        return res.status(400).json({ error: 'Se requiere un motivo de anulación.' });
    }

    const client = await db.pool.connect();

    try {
        await client.query('BEGIN');

        const ventaResult = await client.query(
            'SELECT id, COALESCE(anulado, false) AS anulado FROM ventas WHERE id = $1 FOR UPDATE',
            [ventaId]
        );

        if (ventaResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Venta no encontrada.' });
        }

        const venta = ventaResult.rows[0];
        if (venta.anulado === true) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'La venta ya fue anulada previamente.' });
        }

        const detalleResult = await client.query(
            `SELECT dv.producto_id, dv.cantidad_vendida, dv.tipo_venta,
                    p.unidades_por_sobre,
                    p.unidades_por_caja,
                    p.cantidad_solo_sobre,
                    p.cantidad_solo_caja
             FROM detalle_venta dv
             JOIN productos p ON dv.producto_id = p.id
             WHERE dv.venta_id = $1`,
            [ventaId]
        );

        for (const item of detalleResult.rows) {
            let unidadesAReponer = 0;
            if (item.tipo_venta === 'Unidad') {
                unidadesAReponer = item.cantidad_vendida;
            } else if (item.tipo_venta === 'Sobre') {
                unidadesAReponer = item.cantidad_vendida * (item.unidades_por_sobre || 0);
            } else if (item.tipo_venta === 'Caja') {
                unidadesAReponer = item.cantidad_vendida * (item.unidades_por_caja || 0);
            } else if (item.tipo_venta === 'Solo Sobre') {
                // Reponer por sobres cuando la venta fue exclusiva por sobre
                unidadesAReponer = item.cantidad_vendida;
            } else if (item.tipo_venta === 'Solo Caja') {
                // Reponer por cajas cuando la venta fue exclusiva por caja
                unidadesAReponer = item.cantidad_vendida;
            }

            if (unidadesAReponer > 0) {
                await client.query(
                    'UPDATE productos SET stock_total = stock_total + $1 WHERE id = $2',
                    [unidadesAReponer, item.producto_id]
                );
            }
        }

        await client.query(
            `UPDATE ventas
             SET anulado = true,
                 estado = 'ANULADA',
                 motivo_anulacion = $1,
                 fecha_anulacion = NOW(),
                 usuario_anulacion_id = $2
             WHERE id = $3`,
            [motivoAnulacion, usuarioAnulacionId, ventaId]
        );

        await client.query('COMMIT');
        res.json({ message: 'Venta anulada correctamente.' });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error al anular venta:', error);
        res.status(500).json({ error: 'Error interno al anular la venta.' });
    } finally {
        client.release();
    }
});

module.exports = router;
module.exports.validarDesglosePago = validarDesglosePago;
module.exports.calcularDetalleVenta = calcularDetalleVenta;
module.exports.calcularConsumoPorProducto = calcularConsumoPorProducto;