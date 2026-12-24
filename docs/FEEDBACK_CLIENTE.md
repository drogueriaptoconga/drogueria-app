# Feedback del cliente e histórico de atención

Registro de la retroalimentación de los clientes, las incidencias reportadas y las lecciones aprendidas en cada atención. Sirve como insumo para futuras mejoras de la aplicación y del proceso de soporte.

- Fechas y horas en hora local de Colombia (`America/Bogota`).
- Cada atención debe dejar: contexto, mensajes clave, diagnóstico, resultado, errores/oportunidades de mejora y calificación del cliente.

---

## Histórico de calificaciones

| Fecha | Cliente | Atención | Calificación | Comentario |
|---|---|---|---|---|
| 2026-12-18 | Arnold Nuevo Electro (Droguería Puerto Millo) | Faltantes: producto vendido no aparecía en la lista | **5 / 5** | Calificación breve recibida a las 11:29 a.m. tras validar la prueba y quedar atentos a nuevos requerimientos. Luego (12:09 p.m.) reportó un ajuste adicional de la lista; seguimiento abierto hasta confirmación final |

---

## 2026-12-18 — Droguería Puerto Millo (Arnold Nuevo Electro)

### Motivo de contacto
Arnold escribió a las 9:48 a.m.:
- “Lo de faltantes aún está con falla”
- “Ayer subió unos productos”
- “Ahora acabo de vender una y no se subió”

### Aclaración y evidencia
- Al pedirle precisar qué producto vendió, en qué quedó el stock y si “no se subió” era a Faltantes o a Supabase:
  - 10:17 a.m.: “No se sube a la lista de faltantes”
  - 10:20 a.m.: envió foto del código de barras `7705959501396` (DIOSMINA HESPERIDINA 450/50 mg GENFAR).
- Datos en el espejo Supabase `puerto_millo` (sync id 17, `2026-12-18T02:00:02Z`, estado OK):
  - Producto id 1439, código `7705959501396`, stock `21`, stock mínimo `10`.
  - Venta por unidad habilitada y venta por sobre habilitada (`unidades_por_sobre = 10`).
  - Si vendió 1 unidad queda en 20; si vendió 1 sobre queda en 11. En ambos casos sigue por encima del mínimo de 10.
  - La lista de Faltantes (botón “Stock Bajo” en Productos) solo muestra productos gestionados agotados (stock ≤ 0) o en/bajo el mínimo (`stock_total <= stock_minimo_alerta`). Por eso ese producto correctamente no aparecía.
- La regla general de faltantes (`25cff7c`) ya estaba incluida en `origin/main`; no se requirió cambio de código.
- Dato de apoyo: al 17-dic se crearon 36 productos nuevos (varios con stock 0 o 1, algunos sin mínimo) y se modificaron 160 productos; la regla general cubre los productos gestionados en la app.

### Resultado
- Se explicó a Arnold el criterio de Faltantes y se le pidió confirmar el stock mostrado en Productos y la versión visible en la barra superior.
- 11:23 a.m., Arnold respondió: **“Hice una prueba y está bien”**.
- Se confirmó que la regla de faltantes quedó funcionando en Millo; se le indicó que si un producto llega a 0 o al mínimo y no aparece, envíe captura para revisarlo.
- Al cierre se le agradeció y se le pidió una calificación breve del servicio (del 1 al 5 o una palabra), quedando atentos a cualquier requerimiento. **Respuesta: “5” (11:29 a.m.)**. Se le agradeció y se confirmó que quedamos atentos a cualquier cosa que necesite. La calificación queda registrada para retroalimentación y futuras mejoras.

### Seguimiento de la misma fecha (tarde): segundo reporte y ajuste de la regla

