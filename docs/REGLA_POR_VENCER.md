# Regla del módulo “Por Vencer” — estado y definición

> **Estado: EN DEFINICIÓN (2026-12-20).** No modificar código, consultas ni datos hasta que Arnold y el usuario confirmen claramente la regla. Este archivo registra la regla vigente, la conversación y las preguntas abiertas para dejarla documentada.

## Regla vigente hoy (2026-12-20) en la aplicación

- Botón **“Por Vencer”** en Productos (`fronted/src/pages/SearchFilters.js` → `useProductosLogic.js`): llama a `GET /api/productos?warning=true`.
- `routes/productos.js` (`GET /`, líneas ~116-118) filtra únicamente por fecha:
  ```sql
  fecha_vencimiento IS NOT NULL
  AND fecha_vencimiento >= CURRENT_DATE
  AND fecha_vencimiento <= (CURRENT_DATE + (COALESCE(dias_alerta_vencimiento, 0) || ' days')::INTERVAL)
  ```
  **No filtra por stock** ni por productos gestionados. Por eso incluye productos con `stock_total = 0`.
- Estadísticas (`GET /api/productos/estadisticas`, campo `por_vencer`) usan exactamente la misma condición de fecha, sin filtro de stock.
- El frontend no aplica filtro adicional de stock al mostrar la lista.
- Badge de fila (`frontend/src/pages/productUtils.js` `getExpirationStatus`): marca “Por vencer” solo si existe `dias_alerta_vencimiento` (verdadero) y `días restantes <= días de alerta`; si es `NULL` o `0` no marca badge, aunque el backend con `0` incluiría solo el día de hoy.
- `GET /api/productos/alertas/vencimientos` usa una ventana fija de 7 días e ignora `dias_alerta_vencimiento`; límite 10 (no es el botón Por Vencer; ver OBS-07).
- “Vencidos” (`?expired=true`) filtra solo `fecha_vencimiento < CURRENT_DATE`, también sin filtro de stock.

## Datos validados (solo lectura)

- **Espejo Supabase `puerto_millo` (sync id 19, `2026-12-20T02:00:07Z`, 3.106 productos):**
  - **Por Vencer con la regla actual: 95** productos.
  - Con stock disponible (> 0): **50**.
  - Con stock 0: **45** (0 negativos); 27 de esos 45 tienen stock mínimo configurado y 18 no.
  - Los 95 tienen `dias_alerta_vencimiento` configurado; vencen entre **2027-01-01 y 2027-03-15**.
  - Ejemplos en stock 0: Farmadryl rosado loción 100 ml (`7703454124942`, vence 2027-01-01, alerta 90 días); Intibon jabón íntimo saché (`7702277468349`); Intimazul ducha íntima vinagre (`7703109205026`); Levofloxacina 500 mg (`7702057712327`); Esomeprazol 20 mg Laproff (`7703038518747`).
- **Copia local `drogueria_millo` (dump 16-dic, fecha 2026-12-20):** 86 en Por Vencer (21 con stock, 65 en 0). Dato de referencia; el espejo es más reciente.

## Conversación con Arnold (20-dic-2026)

- **Reporte de Arnold (5:08 p.m.):**
  > REPORTES | Módulo: por vencer | Qué pasó: sube productos con stock en cero. | Qué debería pasar: subir productos próximos a vencer con stock disponible.
- **Mensaje enviado por el asistente (8:39 p.m., WhatsApp, lenguaje natural):**
  > “Arnold, para ir con calma con lo de Por Vencer: hoy la lista muestra cualquier producto que tenga fecha de vencimiento y que venza entre hoy y los días de alerta que tiene configurados (por ejemplo 90 días). No mira si tiene stock, por eso también aparecen productos en 0. La idea sería que Por Vencer muestre solo los productos próximos a vencer que tengan stock disponible (más de 0). ¿Me confirmas por favor cómo lo quieres? 1) ¿Solo mostramos los que tengan stock disponible mayor a 0 y ocultamos los que estén en 0? 2) ¿El contador de Por Vencer también cuenta solo los que tienen stock? 3) ¿Seguimos usando los días de alerta de cada producto tal como están hoy? 4) ¿Y los que ya están vencidos (Vencidos) los dejamos igual o también solo con stock? Cuando me confirmes eso, organizo la regla clarita, la dejo documentada y hacemos el cambio y las pruebas contigo. Gracias.”
- **Respuesta de Arnold:** pendiente.

## Preguntas abiertas para definir la regla

1. ¿Por Vencer muestra solo productos con stock disponible (`stock_total > 0`) y oculta los de stock 0?
2. ¿El contador/estadística `por_vencer` cuenta solo los que tienen stock?
3. ¿Se mantiene la regla de días de alerta por producto (`dias_alerta_vencimiento`) igual que hoy? ¿Qué pasa si es NULL o 0?
4. ¿“Vencidos” también debe filtrar por stock o se deja como está?
5. Confirmar si la regla aplica solo a la lista del botón y al contador, o también a `alertas/vencimientos` (hoy ventana fija de 7 días).

## Regla a implementar (propuesta, NO aplicada)

- Pendiente de confirmación. Candidato inicial: agregar `stock_total > 0` a la condición de `warning=true` en `routes/productos.js` y al `SUM(... por_vencer)` de estadísticas; actualizar pruebas del backend y validar en la copia local; luego que Arnold actualice, pruebe y confirme.
- **No se ha modificado código ni datos por este tema.** Cualquier cambio se hará solo después de que la regla quede definida y documentada aquí y en `AGENTS.md`/`HANDOFF.md`.

## Registro de avance

- 2026-12-20: regla vigente validada; mensaje explicativo y preguntas enviados a Arnold (8:39 p.m.); documentación creada. Sin cambios de código.
