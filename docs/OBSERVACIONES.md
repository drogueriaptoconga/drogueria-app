# Observaciones y hallazgos de pruebas — Droguería App

Bitácora de lo que vamos observando al probar la app. **No borrar entradas anteriores**; agregar las nuevas con fecha.

## Cómo usar este archivo

- Cada observación lleva: fecha, área, qué se probó, hallazgo, evidencia y estado.
- Estados sugeridos: `[ ] pendiente`, `[~] en revisión`, `[x] corregido / verificado`.
- No escribir contraseñas, tokens, cadenas de conexión ni datos sensibles.
- Las pruebas con datos reales de Millo se hacen en este PC con el respaldo restaurado en la base local `drogueria_millo` (sin tocar `drogueria_app` ni datos reales).
- Los scripts de prueba temporales se crean fuera del repo y se borran al terminar.

---

## 2026-12-16 — Pruebas completas con base real de Millo (solo lectura)

**Contexto:** base local `drogueria_millo` restaurada del respaldo `drogueria_backup_2026-12-16T18-02-45-799Z.dump`.
Datos: 2.959 productos, 203 ventas (8 anuladas / 195 activas), 268 detalles de venta, 47 entradas de stock (39 normales + 8 traslados), 0 gastos, 3 usuarios.
Pruebas ejecutadas solo de lectura (GET/SELECT) contra la API local y SQL directo. No se modificaron archivos ni datos.

### Hallazgos pendientes

1. `[ ]` **Filtro por hora ignorado en Reportes → Ventas por Vendedor**
   - Área: `routes/reportes.js` (`GET /api/reportes/ventas_por_vendedor`), función `normalizeTime`.
   - Evidencia: ventas del 2026-12-16 entre 11:00 y 11:59 → la API devolvió **9 ventas / $42.200** (todo el día) cuando el SQL da **2 ventas / $9.200**.
   - El mismo filtro en `GET /api/historial/ventas_detallado` sí funciona (2 ventas / $9.200).
   - Causa probable: el regex de `normalizeTime` está escrito `/^\\d{2}:\\d{2}$/` (doble barra) y no reconoce `HH:MM`, por lo que el filtro de hora se ignora.
   - Corrección sugerida: usar `/^\d{2}:\d{2}$/` igual que en `routes/historial.js`.

2. `[ ]` **Ganancia distinta entre Ventas por Vendedor y Resumen / Historial**
   - Área: `routes/reportes.js` (`GET /api/reportes/ventas_por_vendedor`).
   - Evidencia (rango 2026-12-09 a 2026-12-16, ventas activas):
     - Resumen financiero / Historial de Ventas / sumatoria de ganancia diaria: **$498.506,75**.
     - Ventas por Vendedor: **$490.797** (diferencia **-$7.709,75**).
   - Causa: `ventas_por_vendedor` recalcula el costo con el costo **actual** del producto e ignora `detalle_venta.costo_unitario`, mientras Resumen e Historial usan el costo guardado en la venta.
   - Ejemplo principal: venta #100 (2026-12-13, Solo Caja, producto 2411 "nosotras buenas noches x 24 + PROMO DE PROTECTORES LARGOS"): costo guardado $17.905 vs costo actual de la caja $35.810; ganancia en Resumen/Historial $7.095, en Ventas por Vendedor $0. Solo esa venta explica $7.095 de la diferencia; el resto son 8 líneas por Unidad con costo modificado después y algunas de Solo Sobre.
   - Corrección sugerida: que `ventas_por_vendedor` use `COALESCE(dv.costo_unitario, <costo calculado>)` con la misma lógica de Resumen/Historial.

3. `[ ]` **Producto de Venta Exclusiva por Caja sin cantidad de sobres por caja**
   - Producto: id **2028**, código **7703153028695**, "albisec one tabletas recubiertas x 6 (itraconazol 133,33 mg + secnidazol 666,667 mg)".
   - Datos: `venta_exclusiva_caja = true`, `precio_solo_caja = 110.000`, `cantidad_solo_caja = 0`.
   - Impacto: en Punto de Venta no se ofrece la opción "Solo Caja" porque exige `cantidad_solo_caja > 0`; el producto no se puede vender.
   - Acción: corregir en Productos el campo "¿Cuántos sobres trae la caja?" del producto 2028 (o ajustar la regla de opciones si se decide otro comportamiento). Solo 1 de los 58 productos exclusivos por caja está en este estado.

