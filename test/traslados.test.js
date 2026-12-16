const test = require('node:test');
const assert = require('node:assert/strict');
const trasladosModule = require('../routes/traslados');

test('buildTrasladoObservacion genera el formato estructurado correcto', () => {
    const obs = trasladosModule.buildTrasladoObservacion('Estante A', 'Estante B', 'Reorganización');
    assert.equal(obs, 'TRASLADO|Origen:Estante A|Destino:Estante B|Observación:Reorganización');
});

test('buildTrasladoObservacion funciona sin observación', () => {
    const obs = trasladosModule.buildTrasladoObservacion('Principal', 'Secundario', '');
    assert.equal(obs, 'TRASLADO|Origen:Principal|Destino:Secundario');
    assert.ok(obs.startsWith('TRASLADO'));
});

test('buildTrasladoObservacion usa "Sin especificar" cuando falta origen', () => {
    const obs = trasladosModule.buildTrasladoObservacion(null, 'Destino X', null);
    assert.equal(obs, 'TRASLADO|Origen:Sin especificar|Destino:Destino X');
});

test('parseTrasladoObservacion extrae origen, destino y observación', () => {
    const parsed = trasladosModule.parseTrasladoObservacion(
        'TRASLADO|Origen:Estante A|Destino:Estante B|Observación:Mover urgente'
    );
    assert.equal(parsed.punto_origen, 'Estante A');
    assert.equal(parsed.punto_destino, 'Estante B');
    assert.equal(parsed.observacion, 'Mover urgente');
});

test('parseTrasladoObservacion retorna nulls para observación vacía', () => {
    const parsed = trasladosModule.parseTrasladoObservacion(null);
    assert.equal(parsed.punto_origen, null);
    assert.equal(parsed.punto_destino, null);
    assert.equal(parsed.observacion, null);
});

test('parseTrasladoObservacion funciona sin observación', () => {
    const parsed = trasladosModule.parseTrasladoObservacion(
        'TRASLADO|Origen:Almacén|Destino:Vitrina'
    );
    assert.equal(parsed.punto_origen, 'Almacén');
    assert.equal(parsed.punto_destino, 'Vitrina');
    assert.equal(parsed.observacion, null);
});

test('round-trip: build + parse es consistento', () => {
    const original = trasladosModule.buildTrasladoObservacion('Casa Matriz', 'Sucursal Norte', 'Stock de seguridad');
    const parsed = trasladosModule.parseTrasladoObservacion(original);
    assert.equal(parsed.punto_origen, 'Casa Matriz');
    assert.equal(parsed.punto_destino, 'Sucursal Norte');
    assert.equal(parsed.observacion, 'Stock de seguridad');
});

test('sanitizeTraslado conserva costos para el admin', () => {
    const traslado = {
        id: 1,
        cantidad: 5,
        costo_unidad: 1200,
        valor_traslado: 6000,
        punto_origen: 'Estante A',
        punto_destino: 'Estante B',
    };

    const resultado = trasladosModule.sanitizeTraslado(traslado, { user: { role: 'admin' } });

    assert.equal(resultado.costo_unidad, 1200);
    assert.equal(resultado.valor_traslado, 6000);
});

test('normalizarDestino convierte "c" y variantes de Conga en "Conga"', () => {
    assert.equal(trasladosModule.normalizarDestino('c'), 'Conga');
    assert.equal(trasladosModule.normalizarDestino(' C '), 'Conga');
    assert.equal(trasladosModule.normalizarDestino('Conga'), 'Conga');
    assert.equal(trasladosModule.normalizarDestino('Bodega CONGA'), 'Conga');
    assert.equal(trasladosModule.normalizarDestino('Estante B'), 'Estante B');
    assert.equal(trasladosModule.normalizarDestino('   '), null);
    assert.equal(trasladosModule.normalizarDestino(null), null);
});

test('sumarEfectivoConga suma solo los destinos que corresponden a Conga', () => {
    const resultado = trasladosModule.sumarEfectivoConga([
        { punto_destino: 'Conga', total_traslados: 2, total_unidades: 5, total_valor: 12000 },
        { punto_destino: 'Punto A', total_traslados: 3, total_unidades: 8, total_valor: 30000 },
        { punto_destino: 'Bodega CONGA', total_traslados: 1, total_unidades: 2, total_valor: 4000 },
    ]);
    assert.deepEqual(resultado, { total_traslados: 3, total_unidades: 7, total_valor: 16000 });
});

test('sumarEfectivoConga devuelve ceros cuando no hay destinos Conga', () => {
    const resultado = trasladosModule.sumarEfectivoConga([
        { punto_destino: 'Punto A', total_traslados: 1, total_unidades: 1, total_valor: 1000 },
    ]);
    assert.deepEqual(resultado, { total_traslados: 0, total_unidades: 0, total_valor: 0 });
});

test('sanitizeTraslado oculta costos al vendedor', () => {
    const traslado = {
        id: 1,
        cantidad: 5,
        costo_unidad: 1200,
        valor_traslado: 6000,
        punto_origen: 'Estante A',
        punto_destino: 'Estante B',
    };

    const resultado = trasladosModule.sanitizeTraslado(traslado, { user: { role: 'vendedor' } });

    assert.equal(resultado.costo_unidad, undefined);
    assert.equal(resultado.valor_traslado, undefined);
    assert.equal(resultado.cantidad, 5);
    assert.equal(resultado.punto_origen, 'Estante A');
});