- **11:38-11:44 a.m.:** Arnold reportó “Se vendió está en cero y no se sube a faltantes” con foto de la “laca color 1 30 ml roja” (`7707223663557`) y captura de Productos mostrando stock 0 sin resaltado. Se revisó: es producto de base vieja, sin mínimo, sin creador, sin `fecha_ultima_entrada`, con una venta registrada; al quedar en 0 debía aparecer con la regla `25cff7c`. La captura sin marca de ⚠ indicaba que la app en Millo seguía con la versión anterior (sin actualizar o sin reiniciar backend).
- **12:02 p.m.:** se le indicó cerrar la app, ejecutar `ACTUALIZAR-DESDE-GIT.bat`, abrir con `INICIAR-APP.bat`, presionar Ctrl+F5 y probar “Stock Bajo”.
- **12:09 p.m.:** Arnold respondió: “Hay productos que aparecen que no les he asignado aún cantidad para que se suba a faltantes. Aunque el producto esté en cero solo necesito en faltantes a los que yo le asigne cero”.
- **Diagnóstico del segundo reporte:** la regla `25cff7c` incluía como gestionados a productos con `creado_por` aunque tuvieran stock 0, sin stock asignado ni movimientos. En el espejo `puerto_millo` (sync 17) eso generaba 599 faltantes: 87 con stock >0 en/bajo mínimo y 512 en 0; de estos, 488 eran productos creados por `admin` con stock 0 sin entradas, ventas ni `fecha_ultima_entrada`. El cliente no quiere esos en Faltantes; solo los que él gestiona/asigna (incluido asignar 0) o que se venden/entran hasta quedar en 0.
- **12:15 / 12:27 p.m.:** se le pidió confirmar con captura/ejemplo y se le avisó que se ajustaría la lista; leyó los mensajes.
- **12:34 p.m.:** ajuste implementado y subido (commit `11fa098`): la regla excluye `creado_por` como único criterio; para stock <= 0 exige `fecha_ultima_entrada`, ventas o entradas; y al crear/editar un producto se registra `fecha_ultima_entrada` aunque el stock asignado sea 0. En Supabase (sync 17) la lista pasa de 599 a **111** faltantes (87 bajo mínimo + 24 agotados gestionados), incluyendo la laca roja en 0 y excluyendo los 488 productos creados sin stock asignado. Se pidió a Arnold actualizar, reiniciar con `INICIAR-APP.bat`, Ctrl+F5 y confirmar “Stock Bajo”.
- **Estado (8:06 p.m.):** Arnold reportó a las 8:03 p.m. “He echo pruebas a la parte faltantes y hasta ahora todo va bien” y “Seguiré pendiente”; el ajuste de Faltantes queda **validado**. A las 8:04 p.m. dijo “Lo del cursor no le revisado” y “Te voy contando”, por lo que el foco automático del buscador sigue pendiente de su revisión. Se le respondió a las 8:06 p.m. agradeciendo y recordando los pasos de actualización (si no había actualizado después de las 5 p.m.: cerrar app, `ACTUALIZAR-DESDE-GIT.bat`, `INICIAR-APP.bat`, Ctrl+F5) y probar en Productos y Punto de Venta. Ticket abierto hasta que confirme el cursor. La calificación 5/5 recibida a las 11:29 a.m. se conserva.
- **Nueva solicitud (4:48 p.m.):** “Hay forma de dejar el cursor siempre en el buscador para no tener que dar click de nuevo?”; al preguntar en cuál buscador respondió “Buscador en ambos” (Productos y Punto de Venta).
- **Implementación (commit `fcb6f3b`, 5:05 p.m.):** hook `useSearchRefocus` devuelve el foco al buscador tras clics en botones/filtros/filas/radios/checkboxes en Productos y Punto de Venta, sin robarlo mientras se escribe en otro campo o dentro de modales/formularios; en POS al abrir la confirmación enfoca el primer campo del modal y al cerrar la factura vuelve al buscador. Se probó con 6 tests del hook y `npm run build` OK.
- **Pendiente:** Arnold debe actualizar, reiniciar la app (INICIAR-APP.bat), Ctrl+F5 y confirmar que el cursor vuelve al buscador y que Faltantes quedó bien. Ticket abierto.

