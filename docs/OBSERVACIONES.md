# Observaciones y hallazgos de pruebas — Droguería App

Bitácora de lo que vamos observando al probar la app. **No borrar entradas anteriores**; agregar las nuevas con fecha.

## Cómo usar este archivo

- Cada observación lleva: fecha, área, qué se probó, hallazgo, evidencia y estado.
- Estados sugeridos: `[ ] pendiente`, `[~] en revisión`, `[x] corregido / verificado`.
- No escribir contraseñas, tokens, cadenas de conexión ni datos sensibles.
- Las pruebas con datos reales de Millo se hacen en este PC con el respaldo restaurado en la base local `drogueria_millo` (sin tocar `drogueria_app` ni datos reales).
- Los scripts de prueba temporales se crean fuera del repo y se borran al terminar.

---

## Resumen ejecutivo (actualizado 2026-12-16)

**Estado general de la aplicación:** operativa y consistente en los flujos principales (ventas, stock, entradas, traslados, faltantes y reportes). La base de datos real de Millo (`drogueria_millo`, 2.959 productos, 203 ventas, 268 detalles, 47 entradas, 3 usuarios) cuadra con las consultas SQL directas en la mayoría de los módulos.

**Lo que requiere atención primero (correcciones, no mejoras):**
1. `OBS-01` Filtro de hora ignorado en Ventas por Vendedor (Alta).
2. `OBS-02` Ganancia inconsistente en Ventas por Vendedor vs Resumen/Historial (Alta).
3. `OBS-03` Datos heredados de productos exclusivos / 6 productos sin modo de venta (Alta, datos).
4. `OBS-04` Búsqueda del POS muestra `$0` y no muestra insignias de exclusivos (Media/Alta UX).
5. `OBS-05` Etiqueta “Periodo” en Reportes muestra un día antes (Baja/Media visual).

**Lo que más valor le puede dar al negocio (mejoras):** convertir Faltantes en pedido de compra exportable, resumen diario automático al dueño, estado del respaldo/Supabase visible, mejorar el Punto de Venta (stock/precio/atajos), unificar marca y UX, y reportes de rotación/capital quieto. Ver roadmap por fases al final del documento.

**Decisión actual:** no implementar nada todavía; esperar priorización del cliente. Este documento es la fuente de verdad de hallazgos, propuestas y backlog.

### Índice del documento

1. Cómo usar este archivo.
2. Resumen ejecutivo e índice (esta sección).
3. 2026-12-16 — Pruebas completas con base real de Millo (solo lectura): hallazgos, observaciones menores, verificado OK y pendientes operativos.
4. Mejoras propuestas para el cliente (rápidas / medianas / mayores).
5. 2026-12-16 — Auditoría ampliada: doctor técnico + UX/diseño + marketing.
6. 2026-12-16 — Cierre profesional: registro consolidado de hallazgos, línea base de rendimiento, riesgos y continuidad, roadmap por fases, backlog de mejoras futuras, criterios de aceptación y changelog.

---

## 2026-12-16 — Pruebas completas con base real de Millo (solo lectura)

**Contexto:** base local `drogueria_millo` restaurada del respaldo `drogueria_backup_2026-12-16T18-02-45-799Z.dump`.
Datos: 2.959 productos, 203 ventas (8 anuladas / 195 activas), 268 detalles de venta, 47 entradas de stock (39 normales + 8 traslados), 0 gastos, 3 usuarios.
Pruebas ejecutadas solo de lectura (GET/SELECT) contra la API local y SQL directo. No se modificaron archivos ni datos.

### Hallazgos pendientes

1. `[x]` **Filtro por hora ignorado en Reportes → Ventas por Vendedor** (corregido 2026-12-24, OBS-01)
   - Área: `routes/reportes.js` (`GET /api/reportes/ventas_por_vendedor`), función `normalizeTime`.
   - Evidencia: ventas del 2026-12-16 entre 11:00 y 11:59 → la API devolvió **9 ventas / $42.200** (todo el día) cuando el SQL da **2 ventas / $9.200**.
   - El mismo filtro en `GET /api/historial/ventas_detallado` sí funciona (2 ventas / $9.200).
   - Causa probable: el regex de `normalizeTime` está escrito `/^\\d{2}:\\d{2}$/` (doble barra) y no reconoce `HH:MM`, por lo que el filtro de hora se ignora.
   - Corrección sugerida: usar `/^\d{2}:\d{2}$/` igual que en `routes/historial.js`.

2. `[x]` **Ganancia distinta entre Ventas por Vendedor y Resumen / Historial** (corregido 2026-12-24, OBS-02)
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

4. `[x]` **Reportes: la etiqueta "Periodo" muestra un día antes (solo visual)** (corregido 2026-12-24, OBS-05)
   - Área: `fronted/src/pages/Reportes.js`, `formatDate` aplicado a `filters.startDate` / `filters.endDate`.
   - Evidencia: inputs en `2026-12-01` y `2026-12-16`, pero la pantalla muestra **"Periodo: 30/11/2026 - 15/12/2026"**.
   - Los cálculos sí usan el rango correcto (Ingresos $1.427.400).
   - Causa: `new Date("YYYY-MM-DD")` se interpreta como medianoche UTC y al mostrarlo en America/Bogota (UTC-5) resta un día.
   - Corrección sugerida: formatear la fecha como local (parsear `YYYY-MM-DD` con componentes) o usar `T00:00:00` local.

### Observaciones menores

