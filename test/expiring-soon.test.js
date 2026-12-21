const test = require('node:test');
const assert = require('node:assert/strict');
const productosModule = require('../routes/productos');

test('Por Vencer exige fecha dentro de la ventana de alerta y stock disponible mayor a 0', () => {
  const cond = productosModule.EXPIRING_SOON_SQL_CONDITION;
  assert.match(cond, /fecha_vencimiento IS NOT NULL/);
  assert.match(cond, /fecha_vencimiento >= CURRENT_DATE/);
  assert.match(cond, /COALESCE\(dias_alerta_vencimiento, 0\)/);
  assert.match(cond, /stock_total\s*>\s*0/);
});