### Errores, confusiones y oportunidades de mejora (proceso)
1. **Primer mensaje demasiado técnico/largo:** el 10:03 a.m. se incluyeron ejemplos de versión (`v25cff7c`), nombre del `.bat`, `Ctrl+F5`, etc., y Arnold respondió “Era no entendí”. Lección: escribir breve, en lenguaje sencillo, una pregunta a la vez; reservar los pasos técnicos para cuando sean imprescindibles y darlos de a uno.
2. **“No se subió” era ambiguo:** se asumió inicialmente que podía ser el sync a Supabase o la venta; Arnold se refería a la lista de Faltantes. Lección: preguntar primero “¿en qué pantalla o lista no aparece?” antes de revisar versión o sync.
3. **Expectativa sobre Faltantes:** el cliente esperaba que el producto apareciera solo por haberse vendido una vez, aunque siguiera muy por encima del mínimo. Lección: explicar el criterio con un ejemplo numérico simple (stock 21, mínimo 10 → vender 1 deja 20/11 y todavía no es faltante) y reforzarlo en la app (ayuda contextual del “Stock Mínimo Alerta”; renombrar “Stock Bajo” a “Faltantes”, ya propuesto en `docs/OBSERVACIONES.md`).
4. **Supabase es un espejo nocturno:** la venta del día aún no está en Supabase hasta la sincronización de la noche. Lección: aclarar al cliente que Supabase no es en tiempo real o mostrar el estado/último sync en la app.
5. **Mensajes múltiples:** entre las 10:03 y las 11:24 a.m. se enviaron varios mensajes con explicaciones repetidas. Lección: consolidar en 2–3 mensajes breves por atención.
6. **Versión en Millo no verificada explícitamente:** Arnold validó con una prueba pero no confirmó el texto de versión de la barra. Lección: para futuras validaciones pedir una captura de pantalla completa de la app si es posible; si el cliente no maneja códigos, guiarlo con pasos simples.
7. **Fricción del nombre:** el cliente dice “Faltantes” y la app muestra “Stock Bajo”. Ya está identificado como mejora de UX en `docs/OBSERVACIONES.md`.
8. **Actualización sin reinicio completo:** el script `ACTUALIZAR-DESDE-GIT.bat` hace `git pull` e instala dependencias, pero no reinicia el backend; si no se cierran las ventanas negras y se abre de nuevo con `INICIAR-APP.bat`, la app sigue con la lógica anterior. Lección: incluir siempre en las instrucciones “cerrar app → actualizar → abrir con INICIAR-APP.bat → Ctrl+F5”, y pedir confirmación de la versión visible arriba a la derecha. Mejora futura: que el `.bat` de actualización reinicie la app automáticamente.
9. **“Creado en la app” no equivale a “stock asignado”:** productos creados con stock 0 (o cargados antes) aparecían en Faltantes solo por tener `creado_por`. Lección: la regla de faltantes debe basarse en stock asignado/movimientos/ventas, no en quién creó el registro; validar siempre con datos reales y ejemplos del cliente antes de ampliar una regla.
10. **Preguntar con ejemplos concretos:** cuando el cliente reporta “productos que aparecen y no deberían”, pedir 2 o 3 códigos concretos o captura antes de cambiar la regla. En este caso se pudo inferir con los datos (488 productos creados con stock 0 sin movimientos), pero un ejemplo ahorra vueltas.
11. **Voseo rioplatense en mensajes al cliente (corregido por el usuario a las 5:52 p.m.):** se escribieron formas como “hacé”, “cerrá”, “ejecutá”, “abrí”, “presioná”, “probá”, “contame”, “podés”, “escribís”. En Colombia se usa español latino con tú/usted: “haz”, “cierra”, “ejecuta”, “abre”, “presiona”, “prueba”, “cuéntame”, “puedes”, “escribes”. Aplicar en todos los mensajes futuros (también quedó anotado en `AGENTS.md`).

### Notas internas de coordinación
- El usuario indicó que Arnold no entiende mucho de códigos y que se le escriba poco; también que en el PC de Millo hay OpenCode en el escritorio, abierto en la carpeta del proyecto, y que podría usarse con un prompt para diagnóstico si hace falta.
- No se tocaron datos reales de Millo ni de Conga; Supabase `puerto_millo` ya tenía los datos provenientes del PC de Millo (sync 16 y 17 OK).
- En este PC de pruebas el sync a Supabase sigue deshabilitado.

### Referencias
- `docs/HANDOFF.md`: bitácora técnica del 2026-12-18.
- `docs/OBSERVACIONES.md`: pendientes operativos actualizados (faltantes validados y sync OK).
- Commits: `e2178a2` (documentación de la validación).

---

## 2026-12-20 — Punto de Venta: escaneo con pistola

- **Reporte:** Arnold dijo que al pistolear un producto para vender, a veces tiene que repetir el escaneo varias veces.
- **Validación en local (copia `drogueria_millo`; sin tocar datos reales ni procesar ventas):**
  - En el espejo real de Millo (sync id 19, 2026-12-20T02:00:07Z) hay 11 códigos EAN escaneables que devuelven 2 productos por búsqueda parcial: duplicados viejos con sufijo `a` (Savital `7702006208529` vs `7702006208529a`; Medicasp `650240029158` vs `650240029158a`; Fungisterol 200 y 100), Samy con sufijo `#...`, ampolla Biocres, chupo y esparadrapo. El POS mostraba “Producto no encontrado o búsqueda ambigua.” y no agregaba.
  - Carrera de búsquedas: cada tecla disparaba una petición y no se descartaban respuestas viejas; al escanear rápido quedaban hasta 2.098 resultados en el desplegable después de agregar el producto (intermitente).
  - Al repetir un producto ya presente en todas sus presentaciones no se limpiaba el buscador.