- `[ ]` **Ganancia potencial** (`GET /api/reportes/ganancia_potencial`): devuelve $13.591.088, pero hay 24 productos con stock y `precio_unidad < costo_unidad` (probablemente productos exclusivos que no usan `precio_unidad`). El endpoint no se muestra en la interfaz actual.
- `[ ]` **Redondeo diario:** la suma de `ganancia_diaria` por día da $498.508 frente a $498.506,75 del total exacto; es solo redondeo diario (diferencia $1,25), no un error de datos.
- `[x]` **Traslados en endpoints secundarios:** `GET /api/reportes/traslados-detalle` y `GET /api/historial/traslados_detallado` muestran el destino viejo **"c"** en 6 registros, mientras `/api/traslados` y `/api/traslados/estadisticas` ya lo normalizan a **"Conga"**. Esas dos rutas no las usa la interfaz actual. (Corregido 2026-12-24 con `normalizarDestino` en ambos endpoints; OBS-09.)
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

- `[x]` **Validar en Millo la regla general de faltantes** (commit `25cff7c`): Stock Bajo debe mostrar todos los productos gestionados (creados en la app, con stock, entradas o ventas) agotados o en/bajo el mínimo. **Validado con Arnold el 2026-12-18 11:23 a.m.:** probó y confirmó "Hice una prueba y está bien". El caso reportado (Diosmina `7705959501396`, stock 21 / mínimo 10) era comportamiento esperado: al vender 1 unidad o 1 sobre queda en 20 u 11, por encima del mínimo; no debía aparecer en Faltantes.
- `[x]` **Primera sincronización de Millo a Supabase `puerto_millo`**: ejecutada desde el PC de Millo (sync ids 16 y 17 en estado OK; 3.036 productos, 285 ventas, 380 detalles, 52 entradas y 3 usuarios al 2026-12-18T02:00:02Z). Aplicar migraciones ya quedó corregido en los `.bat`; la columna `costo_unitario` ya existe en Supabase. En este PC de pruebas la tarea y el sync siguen deshabilitados.
- `[~]` **Respaldo en Millo:** el respaldo del cliente funcionó (se recibió el dump). Verificar que la tarea/programación y el respaldo local queden funcionando allá.
- **Histórico de atención y feedback del cliente:** ver `docs/FEEDBACK_CLIENTE.md`. Primera atención registrada: 2026-12-18, Arnold Nuevo Electro (Droguería Puerto Millo), calificación **5/5** y lecciones aprendidas (comunicación más breve y sencilla, aclarar “Faltantes” vs “Stock Bajo”, Supabase es espejo nocturno).
- `[~]` **Escaneo con pistola en Punto de Venta (2026-12-20):** Arnold reportó que a veces debe pistolear varias veces para vender. Validado en local con datos reales: 11 códigos EAN de Millo devuelven 2 productos por coincidencia parcial (duplicados viejos con sufijo `a`, Samy `#...`, etc.) y el POS respondía “búsqueda ambigua”; además las respuestas viejas de búsquedas por tecla dejaban hasta 2.098 resultados en el desplegable tras agregar. Corregido con `posScannerUtils.js` + `PuntoDeVenta.js` (retardo 180 ms, descarte de respuestas viejas, prioridad por stock/exacto, Enter lee el valor actual, limpieza del buscador). 14 pruebas nuevas/actualizadas y build OK; probado en navegador local. **Pendiente validar en Millo** tras actualizar/reiniciar y Ctrl+F5.
- `[x]` **Ajuste de faltantes del 2026-12-18 (tarde, commit `11fa098`):** excluir productos creados con stock 0 sin stock asignado ni movimientos; para stock <= 0 exigir `fecha_ultima_entrada`, ventas o entradas; registrar `fecha_ultima_entrada` cuando se asigna stock 0. En Supabase `puerto_millo` (sync 17) la lista pasa de 599 a **111** faltantes. **Validado por Arnold el 2026-12-18 a las 8:03 p.m.:** “He echo pruebas a la parte faltantes y hasta ahora todo va bien”.
- `[~]` **Regla de “Por Vencer” (2026-12-21, definida e implementada):** Arnold confirmó: “Los que están en cero o sin stock no los debe mostrar” y que se mantiene “según la fecha asignada” (días de alerta por producto). `GET /api/productos?warning=true` y el contador `por_vencer` ahora exigen `stock_total > 0` además de la ventana de fecha. `node --test` 52/52 OK; en copia local pasa de 86 a 21; en Supabase sync 19 quedarían 50 de 95. **Pendiente validar en Millo** tras actualizar/reiniciar y Ctrl+F5. Detalle en `docs/REGLA_POR_VENCER.md`. Ticket de Traslados (pistolear hasta 3 veces) sigue pendiente sin cambios.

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

---

## 2026-12-16 — Auditoría ampliada: doctor técnico + UX/diseño + marketing (solo análisis, sin cambios)

Revisión adicional de código, datos reales (`drogueria_millo`) y pantallas de la app. **No se implementó nada**; todo queda como observaciones y propuestas para priorizar.

### A. Doctor técnico — hallazgos adicionales

- `[x]` **Punto de Venta: insignias de “Solo Sobre / Solo Caja” nunca aparecen en la búsqueda** (corregido 2026-12-24; OBS-04)
  - `fronted/src/pages/PuntoDeVenta.js` evalúa `product.solo_sobre` y `product.solo_caja`, pero la API devuelve `venta_exclusiva_sobre` y `venta_exclusiva_caja`. Esos campos no existen en la respuesta, así que las etiquetas no se muestran.
  - Además, el resultado de búsqueda muestra siempre `product.precio_unidad`: en productos exclusivos suele ser `0`/nulo. En la base real hay **169 productos exclusivos** (133 Solo Sobre + 58 Solo Caja − 22 con ambos) y **19 productos con stock y `precio_unidad = 0`**; al buscarlos en el POS aparecen como “$0”.
  - Mejora: usar los campos correctos y mostrar el precio que aplica según el modo (Solo Sobre / Solo Caja) y el stock disponible.

