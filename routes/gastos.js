// routes/gastos.js
const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const db = require('../db');
const { requireAdmin, requireSellerOrAdmin } = require('../middleware/roles');
const { verifyPassword } = require('../utils/passwords');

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

async function obtenerSaldos(client = db) {
    const { rows } = await client.query(
        `SELECT s.medio,
                COALESCE(s.saldo_inicial, 0)::numeric(12,2) AS saldo_inicial,
                COALESCE(g.total_gastos, 0)::numeric(12,2) AS total_gastos,
                (COALESCE(s.saldo_inicial, 0) - COALESCE(g.total_gastos, 0))::numeric(12,2) AS saldo_actual,
                s.actualizado_en
         FROM saldos_medios_pago s
         LEFT JOIN (
            SELECT medio_pago, SUM(monto)::numeric(12,2) AS total_gastos
            FROM gastos
            GROUP BY medio_pago
         ) g ON g.medio_pago = s.medio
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

// Registrar un nuevo gasto
router.post('/', requireSellerOrAdmin, async (req, res) => {
    const { concepto, monto, medio_pago } = req.body;
    const medio = normalizarMedioPago(medio_pago);
    const montoValue = Number(monto);

    if (!concepto || !String(concepto).trim()) {
        return res.status(400).json({ error: 'El concepto es obligatorio.' });
    }
    if (!Number.isFinite(montoValue) || montoValue <= 0) {
        return res.status(400).json({ error: 'El monto debe ser un número mayor a cero.' });
    }
    if (!medio) {
        return res.status(400).json({ error: 'Selecciona si el gasto salió de Efectivo o Nequi.' });
    }

    const query = `INSERT INTO gastos (fecha_gasto, concepto, monto, medio_pago)
                   VALUES (CURRENT_DATE, $1, $2, $3) RETURNING id`;
    try {
        const result = await db.query(query, [String(concepto).trim(), montoValue, medio]);
        const saldos = await obtenerSaldos();
        res.status(201).json({ message: 'Gasto registrado exitosamente', id: result.rows[0].id, saldos });
    } catch (err) {
        console.error('Error al registrar el gasto:', err);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
});

// Obtener todos los gastos
router.get('/', requireSellerOrAdmin, async (req, res) => {
    const query = 'SELECT id, fecha_gasto, concepto, monto, medio_pago FROM gastos ORDER BY fecha_gasto DESC, id DESC';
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
    const { concepto, monto, medio_pago } = req.body;
    const medio = normalizarMedioPago(medio_pago);
    const montoValue = Number(monto);

    if (!concepto || String(concepto).trim() === '' || !Number.isFinite(montoValue) || montoValue <= 0) {
        return res.status(400).json({ error: 'Concepto y monto válidos son requeridos.' });
    }
    if (!medio) {
        return res.status(400).json({ error: 'Selecciona si el gasto salió de Efectivo o Nequi.' });
    }

    const query = 'UPDATE gastos SET concepto = $1, monto = $2, medio_pago = $3 WHERE id = $4';
    try {
        const result = await db.query(query, [String(concepto).trim(), montoValue, medio, id]);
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