- **Corrección (2026-12-20):** `posScannerUtils.js` (nuevo) + `PuntoDeVenta.js`: retraso de 180 ms para sugerencias, descarte de respuestas viejas por ID de petición, Enter lee el valor actual del input, selección automática prefiriendo el único producto con stock o la coincidencia exacta, lista para escoger en caso de duda, y limpieza completa del buscador al agregar/repetir. Pruebas: `posScannerUtils.test.js` (8), `PuntoDeVenta.test.js` (6), `useSearchRefocus.test.js` (6); build OK; prueba real en navegador local con Savital, Medicasp y dos escaneos sincrónicos seguidos (ambos agregados y desplegable en 0).
- **Pendiente:** Arnold debe actualizar (`ACTUALIZAR-DESDE-GIT.bat`), reiniciar con `INICIAR-APP.bat`, Ctrl+F5 y probar; WhatsApp Web pide QR de nuevo, avisarle cuando esté disponible. Ticket abierto hasta su confirmación.
- **Aclaración del 2026-12-20:** el usuario indicó que Arnold había mencionado el foco en otros lados (“solo el foco salía en uno”). Se revisaron todos los buscadores de la app: son 4 (Productos, Punto de Venta, Entradas de Stock y Traslados). Se agregó `useSearchRefocus` también en `EntradasStock.js` y `Traslados.js` (con modal de anulación enfocando su textarea y volviendo al buscador al cerrar). Pruebas de EntradasStock 4/4, PuntoDeVenta 6/6, posScannerUtils 8/8, useSearchRefocus 6/6 y build OK. Queda listo para actualizar en Millo.
- **2026-12-21 12:00 p.m. — “Por Vencer” definido e implementado:** tras varias preguntas concisas, Arnold confirmó: “Debe mostrar los productos que estés por vencer según la fecha asiganada” y “Los que están en cero o sin stock no los debe mostrar”. Regla final: ventana de fecha según `dias_alerta_vencimiento` (como estaba) **y `stock_total > 0`**; contador con la misma regla; “Vencidos” y `alertas/vencimientos` sin cambios. Implementado en `routes/productos.js` + prueba `test/expiring-soon.test.js`; `node --test` 52/52 OK; copia local pasa de 86 a 21; Supabase sync 19 quedaría en 50 de 95. Conversación completa en `docs/REGLA_POR_VENCER.md`.
- **2026-12-23 (retroalimentación de Arnold):**
  - 8:30 a.m.: **“El módulo por vencer ya está mostrando bien los productos”** -> Por Vencer validado en Millo.
  - 8:30 a.m.: “El detalle del cursor se arregló solo en el módulo de ventas” -> se le preguntó en cuáles módulos falta el foco en el buscador.
  - 8:31-8:39 a.m.: nuevas ideas tras revisar gastos y reportes: opción de borrar si hay error al ingresar el pago de una factura; mostrar cuánto hay en efectivo y cuánto en cuentas; que al hacer pagos se descuente. Se le pidió explicar con calma; no se ha implementado nada; pendiente definición y confirmación del usuario (semiautomático).
  - **9:08 a.m. (Arnold):** “Cursor en módulo de entradas, salidas. Manejo dinero en nequi y efectivo, necesito que los gastos del día se vallan descontando del efectivo o nequi según desde donde se allá realizado el pago. Y tener opción de borrar un pago erróneo.”
  - **9:09 a.m. (asistente):** se confirmó el entendido de gastos (efectivo y Nequi, descontar del medio usado, borrar pago erróneo; “lo reviso”) y se preguntó en Entradas de Stock y Traslados después de qué acción no vuelve el cursor al buscador (al elegir producto, al guardar o al entrar).
  - **9:10 a.m. (Arnold):** “En todos esos casos” (el cursor no vuelve al buscador en entradas/salidas al elegir producto, al guardar y al entrar al módulo).
  - **11:05 a.m. (asistente):** se le explicó ajuste en Traslados (1 pistoleada + foco al guardar/cancelar, commit `8a1458e`) y que debe actualizar en Millo (`ACTUALIZAR-DESDE-GIT.bat`, `INICIAR-APP.bat`, Ctrl+F5).
  - **11:21 a.m. (asistente):** se le preguntaron 4 puntos para definir gastos/Nequi.
  - **1:55 p.m. (Arnold):** “El saldo inicial se asigna”.
  - **2:01 p.m. (asistente):** se confirmó que saldo inicial se pone a mano y se preguntó: montos iniciales de Efectivo y Nequi, si al registrar gasto elige Efectivo/Nequi, y si al borrar gasto erróneo se devuelve el saldo. Pendiente respuesta para implementar.

