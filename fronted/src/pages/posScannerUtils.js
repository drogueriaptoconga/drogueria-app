// Utilidades puras para la lectura de codigos con la pistola en Punto de Venta.

export function normalizarTerminoEscaneo(valor) {
  return String(valor ?? '').replace(/[\r\n\t]/g, '').trim();
}

function normalizarCodigo(valor) {
  return normalizarTerminoEscaneo(valor).toLowerCase();
}

/**
 * Elige el producto que corresponde a un codigo escaneado cuando la busqueda
 * devuelve varios candidatos.
 *
 * Prioridad:
 * 1. Si solo hay un candidato, ese es.
 * 2. Si hay un unico candidato con stock disponible (> 0), se prefiere ese
 *    (cubre productos activos cuyo codigo tiene un sufijo o un duplicado viejo en 0).
 * 3. Si hay una unica coincidencia exacta de codigo, se elige esa.
 * 4. Si sigue habiendo duda, devuelve null para que el usuario escoja de la lista.
 */
export function elegirProductoEscaneado(candidatos, termino) {
  const lista = Array.isArray(candidatos) ? candidatos.filter(Boolean) : [];
  if (lista.length === 0) return null;
  if (lista.length === 1) return lista[0];

  const conStock = lista.filter((p) => Number(p.stock_total) > 0);
  if (conStock.length === 1) return conStock[0];

  const buscado = normalizarCodigo(termino);
  if (!buscado) return null;

  const exactos = lista.filter((p) => normalizarCodigo(p.codigo_producto) === buscado);
  if (exactos.length === 1) return exactos[0];

  return null;
}

/**
 * Presentaciones que se pueden vender de un producto, con su precio real.
 * Las exclusivas solo ofrecen Solo Sobre / Solo Caja; las flexibles usan
 * Unidad / Sobre / Caja (y Solo Sobre / Solo Caja si estan configuradas).
 */
export function obtenerOpcionesVenta(product) {
  const p = product || {};
  const options = [];
  const agregar = (tipo, precio) => options.push({ tipo, precio: Number(precio) || 0 });
  const positivo = (valor) => Number(valor) > 0;

  if (p.venta_exclusiva_sobre || p.venta_exclusiva_caja) {
    if (p.venta_exclusiva_sobre && positivo(p.precio_solo_sobre) && positivo(p.cantidad_solo_sobre)) {
      agregar('Solo Sobre', p.precio_solo_sobre);
    }
    if (p.venta_exclusiva_caja && positivo(p.precio_solo_caja) && positivo(p.cantidad_solo_caja)) {
      agregar('Solo Caja', p.precio_solo_caja);
    }
    return options;
  }

  if (positivo(p.precio_unidad)) agregar('Unidad', p.precio_unidad);
  if (positivo(p.precio_por_sobre) && positivo(p.unidades_por_sobre)) agregar('Sobre', p.precio_por_sobre);
  if (positivo(p.precio_por_caja) && positivo(p.unidades_por_caja)) agregar('Caja', p.precio_por_caja);
  if (positivo(p.precio_solo_sobre) && positivo(p.cantidad_solo_sobre)) agregar('Solo Sobre', p.precio_solo_sobre);
  if (positivo(p.precio_solo_caja) && positivo(p.cantidad_solo_caja)) agregar('Solo Caja', p.precio_solo_caja);
  return options;
}

function formatearDinero(valor) {
  const numero = Number(valor) || 0;
  return `$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(numero)}`;
}

/**
 * Texto e insignias para mostrar un producto en los resultados del POS.
 * Evita mostrar "$0" en exclusivos y ensena el stock disponible.
 */
export function obtenerInfoBusquedaProducto(product) {
  const p = product || {};
  const opciones = obtenerOpcionesVenta(p);
  const badges = [];
  if (p.venta_exclusiva_sobre) badges.push('Solo Sobre');
  if (p.venta_exclusiva_caja) badges.push('Solo Caja');

  let priceText = 'Sin presentacion configurada';
  if (opciones.length === 1) {
    priceText = formatearDinero(opciones[0].precio);
  } else if (opciones.length > 1) {
    priceText = opciones.map((op) => `${op.tipo}: ${formatearDinero(op.precio)}`).join(' / ');
  }

  return {
    priceText,
    badges,
    stock: Math.max(0, Number(p.stock_total) || 0),
  };
}

/**
 * Unidades (sobres/unidades) de stock que consume una linea del carrito.
 */
export function calcularUnidadesStock(item) {
  const cantidad = Number(item?.cantidad_vendida) || 0;
  switch (item?.tipo_venta) {
    case 'Unidad':
    case 'Solo Sobre':
      return cantidad;
    case 'Sobre':
      return cantidad * (Number(item.unidades_por_sobre) || 0);
    case 'Caja':
      return cantidad * (Number(item.unidades_por_caja) || 0);
    case 'Solo Caja':
      return cantidad * (Number(item.cantidad_solo_caja) || 0);
    default:
      return cantidad;
  }
}

/**
 * Suma el consumo de stock por producto en todo el carrito para avisar
 * cuando se intenta vender mas de lo disponible.
 */
export function calcularConsumoStockCarrito(cart) {
  const consumo = {};
  (Array.isArray(cart) ? cart : []).forEach((item) => {
    if (!item || item.id === undefined || item.id === null) return;
    const key = String(item.id);
    if (!consumo[key]) {
      consumo[key] = {
        productoId: item.id,
        requeridas: 0,
        stock: Math.max(0, Number(item.stock_total) || 0),
      };
    }
    consumo[key].requeridas += calcularUnidadesStock(item);
  });
  return consumo;
}
