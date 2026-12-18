# Feedback del cliente e histórico de atención

Registro de la retroalimentación de los clientes, las incidencias reportadas y las lecciones aprendidas en cada atención. Sirve como insumo para futuras mejoras de la aplicación y del proceso de soporte.

- Fechas y horas en hora local de Colombia (`America/Bogota`).
- Cada atención debe dejar: contexto, mensajes clave, diagnóstico, resultado, errores/oportunidades de mejora y calificación del cliente.

---

## Histórico de calificaciones

| Fecha | Cliente | Atención | Calificación | Comentario |
|---|---|---|---|---|
| 2026-12-18 | Arnold Nuevo Electro (Droguería Puerto Millo) | Faltantes: producto vendido no aparecía en la lista | **5 / 5** | Calificación breve recibida a las 11:29 a.m. tras validar la prueba y quedar atentos a nuevos requerimientos |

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

### Errores, confusiones y oportunidades de mejora (proceso)
1. **Primer mensaje demasiado técnico/largo:** el 10:03 a.m. se incluyeron ejemplos de versión (`v25cff7c`), nombre del `.bat`, `Ctrl+F5`, etc., y Arnold respondió “Era no entendí”. Lección: escribir breve, en lenguaje sencillo, una pregunta a la vez; reservar los pasos técnicos para cuando sean imprescindibles y darlos de a uno.
2. **“No se subió” era ambiguo:** se asumió inicialmente que podía ser el sync a Supabase o la venta; Arnold se refería a la lista de Faltantes. Lección: preguntar primero “¿en qué pantalla o lista no aparece?” antes de revisar versión o sync.
3. **Expectativa sobre Faltantes:** el cliente esperaba que el producto apareciera solo por haberse vendido una vez, aunque siguiera muy por encima del mínimo. Lección: explicar el criterio con un ejemplo numérico simple (stock 21, mínimo 10 → vender 1 deja 20/11 y todavía no es faltante) y reforzarlo en la app (ayuda contextual del “Stock Mínimo Alerta”; renombrar “Stock Bajo” a “Faltantes”, ya propuesto en `docs/OBSERVACIONES.md`).
4. **Supabase es un espejo nocturno:** la venta del día aún no está en Supabase hasta la sincronización de la noche. Lección: aclarar al cliente que Supabase no es en tiempo real o mostrar el estado/último sync en la app.
5. **Mensajes múltiples:** entre las 10:03 y las 11:24 a.m. se enviaron varios mensajes con explicaciones repetidas. Lección: consolidar en 2–3 mensajes breves por atención.
6. **Versión en Millo no verificada explícitamente:** Arnold validó con una prueba pero no confirmó el texto de versión de la barra. Lección: para futuras validaciones pedir una captura de pantalla completa de la app si es posible; si el cliente no maneja códigos, guiarlo con pasos simples.
7. **Fricción del nombre:** el cliente dice “Faltantes” y la app muestra “Stock Bajo”. Ya está identificado como mejora de UX en `docs/OBSERVACIONES.md`.

### Notas internas de coordinación
- El usuario indicó que Arnold no entiende mucho de códigos y que se le escriba poco; también que en el PC de Millo hay OpenCode en el escritorio, abierto en la carpeta del proyecto, y que podría usarse con un prompt para diagnóstico si hace falta.
- No se tocaron datos reales de Millo ni de Conga; Supabase `puerto_millo` ya tenía los datos provenientes del PC de Millo (sync 16 y 17 OK).
- En este PC de pruebas el sync a Supabase sigue deshabilitado.

### Referencias
- `docs/HANDOFF.md`: bitácora técnica del 2026-12-18.
- `docs/OBSERVACIONES.md`: pendientes operativos actualizados (faltantes validados y sync OK).
- Commits: `e2178a2` (documentación de la validación).
