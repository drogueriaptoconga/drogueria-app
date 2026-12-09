const test = require('node:test');
const assert = require('node:assert/strict');
const productosModule = require('../routes/productos');

test('producto con stock 0 y sin minimo configurado no aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: null, fecha_vencimiento: null };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con stock 0 y minimo configurado aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: 5, fecha_vencimiento: null };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto en el limite del minimo aparece como faltante', () => {
  const producto = { stock_total: 3, stock_minimo_alerta: 3 };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto por debajo del minimo aparece como faltante', () => {
  const producto = { stock_total: 2, stock_minimo_alerta: 5 };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto por encima del minimo no aparece como faltante', () => {
  const producto = { stock_total: 6, stock_minimo_alerta: 5, fecha_vencimiento: '2026-09-10' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con minimo 0 no aparece como faltante aunque stock sea 0', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: 0 };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});