4. `[ ]` **Reportes: la etiqueta "Periodo" muestra un día antes (solo visual)**
   - Área: `fronted/src/pages/Reportes.js`, `formatDate` aplicado a `filters.startDate` / `filters.endDate`.
   - Evidencia: inputs en `2026-12-01` y `2026-12-16`, pero la pantalla muestra **"Periodo: 30/11/2026 - 15/12/2026"**.
   - Los cálculos sí usan el rango correcto (Ingresos $1.427.400).
   - Causa: `new Date("YYYY-MM-DD")` se interpreta como medianoche UTC y al mostrarlo en America/Bogota (UTC-5) resta un día.
   - Corrección sugerida: formatear la fecha como local (parsear `YYYY-MM-DD` con componentes) o usar `T00:00:00` local.

### Observaciones menores

- `[ ]` **Ganancia potencial** (`GET /api/reportes/ganancia_potencial`): devuelve $13.591.088, pero hay 24 productos con stock y `precio_unidad < costo_unidad` (probablemente productos exclusivos que no usan `precio_unidad`). El endpoint no se muestra en la interfaz actual.
- `[ ]` **Redondeo diario:** la suma de `ganancia_diaria` por día da $498.508 frente a $498.506,75 del total exacto; es solo redondeo diario (diferencia $1,25), no un error de datos.
- `[ ]` **Traslados en endpoints secundarios:** `GET /api/reportes/traslados-detalle` y `GET /api/historial/traslados_detallado` muestran el destino viejo **"c"** en 6 registros, mientras `/api/traslados` y `/api/traslados/estadisticas` ya lo normalizan a **"Conga"**. Esas dos rutas no las usa la interfaz actual.
- `[ ]` **Venta histórica Solo Caja con costo de la regla anterior:** la venta #100 (producto 2411) tiene `costo_unitario = 17.905` (costo unitario sin multiplicar por sobres/caja). Los reportes que usan el costo guardado muestran ganancia de $7.095; el costo real de la caja según el dato actual del producto sería $35.810 (ganancia negativa). No se modificó el dato histórico.

### Verificado OK en esta prueba

- Integridad: sin códigos de producto duplicados, sin nombres/códigos vacíos, sin stock negativo; todas las ventas tienen detalle; `monto_total` = suma del detalle; pagos efectivo + transferencia = `monto_total`; tipos de venta válidos; todos los detalles tienen `costo_unitario`.
- Productos/faltantes: `GET /productos` = 2.959; `Stock Bajo` = **611** (coincide con la regla SQL); alertas de stock bajo = 611; estadísticas (75 vencidos, 87 por vencer, 133 exclusivos sobre, 58 exclusivos caja); filtros de vencidos/por vencer y alertas de vencimiento coinciden.
- Ventas: total activo **$1.427.400**; efectivo **$280.200**; transferencia **$1.147.200**; mixto $0; ganancia bruta **$498.506,75**; capital invertido **$25.014.121,82**.
- Reportes: los 8 días con ventas coinciden en `ventas_diarias` y `ganancia_diaria`; filtros por método de pago funcionan; promedios mensuales y ventas de la semana coinciden con SQL; `/reportes/resumen` coincide con SQL; `/reportes/capital_invertido` y `/reportes/ganancia_potencial` coinciden con su fórmula SQL.
- Historial de ventas: 195 ventas activas, total $1.427.400, ganancia $498.506,75; sumas por venta coinciden; filtro por hora funciona.
- Ventas por vendedor: admin 150 ventas / $1.133.000 / ganancia $377.302; aura 45 ventas / $294.400 / ganancia $113.495; montos y cantidades correctos (la ganancia tiene la inconsistencia del punto 2).
- Entradas: 39 entradas normales, 530 unidades, $1.075.761,59, 36 productos diferentes; reporte de entradas y detalle coinciden; búsqueda de productos funciona.
- Traslados: 8 activos, 8 unidades, $81.371,34; destinos "c" y "Conga" agrupados como **Conga**; tarjeta "Efectivo a Conga" $81.371,34; totales, reportes y filtros de fechas coinciden.
- Gastos: 0; usuarios: 3 (sin exponer `contrasena_hash`); login, `/auth/me`, `/version` y `/backup/diagnostico` (pg_dump encontrado) OK.
- Pantallas cargadas correctamente con datos reales: Dashboard, Productos, Punto de Venta, Historial de Ventas, Ventas por Vendedor, Entradas de Stock, Traslados, Gastos, Reportes y Usuarios. Dashboard mostró ventas del día $42.200 ($2.700 efectivo + $39.500 transferencia).

---

## Pendientes operativos (contexto)

- `[ ]` **Validar en Millo la regla general de faltantes** (commit `25cff7c`): Stock Bajo debe mostrar todos los productos gestionados (creados en la app, con stock, entradas o ventas) agotados o en/bajo el mínimo.
- `[ ]` **Primera sincronización de Millo a Supabase `puerto_millo`**: debe ejecutarse desde el PC de Millo (en este PC de pruebas la tarea y el sync quedaron deshabilitados). Aplicar migraciones ya quedó corregido en los `.bat`; la columna `costo_unitario` ya existe en Supabase.
- `[~]` **Respaldo en Millo:** el respaldo del cliente funcionó (se recibió el dump). Verificar que la tarea/programación y el respaldo local queden funcionando allá.

