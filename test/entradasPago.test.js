const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizarPagoEntrada } = require('../utils/entradasPago');

test('normaliza compra pagada en Efectivo', () => {
    assert.deepEqual(
        normalizarPagoEntrada({ medio_pago: 'Efectivo' }, 150000),
        { medio_pago: 'Efectivo', monto_efectivo: 150000, monto_nequi: 0 }
    );
});

test('normaliza compra pagada en Nequi', () => {
    assert.deepEqual(
        normalizarPagoEntrada({ medio_pago: 'Nequi' }, 150000),
        { medio_pago: 'Nequi', monto_efectivo: 0, monto_nequi: 150000 }
    );
});

test('normaliza compra mixta verificando que las partes suman el total', () => {
    assert.deepEqual(
        normalizarPagoEntrada({ medio_pago: 'Mixto', monto_efectivo: 40000, monto_nequi: 60000 }, 100000),
        { medio_pago: 'Mixto', monto_efectivo: 40000, monto_nequi: 60000 }
    );
});

test('rechaza compra mixta con partes incompletas o que no suman el total', () => {
    assert.throws(
        () => normalizarPagoEntrada({ medio_pago: 'Mixto', monto_efectivo: 40000, monto_nequi: 0 }, 100000),
        /mayor a cero en Efectivo y en Nequi/
    );
    assert.throws(
        () => normalizarPagoEntrada({ medio_pago: 'Mixto', monto_efectivo: 40000, monto_nequi: 50000 }, 100000),
        /debe igualar el total de la compra/
    );
});

test('si no se envía medio de pago se asume Efectivo y se rechazan medios inválidos', () => {
    assert.deepEqual(
        normalizarPagoEntrada({}, 25000),
        { medio_pago: 'Efectivo', monto_efectivo: 25000, monto_nequi: 0 }
    );
    assert.throws(
        () => normalizarPagoEntrada({ medio_pago: 'Tarjeta' }, 25000),
        /Efectivo, Nequi o Mixto/
    );
});