- **23-dic 10:13 p.m. (Arnold):** "La casilla de saldo efectivo y saldo nequi requiere una clave de ingreso para que solo yo pueda asignar el valor y editarlo".
- **2026-12-24 (asistente / implementación):** se protegió la edición de saldos iniciales: solo el administrador (Arnold) ve y puede guardar los campos, escribiendo su clave de administrador (la misma con la que entra a la app); el vendedor solo consulta saldos y registra/edita/borra gastos. Commit `127a16b`. Pendiente que Arnold actualice en Millo y pruebe.
- **2026-12-24 6:33 a.m. (asistente a Arnold):** se le explicó que la casilla de saldo inicial de Efectivo y Nequi ya pide su clave de administrador y los pasos `ACTUALIZAR-DESDE-GIT.bat` → `APLICAR-MIGRACIONES.bat` → `INICIAR-APP.bat` → Ctrl+F5. Sin respuesta todavía.
- **2026-12-24 6:53 a.m. (asistente a Arnold):** se le avisó que además quedaron arreglos en Reportes (ganancia y filtro por hora), Punto de Venta (precio real, stock disponible y aviso si el carrito supera el stock) y alertas de vencimiento con la regla de Por Vencer; actualizar con `ACTUALIZAR-DESDE-GIT.bat`, `INICIAR-APP.bat` y Ctrl+F5, sin migración nueva. Commit `56237e3`. Sin respuesta todavía.
- **2026-12-24 7:50-8:05 a.m. (Arnold, WhatsApp; sesión restablecida con QR):**
  - 7:50 a.m.: “Puedo cambiar la clave de forma manual desde mi pc ?”.
  - 7:52 a.m.: “No me deja ingresar” + foto de Gastos con la alerta `localhost:3000 dice: no existe la relación «saldos_medios_pago»` al guardar saldos iniciales con “Clave de administrador”.
  - 8:05 a.m.: “El punto de venta muestra el precio pero no el stok disponible”.
- **2026-12-24 8:57 a.m. (asistente a Arnold):** se respondió:
  1. La alerta de `saldos_medios_pago` es porque falta aplicar la migración en su PC: cerrar app → `ACTUALIZAR-DESDE-GIT.bat` → `APLICAR-MIGRACIONES.bat` (esperar “Migraciones aplicadas correctamente”) → `INICIAR-APP.bat` → Ctrl+F5.
  2. Verificar arriba a la derecha `v7602f71` (o más nueva); el stock en Punto de Venta salió en la actualización de las 6:53 a.m. y debe verse como etiqueta verde `Stock: N`; si sigue sin verse, enviar captura.
  3. La “clave de administrador” de Gastos es la misma de ingreso a la app; para cambiarla, estando logueado entrar a `http://localhost:3000/cambiar-contrasena` (mínimo 12 caracteres); si la olvidó, ejecutar `node scripts/reset-admin-password.js` en la carpeta de la app.