---

## Mejoras propuestas para el cliente (para evaluar, NO implementadas aún)

Ideas para proponerle al cliente y que decida cuáles quiere. No implementar sin aprobación.

### Rápidas / bajo esfuerzo, alto impacto

- `[ ]` **Faltantes más útil:** separar en pestañas o filtros **“Agotados”** y **“Bajo mínimo”**, buscador dentro de faltantes, ordenar por diferencia y **exportar/imprimir/Enviar por WhatsApp** la lista de pedido.
- `[ ]` **Reponer desde faltantes:** botón en cada fila para **registrar entrada** o **editar stock mínimo** sin salir de la lista; precargar el producto.
- `[ ]` **Punto de Venta – precio de exclusivos:** en los resultados de búsqueda hoy muestra `$0` para productos exclusivos porque usa `precio_unidad`; mostrar el precio real (Solo Sobre / Solo Caja) y el stock disponible. También advertir visualmente cuando se está vendiendo más que el stock.
- `[ ]` **Reportes – atajos y exportación:** botones **Hoy / Ayer / Esta semana / Este mes**, exportar reportes y listados a **Excel/PDF** (resumen, entradas, faltantes, ventas por vendedor).
- `[ ]` **Ventas por Vendedor:** además de corregir filtro de hora y ganancia (hallazgos), permitir exportar el detalle por vendedor y ver gráfico comparativo.
- `[ ]` **Aviso de productos incompletos:** alerta en Productos para exclusivos sin “sobres por caja” o sin precio (como el id 2028) y acceso directo para corregirlos.
- `[ ]` **Traslados – filtro por destino/estado:** agregar filtro por punto de destino y estado (activo/anulado) en el historial, y exportar. Ya quedó “Efectivo a Conga” y destino Conga por defecto.
- `[ ]` **Estado del respaldo en la app:** mostrar en la barra o en un panel **“Última sincronización Supabase: fecha/hora – OK/ERROR”** leyendo `sync_control`, con aviso visible si falla.

### Medianas (más valor operativo)

- `[ ]` **Traslados con varios productos en un solo envío:** hoy se registra un producto por traslado; permitir agregar varias líneas al mismo traslado (confirmar si el negocio lo necesita).
- `[ ]` **Entradas de stock más rápidas:** autocompletar proveedor, mostrar historial de costos del producto y permitir carga desde factura/Excel o varios productos en una misma entrada.
- `[ ]` **Productos – importar/exportar y edición masiva:** cargar/descargar catálogo en Excel/CSV, cambiar precios por porcentaje o en masa, duplicar producto y generar etiquetas con código de barras.
- `[ ]` **Categorías / laboratorio:** agregar categoría o laboratorio al producto para filtrar productos, faltantes y reportes por grupo.
- `[ ]` **Reportes por producto:** productos más vendidos, ventas por día/semana/mes, comparativo contra el mes anterior y reporte de faltantes/agotados.
- `[ ]` **Control de pedidos a proveedores:** marcar faltantes como “pendiente / pedido / recibido” y llevar historial de pedidos (sin tocar aún la parte de pagos).
- `[ ]` **Cierre de caja / arqueo por turno:** resumen de ventas por método de pago, gastos y efectivo esperado al cierre del día o por vendedor.

### Mayores (evaluar costo/beneficio antes de proponer)

- `[ ]` **Control de pagos/cobros de traslados:** estado pendiente/recibido por punto de destino y comprobante imprimible (antes se decidió no incluir control de pagos; se puede retomar si el cliente lo pide).
- `[ ]` **Respaldos locales automáticos con retención:** guardar `.dump` diario en carpeta local/OneDrive/USB, además del espejo en Supabase, y mostrar el estado.
- `[ ]` **Diseño adaptable a celular/tablet** para usar el punto de venta o consultar productos desde el mostrador.
- `[ ]` **Permisos más finos:** que cada vendedor vea solo sus ventas y pueda tener su propio cierre de caja.
- `[ ]` **Facturación electrónica / impresión térmica** de facturas o comprobantes, si el negocio lo requiere.

### Nota para la reunión con el cliente

- Separar siempre **“errores a corregir”** (sección de hallazgos) de **“mejoras nuevas”** (esta sección).
- Priorizar por **impacto en el día a día**: faltantes, punto de venta, reportes y respaldo.
- Confirmar primero las mejoras rápidas y luego evaluar las medianas/mayores por tiempo y costo.
