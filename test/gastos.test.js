const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizarGasto,
    normalizarIngresoCaja,
    obtenerSaldos,
    resetIngresosCajaCache,
} = require('../routes/gastos');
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

test('normaliza ingreso de caja con ambos medios y concepto opcional', () => {
    assert.deepEqual(
        normalizarIngresoCaja({ monto_efectivo: '140400.5', monto_nequi: 176500, concepto: ' Conteo del día ' }),
        { monto_efectivo: 140400.5, monto_nequi: 176500, concepto: 'Conteo del día' }
    );
    assert.deepEqual(
        normalizarIngresoCaja({ monto_efectivo: 25000, monto_nequi: '' }),
        { monto_efectivo: 25000, monto_nequi: 0, concepto: null }
    );
    assert.deepEqual(
        normalizarIngresoCaja({ monto_efectivo: '', monto_nequi: 10000 }),
        { monto_efectivo: 0, monto_nequi: 10000, concepto: null }
    );
});

test('rechaza ingresos vacíos, negativos o no numéricos', () => {
    assert.throws(
        () => normalizarIngresoCaja({ monto_efectivo: 0, monto_nequi: '' }),
        /mayor a cero en Efectivo o en Nequi/
    );
    assert.throws(
        () => normalizarIngresoCaja({ monto_efectivo: -100, monto_nequi: 0 }),
        /mayores o iguales a cero/
    );
    assert.throws(
        () => normalizarIngresoCaja({ monto_efectivo: 'abc', monto_nequi: 0 }),
        /mayores o iguales a cero/
    );
});

test('obtenerSaldos conserva la formula actual y suma los ingresos de caja', async () => {
    resetEntradasPagoCache();
    resetIngresosCajaCache();
    const consultas = [];
    const fila = {
        medio: 'Efectivo',
        saldo_inicial: '100000.00',
        total_ventas: '50000.00',
        total_compras: '30000.00',
        total_gastos: '10000.00',
        total_ingresos: '7000.00',
        saldo_actual: '117000.00',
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
    assert.match(sqlPrincipal, /\+ COALESCE\(i\.total_ingresos, 0\)/);
    assert.match(sqlPrincipal, /observaciones NOT ILIKE 'TRASLADO%'/);
});

test('obtenerSaldos funciona si la tabla ingresos_caja aun no existe', async () => {
    resetEntradasPagoCache();
    resetIngresosCajaCache();
    const consultas = [];
    const clienteFalso = {
        query: async (sql) => {
            consultas.push(sql);
            if (sql.includes('information_schema.columns')) return { rowCount: 0 };
            return { rows: [{ medio: 'Efectivo', saldo_actual: '100000.00' }] };
        },
    };

    const saldos = await obtenerSaldos(clienteFalso);
    assert.equal(saldos.length, 1);
    const sqlPrincipal = consultas[consultas.length - 1];
    assert.doesNotMatch(sqlPrincipal, /ingresos_caja/);
    assert.match(sqlPrincipal, /\+ COALESCE\(v\.total_ventas, 0\)/);
});
