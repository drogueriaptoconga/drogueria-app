import { elegirProductoEscaneado, normalizarTerminoEscaneo } from './posScannerUtils';

describe('posScannerUtils', () => {
  it('normaliza espacios y saltos de linea del lector', () => {
    expect(normalizarTerminoEscaneo('  7702006208529\r\n')).toBe('7702006208529');
    expect(normalizarTerminoEscaneo(null)).toBe('');
  });

  it('devuelve el unico candidato', () => {
    const p = { id: 1, codigo_producto: '123', stock_total: 5 };
    expect(elegirProductoEscaneado([p], '123')).toBe(p);
  });

  it('prefiere el unico candidato con stock cuando hay duplicados viejos con sufijo', () => {
    const viejo = { id: 12, codigo_producto: '7702006208529', stock_total: 1 };
    const sufijo = { id: 2000, codigo_producto: '7702006208529a', stock_total: 0 };
    expect(elegirProductoEscaneado([sufijo, viejo], '7702006208529')).toBe(viejo);
    expect(elegirProductoEscaneado([viejo, sufijo], '7702006208529')).toBe(viejo);
  });

  it('prefiere el producto activo con stock aunque el codigo escaneado sea exacto en uno agotado', () => {
    const agotado = { id: 1512, codigo_producto: '7703378006720', stock_total: 0 };
    const activo = { id: 3161, codigo_producto: '7703378006720#3836004LCF', stock_total: 3 };
    expect(elegirProductoEscaneado([agotado, activo], '7703378006720')).toBe(activo);
  });

  it('prefiere la coincidencia exacta cuando varios tienen stock', () => {
    const doce = { id: 2946, codigo_producto: '693363864176', stock_total: 2 };
    const trece = { id: 2949, codigo_producto: '6933638641762', stock_total: 1 };
    expect(elegirProductoEscaneado([trece, doce], '693363864176')).toBe(doce);
  });

  it('prefiere la coincidencia exacta si todos estan agotados', () => {
    const viejo = { id: 1, codigo_producto: '7700000000001', stock_total: 0 };
    const sufijo = { id: 2, codigo_producto: '7700000000001a', stock_total: 0 };
    expect(elegirProductoEscaneado([sufijo, viejo], '7700000000001')).toBe(viejo);
  });

  it('devuelve null cuando hay varios candidatos sin stock con codigos distintos', () => {
    const uno = { id: 1, codigo_producto: '7700000000001', stock_total: 0 };
    const dos = { id: 2, codigo_producto: '7700000000002', stock_total: 0 };
    const tres = { id: 3, codigo_producto: '7700000000001a', stock_total: 0 };
    expect(elegirProductoEscaneado([uno, dos, tres], '7700000000001')).toBe(uno);
    expect(elegirProductoEscaneado([uno, dos], '770000')).toBeNull();
  });

  it('devuelve null si no hay candidatos', () => {
    expect(elegirProductoEscaneado([], '123')).toBeNull();
    expect(elegirProductoEscaneado(null, '123')).toBeNull();
  });
});
