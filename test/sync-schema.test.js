const test = require('node:test');
const assert = require('node:assert/strict');
const { TABLES, buildInsert, normalizeSchema } = require('../scripts/sync-to-supabase');

test('el espejo incluye saldos_medios_pago para conservar los saldos iniciales', () => {
    assert.ok(TABLES.includes('saldos_medios_pago'));
});

test('el espejo incluye ingresos_caja para conservar el historial de dinero que entra', () => {
    assert.ok(TABLES.includes('ingresos_caja'));
});

test('el INSERT del espejo apunta al esquema destino indicado', () => {
    const { sql, params } = buildInsert(
        'productos',
        ['id', 'nombre'],
        [[1, 'Uno'], [2, 'Dos']],
        'puerto_millo'
    );

    assert.match(sql, /^INSERT INTO "puerto_millo"\."productos" \("id", "nombre"\) VALUES /);
    assert.match(sql, /\(\$1, \$2\), \(\$3, \$4\)$/);
    assert.deepEqual(params, [1, 'Uno', 2, 'Dos']);
});

test('normalizeSchema usa public por defecto y rechaza nombres inseguros', () => {
    assert.equal(normalizeSchema('', 'SUPABASE_SCHEMA'), 'public');
    assert.equal(normalizeSchema('  puerto_millo  ', 'SUPABASE_SCHEMA'), 'puerto_millo');
    assert.throws(
        () => normalizeSchema('public; DROP TABLE usuarios', 'SUPABASE_SCHEMA'),
        /SUPABASE_SCHEMA no es un nombre de esquema valido/
    );
});
