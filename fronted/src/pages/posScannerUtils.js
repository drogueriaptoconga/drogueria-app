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
