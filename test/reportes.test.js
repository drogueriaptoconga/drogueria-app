const test = require('node:test');
const assert = require('node:assert/strict');
const reportesModule = require('../routes/reportes');

test('buildFinancialSummary calcula ingresos, gastos, ganancia y porcentajes correctos para un rango', () => {
  const summary = reportesModule.buildFinancialSummary({
    totalIngresos: 1000,
    ventasEfectivo: 600,
    ventasTransferencia: 400,
    ventasMixto: 100,
    totalGastos: 300,
    totalGanancia: 700,
  });

  assert.equal(summary.totalIngresos, 1000);
  assert.equal(summary.ventasEfectivo, 600);
  assert.equal(summary.ventasTransferencia, 400);
  assert.equal(summary.ventasMixto, 100);
  assert.equal(summary.totalGastos, 300);
  assert.equal(summary.totalGananciaBruta, 700);
  assert.equal(summary.gananciaNeta, 400);
  assert.equal(summary.porcentajeGananciaBruta, 70);
  assert.equal(summary.porcentajeGananciaNeta, 40);
});

test('buildEntrySummary calcula productos y unidades ingresadas en un rango de fechas', () => {
  const summary = reportesModule.buildEntrySummary({
    totalProductos: 6,
    totalUnidades: 90,
    totalInversion: 4500,
  });

  assert.equal(summary.totalProductos, 6);
  assert.equal(summary.totalUnidades, 90);
  assert.equal(summary.totalInversion, 4500);
});

test('calculateMonthlyAverages incluye los días en cero y separa los días con ventas', () => {
  const averages = reportesModule.calculateMonthlyAverages(3000, 10, 3);

  assert.equal(averages.promedioMensual, 300);
  assert.equal(averages.promedioDiaConVenta, 1000);
});

test('calculateMonthlyAverages devuelve cero cuando no hay ventas', () => {
  const averages = reportesModule.calculateMonthlyAverages('', 12, 0);

  assert.equal(averages.promedioMensual, 0);
  assert.equal(averages.promedioDiaConVenta, 0);
});

test('normalizeTime reconoce horas HH:MM y HH:MM:SS para los filtros del reporte', () => {
  assert.equal(reportesModule.normalizeTime('11:00'), '11:00:00');
  assert.equal(reportesModule.normalizeTime(' 11:00:00 '), '11:00:00');
  assert.equal(reportesModule.normalizeTime(''), null);
  assert.equal(reportesModule.normalizeTime('hora invalida'), null);
});

test('buildDateRangeCondition arma filtros simetricos para rango completo o parcial', () => {
  const rango = reportesModule.buildDateRangeCondition('fecha', '2026-12-01', '2026-12-16');
  assert.equal(rango.sql, 'fecha >= $1::date AND fecha <= $2::date');
  assert.deepEqual(rango.params, ['2026-12-01', '2026-12-16']);

  const soloInicio = reportesModule.buildDateRangeCondition('fecha', '2026-12-01', null);
  assert.equal(soloInicio.sql, 'fecha >= $1::date');
  assert.deepEqual(soloInicio.params, ['2026-12-01']);

  const soloFin = reportesModule.buildDateRangeCondition('fecha', null, '2026-12-16');
  assert.equal(soloFin.sql, 'fecha <= $1::date');
  assert.deepEqual(soloFin.params, ['2026-12-16']);

  const sinFiltro = reportesModule.buildDateRangeCondition('fecha', null, null);
  assert.equal(sinFiltro.sql, '');
  assert.deepEqual(sinFiltro.params, []);
});

test('la ganancia de ventas por vendedor usa el costo guardado en la linea de venta', () => {
  assert.match(reportesModule.GANANCIA_LINEA_VENTA_SQL, /COALESCE\(dv\.costo_unitario/);
  assert.match(reportesModule.GANANCIA_LINEA_VENTA_SQL, /venta_exclusiva_sobre/);
  assert.match(reportesModule.GANANCIA_LINEA_VENTA_SQL, /venta_exclusiva_caja/);
  assert.match(reportesModule.GANANCIA_LINEA_VENTA_SQL, /unidades_por_caja/);
});
