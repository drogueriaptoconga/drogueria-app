// routes/gastos.js
const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const db = require('../db');
const { requireAdmin, requireSellerOrAdmin } = require('../middleware/roles');
const { verifyPassword } = require('../utils/passwords');
const { entradasTieneMedioPago } = require('../utils/entradasPago');

const MEDIOS_VALIDOS = ['Efectivo', 'Nequi'];

const saldosClaveLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: { error: 'Demasiados intentos de clave. Espera un minuto e intenta de nuevo.' },
    standardHeaders: true,
    legacyHeaders: false
});

async function verificarClaveAdmin(req) {
    const clave = req.body?.clave;
    if (typeof clave !== 'string' || !clave) return false;
    const result = await db.query(
        'SELECT contrasena_hash FROM usuarios WHERE id = $1 AND activo = TRUE',
        [req.user.id]
    );
    const user = result.rows[0];
    return Boolean(user && verifyPassword(clave, user.contrasena_hash));
}

function normalizarMedioPago(valor) {
    const medio = String(valor || '').trim();
    if (MEDIOS_VALIDOS.includes(medio)) return medio;
    return null;
}

function redondearDinero(valor) {
    return Math.round(valor * 100) / 100;
}

let ingresosCajaCache = null;

// Consulta breve a information_schema para soportar bases donde la migracion
// todavia no se aplico, sin modificar el esquema desde el codigo.
async function ingresosCajaExiste(client = db) {
    const now = Date.now();
    if (ingresosCajaCache && now - ingresosCajaCache.at < 10000) return ingresosCajaCache.value;

    const { rowCount } = await client.query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'ingresos_caja'
            AND column_name = 'monto_efectivo'`
    );
    const value = rowCount > 0;
    ingresosCajaCache = { at: now, value };
    return value;
}

function resetIngresosCajaCache() {
    ingresosCajaCache = null;
}

// Dinero que entra en Gastos, sin importar su origen (ventas, capital u otro).
// El concepto es opcional a pedido del usuario.
function normalizarIngresoCaja(body) {
    const leerMonto = (valor) => {
        if (valor === '' || valor === null || valor === undefined) return 0;
        return Number(valor);
    };
    const efectivo = leerMonto(body?.monto_efectivo);
    const nequi = leerMonto(body?.monto_nequi);
    if (!Number.isFinite(efectivo) || !Number.isFinite(nequi) || efectivo < 0 || nequi < 0) {
        throw new Error('Escribe montos válidos mayores o iguales a cero en Efectivo y en Nequi.');
    }
    const montoEfectivo = redondearDinero(efectivo);
    const montoNequi = redondearDinero(nequi);
    if (montoEfectivo <= 0 && montoNequi <= 0) {
        throw new Error('Escribe un monto mayor a cero en Efectivo o en Nequi.');
    }
    return {
        monto_efectivo: montoEfectivo,
        monto_nequi: montoNequi,
        concepto: String(body?.concepto || '').trim() || null,
    };
}

function normalizarGasto(body) {
    const concepto = String(body?.concepto || '').trim();
    const medio = String(body?.medio_pago || '').trim();

    if (!concepto) {
        throw new Error('El concepto es obligatorio.');
    }
    if (![...MEDIOS_VALIDOS, 'Mixto'].includes(medio)) {
        throw new Error('Selecciona si el gasto salió de Efectivo, Nequi o Mixto.');
    }

    if (medio === 'Mixto') {
        const montoEfectivo = Number(body?.monto_efectivo);
        const montoNequi = Number(body?.monto_nequi);
        if (!Number.isFinite(montoEfectivo) || montoEfectivo <= 0 || !Number.isFinite(montoNequi) || montoNequi <= 0) {
            throw new Error('En un gasto mixto, escribe un monto mayor a cero en Efectivo y en Nequi.');
        }
        const efectivo = redondearDinero(montoEfectivo);
        const nequi = redondearDinero(montoNequi);
        return {
            concepto,
            medio_pago: 'Mixto',
            monto: redondearDinero(efectivo + nequi),
            monto_efectivo: efectivo,
            monto_nequi: nequi
        };
    }

    const monto = Number(body?.monto);
    if (!Number.isFinite(monto) || monto <= 0) {
        throw new Error('El monto debe ser un número mayor a cero.');
    }
    const montoRedondeado = redondearDinero(monto);
    return {
        concepto,
        medio_pago: medio,
        monto: montoRedondeado,
        monto_efectivo: medio === 'Efectivo' ? montoRedondeado : 0,
        monto_nequi: medio === 'Nequi' ? montoRedondeado : 0
    };
}

async function obtenerSaldos(client = db) {
    const conMedioPago = await entradasTieneMedioPago(client);
    const conIngresosCaja = await ingresosCajaExiste(client);
    const ingresosJoin = conIngresosCaja
        ? `LEFT JOIN (
              SELECT 'Efectivo' AS medio, SUM(COALESCE(monto_efectivo, 0))::numeric(12,2) AS total_ingresos
              FROM ingresos_caja
              UNION ALL
              SELECT 'Nequi' AS medio, SUM(COALESCE(monto_nequi, 0))::numeric(12,2) AS total_ingresos
              FROM ingresos_caja
            ) i ON i.medio = s.medio`
        : '';
    const comprasJoin = conMedioPago
        ? `LEFT JOIN (
             SELECT 'Efectivo' AS medio, SUM(COALESCE(monto_efectivo, 0))::numeric(12,2) AS total_compras
             FROM entradas_stock
             WHERE COALESCE(anulado, false) = false
               AND cantidad_entrada > 0
               AND (observaciones IS NULL OR observaciones NOT ILIKE 'TRASLADO%')
             UNION ALL
             SELECT 'Nequi' AS medio, SUM(COALESCE(monto_nequi, 0))::numeric(12,2) AS total_compras
             FROM entradas_stock
             WHERE COALESCE(anulado, false) = false
               AND cantidad_entrada > 0
               AND (observaciones IS NULL OR observaciones NOT ILIKE 'TRASLADO%')
           ) c ON c.medio = s.medio`
        : '';

    const { rows } = await client.query(
        `SELECT s.medio,
                COALESCE(s.saldo_inicial, 0)::numeric(12,2) AS saldo_inicial,
                COALESCE(v.total_ventas, 0)::numeric(12,2) AS total_ventas,
                ${conMedioPago ? 'COALESCE(c.total_compras, 0)' : '0'}::numeric(12,2) AS total_compras,
                COALESCE(g.total_gastos, 0)::numeric(12,2) AS total_gastos,
                ${conIngresosCaja ? 'COALESCE(i.total_ingresos, 0)' : '0'}::numeric(12,2) AS total_ingresos,
                (COALESCE(s.saldo_inicial, 0)
                 + COALESCE(v.total_ventas, 0)
                 - ${conMedioPago ? 'COALESCE(c.total_compras, 0)' : '0'}
                 - COALESCE(g.total_gastos, 0)
                 + ${conIngresosCaja ? 'COALESCE(i.total_ingresos, 0)' : '0'})::numeric(12,2) AS saldo_actual,
                s.actualizado_en
         FROM saldos_medios_pago s
         LEFT JOIN (
            SELECT medio, SUM(total)::numeric(12,2) AS total_gastos
            FROM (
                SELECT 'Efectivo' AS medio,
                       COALESCE(monto_efectivo, CASE WHEN medio_pago = 'Efectivo' THEN monto ELSE 0 END) AS total
                FROM gastos
                UNION ALL
                SELECT 'Nequi' AS medio,
                       COALESCE(monto_nequi, CASE WHEN medio_pago = 'Nequi' THEN monto ELSE 0 END) AS total
                FROM gastos
            ) gastos_por_medio
            GROUP BY medio
         ) g ON g.medio = s.medio
         LEFT JOIN (
            SELECT 'Efectivo' AS medio,
                   SUM(COALESCE(monto_efectivo, CASE WHEN metodo_pago = 'Efectivo' THEN monto_total ELSE 0 END))::numeric(12,2) AS total_ventas
            FROM ventas
            WHERE COALESCE(anulado, false) = false
            UNION ALL
            SELECT 'Nequi' AS medio,
                   SUM(COALESCE(monto_transferencia, CASE WHEN metodo_pago = 'Transferencia' THEN monto_total ELSE 0 END))::numeric(12,2) AS total_ventas
            FROM ventas
            WHERE COALESCE(anulado, false) = false
         ) v ON v.medio = s.medio
         ${comprasJoin}
         ${ingresosJoin}
         ORDER BY CASE WHEN s.medio = 'Efectivo' THEN 0 ELSE 1 END, s.medio`
    );
    return rows;
}

// Saldos por medio de pago (Efectivo / Nequi)
router.get('/saldos', requireSellerOrAdmin, async (req, res) => {
    try {
        const saldos = await obtenerSaldos();
        res.json(saldos);
    } catch (err) {
        console.error('Error al obtener saldos:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

router.put('/saldos', requireAdmin, saldosClaveLimiter, async (req, res) => {
    const entradas = Array.isArray(req.body?.saldos) ? req.body.saldos : [];
    if (entradas.length === 0) {
        return res.status(400).json({ error: 'Debes enviar los saldos a actualizar.' });
    }

    try {
        if (!(await verificarClaveAdmin(req))) {
            return res.status(403).json({ error: 'Clave incorrecta. Solo el administrador puede cambiar los saldos iniciales.' });
        }
    } catch (error) {
        console.error('Error al verificar la clave de administrador:', error);
        return res.status(500).json({ error: 'No se pudo verificar la clave.' });
    }

    let client;
    try {
        client = await db.pool.connect();
        await client.query('BEGIN');
        for (const item of entradas) {
            const medio = normalizarMedioPago(item?.medio);
            const saldo = Number(item?.saldo_inicial);
            if (!medio) {
                throw new Error('Medio de pago inválido. Usa Efectivo o Nequi.');
            }
            if (!Number.isFinite(saldo) || saldo < 0) {
                throw new Error(`Saldo inicial inválido para ${medio}.`);
            }
            await client.query(
                `INSERT INTO saldos_medios_pago (medio, saldo_inicial, actualizado_en)
                 VALUES ($1, $2, NOW())
                 ON CONFLICT (medio)
                 DO UPDATE SET saldo_inicial = EXCLUDED.saldo_inicial, actualizado_en = NOW()`,
                [medio, saldo]
            );
        }
        const saldos = await obtenerSaldos(client);
        await client.query('COMMIT');
        res.json({ message: 'Saldos actualizados.', saldos });
    } catch (err) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error('Error al revertir actualización de saldos:', rollbackError);
            }
        }
        console.error('Error al actualizar saldos:', err);
        res.status(400).json({ error: err.message || 'Error interno del servidor' });
    } finally {
        if (client) client.release();
    }
});

// Historial de dinero que entró (Efectivo / Nequi), independiente del origen
router.get('/ingresos', requireSellerOrAdmin, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT i.id, i.fecha_ingreso, i.monto_efectivo, i.monto_nequi, i.concepto,
                    i.usuario_id, u.nombre_usuario, i.fecha_registro
             FROM ingresos_caja i
             LEFT JOIN usuarios u ON u.id = i.usuario_id
             ORDER BY i.fecha_ingreso DESC, i.id DESC`
        );
        res.json(result.rows);
    } catch (err) {
        console.error('Error al obtener los ingresos de caja:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Registrar dinero que entró: se suma a los saldos actuales sin tocar ventas ni compras
router.post('/ingresos', requireSellerOrAdmin, async (req, res) => {
    let datos;
    try {
        datos = normalizarIngresoCaja(req.body);
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }

    try {
        const result = await db.query(
            `INSERT INTO ingresos_caja (fecha_ingreso, monto_efectivo, monto_nequi, concepto, usuario_id)
             VALUES ((NOW() AT TIME ZONE 'America/Bogota')::date, $1, $2, $3, $4)
             RETURNING id, fecha_ingreso`,
            [datos.monto_efectivo, datos.monto_nequi, datos.concepto, req.user.id]
        );
        const saldos = await obtenerSaldos();
        res.status(201).json({
            message: 'Ingreso registrado exitosamente',
            id: result.rows[0].id,
            fecha_ingreso: result.rows[0].fecha_ingreso,
            saldos,
        });
    } catch (err) {
        console.error('Error al registrar el ingreso de caja:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Corregir un ingreso registrado por error (solo administrador)
router.delete('/ingresos/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        const result = await db.query('DELETE FROM ingresos_caja WHERE id = $1 RETURNING id', [id]);
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Ingreso no encontrado.' });
        }
        const saldos = await obtenerSaldos();
        res.json({ message: 'Ingreso eliminado. El saldo se actualizó.', saldos });
    } catch (err) {
        console.error('Error al eliminar el ingreso de caja:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Registrar un nuevo gasto
router.post('/', requireSellerOrAdmin, async (req, res) => {
    let datos;
    try {
        datos = normalizarGasto(req.body);
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }

    const query = `INSERT INTO gastos (fecha_gasto, concepto, monto, medio_pago, monto_efectivo, monto_nequi)
                   VALUES (CURRENT_DATE, $1, $2, $3, $4, $5) RETURNING id`;
    try {
        const result = await db.query(query, [
            datos.concepto,
            datos.monto,
            datos.medio_pago,
            datos.monto_efectivo,
            datos.monto_nequi
        ]);
        const saldos = await obtenerSaldos();
        res.status(201).json({ message: 'Gasto registrado exitosamente', id: result.rows[0].id, saldos });
    } catch (err) {
        console.error('Error al registrar el gasto:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Obtener todos los gastos
router.get('/', requireSellerOrAdmin, async (req, res) => {
    const query = `SELECT id, fecha_gasto, concepto, monto, medio_pago,
                          COALESCE(monto_efectivo, CASE WHEN medio_pago = 'Efectivo' THEN monto ELSE 0 END) AS monto_efectivo,
                          COALESCE(monto_nequi, CASE WHEN medio_pago = 'Nequi' THEN monto ELSE 0 END) AS monto_nequi
                   FROM gastos
                   ORDER BY fecha_gasto DESC, id DESC`;
    try {
        const result = await db.query(query);
        res.json(result.rows);
    } catch (err) {
        console.error('Error al obtener los gastos:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Actualizar un gasto
router.put('/:id', requireSellerOrAdmin, async (req, res) => {
    const { id } = req.params;
    let datos;
    try {
        datos = normalizarGasto(req.body);
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }

    const query = `UPDATE gastos
                   SET concepto = $1, monto = $2, medio_pago = $3, monto_efectivo = $4, monto_nequi = $5
                   WHERE id = $6`;
    try {
        const result = await db.query(query, [
            datos.concepto,
            datos.monto,
            datos.medio_pago,
            datos.monto_efectivo,
            datos.monto_nequi,
            id
        ]);
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Gasto no encontrado.' });
        }
        const saldos = await obtenerSaldos();
        res.json({ message: 'Gasto actualizado exitosamente', saldos });
    } catch (err) {
        console.error('Error al actualizar el gasto:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Eliminar un gasto (si quedó mal, se borra y el saldo se recalcula)
router.delete('/:id', requireSellerOrAdmin, async (req, res) => {
    const { id } = req.params;
    const query = 'DELETE FROM gastos WHERE id = $1 RETURNING id';
    try {
        const result = await db.query(query, [id]);
        if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Gasto no encontrado.' });
        }
        const saldos = await obtenerSaldos();
        res.json({ message: 'Gasto eliminado. El saldo se actualizó.', saldos });
    } catch (err) {
        console.error('Error al eliminar el gasto:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

module.exports = router;
module.exports.normalizarGasto = normalizarGasto;
module.exports.normalizarIngresoCaja = normalizarIngresoCaja;
module.exports.obtenerSaldos = obtenerSaldos;
module.exports.resetIngresosCajaCache = resetIngresosCajaCache;
