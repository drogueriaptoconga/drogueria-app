// utils/entradasPago.js
// Normalización del medio de pago de las compras registradas en entradas_stock.

const MEDIOS_PAGO = ['Efectivo', 'Nequi', 'Mixto'];

function redondearDinero(valor) {
    return Math.round(valor * 100) / 100;
}

// Si no se envía medio_pago (clientes anteriores), se asume Efectivo para no
// romper el registro de entradas durante una actualización parcial.
function normalizarPagoEntrada(body, totalEntrada) {
    const medio = String(body?.medio_pago ?? '').trim() || 'Efectivo';
    if (!MEDIOS_PAGO.includes(medio)) {
        throw new Error('Selecciona el medio de pago de la compra: Efectivo, Nequi o Mixto.');
    }

    const total = redondearDinero(Number(totalEntrada));
    if (!Number.isFinite(total) || total <= 0) {
        throw new Error('El total de la compra debe ser mayor a cero.');
    }

    if (medio === 'Mixto') {
        const efectivo = redondearDinero(Number(body?.monto_efectivo));
        const nequi = redondearDinero(Number(body?.monto_nequi));
        if (!Number.isFinite(efectivo) || efectivo <= 0 || !Number.isFinite(nequi) || nequi <= 0) {
            throw new Error('En una compra mixta, escribe un monto mayor a cero en Efectivo y en Nequi.');
        }
        if (Math.abs(efectivo + nequi - total) > 0.01) {
            throw new Error(`La suma de Efectivo y Nequi (${efectivo + nequi}) debe igualar el total de la compra (${total}).`);
        }
        return { medio_pago: 'Mixto', monto_efectivo: efectivo, monto_nequi: nequi };
    }

    return {
        medio_pago: medio,
        monto_efectivo: medio === 'Efectivo' ? total : 0,
        monto_nequi: medio === 'Nequi' ? total : 0,
    };
}

let cache = null;

// Consulta breve a information_schema para soportar bases donde la migración
// todavía no se aplicó, sin modificar el esquema desde el código.
async function entradasTieneMedioPago(client = null) {
    const now = Date.now();
    if (cache && now - cache.at < 10000) return cache.value;

    const runner = client || require('../db');
    const { rowCount } = await runner.query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'entradas_stock'
            AND column_name = 'medio_pago'`
    );
    const value = rowCount > 0;
    cache = { at: now, value };
    return value;
}

function resetEntradasPagoCache() {
    cache = null;
}

module.exports = {
    MEDIOS_PAGO,
    normalizarPagoEntrada,
    entradasTieneMedioPago,
    resetEntradasPagoCache,
};