- `[ ]` **Datos heredados de productos exclusivos**
  - `venta_exclusiva_caja`: 58 productos; **1** sin `cantidad_solo_caja` (id 2028, ya reportado), **8** con `cantidad_solo_caja = stock_total` (posible valor viejo copiado del stock), 57 con cantidad > 0.
  - `venta_exclusiva_sobre`: 133 productos; **108** tienen `cantidad_solo_sobre > 1` (dato viejo; el sistema ya usa 1 sobre = 1 unidad, no afecta cálculos), **6** con `cantidad_solo_sobre = stock_total`.
  - **6 productos no tienen ningún modo de venta configurado** (ni flexible ni exclusivo): id 767, 780, 781, 798, 801, 806. No se pueden vender en el POS; revisar si es intencional o falta configurarlos.
  - **22 productos tienen ambos modos exclusivos** (Solo Sobre y Solo Caja) activos; válido según el diseño, pero conviene revisar que ambos precios y la cantidad de sobres por caja estén correctos.
  - Recomendación: agregar una vista/aviso “Productos con configuración incompleta” en Productos y corregir estos datos con el cliente.

- `[ ]` **Riesgo de zona horaria en reportes si la BD no está en America/Bogota**
  - Las columnas `fecha_venta` y `fecha_entrada` son `timestamp without time zone`; las consultas usan `(fecha AT TIME ZONE 'America/Bogota')::date`. Con la sesión de PostgreSQL en `America/Bogota` funciona bien (como en `drogueria_millo`), pero si la sesión está en UTC (p. ej. Supabase) las ventas de la noche podrían caer en el día siguiente.
  - Verificar `SHOW timezone;` en el PostgreSQL de Millo y en cualquier entorno remoto antes de confiar en reportes por día. Alternativa robusta: usar columnas `timestamptz` o fijar la zona en la conexión.

- `[x]` **`GET /api/productos/alertas/vencimientos` usa una ventana fija de 7 días** (corregido 2026-12-24; OBS-07)
  - Ignora `dias_alerta_vencimiento` por producto (mientras el filtro “Por Vencer” y las estadísticas sí lo usan). Además limita a 10 resultados. Conviene alinearlo con la regla por producto para que las alertas sean coherentes.

- `[x]` **`GET /api/reportes/resumen` con una sola fecha** (corregido 2026-12-24; OBS-08)
  - Si se envía solo `startDate` o solo `endDate`, las ventas sí se filtran, pero gastos, inversión en entradas y traslados solo aplican filtro cuando vienen ambas fechas. Puede dar totales inconsistentes en usos externos. Validar en backend que ambas fechas sean obligatorias o aplicar el filtro parcial correctamente.

- `[x]` **Endpoints secundarios de traslados sin normalizar destino** (corregido 2026-12-24; OBS-09)
  - `/api/reportes/traslados-detalle` y `/api/historial/traslados_detallado` devuelven “c” en los 6 traslados viejos, mientras `/api/traslados` y `/api/traslados/estadisticas` ya muestran “Conga”. Hoy esas rutas no se usan en la interfaz; unificar cuando se usen.

- `[ ]` **Rendimiento de listas grandes**
  - `GET /api/productos` devuelve los 2.959 productos completos y el frontend renderiza toda la tabla de una sola vez (también 611 filas en Faltantes). En PC puede ir bien, pero conviene paginación/virtualización o carga por scroll; búsqueda con `ILIKE %texto%` sin índice.
  - La búsqueda de productos muestra un overlay global “Procesando…” en cada tecleo (debounce 300 ms); puede sentirse pesado. Mejor spinner local o skeleton.

- `[~]` **Deuda técnica conocida (revisada 2026-12-24; OBS-11):** corregidos `db.pool.connect()` fuera de `try`, `PUT /api/productos/:id` con verificación de `rowCount` y `App.test.js`. Sigue pendiente decidir el manejo de sesiones en memoria y agregar pruebas E2E.
  - `db.pool.connect()` fuera de `try` en ventas/entradas/traslados: si falla la conexión puede quedar una promesa rechazada sin capturar.
  - `PUT /api/productos/:id` no verifica `rowCount`: responde éxito aunque el id no exista.
  - Sesiones en memoria: al reiniciar el backend se cierran todas las sesiones (obliga a iniciar sesión de nuevo).
  - `npm test` del frontend falla por `react-router/dom` en `App.test.js` (preexistente); no hay pruebas end-to-end que cubran pantallas completas.

### B. Diseño y experiencia de usuario (UX/UI)

