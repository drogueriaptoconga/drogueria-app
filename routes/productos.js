const express = require('express');
const router = express.Router();
const db = require('../db');
const { resolveProductConflict } = require('./productosConflict');
const { requireAdmin } = require('../middleware/roles');

function sanitizeProduct(producto, req) {
    if (req.user.role === 'admin') return producto;
    const {
        costo_unidad,
        margen_porcentaje,
        margen_sobre,
        margen_caja,
        margen_solo_sobre,
        margen_solo_caja,
        ...publicProduct
    } = producto;
    return publicProduct;
}

// Helper: margen en % según definición actual (porcentaje sobre el precio de venta)
// margen = ((precio - costo) / precio) * 100
function calcMargin(costo, precio) {
    const c = parseFloat(costo);
    const p = parseFloat(precio);
    if (!isNaN(c) && !isNaN(p) && p > 0) {
        const margin = Math.max(0, ((p - c) / p) * 100);
        return Number.isFinite(margin) && margin <= 99999999 ? parseFloat(margin.toFixed(2)) : null;
    }
    return null;
}

function getAuditUser(req) {
    const userId = req.user.id;
    const userName = req.user.nombre;
    return { userId, userName };
}

// Regla de faltantes: se muestran los productos gestionados (con stock actual,
// stock asignado/entradas, ventas o salidas) cuando estan agotados o en/bajo el minimo.
// Los productos de la base vieja o creados sin asignar stock que nunca tuvieron
// movimiento no aparecen aunque esten en 0.
const LOW_STOCK_SQL_CONDITION = `(
    (stock_total > 0 AND stock_minimo_alerta IS NOT NULL AND stock_minimo_alerta > 0 AND stock_total <= stock_minimo_alerta)
    OR (stock_total <= 0 AND (
        fecha_ultima_entrada IS NOT NULL
        OR EXISTS (SELECT 1 FROM detalle_venta dv WHERE dv.producto_id = productos.id)
        OR EXISTS (SELECT 1 FROM entradas_stock es WHERE es.producto_id = productos.id)
    ))
)`;

function shouldShowInLowStockList(producto) {
    if (!producto) return false;

    const stockTotal = Number(producto.stock_total) || 0;
    const tieneEntrada = producto.fecha_ultima_entrada !== null && producto.fecha_ultima_entrada !== undefined && producto.fecha_ultima_entrada !== '';
    const gestionado = stockTotal > 0 || tieneEntrada || producto.tiene_ventas === true || producto.tiene_entradas === true;

    if (!gestionado) return false;
    if (stockTotal <= 0) return true;

    const rawMin = producto.stock_minimo_alerta;
    if (rawMin === null || rawMin === undefined || rawMin === '') return false;

    const stockMinimo = Number(rawMin);
    if (!Number.isFinite(stockMinimo) || stockMinimo <= 0) return false;

    return stockTotal <= stockMinimo;
}

// Regla de "Por Vencer": productos proximos a vencer segun la fecha y los dias de alerta
// configurados en cada producto, SOLO si tienen stock disponible (mayor a 0).
// Confirmado por Arnold el 2026-12-20: "Los que estan en cero o sin stock no los debe mostrar".
const EXPIRING_SOON_SQL_CONDITION = `(
    fecha_vencimiento IS NOT NULL
    AND fecha_vencimiento >= CURRENT_DATE
    AND fecha_vencimiento <= (CURRENT_DATE + (COALESCE(dias_alerta_vencimiento, 0) || ' days')::INTERVAL)
    AND stock_total > 0
)`;

async function getNextProductId() {
    const result = await db.query('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM productos');
    return parseInt(result.rows[0].next_id, 10);
}

async function syncProductSequence(nextId) {
    await db.query("SELECT setval(pg_get_serial_sequence('productos', 'id'), $1, true)", [nextId]);
}

