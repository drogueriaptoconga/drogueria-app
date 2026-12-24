# Regla del módulo “Por Vencer” — definición final

> **Estado: DEFINIDA, IMPLEMENTADA Y VALIDADA EN MILLO (2026-12-23).** Regla confirmada por Arnold por WhatsApp, autorizada por el usuario e implementada. Arnold confirmó el 2026-12-23 a las 8:30 a.m.: “El módulo por vencer ya está mostrando bien los productos”.

## Regla final

El botón **“Por Vencer”** de Productos (`GET /api/productos?warning=true`) y el contador `por_vencer` de `/api/productos/estadisticas` muestran solo productos que cumplan **todas** estas condiciones:

1. `fecha_vencimiento IS NOT NULL`
2. `fecha_vencimiento >= CURRENT_DATE` (no incluye vencidos)
3. `fecha_vencimiento <= CURRENT_DATE + COALESCE(dias_alerta_vencimiento, 0) días` (misma ventana de días de alerta por producto que ya existía: “según la fecha asignada”)
4. **`stock_total > 0`** (solo con stock disponible; se ocultan los que estén en 0 o sin stock)

- “Vencidos” (`?expired=true`) **no se cambió** (sigue solo con `fecha_vencimiento < CURRENT_DATE`, sin filtro de stock).
- `GET /api/productos/alertas/vencimientos` **se alineó el 2026-12-24 (OBS-07):** usa la misma condición (`EXPIRING_SOON_SQL_CONDITION`: fecha entre hoy y hoy + `dias_alerta_vencimiento` y `stock_total > 0`) y ya no tiene ventana fija de 7 días ni límite de 10. En copia local `drogueria_millo` devuelve los mismos 22 productos que `?warning=true`.
- Badge de fila (`frontend/src/pages/productUtils.js` `getExpirationStatus`) se mantiene igual.

## Regla anterior (para referencia)

Antes del 2026-12-21 el filtro solo miraba la fecha (condiciones 1, 2 y 3) sin la condición 4 de stock; por eso incluía productos con stock 0.

## Evidencia y validación

- **Espejo Supabase `puerto_millo` (sync id 19, `2026-12-20T02:00:07Z`, 3.106 productos):** antes 95 en Por Vencer = 50 con stock + 45 en stock 0. Con la regla nueva quedarían **50** (los 45 en 0 salen de la lista y del contador).
- **Copia local `drogueria_millo` (dump 16-dic, fecha 2026-12-20):** la consulta con la regla nueva devuelve **21** (antes 86: 21 con stock + 65 en 0).
- **Pruebas backend:** `node --test test/*.test.js` -> **52/52 OK** (incluye `test/expiring-soon.test.js`).
- **Implementación:** `routes/productos.js`: constante `EXPIRING_SOON_SQL_CONDITION` usada en `GET /` (`warning=true`) y en `GET /estadisticas` (`por_vencer`). Sin cambios de esquema ni de frontend.

## Conversación con Arnold (WhatsApp, 20-21 dic 2026)

- **20-dic 5:08 p.m. (reporte):**
  > REPORTES | Módulo: por vencer | Qué pasó: sube productos con stock en cero. | Qué debería pasar: subir productos próximos a vencer con stock disponible.
- **20-dic 8:39 p.m. (asistente):** explicación de la regla vigente y preguntas 1 a 4 (solo stock; contador; días de alerta; Vencidos). Sin respuesta esa noche.
- **21-dic 9:12 a.m. (asistente):** “¿Qué se dice, Arnold? ¿Cómo va la vaina? Vamos a levantar la cuestión pendiente.”
- **21-dic 11:58 a.m. (Arnold):** “Buen dia” / “A cual de las cuestiones te refieres ?”
- **21-dic 11:59 a.m. (asistente):** “Me refiero a lo de Por Vencer: la lista muestra también productos en 0 y debería mostrar solo los que tengan stock disponible (más de 0). ¿Confirmas que esa es la regla y que el contador también cuente solo con stock? Lo de Traslados (pistolear varias veces) también está pendiente.”
- **21-dic 11:59 a.m. (Arnold):** “No estoy en la droguería” / “Llegó después de medio dia”
- **21-dic 12:00 p.m. (asistente):** “Sin problema, Arnold. Cuando puedas revisar me confirmas. ¿Solo mostramos los productos con stock disponible (más de 0) y el contador también solo con stock?”
- **21-dic 12:00 p.m. (Arnold):** “Debe mostrar los productos que estés por vencer según la fecha asiganada”
- **21-dic 12:00 p.m. (asistente):** “Perfecto: según la fecha asignada. ¿Y los que están en stock 0 los ocultamos de Por Vencer o los dejamos? (Antes me dijiste que debían salir solo con stock disponible). Gracias.”
- **21-dic 12:00 p.m. (Arnold):** **“Los que están en cero o sin stock no los debe mostrar”**

**Interpretación confirmada:** se mantiene la regla por fecha y días de alerta por producto (“según la fecha asignada”) y se agrega el filtro de stock disponible (`stock_total > 0`); los que estén en 0 o sin stock no se muestran. El contador se alineó con la misma regla.

## Validación en Millo (2026-12-23)

- Arnold escribió a las 8:30 a.m.: **“El módulo por vencer ya está mostrando bien los productos”**. Por Vencer queda validado en Millo.
- En el mismo mensaje dijo: “El detalle del cursor se arregló solo en el módulo de ventas” (se le preguntó en cuáles módulos falta que el cursor quede en el buscador).

## Pendiente

- Aclarar con Arnold el alcance de lo del cursor (dice que solo en el módulo de ventas) y revisar los otros buscadores.
- Ticket de Traslados (“hay que pistolear hasta tres veces para que escoja el producto; debería ser una sola vez”): aún sin cambio de código.
- Nuevas solicitudes de Arnold (23-dic, 8:31-8:39 a.m., en revisión de gastos y reportes): opción de borrar en caso de error al ingresar el pago de una factura; mostrar cuánto hay en efectivo y cuánto en cuentas; que al hacer pagos se descuente. Se le pidió explicar con calma; no se ha implementado nada y queda pendiente la confirmación del usuario (semiautomático).
