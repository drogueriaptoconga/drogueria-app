const test = require('node:test');
const assert = require('node:assert/strict');

const { stripBom } = require('../scripts/migrate');

test('stripBom elimina el BOM inicial del SQL', () => {
    assert.equal(stripBom('\uFEFF-- migracion\nSELECT 1;'), '-- migracion\nSELECT 1;');
});

test('stripBom deja intacto el SQL sin BOM', () => {
    assert.equal(stripBom('-- migracion\nSELECT 1;'), '-- migracion\nSELECT 1;');
});