// =============================================
// RUTA 1: Obtener todos los productos
// =============================================
router.get('/', async (req, res) => {
    const searchTerm = req.query.search;
    const showExpired = req.query.expired === 'true';
    const showWarning = req.query.warning === 'true';
    const showLowStock = req.query.lowStock === 'true';
    
    let query = `
        SELECT *, 
            (fecha_vencimiento - CURRENT_DATE) as dias_restantes,
            CASE 
                WHEN fecha_vencimiento IS NULL THEN 'sin_fecha'
                WHEN fecha_vencimiento < CURRENT_DATE THEN 'expirado'
                WHEN fecha_vencimiento <= (CURRENT_DATE + (COALESCE(dias_alerta_vencimiento, 0) || ' days')::INTERVAL) THEN 'por_vencer'
                ELSE 'vigente'
            END as estado_vencimiento,
            EXISTS (SELECT 1 FROM detalle_venta dv WHERE dv.producto_id = productos.id) AS tiene_ventas,
            EXISTS (SELECT 1 FROM entradas_stock es WHERE es.producto_id = productos.id) AS tiene_entradas
        FROM productos
    `;
    let params = [];
    let conditions = [];
    let paramCount = 1;

    if (searchTerm) {
        conditions.push(`(nombre ILIKE $${paramCount} OR codigo_producto ILIKE $${paramCount + 1})`);
        params.push(`%${searchTerm}%`, `%${searchTerm}%`);
        paramCount += 2;
    }

    if (showExpired) {
        conditions.push('fecha_vencimiento < CURRENT_DATE');
    }

    if (showWarning) {
        conditions.push(EXPIRING_SOON_SQL_CONDITION);
    }

    if (showLowStock) {
        conditions.push(LOW_STOCK_SQL_CONDITION);
    }

    if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY nombre ASC';

    try {
        const result = await db.query(query, params);
        const results = result.rows;
    
        // Redondear los valores monetarios y asegurar nulos controlados
        const productosRedondeados = results.map(producto => ({
            ...producto,
            costo_unidad: producto.costo_unidad !== null ? Math.round(producto.costo_unidad * 100) / 100 : 0,
            precio_unidad: producto.precio_unidad !== null ? Math.round(producto.precio_unidad * 100) / 100 : 0,
            precio_por_sobre: producto.precio_por_sobre !== null ? Math.round(producto.precio_por_sobre * 100) / 100 : null,
            precio_por_caja: producto.precio_por_caja !== null ? Math.round(producto.precio_por_caja * 100) / 100 : null,
            precio_solo_sobre: producto.precio_solo_sobre !== null ? Math.round(producto.precio_solo_sobre * 100) / 100 : null,
            precio_solo_caja: producto.precio_solo_caja !== null ? Math.round(producto.precio_solo_caja * 100) / 100 : null,
            margen_porcentaje: producto.margen_porcentaje !== null ? Math.round(producto.margen_porcentaje * 100) / 100 : null,
            margen_sobre: producto.margen_sobre !== null ? Math.round(producto.margen_sobre * 100) / 100 : null,
            margen_caja: producto.margen_caja !== null ? Math.round(producto.margen_caja * 100) / 100 : null,
            margen_solo_sobre: producto.margen_solo_sobre !== null ? Math.round(producto.margen_solo_sobre * 100) / 100 : null,
            margen_solo_caja: producto.margen_solo_caja !== null ? Math.round(producto.margen_solo_caja * 100) / 100 : null,
            cantidad_solo_sobre: producto.cantidad_solo_sobre !== null ? producto.cantidad_solo_sobre : null,
            cantidad_solo_caja: producto.cantidad_solo_caja !== null ? producto.cantidad_solo_caja : null,
            dias_restantes: producto.dias_restantes !== null ? parseInt(producto.dias_restantes) : null,
            estado_vencimiento: producto.estado_vencimiento || 'sin_fecha',
            venta_exclusiva_sobre: !!producto.venta_exclusiva_sobre,
            venta_exclusiva_caja: !!producto.venta_exclusiva_caja
        }));
        
        res.json(productosRedondeados.map(producto => sanitizeProduct(producto, req)));
    } catch (err) {
        console.error('Error al obtener productos:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================================
// RUTA 1.1: Estadísticas de productos
// =============================================
router.get('/estadisticas', requireAdmin, async (req, res) => {
    try {
        const query = `
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN ${LOW_STOCK_SQL_CONDITION} THEN 1 ELSE 0 END) as stock_bajo,
                SUM(CASE WHEN fecha_vencimiento < CURRENT_DATE THEN 1 ELSE 0 END) as vencidos,
                SUM(CASE WHEN ${EXPIRING_SOON_SQL_CONDITION} THEN 1 ELSE 0 END) as por_vencer,
                SUM(CASE WHEN venta_exclusiva_sobre = true THEN 1 ELSE 0 END) as exclusivos_sobre,
                SUM(CASE WHEN venta_exclusiva_caja = true THEN 1 ELSE 0 END) as exclusivos_caja
            FROM productos
        `;
        
        const result = await db.query(query);
        res.json(result.rows[0]);
    } catch (err) {
        console.error('Error al obtener estadísticas:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================================
// RUTA 1.2: Alertas de vencimiento
// =============================================
router.get('/alertas/vencimientos', requireAdmin, async (req, res) => {
    try {
        const query = `
            SELECT 
                id,
                codigo_producto,
                nombre,
                fecha_vencimiento,
                dias_alerta_vencimiento,
                (fecha_vencimiento - CURRENT_DATE) as dias_restantes
            FROM productos 
            WHERE 
                fecha_vencimiento IS NOT NULL 
                AND fecha_vencimiento >= CURRENT_DATE 
                AND fecha_vencimiento <= (CURRENT_DATE + INTERVAL '7 days')
            ORDER BY fecha_vencimiento ASC
            LIMIT 10
        `;
        
        const result = await db.query(query);
        res.json(result.rows);
    } catch (err) {
        console.error('Error al obtener alertas de vencimiento:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================================
// RUTA 2: Obtener producto por ID
// =============================================
router.get('/:id', async (req, res) => {
    const { id } = req.params;
    const query = `
        SELECT *, 
            (fecha_vencimiento - CURRENT_DATE) as dias_restantes,
            CASE 
                WHEN fecha_vencimiento IS NULL THEN 'sin_fecha'
                WHEN fecha_vencimiento < CURRENT_DATE THEN 'expirado'
                WHEN fecha_vencimiento <= (CURRENT_DATE + (COALESCE(dias_alerta_vencimiento, 0) || ' days')::INTERVAL) THEN 'por_vencer'
                ELSE 'vigente'
            END as estado_vencimiento
        FROM productos 
        WHERE id = $1
    `;
    
    try {
        const result = await db.query(query, [id]);
        const results = result.rows;
        
        if (results.length === 0) {
            res.status(404).json({ error: 'Producto no encontrado' });
            return;
        }
        
        const p = results[0];
        const producto = {
            ...p,
            costo_unidad: p.costo_unidad !== null ? Math.round(p.costo_unidad * 100) / 100 : 0,
            precio_unidad: p.precio_unidad !== null ? Math.round(p.precio_unidad * 100) / 100 : 0,
            precio_por_sobre: p.precio_por_sobre !== null ? Math.round(p.precio_por_sobre * 100) / 100 : null,
            precio_por_caja: p.precio_por_caja !== null ? Math.round(p.precio_por_caja * 100) / 100 : null,
            precio_solo_sobre: p.precio_solo_sobre !== null ? Math.round(p.precio_solo_sobre * 100) / 100 : null,
            precio_solo_caja: p.precio_solo_caja !== null ? Math.round(p.precio_solo_caja * 100) / 100 : null,
            margen_porcentaje: p.margen_porcentaje !== null ? Math.round(p.margen_porcentaje * 100) / 100 : null,
            margen_sobre: p.margen_sobre !== null ? Math.round(p.margen_sobre * 100) / 100 : null,
            margen_caja: p.margen_caja !== null ? Math.round(p.margen_caja * 100) / 100 : null,
            margen_solo_sobre: p.margen_solo_sobre !== null ? Math.round(p.margen_solo_sobre * 100) / 100 : null,
            margen_solo_caja: p.margen_solo_caja !== null ? Math.round(p.margen_solo_caja * 100) / 100 : null,
            venta_exclusiva_sobre: !!p.venta_exclusiva_sobre,
            venta_exclusiva_caja: !!p.venta_exclusiva_caja
        };
        
        res.json(sanitizeProduct(producto, req));
    } catch (err) {
        console.error('Error al obtener el producto:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================================
// RUTA 3: Crear producto
// =============================================
router.post('/', requireAdmin, async (req, res) => {
    const {
        codigo_producto, nombre, costo_unidad, precio_unidad, stock_total,
        margen_porcentaje, stock_minimo_alerta, venta_por_unidad_habilitada,
        vender_por_sobre, unidades_por_sobre, precio_por_sobre,
        vender_por_caja, unidades_por_caja, precio_por_caja,
        fecha_vencimiento, dias_alerta_vencimiento,
        venta_exclusiva_sobre, cantidad_solo_sobre, precio_solo_sobre,
        venta_exclusiva_caja, cantidad_solo_caja, precio_solo_caja,
        allowOverwrite = false
    } = req.body;
    const codigoProductoNormalizado = typeof codigo_producto === 'string'
        ? codigo_producto.replace(/[\r\n\t]/g, '').trim()
        : codigo_producto;
    const cantidadSoloCajaNum = parseInt(cantidad_solo_caja, 10);
    const auditUser = getAuditUser(req);

    // Validaciones básicas
    if (!codigoProductoNormalizado || !nombre || costo_unidad === undefined || stock_total === undefined) {
        return res.status(400).json({ error: 'Faltan campos obligatorios' });
    }

    if (venta_exclusiva_caja && (!Number.isInteger(cantidadSoloCajaNum) || cantidadSoloCajaNum <= 0)) {
        return res.status(400).json({ error: 'Debes indicar cuántos sobres trae la caja para la venta exclusiva por caja.' });
    }

    try {
        const existingResult = await db.query(
            'SELECT id, codigo_producto FROM productos WHERE codigo_producto = $1',
            [codigoProductoNormalizado]
        );
        const existingProduct = existingResult.rows[0];
        const conflictDecision = resolveProductConflict(existingProduct, allowOverwrite);

        if (conflictDecision.action === 'reject') {
            return res.status(409).json({ error: 'El código de producto ya existe' });
        }

        // Calcular márgenes
        const m_unidad = calcMargin(costo_unidad, precio_unidad);
        
        let m_sobre = null;
        let m_caja = null;
        let m_solo_sobre = null;
        let m_solo_caja = null;

        if (vender_por_sobre && unidades_por_sobre && precio_por_sobre) {
            const costoSobre = costo_unidad * unidades_por_sobre;
            m_sobre = calcMargin(costoSobre, precio_por_sobre);
        }

        if (vender_por_caja && unidades_por_caja && precio_por_caja) {
            const costoCaja = costo_unidad * unidades_por_caja;
            m_caja = calcMargin(costoCaja, precio_por_caja);
        }

        if (venta_exclusiva_sobre && cantidad_solo_sobre && precio_solo_sobre) {
            m_solo_sobre = calcMargin(costo_unidad, precio_solo_sobre);
        }

        if (venta_exclusiva_caja && cantidadSoloCajaNum > 0 && precio_solo_caja) {
            m_solo_caja = calcMargin(costo_unidad * cantidadSoloCajaNum, precio_solo_caja);
        }

        const values = [
            codigoProductoNormalizado, nombre, costo_unidad, precio_unidad, stock_total,
            m_unidad || null, stock_minimo_alerta || null,
            venta_por_unidad_habilitada || false,
            vender_por_sobre || false, unidades_por_sobre || null, precio_por_sobre || null,
            vender_por_caja || false, unidades_por_caja || null, precio_por_caja || null,
            fecha_vencimiento || null, dias_alerta_vencimiento || null,
            m_sobre || null, m_caja || null,
            venta_exclusiva_sobre || false, venta_exclusiva_sobre ? 1 : null, precio_solo_sobre || null, m_solo_sobre || null,
            venta_exclusiva_caja || false, venta_exclusiva_caja ? cantidadSoloCajaNum : null, precio_solo_caja || null, m_solo_caja || null
        ];

        let result;
        let message;
        let statusCode;

        if (conflictDecision.action === 'update') {
            const updateQuery = `
                UPDATE productos SET
                    nombre = $1, costo_unidad = $2, precio_unidad = $3, stock_total = $4,
                    margen_porcentaje = $5, stock_minimo_alerta = $6, venta_por_unidad_habilitada = $7,
                    vender_por_sobre = $8, unidades_por_sobre = $9, precio_por_sobre = $10,
                    vender_por_caja = $11, unidades_por_caja = $12, precio_por_caja = $13,
                    fecha_vencimiento = $14, dias_alerta_vencimiento = $15,
                    margen_sobre = $16, margen_caja = $17,
                    venta_exclusiva_sobre = $18, cantidad_solo_sobre = $19, precio_solo_sobre = $20, margen_solo_sobre = $21,
                    venta_exclusiva_caja = $22, cantidad_solo_caja = $23, precio_solo_caja = $24, margen_solo_caja = $25,
                    fecha_ultima_entrada = CASE WHEN fecha_ultima_entrada IS NULL THEN NOW() ELSE fecha_ultima_entrada END,
                    fecha_modificacion = NOW(), modificado_por = $26
                WHERE id = $27
                RETURNING id
            `;

            result = await db.query(updateQuery, [
                nombre, costo_unidad, precio_unidad, stock_total,
                m_unidad || null, stock_minimo_alerta || null,
                venta_por_unidad_habilitada || false,
                vender_por_sobre || false, unidades_por_sobre || null, precio_por_sobre || null,
                vender_por_caja || false, unidades_por_caja || null, precio_por_caja || null,
                fecha_vencimiento || null, dias_alerta_vencimiento || null,
                m_sobre || null, m_caja || null,
                venta_exclusiva_sobre || false, venta_exclusiva_sobre ? 1 : null, precio_solo_sobre || null, m_solo_sobre || null,
                venta_exclusiva_caja || false, venta_exclusiva_caja ? cantidadSoloCajaNum : null, precio_solo_caja || null, m_solo_caja || null,
                auditUser.userName,
                existingProduct.id
            ]);
            message = 'Producto actualizado sobrescribiendo el existente';
            statusCode = 200;
        } else {
            const nextId = await getNextProductId();
            await syncProductSequence(nextId);

            const insertQuery = `
                INSERT INTO productos (
                    id, codigo_producto, nombre, costo_unidad, precio_unidad, stock_total,
                    margen_porcentaje, stock_minimo_alerta, venta_por_unidad_habilitada,
                    vender_por_sobre, unidades_por_sobre, precio_por_sobre,
                    vender_por_caja, unidades_por_caja, precio_por_caja,
                    fecha_vencimiento, dias_alerta_vencimiento,
                    margen_sobre, margen_caja,
                    venta_exclusiva_sobre, cantidad_solo_sobre, precio_solo_sobre, margen_solo_sobre,
                    venta_exclusiva_caja, cantidad_solo_caja, precio_solo_caja, margen_solo_caja,
                    fecha_creacion, fecha_modificacion, creado_por, modificado_por, fecha_ultima_entrada
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, NOW(), NOW(), $28, $29, NOW())
                RETURNING id
            `;

            const insertValues = [nextId, ...values, auditUser.userName, auditUser.userName];
            result = await db.query(insertQuery, insertValues);
            message = 'Producto creado exitosamente';
            statusCode = 201;
        }

        res.status(statusCode).json({
            message,
            id: result.rows[0].id,
            overwritten: conflictDecision.action === 'update'
        });
    } catch (err) {
        console.error('Error al crear el producto:', err);
        res.status(500).json({ error: 'Error interno del servidor: ' + err.message });
    }
});

// =============================================
// RUTA 4: Actualizar producto
// =============================================
router.put('/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { 
        codigo_producto, nombre, costo_unidad, precio_unidad, stock_total,
        margen_porcentaje, stock_minimo_alerta, venta_por_unidad_habilitada,
        vender_por_sobre, unidades_por_sobre, precio_por_sobre,
        vender_por_caja, unidades_por_caja, precio_por_caja,
        fecha_vencimiento, dias_alerta_vencimiento,
        venta_exclusiva_sobre, cantidad_solo_sobre, precio_solo_sobre,
        venta_exclusiva_caja, cantidad_solo_caja, precio_solo_caja
    } = req.body;
    const codigoProductoNormalizado = typeof codigo_producto === 'string'
        ? codigo_producto.replace(/[\r\n\t]/g, '').trim()
        : codigo_producto;
    const cantidadSoloCajaNum = parseInt(cantidad_solo_caja, 10);
    const auditUser = getAuditUser(req);
    
    if (!codigoProductoNormalizado || !nombre || costo_unidad === undefined || stock_total === undefined) {
        return res.status(400).json({ error: 'Faltan campos obligatorios' });
    }

    if (venta_exclusiva_caja && (!Number.isInteger(cantidadSoloCajaNum) || cantidadSoloCajaNum <= 0)) {
        return res.status(400).json({ error: 'Debes indicar cuántos sobres trae la caja para la venta exclusiva por caja.' });
    }

    try {
        // Verificar si el código ya existe en otro producto
        const existingResult = await db.query(
            'SELECT id FROM productos WHERE codigo_producto = $1 AND id != $2', 
            [codigoProductoNormalizado, id]
        );
        
        if (existingResult.rows.length > 0) {
            return res.status(409).json({ error: 'El nuevo código de producto ya existe en otro producto.' });
        }

        const m_unidad = calcMargin(costo_unidad, precio_unidad);
        
        let m_sobre = null;
        let m_caja = null;
        let m_solo_sobre = null;
        let m_solo_caja = null;

        if (vender_por_sobre && unidades_por_sobre && precio_por_sobre) {
            const costoSobre = costo_unidad * unidades_por_sobre;
            m_sobre = calcMargin(costoSobre, precio_por_sobre);
        }

        if (vender_por_caja && unidades_por_caja && precio_por_caja) {
            const costoCaja = costo_unidad * unidades_por_caja;
            m_caja = calcMargin(costoCaja, precio_por_caja);
        }

        if (venta_exclusiva_sobre && cantidad_solo_sobre && precio_solo_sobre) {
            m_solo_sobre = calcMargin(costo_unidad, precio_solo_sobre);
        }

        if (venta_exclusiva_caja && cantidadSoloCajaNum > 0 && precio_solo_caja) {
            m_solo_caja = calcMargin(costo_unidad * cantidadSoloCajaNum, precio_solo_caja);
        }

        const query = `
            UPDATE productos SET
                codigo_producto = $1, nombre = $2, costo_unidad = $3, precio_unidad = $4, 
                stock_total = $5, margen_porcentaje = $6, stock_minimo_alerta = $7,
                venta_por_unidad_habilitada = $8, vender_por_sobre = $9,
                unidades_por_sobre = $10, precio_por_sobre = $11, vender_por_caja = $12,
                unidades_por_caja = $13, precio_por_caja = $14,
                fecha_vencimiento = $15, dias_alerta_vencimiento = $16,
                margen_sobre = $17, margen_caja = $18,
                venta_exclusiva_sobre = $19, cantidad_solo_sobre = $20, precio_solo_sobre = $21, margen_solo_sobre = $22,
                venta_exclusiva_caja = $23, cantidad_solo_caja = $24, precio_solo_caja = $25, margen_solo_caja = $26,
                fecha_ultima_entrada = CASE WHEN fecha_ultima_entrada IS NULL THEN NOW() ELSE fecha_ultima_entrada END,
                fecha_modificacion = NOW(), modificado_por = $27
            WHERE id = $28
        `;

        await db.query(query, 
            [
                codigoProductoNormalizado, nombre, costo_unidad, precio_unidad, stock_total,
                m_unidad || null, stock_minimo_alerta || null,
                venta_por_unidad_habilitada || false,
                vender_por_sobre || false, unidades_por_sobre || null, precio_por_sobre || null,
                vender_por_caja || false, unidades_por_caja || null, precio_por_caja || null,
                fecha_vencimiento || null, dias_alerta_vencimiento || null,
                m_sobre || null, m_caja || null,
                venta_exclusiva_sobre || false, venta_exclusiva_sobre ? 1 : null, precio_solo_sobre || null, m_solo_sobre || null,
                venta_exclusiva_caja || false, venta_exclusiva_caja ? cantidadSoloCajaNum : null, precio_solo_caja || null, m_solo_caja || null,
                auditUser.userName,
                id
            ]
        );
        
        res.json({ message: 'Producto actualizado exitosamente' });
    } catch (err) {
        console.error('Error al actualizar el producto:', err);
        res.status(500).json({ error: 'Error interno del servidor: ' + err.message });
    }
});

// =============================================
// RUTA 5: Eliminar producto
// =============================================
router.delete('/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    
    try {
        const productResult = await db.query('SELECT * FROM productos WHERE id = $1', [id]);
        if (productResult.rows.length === 0) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        await db.query('DELETE FROM productos WHERE id = $1', [id]);
        
        res.json({ message: 'Producto eliminado exitosamente' });
    } catch (err) {
        console.error('Error al eliminar el producto:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================================
// RUTA 6: Actualizar stock
// =============================================
router.patch('/:id/stock', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { cantidad, operacion } = req.body;
    const auditUser = getAuditUser(req);
    
    if (!cantidad || !operacion || (operacion !== 'incrementar' && operacion !== 'disminuir')) {
        return res.status(400).json({ error: 'Parámetros inválidos' });
    }
    
    try {
        const productResult = await db.query('SELECT stock_total FROM productos WHERE id = $1', [id]);
        if (productResult.rows.length === 0) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }
        
        const stockActual = productResult.rows[0].stock_total;
        let nuevoStock;
        
        if (operacion === 'incrementar') {
            nuevoStock = stockActual + parseInt(cantidad);
        } else {
            nuevoStock = stockActual - parseInt(cantidad);
            if (nuevoStock < 0) {
                return res.status(400).json({ error: 'No hay suficiente stock para disminuir' });
            }
        }
        
        await db.query('UPDATE productos SET stock_total = $1, fecha_modificacion = NOW(), modificado_por = $2 WHERE id = $3', [nuevoStock, auditUser.userName, id]);
        
        res.json({ 
            message: 'Stock actualizado exitosamente',
            stock_anterior: stockActual,
            stock_actual: nuevoStock
        });
    } catch (err) {
        console.error('Error al actualizar el stock:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// =============================================
// RUTA 7: Productos con stock bajo
// =============================================
router.get('/alertas/stock-bajo', requireAdmin, async (req, res) => {
    try {
        const query = `
            SELECT 
                id,
                codigo_producto,
                nombre,
                stock_total,
                stock_minimo_alerta,
                (stock_total - COALESCE(stock_minimo_alerta, 0)) as diferencia
            FROM productos 
            WHERE ${LOW_STOCK_SQL_CONDITION}
            ORDER BY diferencia ASC, nombre ASC
        `;
        
        const result = await db.query(query);
        res.json(result.rows);
    } catch (err) {
        console.error('Error al obtener productos con stock bajo:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;
module.exports.shouldShowInLowStockList = shouldShowInLowStockList;
module.exports.EXPIRING_SOON_SQL_CONDITION = EXPIRING_SOON_SQL_CONDITION;