- **2026-12-24 9:00-9:02 a.m. (Arnold y respuesta):** Arnold respondió “No muestra el stok” y envió foto: “No me deja ingresar la clave para colocar el saldo”. El usuario confirmó que Arnold aún no ha aplicado las migraciones pendientes. Se le explicó que hay 3 migraciones y que `APLICAR-MIGRACIONES.bat` aplica automáticamente las que falten (`20261108_users_security.sql`, `20261202_detalle_venta_costo_unitario.sql`, `20261223_gastos_medio_pago_saldos.sql`); la que causa el error es la de Gastos. Se le dieron pasos exactos con doble clic: cerrar las dos ventanas negras → `ACTUALIZAR-DESDE-GIT.bat` → `APLICAR-MIGRACIONES.bat` (esperar “Migraciones aplicadas correctamente”; debe salir `OK 20261223_gastos_medio_pago_saldos.sql` o `SKIP` si ya estaba; si hay error, enviar foto) → `INICIAR-APP.bat` → Ctrl+F5 y verificar `v77b2ef8`. Se aclaró que el stock del POS se muestra en la lista al buscar y depende de que la app esté actualizada y recargada; si persiste, enviar captura del POS y versión.
- **2026-12-24 9:05 a.m. (Arnold):** “Ya actualice pero sigue igual”.
- **2026-12-24 9:20 a.m. (asistente a Arnold):** se le explicó que la migración de Gastos no se aplicaba porque el archivo fallaba al ejecutarse (BOM) y que el actualizador no la corría; se corrigió en `e8ab552` y ahora el mismo acceso de actualizar del escritorio aplica solas las migraciones pendientes. Pasos enviados: cerrar la app (dos ventanas negras) → doble clic en el mismo acceso de actualizar del escritorio → esperar a que termine y ver en la ventana negra `OK 20261223_gastos_medio_pago_saldos.sql` (o `SKIP` si ya estaba) → abrir la app con `Drogueria Puerto Millo` → Ctrl+F5; verificar versión `ve8ab552` (o más nueva). Se aclaró que no necesita buscar carpetas y que al lado puede aparecer `Aplicar Migraciones Drogueria` (no hace falta abrirlo); si hay error, enviar foto de la ventana negra.
- **2026-12-24 9:40-9:41 a.m. (Arnold):** “Al guardar el saldo y escribir nuevamente sobre la celda debería estar bloqueada”, “Deja modificar”, “El stok del producto no se muestra en el punto de venta”. El primer par de mensajes sugiere que ya pudo guardar saldos (migración aplicada con `e8ab552`) pero las celdas seguían editables; el stock no se veía al escanear porque el POS agrega directo al carrito y solo mostraba el stock en la lista de búsqueda.
- **2026-12-24 9:46 a.m. (asistente a Arnold):** se le confirmó que se estaban corrigiendo ambas cosas: saldo bloqueado tras guardar (se vuelve a editar con clave de administrador) y stock visible también en el carrito al escanear.
- **2026-12-24 9:52 a.m. (asistente a Arnold):** se avisó que las dos correcciones quedaron en `v472f81f` (commit `472f81f`): en Gastos las casillas de saldo inicial quedan bloqueadas tras guardar y para cambiarlas se pulsa “Cambiar saldos iniciales” + clave de administrador; en Punto de Venta el stock aparece debajo del nombre del producto en el carrito (etiqueta verde `Stock: N`) al escanear o agregar. Pasos: cerrar app → mismo acceso de actualizar del escritorio → abrir app → Ctrl+F5 → verificar `v472f81f`. Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
- **2026-12-24 10:23 a.m. (Arnold):** “Lo del stock sigue igual” + foto del Punto de Venta con un producto en el carrito (precio `$21.000`) donde **no se ve** la etiqueta verde `Stock: N` debajo del nombre; la versión del navbar se ve borrosa en la foto y no se pudo leer con certeza. Esto sugiere que el frontend en su PC todavía no tiene `472f81f` (o no se recargó/actualizó).
- **2026-12-24 10:28 a.m. (asistente a Arnold):** se le respondió que en la foto el carrito aún no muestra la etiqueta, que parece faltar la última actualización (`v472f81f`), y se le pidieron los pasos exactos: cerrar la app (dos ventanas negras) → doble clic en el mismo acceso de actualizar del escritorio → esperar a que termine → abrir la app → Ctrl+F5 → verificar arriba a la derecha `v472f81f` (o más nueva) → escanear un producto y ver el recuadro verde `Stock: N` debajo del nombre en el carrito. Si sigue igual, enviar foto de la ventana negra de actualizar y de la versión. Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
- **2026-12-24 10:30-10:31 a.m. (Arnold):** “Sigue igual” y “En el módulo de gastos en una casilla se debe mostrar el saldo total, la suma de nequi y efectivo”.
- **2026-12-24 10:35-10:38 a.m. (asistente / implementación):** se agregó en Gastos la casilla **“Saldo total”** (tarjeta) que muestra la suma de `saldo_actual` de Efectivo + Nequi y se actualiza al guardar saldos, registrar/editar/borrar gastos; commit `6781992`. Pruebas frontend 7 suites / 38 pruebas OK; `fronted npm run build` OK; backend 63/63 OK.
- **2026-12-24 10:38 a.m. (asistente a Arnold):** se le avisó que la casilla “Saldo total” quedó en `v6781992` y, sobre el stock, se le pidió confirmar exactamente qué versión le aparece arriba a la derecha (después de la `v`, por ejemplo `v472f81f` o `v8dc8f3c`); si no dice `v472f81f` o más nueva, cerrar las dos ventanas negras, ejecutar el mismo acceso de actualizar del escritorio, esperar, abrir la app y Ctrl+F5; luego verá “Saldo total” en Gastos y la etiqueta verde `Stock: N` en el carrito. Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
- **2026-12-24 10:42 a.m. (Arnold):** “Mira la version” + foto de la barra superior del POS. Al ampliarla se lee `admin (Admin) · va8fc84c`: Arnold está en `a8fc84c` (docs de las 9:22), anterior a `472f81f` (9:51) y `6781992` (10:35). Por eso no tenía saldos bloqueados, ni stock en el carrito, ni saldo total. La actualización que hizo a las ~9:20–9:30 solo alcanzó a incluir `e8ab552`/`a8fc84c`.
- **2026-12-24 10:46 a.m. (asistente a Arnold):** se le confirmó que su versión visible es `va8fc84c` (antigua) y se le pidieron pasos de nuevo con el mismo acceso del escritorio, esperando “ACTUALIZACION COMPLETADA”, abrir app, Ctrl+F5 y verificar `v5f2f138` (o más nueva; los arreglos están desde `v6781992`). Se le indicó que con esa versión ya verá saldos bloqueados, casilla “Saldo total” y recuadro verde `Stock: N` en el carrito. Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
- **2026-12-24 10:49-10:50 a.m. (Arnold):** “No me deja actualizar” + foto de la ventana de `Actualizar Drogueria App`: `Hay cambios locales sin commitear. Auto-deploy cancelado.` / `M package-lock.json`.
- **2026-12-24 10:52-10:54 a.m. (asistente / fix):** se corrigió `scripts/auto-deploy.js` (`fb703fd`) para que, si el único cambio local está en `package-lock.json` o `fronted/package-lock.json` (generados por `npm install`), los restaure con `git checkout HEAD --` y continúe en vez de cancelar; cualquier otro cambio local sigue cancelando. Tests `auto-deploy` 7/7.
- **2026-12-24 10:54 a.m. (asistente a Arnold):** se le explicó que el actualizador se cancela por `package-lock.json` modificado localmente y se le dieron pasos únicos para destrabar: cerrar la ventana/app → Windows+R → `cmd` → `cd %USERPROFILE%\drogueria-app` → `git checkout -- package-lock.json` → cerrar ventana → ejecutar `Actualizar Drogueria App` (S) → abrir app → Ctrl+F5 → verificar `vfb703fd` (o más nueva). Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
- **2026-12-24 10:59-11:01 a.m. (Arnold y respuesta):** “Actualizo igual escribiendo S ?” → se le confirmó que sí, después de hacer el paso de `cmd`/`git checkout -- package-lock.json`; luego Arnold: “Escribo S y le doy enter pero no actualiza”.
- **2026-12-24 11:03-11:04 a.m.:** se le pidió foto de la ventana tras escribir S y se le dieron pasos alternativos directos en `cmd` (`git checkout -- package-lock.json`, `git pull`); Arnold envió foto donde sigue apareciendo `Hay cambios locales sin commitear. Auto-deploy cancelado. / M package-lock.json`, es decir, todavía no se había ejecutado el paso de `git checkout` en la carpeta de la app.
- **2026-12-24 11:07 a.m. (asistente a Arnold):** se le explicó paso a paso con teclas: cerrar ventana → Windows+R (o buscar `cmd`) → `cmd` → `cd %USERPROFILE%\drogueria-app` → `git checkout -- package-lock.json` → `git pull` (esperar `Fast-forward`) → cerrar ventana → abrir app → Ctrl+F5 → verificar `vfb703fd`; si sale algo en rojo, enviar foto. Mensaje verificado en el chat de Arnold con cuadro de texto vacío. Pendiente su confirmación.
- **Pendiente:** confirmación de Arnold tras destrabar la actualización con `vfb703fd` o más nueva (saldo total, saldos bloqueados y stock visible en el carrito); montos iniciales de Efectivo/Nequi.