- `[ ]` **Identidad visual inconsistente**
  - La pantalla de Login tiene una marca cuidada: verde (#0a5c46), logo con cruz médica, tagline “Tu farmacia, siempre en orden”, tipografía y tarjetas con estilo propio.
  - Adentro de la app el Navbar es gris oscuro Bootstrap (`#343a40`), el nombre vuelve a ser “Droguería App” y los colores son una mezcla de azul Bootstrap (`#007bff`), verde (`#28a745`), rojo (`#dc3545`), morados/naranjas, etc. Los títulos usan emojis (🚚, 💰, 📋, ✅, ❌) mezclados con los SVG propios del Login.
  - Propuesta: unificar paleta y tipografía con la marca del Login, logo y nombre “Droguería Puerto Millo” en el Navbar, reemplazar emojis por un set de iconos coherente y definir estilos comunes de botones/tarjetas/tablas.

- `[ ]` **Navbar saturado y sin estado activo**
  - En pantallas de 1687px los ~12 enlaces + usuario + botones ya se parten en dos filas; no hay indicador de la sección actual (usa `<Link>` en lugar de `NavLink`), “Cerrar sesión” queda como botón rojo grande y no hay menú colapsable para pantallas pequeñas. `Navbar.css` no tiene media queries.
  - Propuesta: agrupar opciones administrativas en un menú (o “Más”), resaltar la ruta activa, mover “Respaldar BD / Sincronizar ahora” a un panel de configuración o menú de usuario y dejar “Cerrar sesión” discreto.

- `[ ]` **Diseño poco adaptable a tablet/celular**
  - Solo hay 9 `@media` en todo el CSS; Navbar, Gastos, Historial, Reportes, Traslados, Usuarios, modales y Login en su mayoría no están optimizados para pantallas pequeñas. La tabla de Productos tiene 15 columnas y scroll horizontal.
  - Propuesta: diseño responsive real (tarjetas en móvil, columnas configurables/ocultables en Productos, menú hamburguesa, modales a pantalla completa en móvil). Útil si el cliente quiere consultar o vender desde celular/tablet.

- `[ ]` **Lenguaje del negocio vs lenguaje de la app**
  - El cliente dice **“Faltantes”**; la app dice **“Stock Bajo”**. Alinear el botón/sección a **“Faltantes”** (o “Faltantes / Stock bajo”) reduce confusión y capacitación.
  - Revisar también “P. Solo Sobre / P. Solo Caja” en tablas: pueden ser columnas confusas para nuevos usuarios; usar tooltips o etiquetas más claras.

- `[ ]` **Formulario de producto largo y denso**
  - “Crear Nuevo Producto” es una página larga con muchas secciones, emojis en los títulos, campos que aparecen/ocultan según checkboxes y sin barra de guardado fija. El campo **“Stock Mínimo Alerta”** es clave para que funcionen los faltantes y está poco destacado.
  - Propuesta: organizar en pestañas o secciones colapsables (Básico / Precios / Stock / Vencimiento), ayuda contextual, validación en línea, barra inferior fija con “Guardar / Cancelar” y explicar claramente que el mínimo alimenta la lista de faltantes.

- `[ ]` **Punto de Venta mejorable en velocidad y claridad**
  - No muestra stock disponible en el resultado de búsqueda ni en el carrito; no hay atajos de teclado (F2/F4, Enter para agregar, etc.) ni botones rápidos de billetes en efectivo; las insignias de exclusivo y el precio real no se muestran bien (ver hallazgos).
  - Propuesta: mostrar stock y presentaciones disponibles en la búsqueda, resaltar “Solo Sobre/Solo Caja”, botones rápidos de pago ($10.000, $20.000, $50.000, “exacto”), atajos de teclado, confirmación visual al agregar y un carrito más compacto.

- `[ ]` **Notificaciones nativas bloqueantes**
  - Se usan `window.alert` / `window.confirm` en respaldo/sync (Navbar), gastos y guardar/eliminar producto (useProductosLogic). Son ventanas del navegador que cortan el flujo y se ven distintas al resto de la app.
  - Propuesta: sistema de toasts no bloqueantes y modales propios consistentes; confirmaciones claras con foco y Escape.

- `[ ]` **Accesibilidad y teclado**
  - Revisar `aria-label` en botones con iconos/emojis, foco visible en todos los controles, contraste de textos pequeños, tamaños táctiles y navegación completa por teclado (especialmente POS y modales). Respetar la regla del proyecto: foco inicial manejado por `RouteFocus` (sin `autoFocus` salvo Login).

- `[ ]` **PWA / marca instalable**
  - Existe `manifest.json` con nombre “Puerto Millo” y color `#0a5c46`, pero conviene verificar que `logo192.png`, `logo512.png` y `favicon.ico` sean el logo real de la droguería (no iconos genéricos), agregar opción “Instalar aplicación” y pantalla de carga con la marca.

### C. Marketing y valor para el negocio (ideas para proponer)

- `[ ]` **Marca y confianza:** logo visible en Login, Navbar, favicon, factura/impresión y ventana del navegador; eslogan y nombre consistentes; pantalla “Acerca de” con soporte/contacto de la droguería.
- `[ ]` **Resumen diario automático al dueño:** enviar por WhatsApp o correo (o mostrar al entrar) el cierre del día: ventas totales, efectivo vs transferencia, ganancia, gastos, productos agotados/faltantes críticos y estado del respaldo/Supabase. Refuerza el control sin tener que entrar a revisar.
- `[ ]` **Faltantes → pedido de compra:** exportar la lista de faltantes a Excel/PDF/WhatsApp, agrupada por laboratorio/proveedor, con cantidad sugerida; marcar pedidos como “pedido / recibido”.
- `[ ]` **Inteligencia de inventario:** reporte de productos sin rotación (capital quieto), rotación por producto, sugerencia de reposición según ventas de los últimos 30 días y alertas de vencimiento configurables por producto.
- `[ ]` **Fidelización de clientes:** registro opcional de clientes, historial de compras, recordatorios (por ejemplo, medicamentos de uso continuo, con manejo cuidadoso de datos), promociones y cupones.
- `[ ]` **Promociones y combos:** descuentos autorizados por porcentaje o valor, combos/packs con control de margen, precios por volumen; que quede registrado quién autorizó el descuento.
- `[ ]` **Vendedores:** metas y comisiones, ranking, comparativo mensual, reporte de ventas por vendedor confiable (después de corregir filtro de hora y ganancia).
- `[ ]` **Facturación / ticket:** impresión térmica, envío de factura o recibo por WhatsApp/correo, datos de la droguería y NIT en el encabezado.
- `[ ]` **Onboarding y capacitación:** tour inicial de 1 minuto, ayudas contextuales (“¿Qué es el stock mínimo y por qué alimenta faltantes?”), videos cortos y manual PDF para nuevos vendedores.
- `[ ]` **Multi-punto / expansión:** si en el futuro abren más puntos, reporte consolidado por punto, control de pagos de traslados y permisos por punto.

### D. Priorización sugerida (impacto / esfuerzo)

| Prioridad | Acción | Tipo | Impacto |
|---|---|---|---|
| 1 | Corregir filtro de hora en Ventas por Vendedor (regex) | Bug | Alto |
| 2 | Unificar ganancia en Ventas por Vendedor con costo almacenado | Bug | Alto |
| 3 | Corregir precio/insignias de exclusivos en búsqueda del POS | Bug/UX | Alto |
| 4 | Corregir etiqueta “Periodo” en Reportes | Bug UI | Medio |
| 5 | Corregir producto id 2028 y revisar los 6 productos sin modo de venta | Datos | Alto |
| 6 | Renombrar “Stock Bajo” → “Faltantes” y añadir filtros Agotados / Bajo mínimo | UX | Alto |
| 7 | Formulario de producto más claro (destacar Stock Mínimo Alerta y cantidad de sobres por caja) | UX | Alto |
| 8 | Toasts/modales propios en lugar de alert/confirm | UX | Medio |
| 9 | Rediseño de Navbar y estilo de marca unificado | Diseño | Medio |
| 10 | Estado de respaldo/Supabase visible en la app | Confianza | Alto |
| 11 | Exportar faltantes/reportes y pedido a proveedores | Negocio | Alto |
| 12 | Reportes de rotación, capital quieto y productos más vendidos | Negocio | Medio |
| 13 | Clientes, promociones y facturación/ticket | Crecimiento | Medio/Alto |
| 14 | Responsive móvil/tablet y PWA instalable | Diseño | Medio |

### Conclusión del doctor

- La base operativa está **sana**: ventas, stock, traslados, entradas, faltantes y reportes principales cuadran con la base real.
- Los problemas urgentes son **de consistencia en reportes** (hora y ganancia en Ventas por Vendedor) y **de datos heredados** (producto 2028, productos sin modo, valores viejos de exclusivos).
- Las mayores oportunidades de **experiencia y marketing** están en convertir Faltantes en una herramienta de pedido a proveedor, automatizar el resumen diario, unificar la marca/UX y hacer más rápido el Punto de Venta.
- Siguiente paso recomendado: presentar al cliente los hallazgos (puntos 1–5) como correcciones incluidas y las mejoras (puntos 6–14) como opciones priorizadas para que elija.

---

## 2026-12-16 — Cierre profesional (documento consolidado)

> Esta sección consolida todo lo anterior con criterios de severidad, línea base de rendimiento, riesgos operativos, roadmap por fases, backlog de mejoras futuras y criterios de aceptación. **No se modificó código de la aplicación.**

### Escala de severidad y estados

| Severidad | Significado |
|---|---|
| Crítica | Bloquea la operación, expone datos o hace perder dinero/información. |
| Alta | Afecta cifras para decidir, impide vender un producto o deja datos sin control. |
| Media | Afecta productividad/confianza; hay una forma de trabajar alrededor. |
| Baja | Cosmético, consistencia menor o caso borde poco frecuente. |

Estados: `[ ] pendiente` · `[~] en revisión` · `[x] corregido / verificado` · `[>] descartado / no aplica`.

### Registro consolidado de hallazgos

| ID | Severidad | Área | Hallazgo | Evidencia / resumen | Estado |
|---|---|---|---|---|---|
| OBS-01 | Alta | Reportes | Filtro de hora ignorado en Ventas por Vendedor | 16/12 11:00–11:59 devuelve 9 ventas/$42.200 (todo el día) vs 2 ventas/$9.200 SQL; regex con doble barra en `routes/reportes.js` `normalizeTime` | `[x]` 2026-12-24 |
| OBS-02 | Alta | Reportes | Ganancia distinta en Ventas por Vendedor | $490.797 vs $498.506,75 en Resumen/Historial (-$7.709,75); recalcula con costo actual en vez de `detalle_venta.costo_unitario`; venta #100 Solo Caja explica $7.095 | `[x]` 2026-12-24 |
| OBS-03 | Alta (datos) | Productos | Producto exclusivo caja sin sobres por caja | id 2028 / código 7703153028695 con `cantidad_solo_caja = 0`; el POS no ofrece “Solo Caja” y no se puede vender. Además: 6 productos sin ningún modo de venta (ids 767, 780, 781, 798, 801, 806), 8 exclusivos caja con `cantidad_solo_caja = stock_total`, 108 exclusivos sobre con `cantidad_solo_sobre > 1` | `[ ]` |
| OBS-04 | Media/Alta | Punto de Venta | Búsqueda muestra `$0` y no muestra insignias de exclusivos | `PuntoDeVenta.js` usa `product.solo_sobre/solo_caja` (campos inexistentes en la API) y `precio_unidad`; 169 productos exclusivos y 19 con stock y `precio_unidad = 0` | `[x]` 2026-12-24 |
| OBS-05 | Media | Reportes (UI) | Etiqueta “Periodo” muestra un día antes | Inputs 01/12–16/12/2026, rótulo 30/11–15/12/2026; `formatDate` parsea `YYYY-MM-DD` como UTC y en Bogotá resta un día; los cálculos sí usan el rango correcto | `[x]` 2026-12-24 |
| OBS-06 | Media | Reportes/BD | Riesgo de zona horaria si PostgreSQL no está en America/Bogota | `fecha_venta`/`fecha_entrada` son `timestamp without time zone` y se convierten con `AT TIME ZONE 'America/Bogota'`; en una sesión UTC (p. ej. Supabase) las ventas de la noche podrían caer en otro día. Verificar `SHOW timezone;` en Millo | `[ ]` |
| OBS-07 | Baja/Media | Productos | Alertas de vencimiento con ventana fija de 7 días | `GET /productos/alertas/vencimientos` ignora `dias_alerta_vencimiento` y limita a 10; el filtro “Por Vencer” sí usa la regla por producto | `[x]` 2026-12-24 |
| OBS-08 | Baja | Reportes/API | `/reportes/resumen` con una sola fecha aplica filtros parciales | Ventas sí filtra; gastos, inversión y traslados solo cuando llegan `startDate` y `endDate` juntas | `[x]` 2026-12-24 |
| OBS-09 | Baja | Traslados/API | Endpoints secundarios muestran destino “c” | `/reportes/traslados-detalle` y `/historial/traslados_detallado` devuelven “c” en 6 traslados viejos; las rutas principales ya normalizan a “Conga”. Sin uso actual en UI | `[x]` 2026-12-24 |
| OBS-10 | Media | Rendimiento | Listas grandes sin paginación/virtualización | `/productos` devuelve ~2,8 MB y la tabla renderiza 2.959 filas; Faltantes 611 filas (~584 KB); búsqueda con overlay global “Procesando…” en cada tecleo | `[ ]` |
| OBS-11 | Baja | Backend/Calidad | Deuda técnica conocida | `db.pool.connect()` fuera de `try` en ventas/entradas/traslados; `PUT /productos/:id` sin verificar `rowCount`; sesiones en memoria; `App.test.js` falla por `react-router/dom`; sin pruebas E2E | `[x]` 2026-12-24 |
| OBS-12 | Baja | Datos/Reportes | Observaciones menores de cálculos | `ganancia_potencial` $13.591.088 con 24 productos de margen potencial negativo (endpoint no visible en UI); redondeo diario suma $498.508 vs $498.506,75; venta histórica #100 Solo Caja con costo guardado de la regla anterior ($17.905 vs $35.810) | `[ ]` |
| OBS-13 | Media | UX/Diseño | Marca, navegación y consistencia visual | Login verde cuidado vs Navbar gris “Droguería App”; emojis mezclados con SVG; Navbar sin ruta activa y saturado; solo 9 media queries; vocabulario “Stock Bajo” vs “Faltantes”; formulario de producto largo; `alert/confirm` nativos; accesibilidad y PWA por revisar | `[ ]` |

### Línea base de rendimiento (medido en local, 3 repeticiones, base real `drogueria_millo`)

Backend local en el mismo PC (no representa latencia de red ni de un PC más lento).

| Endpoint | Estado | Mediana | Tamaño respuesta |
|---|---|---|---|
| `POST /api/auth/login` | 200 | 171 ms (1 muestra) | — |
| `GET /api/productos` | 200 | 75 ms | 2.815.317 bytes (~2,8 MB) |
| `GET /api/productos?lowStock=true` | 200 | 21 ms | 583.658 bytes (~584 KB) |
| `GET /api/productos/estadisticas` | 200 | 63 ms | 117 bytes |
| `GET /api/reportes/resumen` (rango con datos) | 200 | 11 ms | 354 bytes |
| `GET /api/reportes/ventas_por_vendedor` (rango) | 200 | 39 ms | 344 bytes |
| `GET /api/reportes/ganancia_diaria` | 200 | 4 ms | 223 bytes |
| `GET /api/historial/ventas_detallado` (rango) | 200 | 9 ms | 128.127 bytes (~128 KB) |
| `GET /api/traslados/estadisticas` (rango) | 200 | 2 ms | 284 bytes |
| `GET /api/entradas/estadisticas` | 200 | 2 ms | 97 bytes |
| `GET /api/backup/diagnostico` | 200 | 70 ms | 371 bytes |
| `GET /api/version` | 200 | 72 ms | 57 bytes |

Frontend: build de `react-scripts` con main JS de ~231 kB gzip y CSS de ~10,3 kB gzip. Conclusión: el backend responde rápido; el punto a vigilar es el **tamaño de respuesta y renderizado** de listas completas, no la velocidad de consulta.

### Riesgos y continuidad operativa

- `[ ]` **Punto único de falla:** la operación vive en la base local del PC de Millo. El espejo Supabase es diario y depende de que la tarea programada corra (PC encendido y sesión de Windows iniciada); si el PC falla antes del sync se pierde lo del día. Acciones: confirmar primera sync desde Millo, activar respaldos locales automáticos con retención (varios días), copia fuera del PC (OneDrive/USB), prueba de restauración periódica y alerta visible si el último sync falló.
- `[ ]` **Este PC es solo de pruebas:** tarea de sync deshabilitada y `SUPABASE_SYNC_ENABLED=false`. No volver a activar sync hacia `puerto_millo` desde aquí.
- `[ ]` **Zona horaria:** verificar `SHOW timezone;` en Millo y en Supabase antes de usar reportes por día en la nube.
- `[ ]` **Sesiones en memoria:** un reinicio del backend cierra todas las sesiones (no hay pérdida de datos); documentar para el usuario.
- `[ ]` **Seguridad/red:** CORS limitado a `http://localhost:3000`; la app está pensada para uso local. No exponer el backend a internet sin HTTPS/túnel y revisión de autenticación. Los roles actuales (admin/vendedor) ocultan costos al vendedor; mantener esa regla al agregar funciones.
- `[ ]` **Calidad:** sin CI ni pruebas E2E; corregir el test del frontend (`react-router/dom`) y agregar pruebas de humo de pantallas y de los endpoints de reportes.
- `[ ]` **Datos heredados:** los productos viejos y configuraciones exclusivas incompletas pueden seguir generando confusión en faltantes y POS; conviene una limpieza guiada con el cliente y registrar qué se corrigió.

### Roadmap recomendado por fases

| Fase | Objetivo | Incluye | Esfuerzo | Impacto |
|---|---|---|---|---|
| Fase 0 — Correcciones | Dejar cifras y venta confiables | OBS-01, OBS-02, OBS-03 (datos), OBS-04, OBS-05; renombrar “Stock Bajo” a “Faltantes” y filtros Agotados/Bajo mínimo | S/M | Alto |
| Fase 1 — Confianza y estabilidad | Que el dueño pueda confiar en la app y en el respaldo | Estado de último respaldo/Supabase en la app; verificación de sync desde Millo y prueba de restauración; revisar zona horaria; corregir alertas de vencimiento (OBS-07) y filtros parciales (OBS-08); paginación/virtualización de listas; toasts/modales propios; CI + E2E básicos | M | Alto |
| Fase 2 — Productividad diaria | Ahorrar tiempo en mostrador y compras | Faltantes → pedido de compra exportable (WhatsApp/Excel/PDF); POS con stock/precio/insignias correctas, atajos y botones de efectivo; rediseño del formulario de producto; unificación de marca/Navbar; categorías/laboratorio; proveedores | M | Alto |
| Fase 3 — Crecimiento comercial | Más control y valor para el negocio | Resumen diario automático al dueño; inteligencia de inventario (rotación, capital quieto, reposición sugerida); clientes/fidelización; promociones/combos; metas y comisiones de vendedores; facturación/ticket térmico y envío; PWA/móvil | M/L | Alto |
| Fase 4 — Expansión e innovación | Escalar y diferenciarse | Multi-sucursal consolidado; lotes y vencimientos FEFO; control de pagos/cobros de traslados; alertas predictivas por temporada; automatización WhatsApp; monitoreo/alertas externas; requisitos regulatorios aplicables | L | Medio/Alto |

### Backlog de mejoras futuras (ideas adicionales para evaluar)

**Inventario y compras**
- `[ ]` Lotes y vencimientos por lote con salida FEFO (primero vence, primero sale) y alertas escalonadas configurables.
- `[ ]` Proveedores y órdenes de compra: historial de costos por proveedor, comparativa de precios, cuentas por pagar y recepción parcial.
- `[ ]` Productos inactivos/archivados para ocultar descontinuados y acelerar búsquedas/faltantes.
- `[ ]` Categorías, laboratorio y principio activo como campos/filtros de producto.
- `[ ]` Generación e impresión de etiquetas con código de barras para productos sin código o fraccionados.
- `[ ]` Importación/exportación masiva de catálogo y stock en Excel/CSV.

**Ventas y clientes**
- `[ ]` Base de clientes con historial de compras, notas y recordatorios (con política de privacidad).
- `[ ]` Programa de puntos/fidelización, cupones y promociones por temporada.
- `[ ]` Descuentos autorizados (por porcentaje o valor) con registro de quién autorizó y control de margen.
- `[ ]` Combos/packs y precios por volumen.
- `[ ]` Apartados/pedidos y devoluciones/notas crédito.
- `[ ]` Facturación electrónica DIAN / resolución POS / ticket térmico / envío por WhatsApp o correo (validar requisitos con contador).
- `[ ]` Cotizaciones/presupuestos imprimibles.

**Analítica y control de gestión**
- `[ ]` Dashboard ejecutivo con metas mensuales, comparativo mes anterior, ticket promedio, ventas por hora/día y top productos.
- `[ ]` Reporte de rotación, productos sin venta (capital quieto) y margen por categoría/laboratorio.
- `[ ]` Sugerencia de cantidad de reposición según velocidad de venta y stock mínimo.
- `[ ]` Exportar todos los reportes a Excel/PDF y programar envíos por correo/WhatsApp.
- `[ ]` Cierre de caja por turno con arqueo de efectivo, gastos y diferencia.

**Equipo y seguridad**
- `[ ]` Metas, comisiones y ranking por vendedor.
- `[ ]` Permisos granulares por módulo/acción y por punto de venta.
- `[ ]` Auditoría de cambios sensibles (precios, stock, anulaciones, descuentos).
- `[ ]` 2FA opcional para admin, política de bloqueo por intentos y expiración de sesión configurable.
- `[ ]` Monitoreo de salud (`/health`), rotación de logs y alertas si el backend o el sync fallan.

**Plataforma y calidad**
- `[ ]` PWA instalable con caché offline básica para consulta cuando falla internet.
- `[ ]` Diseño 100% responsive para tablet/celular y acceso seguro desde red local/remota.
- `[ ]` Multi-sucursal con consolidado y sincronización en tiempo real (si el negocio crece).
- `[ ]` Pruebas E2E de pantallas críticas, CI en GitHub Actions, lint/format consistente y changelog/versionado.
- `[ ]` Entorno demo separado para capacitación sin tocar datos reales.

**Experiencia y marca**
- `[ ]` Sistema de diseño (tokens de color, tipografía, botones, tablas y modales) alineado con la marca del Login.
- `[ ]` Onboarding interactivo y centro de ayuda contextual en español.
- `[ ]` Atajos de teclado y modo de alto contraste/accesibilidad WCAG AA.
- `[ ]` “Modo dueño”: vista resumida con KPIs, faltantes críticos, vencimientos y estado del respaldo al iniciar sesión.

**Marco legal / regulatorio (validar con contador y abogado; no es asesoría legal)**
- `[ ]` Requisitos de facturación electrónica/POS vigentes en Colombia.
- `[ ]` Tratamiento de datos personales de clientes (Ley 1581 de 2012 y normas concordantes) si se implementa módulo de clientes.
- `[ ]` Trazabilidad de medicamentos de control especial o regulados, si aplica al negocio.

### Criterios de aceptación para futuras correcciones (Definition of Done)

- `[ ]` Reproducir el hallazgo con un caso concreto y dejarlo documentado en este archivo (ID, evidencia, fecha).
- `[ ]` Corregir sin romper los flujos existentes; mantener compatibilidad con datos heredados.
- `[ ]` Ejecutar `node --check` en los archivos tocados, `node --test "test/*.test.js"` (49/49 o más) y `npm run build` en `fronted`.
- `[ ]` Probar contra la base real restaurada `drogueria_millo` (solo lectura) y, si es posible, en el PC de Millo.
- `[ ]` Actualizar `docs/HANDOFF.md`, `docs/OBSERVACIONES.md` (cambiar estado a `[x]` con fecha) y `AGENTS.md` si cambia una regla de negocio.
- `[ ]` Hacer commit y push a `origin/main`; avisar al usuario el commit corto para verificar con `/api/version` o la barra superior.
- `[ ]` Verificar que el respaldo y la sincronización sigan funcionando después del cambio.

### Changelog de este documento

| Versión | Fecha | Cambio |
|---|---|---|
| v1 | 2026-12-16 | Creación de la bitácora y resultados de las pruebas completas con la base real `drogueria_millo`. |
| v2 | 2026-12-16 | Sección de mejoras propuestas para el cliente (rápidas, medianas y mayores). |
| v3 | 2026-12-16 | Auditoría ampliada: doctor técnico, UX/diseño y marketing, con priorización. |
| v4 | 2026-12-16 | Cierre profesional: resumen ejecutivo, registro consolidado con IDs y severidad, línea base de rendimiento, riesgos/continuidad, roadmap por fases, backlog futuro, criterios de aceptación y changelog. |
| v5 | 2026-12-24 | Correcciones OBS-01, OBS-02, OBS-04, OBS-05, OBS-07, OBS-08 y OBS-09; deuda acotada OBS-11 y pruebas de `App.test.js`. |

---

## 2026-12-24 — Correcciones de hallazgos (OBS-01/02/04/05/07/08/09) y deuda acotada (OBS-11)

Pruebas en local (`drogueria_app` para escritura/smoke; `drogueria_millo` solo lectura). Sin cambios de esquema ni de datos reales.

### Corregidos

1. `[x]` **OBS-01 — Filtro por hora en Ventas por Vendedor:** `routes/reportes.js` `normalizeTime` usa `/^\d{2}:\d{2}$/` y admite `HH:MM:SS`. Smoke en `drogueria_millo` (2026-12-16 11:00–11:59): **2 ventas / $9.200**, coincide con Historial. Pruebas nuevas en `test/reportes.test.js`.
2. `[x]` **OBS-02 — Ganancia en Ventas por Vendedor:** se extrajo `GANANCIA_LINEA_VENTA_SQL` compartida con `/resumen`, usando `COALESCE(dv.costo_unitario, CASE ...)` con `unidades_por_caja`, banderas de exclusividad y `unidades_por_sobre`. Smoke rango 2026-12-09 a 2026-12-16: **$498.507** (redondeo de $498.506,75), igual que Resumen; antes $490.797.
3. `[x]` **OBS-04 — Búsqueda del POS:** `fronted/src/pages/posScannerUtils.js` agrega `obtenerOpcionesVenta`, `obtenerInfoBusquedaProducto` y `calcularConsumoStockCarrito`; los resultados muestran precio real (Unidad/Sobre/Caja o Solo Sobre/Solo Caja), stock disponible e insignias de exclusivos con los campos correctos (`venta_exclusiva_sobre/caja`). El carrito resalta cuando las líneas superan el stock disponible. Pruebas en `posScannerUtils.test.js` y `PuntoDeVenta.test.js`.
4. `[x]` **OBS-05 — Etiqueta “Periodo” en Reportes:** `formatDate` interpreta `YYYY-MM-DD` como fecha local (año/mes/día) y ya no resta un día en Bogotá. Prueba nueva `fronted/src/pages/Reportes.test.js`.
5. `[x]` **OBS-07 — Alertas de vencimiento:** `GET /api/productos/alertas/vencimientos` usa `EXPIRING_SOON_SQL_CONDITION` (ventana `dias_alerta_vencimiento` por producto y `stock_total > 0`), sin ventana fija de 7 días ni `LIMIT 10`. Smoke en `drogueria_millo`: devuelve los mismos **22** productos que `?warning=true`; en `drogueria_app` 0 en ambos. Se actualizaron `AGENTS.md` (regla 11) y `docs/REGLA_POR_VENCER.md`.
6. `[x]` **OBS-08 — Filtros parciales en `/reportes/resumen`:** `buildDateRangeCondition` genera condiciones simétricas para `startDate` y/o `endDate` en ventas, gastos, entradas y traslados. Smoke con solo `startDate=2026-12-16` y solo `endDate=2026-12-15`: sin errores y cifras consistentes con el filtro aplicado.
7. `[x]` **OBS-09 — Destino “c” en endpoints secundarios:** `routes/reportes.js` y `routes/historial.js` importan `normalizarDestino` de `./traslados`; `/reportes/traslados-detalle` y `/historial/traslados_detallado` devuelven **“Conga”**.
8. `[x]` **OBS-11 — Deuda acotada:** `PUT /api/productos/:id` verifica `rowCount` y responde 404 si no existe (smoke con id inexistente en `drogueria_app`: 404). `db.pool.connect()` se movió dentro de `try` con liberación/rollback seguros en `routes/ventas.js`, `routes/entradas.js` y `routes/traslados.js`. `App.test.js` vuelve a pasar (mapeo Jest de `react-router/dom` en `fronted/package.json` y `TextEncoder/TextDecoder` en `fronted/src/setupTests.js`).

### Verificación ejecutada

- `node --check` en `routes/reportes.js`, `routes/historial.js`, `routes/productos.js`, `routes/ventas.js`, `routes/entradas.js`, `routes/traslados.js`: OK.
- Backend `npm test`: **55/55 OK**.
- Frontend `npm test -- --watchAll=false`: **6 suites / 33 pruebas OK** (incluye `App.test.js`).
- `fronted npm run build`: OK (solo warnings preexistentes de ESLint).
- Sin cambios en `.env`, datos reales ni migraciones. Riesgo residual: el endpoint `/alertas/vencimientos` no tiene uso actual en frontend; si se usa, ahora hereda la regla Por Vencer (solo stock > 0).

### Pendientes que siguen abiertos

- `[ ]` **OBS-03 (datos reales):** producto 2028 y productos sin modo de venta / valores heredados; requiere autorización de Arnold.
- `[ ]` **OBS-06:** verificar `SHOW timezone;` en Millo/Supabase (solo lectura). En local `drogueria_app` ya se verificó el 2026-12-24: `America/Bogota`.
- `[ ]` **OBS-10 y OBS-13:** rendimiento, UX/diseño y renombrado “Stock Bajo” → “Faltantes”; requieren priorización del cliente.
- `[ ]` **OBS-12:** observaciones menores de cálculos históricos; no se tocaron datos.
- `[ ]` **Verificación en Millo:** Arnold debe actualizar (`ACTUALIZAR-DESDE-GIT.bat` → `INICIAR-APP.bat` → Ctrl+F5) y probar POS/Reportes/Productos.
