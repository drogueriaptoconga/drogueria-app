import {
  elegirProductoEscaneado,
  normalizarTerminoEscaneo,
  obtenerOpcionesVenta,
  obtenerInfoBusquedaProducto,
  calcularConsumoStockCarrito,
} from './posScannerUtils';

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

describe('presentacion y stock en resultados del POS', () => {
  const base = {
    id: 1,
    nombre: 'Producto prueba',
    precio_unidad: 2000,
    precio_por_sobre: 18000,
    unidades_por_sobre: 10,
    precio_por_caja: 150000,
    unidades_por_caja: 20,
    venta_exclusiva_sobre: false,
    venta_exclusiva_caja: false,
    precio_solo_sobre: 0,
    cantidad_solo_sobre: 0,
    precio_solo_caja: 0,
    cantidad_solo_caja: 0,
    stock_total: 5,
  };

  it('ofrece las presentaciones flexibles con su precio real', () => {
    expect(obtenerOpcionesVenta(base).map((o) => [o.tipo, o.precio])).toEqual([
      ['Unidad', 2000],
      ['Sobre', 18000],
      ['Caja', 150000],
    ]);
    const info = obtenerInfoBusquedaProducto(base);
    expect(info.priceText).toBe('Unidad: $2.000 / Sobre: $18.000 / Caja: $150.000');
    expect(info.stock).toBe(5);
    expect(info.badges).toEqual([]);
  });

  it('en productos exclusivos muestra el precio Solo Sobre / Solo Caja y no $0', () => {
    const soloCaja = {
      ...base,
      precio_unidad: 0,
      venta_exclusiva_caja: true,
      precio_solo_caja: 110000,
      cantidad_solo_caja: 10,
      stock_total: 4,
    };
    expect(obtenerOpcionesVenta(soloCaja)).toEqual([{ tipo: 'Solo Caja', precio: 110000 }]);
    const info = obtenerInfoBusquedaProducto(soloCaja);
    expect(info.priceText).toBe('$110.000');
    expect(info.badges).toEqual(['Solo Caja']);
    expect(info.stock).toBe(4);
  });

  it('muestra ambas presentaciones y ambas insignias cuando el exclusivo tiene las dos', () => {
    const ambos = {
      ...base,
      venta_exclusiva_sobre: true,
      venta_exclusiva_caja: true,
      precio_solo_sobre: 15000,
      cantidad_solo_sobre: 1,
      precio_solo_caja: 130000,
      cantidad_solo_caja: 10,
    };
    const info = obtenerInfoBusquedaProducto(ambos);
    expect(info.badges).toEqual(['Solo Sobre', 'Solo Caja']);
    expect(info.priceText).toBe('Solo Sobre: $15.000 / Solo Caja: $130.000');
  });

  it('avisa cuando no hay presentacion configurada en vez de mostrar $0', () => {
    const incompleto = {
      ...base,
      precio_unidad: 0,
      venta_exclusiva_caja: true,
      precio_solo_caja: 110000,
      cantidad_solo_caja: 0,
    };
    expect(obtenerOpcionesVenta(incompleto)).toEqual([]);
    expect(obtenerInfoBusquedaProducto(incompleto).priceText).toBe('Sin presentacion configurada');
  });

  it('suma el consumo de stock por producto y detecta cuando se vende mas de lo disponible', () => {
    const consumo = calcularConsumoStockCarrito([
      { id: 1, tipo_venta: 'Unidad', cantidad_vendida: 2, stock_total: 4 },
      { id: 1, tipo_venta: 'Sobre', cantidad_vendida: 1, unidades_por_sobre: 10, stock_total: 4 },
      { id: 2, tipo_venta: 'Solo Caja', cantidad_vendida: 1, cantidad_solo_caja: 3, stock_total: 2 },
    ]);
    expect(consumo['1']).toMatchObject({ requeridas: 12, stock: 4 });
    expect(consumo['2']).toMatchObject({ requeridas: 3, stock: 2 });
  });
});
