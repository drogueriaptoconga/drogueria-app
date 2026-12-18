const test = require('node:test');
const assert = require('node:assert/strict');
const productosModule = require('../routes/productos');

test('producto de base vieja con stock 0, sin minimo, sin entradas, sin ventas y sin creador no aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: null, fecha_vencimiento: null, creado_por: null };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con stock 0, sin minimo, creado en la app pero sin stock asignado ni movimientos NO aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: null, creado_por: 'admin' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con stock 0, sin minimo pero con stock asignado/ultima entrada aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: null, fecha_ultima_entrada: '2026-12-18T10:00:00Z' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto con stock 0, sin minimo pero con ventas aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: null, tiene_ventas: true };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto con stock 0, sin minimo pero con entradas de stock aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: null, tiene_entradas: true };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto con stock 0, minimo configurado y con entrada registrada aparece como faltante', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: 5, fecha_ultima_entrada: '2026-12-09T10:00:00Z' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto con stock negativo y ventas aparece como faltante', () => {
  const producto = { stock_total: -2, stock_minimo_alerta: null, tiene_ventas: true };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto con stock negativo creado en la app pero sin movimientos NO aparece como faltante', () => {
  const producto = { stock_total: -2, stock_minimo_alerta: null, creado_por: 'admin' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con stock mayor a 0 y en el limite del minimo aparece como faltante', () => {
  const producto = { stock_total: 3, stock_minimo_alerta: 3, fecha_ultima_entrada: null };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto con stock por debajo del minimo aparece como faltante', () => {
  const producto = { stock_total: 2, stock_minimo_alerta: 5, fecha_ultima_entrada: null };
  assert.equal(productosModule.shouldShowInLowStockList(producto), true);
});

test('producto por encima del minimo no aparece como faltante', () => {
  const producto = { stock_total: 6, stock_minimo_alerta: 5, fecha_ultima_entrada: '2026-12-09T10:00:00Z' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con stock mayor a 0 y minimo 0 no aparece como faltante', () => {
  const producto = { stock_total: 3, stock_minimo_alerta: 0, fecha_ultima_entrada: '2026-12-09T10:00:00Z' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con stock mayor a 0 y sin minimo no aparece como faltante', () => {
  const producto = { stock_total: 3, stock_minimo_alerta: null, fecha_ultima_entrada: null };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});

test('producto con creado_por y stock 0 pero sin stock asignado ni movimientos no cuenta como gestionado', () => {
  const producto = { stock_total: 0, stock_minimo_alerta: 5, creado_por: 'admin' };
  assert.equal(productosModule.shouldShowInLowStockList(producto), false);
});
