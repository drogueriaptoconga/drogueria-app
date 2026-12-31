const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizarGasto, obtenerSaldos } = require('../routes/gastos');
const { resetEntradasPagoCache } = require('../utils/entradasPago');

test('normaliza gasto de Efectivo con su desglose completo', () => {
    assert.deepEqual(
        normalizarGasto({ concepto: ' Domicilio ', monto: 25000, medio_pago: 'Efectivo' }),
        {
            concepto: 'Domicilio',
            medio_pago: 'Efectivo',
            monto: 25000,
            monto_efectivo: 25000,
            monto_nequi: 0,
        }
    );
});

test('normaliza gasto de Nequi con su desglose completo', () => {
    assert.deepEqual(
        normalizarGasto({ concepto: 'Papel', monto: 12000.5, medio_pago: 'Nequi' }),
        {
            concepto: 'Papel',
            medio_pago: 'Nequi',
            monto: 12000.5,
            monto_efectivo: 0,
            monto_nequi: 12000.5,
        }
    );
});

test('normaliza gasto Mixto sumando las partes de Efectivo y Nequi', () => {
    assert.deepEqual(
        normalizarGasto({
            concepto: 'Arreglo',
            medio_pago: 'Mixto',
            monto_efectivo: 40000,
            monto_nequi: 60000,
            monto: 999, // se ignora: el total se calcula con las partes
        }),
        {
            concepto: 'Arreglo',
            medio_pago: 'Mixto',
            monto: 100000,
            monto_efectivo: 40000,
            monto_nequi: 60000,
        }
    );
});

test('rechaza gasto Mixto sin ambas partes mayores a cero', () => {
    assert.throws(
        () => normalizarGasto({ concepto: 'Arreglo', medio_pago: 'Mixto', monto_efectivo: 40000, monto_nequi: 0 }),
        /mayor a cero en Efectivo y en Nequi/
    );
    assert.throws(
        () => normalizarGasto({ concepto: 'Arreglo', medio_pago: 'Mixto', monto_efectivo: 40000 }),
        /mayor a cero en Efectivo y en Nequi/
    );
});

test('rechaza concepto vacío, monto inválido o medio no permitido', () => {
    assert.throws(() => normalizarGasto({ concepto: '  ', monto: 1000, medio_pago: 'Efectivo' }), /concepto es obligatorio/);
    assert.throws(() => normalizarGasto({ concepto: 'X', monto: 0, medio_pago: 'Efectivo' }), /monto debe ser un número mayor a cero/);
    assert.throws(() => normalizarGasto({ concepto: 'X', monto: 1000, medio_pago: 'Tarjeta' }), /Efectivo, Nequi o Mixto/);
});

test('obtenerSaldos suma ventas y resta compras y gastos por medio', async () => {
    resetEntradasPagoCache();
    const consultas = [];
    const fila = {
        medio: 'Efectivo',
        saldo_inicial: '100000.00',
        total_ventas: '50000.00',
        total_compras: '30000.00',
        total_gastos: '10000.00',
        saldo_actual: '110000.00',
    };
    const clienteFalso = {
        query: async (sql) => {
            consultas.push(sql);
            if (sql.includes('information_schema.columns')) return { rowCount: 1 };
            return { rows: [fila] };
        },
    };

    const saldos = await obtenerSaldos(clienteFalso);
    assert.deepEqual(saldos, [fila]);
    const sqlPrincipal = consultas[consultas.length - 1];
    assert.match(sqlPrincipal, /\+ COALESCE\(v\.total_ventas, 0\)/);
    assert.match(sqlPrincipal, /- COALESCE\(c\.total_compras, 0\)/);
    assert.match(sqlPrincipal, /- COALESCE\(g\.total_gastos, 0\)/);
    assert.match(sqlPrincipal, /observaciones NOT ILIKE 'TRASLADO%'/);
});
