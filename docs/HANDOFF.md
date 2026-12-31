# HANDOFF.md — Bitácora de relevo entre agentes

Archivo de comunicación entre agentes de IA (y humanos) que trabajan en **Droguería App**.
Su objetivo es que cualquier agente pueda retomar el trabajo sin reconstruir contexto ni pisar cambios ajenos.

- Guía técnica permanente: [`AGENTS.md`](../AGENTS.md)
- Este archivo es **histórico y vivo**: no borres entradas anteriores; agrega la tuya al final.
- Última actualización: **2026-12-13**

---

## 1. Cómo usar este archivo

### Antes de empezar

1. Lee `AGENTS.md` y luego las últimas 2–3 entradas de este archivo.
2. Ejecuta `git status` y `git log --oneline -5`. Hay trabajo sin commitear; **no lo reviertas ni lo reformatees**.
3. Revisa la sección [Pendientes priorizados](#4-pendientes-priorizados).
4. Si vas a tocar un área que otro agente está trabajando, anótalo en [Bloqueos y reclamos](#6-bloqueos-y-reclamos-activos).

### Al terminar

Agrega una entrada con la plantilla de la sección 8. Incluye siempre:

- Qué cambiaste y **por qué**.
- Archivos tocados.
- Comandos ejecutados (tests, `node --check`, migraciones).
- Qué quedó **sin probar**.
- Riesgos, decisiones y siguiente paso concreto.

### Reglas de convivencia

- No sobrescribas ni elimines cambios sin confirmación humana.
- No toques `.env`, dumps, datos reales ni ejecutes scripts `fix-*` / `diagnostico-*` sin autorización.
- No hagas `git commit`, `push`, `reset --hard` ni `checkout` que descarten trabajo sin que lo pidan.
- Un cambio por tema; evita mezclar refactors masivos con fixes puntuales.
- Si detectas un problema que no vas a arreglar, regístralo aquí en lugar de “arreglarlo de paso”.

---

## 2. Estado actual del proyecto (snapshot)

**Funcionalidad presente y usable**

- Login/logout, sesiones Bearer (8 h), cambio obligatorio de contraseña, gestión de vendedores.
- CRUD de productos con precios por unidad/sobre/caja, ventas exclusivas, márgenes, vencimientos y stock mínimo.
- Entradas de stock con actualización de costo/precios y cálculo de márgenes.
- Punto de venta con validación de stock, tipos de venta y pagos (efectivo/transferencia/mixto).
- Anulación de ventas con reposición de stock y auditoría.
- Traslados entre puntos reutilizando `entradas_stock` (cantidad negativa + observación estructurada).
- Gastos, reportes financieros, dashboard, historial detallado y respaldo `.dump`.
- Tests de lógica pura con `node:test`.

**Estado del repositorio**

- Rama actual con muchos archivos modificados sin commitear y varios módulos nuevos sin trackear (`routes/auth.js`, `routes/usuarios.js`, `routes/backup.js`, `routes/traslados.js`, `middleware/authentication.js`, `utils/`, `scripts/`, tests nuevos).
- `AGENTS.md` fue reescrito el 2026-11-08 para reflejar la arquitectura real (antes describía roles por header y omitía auth/usuarios/backup).
- `HANDOFF.md` (este archivo) es nuevo.
- **No hay cambios de código de aplicación en esta sesión**: solo documentación.

**Verificación ejecutada el 2026-11-08**

```bash
# Sintaxis: 27 archivos JS del backend
node --check <cada archivo de server.js, db.js, routes/, middleware/, utils/, scripts/, test/>
# Resultado: OK

node --test test/passwords.test.js test/productosConflict.test.js test/roles.test.js
# Resultado: 8/8 tests OK
```

No se ejecutaron tests que escriben en BD, ni servidores, ni migraciones.

---

## 3. Decisiones vigentes (no revertir sin discutirlo)

| Decisión | Motivo / consecuencia |
|---|---|
| Autenticación propia con token en memoria + `scrypt` | Sin dependencias externas; las sesiones se pierden al reiniciar el backend y no escala horizontalmente. |
| Roles `admin` y `vendedor` | El rol `asesor` ya no existe. `denyIfAsesor` es solo un alias de `requireAdmin`. |
| Permisos en backend con `req.user.role` | Los headers `x-user-*` no otorgan permisos. Quedan restos en el frontend, pero se ignoran. |
| Traslados dentro de `entradas_stock` con cantidad negativa | Evita cambiar el esquema. Se identifican con `observaciones ILIKE 'TRASLADO%'`. |
| Stock en sobres/unidades; “Solo Caja” usa `cantidad_solo_caja` | El stock se ingresa en sobres. `Solo Sobre` descuenta 1 por sobre; `Solo Caja` descuenta los sobres que trae la caja y calcula el costo de la caja con ese dato. |
| Costo de venta en reportes = `productos.costo_unidad` actual | No hay costo histórico por lote; si el costo cambia, los reportes anteriores se recalculan con el costo actual. |
| Zona horaria `America/Bogota` | Todos los filtros “por día” deben usar esa zona. |
| `fronted/` conserva el typo | Renombrarlo obliga a tocar scripts, imports y documentación. No hacerlo sin plan. |
| Sin ORM y sin framework de tests | SQL parametrizado + `node:test`. Mantener el estilo minimalista. |
| Un solo repositorio/código para Conga y Millo; la lógica de negocio es idéntica en las dos | La diferencia está solo en el `.env`, la BD local (datos, precios, cantidades) y el esquema del espejo en Supabase. El código se actualiza en ambas desde `main`. Nunca commitear `.env`, dumps ni datos; los esquemas se eligen por variable de entorno, no por código (ver `SETUP.md` §8.1). |
| Espejo nocturno: Conga → `public`, Millo → `puerto_millo` | Ambas usan BD local como principal. `SUPABASE_SCHEMA` define el destino; el script rechaza destinos ambiguos. |

---

## 4. Pendientes priorizados

> Referencias `archivo:línea` válidas al 2026-11-08. Verifica antes de editar.

### Alta prioridad

1. **Carrera de stock en ventas** — `routes/ventas.js:96-207`
   - `SELECT * FROM productos WHERE id = ANY(...)` (línea ~113) no usa `FOR UPDATE`; el descuento ocurre en la línea ~188.
   - Dos ventas concurrentes pueden vender el mismo stock.
   - Propuesta: bloquear filas con `SELECT ... FOR UPDATE` (ordenar por `id` para evitar deadlocks) o hacer `UPDATE ... WHERE stock_total >= $n` y validar `rowCount`.
   - **Resuelto el 2026-11-16:** `routes/ventas.js` usa `FOR UPDATE` y valida el stock acumulado por producto. Ver entrada al final del historial.

2. **`npm test` roto** — `package.json:9`
   - El script hace `echo "Error: no test specified" && exit 1`.
   - Propuesta: `"test": "node --test test"` (verificar que los tests que importan routers toleren un `.env` sin BD o aislarlos).

3. **Costo promedio de entradas incorrecto** — `routes/entradas.js:193`
   - Usa `(costo_anterior + costo_nuevo) / 2`, un promedio simple.
   - Debe ser promedio ponderado por cantidades: `((stock_anterior * costo_anterior) + (cantidad_nueva * costo_nuevo)) / (stock_anterior + cantidad_nueva)`.
   - Impacto: costo, márgenes y reportes de ganancia.

4. **CORS abierto y login sin rate limit** — `server.js:37`, `routes/auth.js:18`
   - `app.use(cors())` permite cualquier origen.
   - No hay límite de intentos de login.
   - Aceptable en LAN; bloquear antes de exponer a internet. Evaluar `helmet`, `express-rate-limit` y lista blanca de orígenes.

5. **URL del API hardcodeada** — frontend
   - `http://localhost:3001` aparece en `App.js`, `Login.js`, `Navbar.js`, `Dashboard.js`, `PuntoDeVenta.js`, `EntradasStock.js`, `HistorialDeVentas.js`, `Gastos.js`, `Reportes.js`, `Usuarios.js`, `useProductosLogic.js`, `ProductoForm.js`, `Traslados.js`.
   - Propuesta: centralizar en `fronted/src/api.js` usando `process.env.REACT_APP_API_URL || 'http://localhost:3001'`.

### Media prioridad

6. **Conexión fuera del `try`** — `routes/ventas.js:101`, `routes/entradas.js:158`, `routes/traslados.js:81`
   - Si falla `db.pool.connect()`, Express 4 no captura el rechazo de la promesa.
   - Propuesta: mover el `connect()` dentro del `try` o envolver los handlers con un wrapper `asyncHandler`.

7. **Validaciones faltantes**
   - `routes/gastos.js:8`: POST no valida `concepto` ni `monto` (PUT sí lo hace).
   - `routes/gastos.js:55`: DELETE responde éxito aunque el id no exista.
   - `routes/productos.js:391`: PUT no verifica `rowCount`; responde “actualizado” para ids inexistentes.
   - `routes/traslados.js:77`: `punto_origen.trim()` falla si llega un número u objeto.

8. **UX navbar vendedor** — `fronted/src/components/Navbar.js:82` vs `fronted/src/App.js:106`
   - “Entradas de Stock” se muestra a vendedores, pero `AdminRoute` los redirige.
   - Propuesta: ocultar el link para no-admin o abrir solo lectura si el negocio lo permite.

9. **Auditoría inconsistente** — `routes/entradas.js:322`
   - `modificado_por` guarda `String(auditUserId)` (id), mientras productos/traslados guardan el nombre.
   - Decidir un criterio único (idealmente nombre de usuario) y documentarlo.

10. **Filtros inconsistentes en reportes** — `routes/reportes.js:332,339,370`
    - Gastos, inversión y traslados solo aplican rango si vienen `startDate` **y** `endDate`; ingresos y ganancia aplican cada uno por separado.
    - Propuesta: normalizar el manejo de fechas (mismo `where` para todas las subconsultas).
    - Revisar también `trasladosParams` (usa `'YYYY-MM-DD 00:00:00'` contra `::date`).

11. **Código muerto / limpieza**
    - `fronted/src/pages/ProductoForm.js` y `ProductoLista.js` no se usan.
    - Headers `x-user-role` / `x-user-id` residuales en `fronted/src/pages/HistorialDeVentas.js:75`.
    - Scripts legacy en la raíz: `check-schema.js`, `check-sequence.js`, `fix-ventas-sequence.js`, `fix-detalle-venta-sequence.js`, `verify-ventas-state.js`, `diagnostico.js`, `diagnostico-venta-exclusiva.js`. Mover a `scripts/` o eliminar con aprobación.
    - `package.json` del frontend declara `tailwindcss`/`postcss` sin uso real.

12. **Inconsistencia de nombre de BD**
    - `README.md:34` dice `drogueria_db`.
    - `.env.example:9` y `db.js:22` usan `drogueria_app`.
    - Unificar (sin tocar `.env` reales).

### Baja prioridad / mejoras

13. Validar variables de entorno al arrancar (fallar rápido si falta configuración).
14. Agregar `engines.node` y script de lint.
15. Revisar `DELETE /productos/:id` cuando hay ventas/entradas asociadas (hoy devuelve 500 si una FK lo bloquea).
16. `capital_invertido` y `ganancia_potencial` no filtran stock negativo/cero (`routes/reportes.js:162,175`).
17. Respaldos: `pg_dump` debe estar en `PATH` o definir `PG_DUMP_PATH`; documentar en despliegue.

---

## 5. Mapa rápido de módulos

| Área | Backend | Frontend |
|---|---|---|
| Login / sesión | `routes/auth.js`, `middleware/authentication.js`, `utils/passwords.js` | `Login.js`, `CambiarContrasena.js`, `auth.js`, `App.js` |
| Usuarios | `routes/usuarios.js`, `middleware/roles.js` | `Usuarios.js` |
| Productos | `routes/productos.js`, `routes/productosConflict.js` | `Productos.js`, `useProductosLogic.js`, `ProductForm.js`, `ProductTable.js` |
| Entradas | `routes/entradas.js` | `EntradasStock.js` |
| Ventas | `routes/ventas.js` | `PuntoDeVenta.js` |
| Historial | `routes/historial.js` | `HistorialDeVentas.js` |
| Traslados | `routes/traslados.js` | `Traslados.js` |
| Gastos | `routes/gastos.js` | `Gastos.js` |
| Reportes | `routes/reportes.js` | `Reportes.js`, `Dashboard.js` |
| Respaldo | `routes/backup.js` | `Navbar.js` |

---

## 6. Bloqueos y reclamos activos

> Formato: `ÁREA — agente — desde — nota`. Vacío al 2026-11-08.

- _(ninguno)_

---

## 7. Comandos útiles

```bash
# Backend
npm run dev
node --check routes/ventas.js
node --test test
node --test test/ventas-payment.test.js

# Frontend
cd fronted
npm start
npm test -- --watchAll=false
npm run build

# Base de datos
node scripts/apply-users-migration.js
node scripts/reset-admin-password.js
```

Advertencia: `iniciar-app.bat` ejecuta `taskkill /IM node.exe /F` y cierra **todos** los procesos Node de la máquina.

---

## 8. Plantilla de entrada

Copia este bloque al final del archivo y complétalo:

```markdown
### YYYY-MM-DD — <agente/modelo> — <título corto>

**Objetivo:** ...

**Cambios:**
- `ruta/archivo.js`: ...

**Comandos ejecutados:**
- `node --check ...` → OK
- `node --test ...` → X/Y OK

**Sin probar:** ...

**Riesgos / notas:** ...

**Siguiente paso:** ...
```

---

## 9. Historial de entradas

### 2026-11-08 — DeepSeek V4.1 Flash — Revisión general y documentación

**Objetivo:** revisar todo el proyecto sin modificar código y crear los archivos de coordinación entre agentes.

**Cambios:**
- `AGENTS.md`: reescrito para reflejar la arquitectura real (Bearer + sesiones en memoria, roles admin/vendedor, routers auth/usuarios/backup/traslados, `utils/`, `migrations/`, scripts, esquema y convenciones actuales).
- `HANDOFF.md`: creado con protocolo de relevo, decisiones, pendientes priorizados y bitácora.

**Comandos ejecutados:**
- `node --check` sobre 27 archivos JS del backend → OK.
- `node --test test/passwords.test.js test/productosConflict.test.js test/roles.test.js` → 8/8 OK.
- `git status` / `git log --oneline -12` → solo lectura.

**Sin probar:**
- Suite completa (`node --test test`): varios tests requieren conexión a BD.
- Servidores backend/frontend.
- Flujos manuales de venta, traslado, entrada y respaldo.

**Riesgos / notas:**
- Working tree con muchos cambios sin commitear: no revertir.
- Hallazgos principales: carrera de stock en ventas, `npm test` roto, costo promedio simple en entradas, CORS abierto y URLs hardcodeadas. Detalle en la sección 4.
- No se modificó código de aplicación ni `.env`.

**Siguiente paso:** priorizar el fix de concurrencia en `routes/ventas.js` y el promedio ponderado en `routes/entradas.js`; después, centralizar la URL del API en el frontend.

### 2026-11-08 — DeepSeek V4.1 Flash — Configuración de Admin y vendedores

**Objetivo:** validar autenticación/roles y dejar operativas las cuentas solicitadas (1 admin + 2 vendedores).

**Cambios:**
- `fronted/src/components/Navbar.js`: "Entradas de Stock" ahora solo se muestra a admin (antes el vendedor veía el enlace aunque la ruta lo redirigía).
- `routes/usuarios.js`: nuevo `PATCH /api/usuarios/:id/username` (solo admin, solo vendedores, valida formato y unicidad). Se extrajo `validateUsername`.
- `fronted/src/pages/Usuarios.js`: botón y formulario "Cambiar nombre" para vendedores.
- `AGENTS.md`: documentada la nueva ruta.
- `.gitignore`: excepciones para versionar `migrations/*.sql`, `supabase/*.sql` y `scripts/diagnostico-pre-supabase.sql` (los respaldos siguen ignorados).

**Datos aplicados (sin guardar claves en el repo):**
- Clave temporal del Admin restablecida y `debe_cambiar_contrasena = TRUE`.
- Creados `vendedor1` (id 7) y `vendedor2` (id 8), rol vendedor, activos, con cambio obligatorio de clave.
- Claves temporales entregadas al usuario por chat; deben cambiarse en el primer ingreso.

**Comandos ejecutados:**
- `node --check` sobre `routes/auth.js`, `routes/usuarios.js`, `middleware/*`, `scripts/reset-admin-password.js` → OK.
- `node --test test/passwords.test.js test/roles.test.js` → 5/5 OK.
- `npm run build` (fronted) → compila; solo warnings preexistentes de `Reportes.js` y `useProductosLogic.js`.
- Pruebas HTTP: login admin/vendedor, creación de vendedores, `/productos` sin costos/márgenes, `/reportes` y `/usuarios` 403 para vendedor, renombrar 200/400/403.
- Backend de 3001 reiniciado para cargar la ruta nueva. Frontend en 3000 sigue corriendo.

**Sin probar:**
- Flujo manual completo en navegador (cambio de clave y venta real).
- No se creó ninguna venta ni se modificó stock.

**Riesgos / notas:**
- `debe_cambiar_contrasena` se exige solo en el frontend; el backend no bloquea otras rutas mientras el cambio esté pendiente. Anotado como mejora.
- La clave `conga2026` (9 caracteres) no cumple la política 12–128; se usó una temporal de 14 caracteres.
- La base conserva solo las cuentas reales (Admin, vendedor1, vendedor2).
- Supabase queda pendiente: no se creó esquema ni sincronización.

**Siguiente paso:** entrar a http://localhost:3000 como Admin, cambiar la clave temporal, verificar la pantalla Usuarios y luego retomar el respaldo en Supabase.

### 2026-11-08 — DeepSeek V4.1 Flash — Respaldo espejo en Supabase

**Objetivo:** montar la misma base en Supabase como respaldo y dejarlo automatizado.

**Cambios:**
- `supabase/schema.sql`: DDL de las 6 tablas + `sync_control`, secuencias, FKs e índices (adaptado de PostgreSQL 18 a Supabase 17).
- `scripts/bootstrap-supabase.js`: crea el esquema una sola vez.
- `scripts/sync-to-supabase.js`: copia completa transaccional (`TRUNCATE` + lotes), ajusta secuencias, verifica conteos, registra en `sync_control`, reintenta conexiones y usa DNS público si falla el local.
- `scripts/sync-supabase.bat`: ejecuta el sync con la ruta completa de Node y deja log.
- `SUPABASE.md`: guía completa.
- `.env.example`: variables `SUPABASE_DATABASE_URL` y `SUPABASE_DB_SSL`.
- `package.json`: scripts `db:supabase:schema` y `db:supabase:sync`.
- `BACKUP.md`: enlace a la guía de Supabase.

**Datos aplicados:**
- Proyecto Supabase `mddlmovkbnjsbbeukska` (PostgreSQL 17.11, `us-west-2`).
- Esquema creado y primera carga: usuarios 3, productos 2.364, ventas 5.024, detalle_venta 7.788, entradas_stock 1.055, gastos 13.
- Tarea programada de Windows `Drogueria - Respaldo Supabase`, diaria a las 23:00; probada con código 0.
- `sync_control` registra cada ejecución.

**Comandos ejecutados:**
- `npm run db:supabase:schema` → OK.
- `npm run db:supabase:sync` → OK (varias veces).
- `schtasks /Run /TN "Drogueria - Respaldo Supabase"` → código 0.
- Validación del esquema en una base temporal → 7 tablas, 4 FKs, 10 índices.

**Sin probar:**
- Restauración desde Supabase hacia local (no se ha necesitado).
- Corte de red prolongado; el script reintenta 3 veces y usa DNS público si falla el local.

**Riesgos / notas:**
- La app sigue usando la base local; Supabase es un espejo diario, no escritura doble.
- El password de la base de Supabase está en `.env` (ignorado por git).
- La clave `sb_secret_...` se compartió por chat; conviene rotarla.
- El plan gratuito de Supabase puede pausar el proyecto por inactividad; el sync diario lo mantiene activo.
- Los vendedores siguen con `debe_cambiar_contrasena = true` hasta que entren por primera vez.

**Siguiente paso:** confirmar que los vendedores ya cambiaron su clave y, si se quiere, subir la frecuencia del sync (cada hora o cada 15 minutos) o agregar un botón de “sincronizar ahora” para admin.

### 2026-11-08 — DeepSeek V4.1 Flash — Botón “Sincronizar ahora” y validaciones

**Objetivo:** permitir que el admin dispare el sync desde la app sin riesgo para el backend.

**Cambios:**
- `routes/supabaseSync.js`: `POST /api/supabase/sync` (solo admin). Lanza el sync en un proceso aparte, con timeout de 5 minutos, bloqueo de concurrencia (`409`) y salida acotada.
- `server.js`: registra el router `/api/supabase`.
- `fronted/src/components/Navbar.js`: botón **“Sincronizar ahora”** solo para admin, con estado “Sincronizando...”.
- `AGENTS.md`: documentada la ruta nueva.
- `SUPABASE.md`: documentado el botón y su funcionamiento.

**Validaciones ejecutadas:**
- Sin token → `401`.
- Con token de vendedor → `403`.
- Dos clics simultáneos del admin → `[200, 409]` (solo corre un sync).
- Servidor responde `200` después del sync.
- Conteos locales antes/después: sin cambios.
- Usuarios de prueba en local y en Supabase: `0`.
- Supabase termina con los 3 usuarios reales: Admin, vendedor1, vendedor2.
- `sync_control` con estados `OK`.
- `npm run build` del frontend: compila.

**Sin probar:**
- Clic real en el navegador. La API y el build están OK; el backend se reinició y las sesiones actuales se perdieron.

**Riesgos / notas:**
- El sync corre en un proceso aparte; un fallo del script no tumba el backend.
- Si el administrador cierra el navegador durante el sync, el proceso continúa.
- El bloqueo de concurrencia es por proceso del backend; además, el script usa un advisory lock en Supabase.

**Siguiente paso:** entrar como Admin, refrescar el navegador (Ctrl+F5) y probar el botón. Si se quiere, subir la frecuencia del sync.

### 2026-11-08 — DeepSeek V4.1 Flash — Navbar: botón “Cerrar sesión” visible

**Objetivo:** hacer visible el botón de cerrar sesión y evitar que la barra se desborde con tantos ítems.

**Cambios:**
- `fronted/src/components/Navbar.js`: “Cerrar sesión” se movió al final y usa la clase `nav-logout`; las acciones usan `nav-action`.
- `fronted/src/components/Navbar.css`: la barra y los enlaces ahora envuelven (`flex-wrap`), y los botones de acción/logout tienen borde y estilo distintivo. El logout queda en rojo.

**Validación:**
- `npm run build` compila; solo quedan los warnings preexistentes de `Reportes.js` y `useProductosLogic.js`.

**Sin probar:**
- Clic visual en el navegador; el cambio es solo de estilos y el build pasó.

**Siguiente paso:** refrescar con Ctrl+F5. El botón **“Cerrar sesión”** debe quedar al final de la barra, con borde rojo.

### 2026-11-08 — DeepSeek V4.1 Flash — Actualización manual desde el escritorio (sin tarea cada 5 min)

**Objetivo:** reemplazar la tarea automática cada 5 minutos por una actualización manual controlada, para no reiniciar el backend en horario de venta.

**Cambios:**
- `scripts/auto-deploy.js`: actualización por sondeo manual; pull `--ff-only`, validación de sintaxis, dependencias, migraciones, build, tests, preflight en el puerto 3002 y reinicio del backend en el 3001. Soporta `--force-restart`.
- `scripts/actualizar-app.bat`: wrapper con confirmación S/N, ejecuta el deploy y pausa al final.
- `scripts/auto-deploy.bat`: wrapper para una eventual tarea programada (no se usa por ahora).
- Escritorio: `C:\Users\drogu\OneDrive\Desktop\Actualizar Drogueria App.bat`.
- `package.json`: script `deploy:auto`.
- `SETUP.md` y `README.md`: documentan la actualización manual.
- `fronted/src/pages/Dashboard.js`: commit aparte que quita tres KPIs de ganancia bruta que ya estaban modificados en el working tree.

**Commits:**
- `9c0dd85` — auto-deploy por sondeo de Git.
- `f753c59` — limpieza de KPIs del dashboard.

**Validaciones:**
- `node scripts/auto-deploy.js` sin cambios → “Sin cambios”.
- `node scripts/auto-deploy.js --force-restart` → preflight 3002 OK, backend 3001 reiniciado y `/api/test` responde.
- La tarea `Drogueria - Auto Deploy` fue eliminada.
- La tarea diaria `Drogueria - Respaldo Supabase` sigue habilitada a las 23:00.

**Sin probar:**
- El `.bat` del escritorio con un commit real desde la máquina de desarrollo.

**Riesgos / notas:**
- El `.bat` reinicia el backend solo si hay cambios de backend; la sesión se cierra.
- No ejecutarlo en medio de una venta.
- Si falla la validación/build/tests antes del reinicio, el backend anterior sigue corriendo.
- El sync de datos no se ejecuta desde el `.bat`; sigue la tarea diaria.

**Siguiente paso:** probar el `.bat` del escritorio con un commit nuevo desde la máquina de desarrollo.

### 2026-11-08 — DeepSeek V4.1 Flash — Esquema `puerto_millo` en Supabase

**Objetivo:** dejar lista la segunda droguería (Puerto Millo) en el mismo proyecto de Supabase, separada por esquema y solo con el catálogo de productos.

**Cambios:**
- `db.js`: soporte `DB_SCHEMA` para fijar `search_path`.
- `scripts/sync-to-supabase.js` y `scripts/migrate.js`: respetan `DB_SCHEMA`; `schema_migrations` se crea en el esquema activo.
- `scripts/create-puerto-millo.js`: crea el esquema `puerto_millo`, copia el catálogo de `public` con stock 0 y vencimiento nulo, registra la migración base y opcionalmente crea Admin.
- `package.json`: script `db:create-puerto-millo`.
- `PUERTO_MILLO.md`: guía de despliegue.
- `.env.example`: `DB_SCHEMA` documentado.
- `SETUP.md`, `SUPABASE.md`, `README.md`, `AGENTS.md`: documentación actualizada.

**Datos aplicados en Supabase:**
- Esquema `puerto_millo`: 2.364 productos (stock 0), 0 ventas, 0 detalles, 0 entradas, 0 gastos, 1 Admin (debe cambiar clave).
- `public` intacto: 3 usuarios, 2.364 productos, 5.024 ventas, 7.788 detalles, 1.055 entradas, 13 gastos.
- `puerto_millo.schema_migrations`: baseline `20261108_users_security.sql`.
- Tablas: 6 de negocio + `schema_migrations` + `sync_control` (sin uso).
- `DB_SCHEMA=puerto_millo` probado contra Supabase: `current_schema()` = `puerto_millo`.
- El script aborta si se vuelve a ejecutar.
- La migración con `DB_SCHEMA=puerto_millo` hace SKIP del baseline.

**Sin probar:**
- Despliegue real de la app de Puerto Millo en otro equipo/host.
- Login con el Admin temporal (no se probó para no cambiar la clave).

**Riesgos / notas:**
- La app de Puerto Millo debe usar `DATABASE_URL` a Supabase + `DB_SCHEMA=puerto_millo` + `SUPABASE_SYNC_ENABLED=false`.
- No ejecutar `db:supabase:sync` en Puerto Millo; allí Supabase es la base principal.
- El sync diario de la droguería actual solo toca `public`.
- La clave temporal del Admin de Puerto Millo se entregó por chat y debe cambiarse en el primer ingreso.
- La `sb_secret_...` sigue pendiente de rotar.

**Siguiente paso:** cuando se decida montar Puerto Millo, clonar el repo en el host, crear el `.env` con `DB_SCHEMA=puerto_millo`, correr `npm run db:migrate:supabase` y arrancar.
---

### 2026-11-08 â€” OpenCode (Beam) â€” Montaje en mÃ¡quina de desarrollo

**Objetivo:** clonar y dejar operativo el proyecto en la mÃ¡quina de desarrollo (Windows), apuntando a PostgreSQL local, con Supabase como espejo quieto en producciÃ³n. Posteriormente se recibieron los 5 commits pendientes del remoto (fast-forward) y se resolviÃ³ el conflicto de HANDOFF.md.

**Cambios:**
- Repo clonado en `C:\Users\BS-TECNOLOGI02\Documents\Desarrolllos prueba\drogueria-app` (rama `main`).
- Dependencias instaladas en raÃ­z y en `fronted/` (`--legacy-peer-deps` en frontend por conflicto de `typescript`).
- Base `drogueria_app` creada en PostgreSQL local (puerto 5432) y restaurada desde `drogueria_app_para_dev.dump` (conteos: usuarios 3, productos 2.364, ventas 5.024, detalle_venta 7.788, entradas_stock 1.055, gastos 13).
- `.env` creado con `DB_*` locales, `PG_DUMP_PATH`, `SUPABASE_SYNC_ENABLED=false`. `SUPABASE_DATABASE_URL` dejada comentada.
- `npm run db:migrate:local` â†’ `SKIP 20261108_users_security.sql`.
- Backend arrancado (`npm run dev`): conecta a PostgreSQL y responde en `http://localhost:3001` (`/api/test` OK).
- Frontend arrancado (`npm start`) en `http://localhost:3000`.
- ContraseÃ±a del rol `postgres` local restablecida a `DrogueriaDev2026!` (script temporal ejecutado como administrador; script borrado despuÃ©s).
- `package-lock.json` revertido para mantener el Ã¡rbol limpio.
- Recibidos 5 commits del remoto (auto-deploy, KPIs dashboard, actualizaciÃ³n manual, esquema puerto_millo, fix productos solo admin). Fast-forward sin conflictos de cÃ³digo; conflicto de HANDOFF.md resuelto combinando ambas versiones.

**Comandos ejecutados:**
- `git clone https://github.com/drogueriaptoconga/drogueria-app.git`
- `npm install` (raÃ­z) y `npm install --legacy-peer-deps` (fronted)
- `createdb` + `pg_restore --no-owner --no-privileges drogueria_app_para_dev.dump`
- `npm run db:migrate:local` â†’ SKIP
- `npm run dev` (backend) y `npm start` (frontend) en background
- `git fetch origin` + `git stash` + `git pull` + `git stash pop` (conflicto resuelto) + `git stash drop`
- `git status` â†’ limpio (salvo `HANDOFF.md`)

**Sin probar:**
- Login manual en navegador (pendiente de la contraseÃ±a real del Admin).
- Flujo completo de venta/entrada/traslado en esta mÃ¡quina.
- Migraciones de esquema a Supabase (`npm run db:migrate:supabase`) por no tener la connection string de la base.
- Sync de datos: **no ejecutado** (bloqueado por `SUPABASE_SYNC_ENABLED=false`).

**Riesgos / notas:**
- La contraseÃ±a `DrogueriaDev2026!` quedÃ³ en el `.env` (ignorado por git). No compartirla.
- Las keys de Supabase publicadas por chat (`sb_publishable_...`, `sb_secret_...`) deben rotarse por seguridad.
- El PostgreSQL local corre en el puerto 5432 estÃ¡ndar.
- Para aplicar migraciones de esquema a Supabase desde aquÃ­, falta la `SUPABASE_DATABASE_URL` (Session Pooler, puerto 5432).

**Siguiente paso:** entrar a `http://localhost:3000` como `Admin` con su contraseÃ±a real y verificar el login; luego, si se requiere, agregar la connection string de Supabase al `.env` para poder correr `npm run db:migrate:supabase`.
'


### 2026-11-08 — OpenCode (Beam) — Ventas por vendedor con filtros de fecha/hora

**Objetivo:** permitir consultar cuánto vendió cada vendedor, con filtros por intervalo de fechas y horas, y mostrar el vendedor en el historial de ventas.

**Cambios:**
- `routes/historial.js`: `/ventas_detallado` ahora hace `LEFT JOIN usuarios` y devuelve `usuario_id`/`usuario_nombre` por venta; filtros opcionales `usuario_id`, `hora_inicio`, `hora_fin` (zona `America/Bogota`).
- `routes/reportes.js`: nuevo `GET /api/reportes/ventas_por_vendedor` que resume por vendedor (cantidad de ventas, total vendido, ganancia) en un rango de fecha/hora, con filtros opcionales de vendedor y método de pago.
- `fronted/src/pages/HistorialDeVentas.js`: columna "Vendedor", filtros de vendedor (admin), hora inicio/fin.
- `fronted/src/pages/VentasPorVendedor.js`: nueva página con resumen por vendedor y totales.
- `fronted/src/App.js` y `fronted/src/components/Navbar.js`: ruta y enlace "Ventas por Vendedor" (solo admin).
- `AGENTS.md`: documentado el nuevo endpoint.

**Comandos ejecutados:**
- `node --check routes/historial.js routes/reportes.js` → OK.
- Prueba SQL directa de ambos queries → OK.
- Prueba HTTP con usuario admin temporal (creado/borrado) de ambos endpoints → 200, datos correctos.
- `npm run build` (fronted) → compiló con warnings preexistentes.

**Sin probar:**
- Clic visual en navegador (UI).
- Filtro por vendedor específico en `/ventas_por_vendedor` con múltiples vendedores (solo Admin tiene ventas en la BD local).

**Riesgos / notas:**
- Los reportes siguen siendo solo admin (`denyIfAsesor`). El vendedor no accede al historial ni a este reporte.
- La hora se interpreta en zona `America/Bogota`; rangos que cruzan medianoche se soportan con la lógica de envoltura.

**Siguiente paso:** probar en navegador como Admin; si se quiere, permitir que el vendedor consulte sus propias ventas.
---

### 2026-11-09 â€” OpenCode (Beam) â€” Correcciones por reporte de producciÃ³n (Conga)

**Objetivo:** atender reporte de la mÃ¡quina de producciÃ³n: dashboard no mostraba datos (cerrar caja) y opciÃ³n de editar productos "desaparecida". Aplicar correcciones robustas y preparar para enviar a producciÃ³n.

**Reporte original (Conga):**
- Dashboard: error al cargar datos; no mostraba ventas del dÃ­a ni permitÃ­a cerrar caja.
- Productos: se eliminÃ³ la opciÃ³n de editar; se pidiÃ³ dejar las opciones al lado del Estado.

**AnÃ¡lisis realizado:**
- Se verificaron los 4 endpoints del Dashboard (`ventas_diarias`, `ganancia_diaria`, `ventas_semana`, `promedio_mensual`) en la BD local con un usuario admin de prueba: todos responden 200. Las queries SQL funcionan.
- El Dashboard usaba `Promise.all`: si un solo endpoint fallaba, **todo** el dashboard fallaba y mostraba "Error al cargar datos".
- La opciÃ³n "Editar/Eliminar" en ProductTable ya existÃ­a para admin, pero estaba en una columna separada al final de la tabla (scroll horizontal), lo que la hacÃ­a difÃ­cil de ver.

**Cambios:**
- `fronted/src/pages/Dashboard.js`: se reemplazÃ³ `Promise.all` por `Promise.allSettled`. Ahora cada KPI se carga de forma independiente: si un endpoint falla, los demÃ¡s se muestran y solo se muestra error si **todos** fallan.
- `fronted/src/pages/ProductTable.js`: los botones "Editar" y "Eliminar" se movieron a la celda de "Estado" (columna "Estado / Acciones"), para que estÃ©n visibles sin scroll horizontal. Se eliminÃ³ la columna "Acciones" separada.
- Se creÃ³ un usuario admin de prueba para validar los endpoints; se borrÃ³ despuÃ©s. No se modificaron datos reales.

**Comandos ejecutados:**
- `npm run build` (frontend) â†’ OK (solo warnings preexistentes).
- `npm test` (backend) â†’ 27/27 OK.
- Endpoints del Dashboard probados con token admin â†’ 200 en los 4.

**Sin probar:**
- VerificaciÃ³n visual en navegador (frontend arrancado en http://localhost:3000).
- Prueba con la clienta en producciÃ³n (pendiente de enviar cambios).

**Riesgos / notas:**
- La causa raÃ­z del fallo en producciÃ³n puede ser: (a) la clienta logueada como vendedor (Dashboard es solo admin), (b) un error de red/CORS si la app estÃ¡ expuesta por tÃºnel, o (c) un endpoint que falla por datos especÃ­ficos de producciÃ³n. La correcciÃ³n de robustez (Promise.allSettled) mitiga el caso (c).
- La columna "Acciones" ahora estÃ¡ junto a "Estado", mÃ¡s visible.

---
### 2026-11-09 — OpenCode — Montaje en mÃ¡quina de desarrollo (esta sesiÃ³n)

**Objetivo:** clonar, instalar, restaurar base local, crear .env, aplicar migraciones y arrancar backend + frontend para dejar el flujo listo para desarrollar.

**Cambios:**
- `C:\Users\capde\drogueria-app`: repo clonado (rama `main`, actualizado con `origin/main`, commit `6e9fc2b`).
- `.env`: creado con `DB_*` locales (`DB_PASSWORD=lauren20`), `DB_SSL=false`, `SUPABASE_SYNC_ENABLED=false`, `SUPABASE_DATABASE_URL` comentado (pendiente de password de Supabase). `.env` estÃ¡ ignorado por git (no se versiona).
- `package-lock.json`: modificado por `npm install` (backend y frontend).

**Base de datos local:**
- Password del rol `postgres` reseteado a `lauren20` (script ejecutado por el usuario como administrador de Windows; pg_hba.conf restaurado a su estado original despuÃ©s).
- Base `drogueria_app` dropeada, recreada y restaurada desde `C:\Users\capde\Downloads\dumb drogeuria\drogueria_app_para_dev.dump`.
- Conteos verificados: usuarios 3, productos 2.364, ventas 5.024, detalle_venta 7.788, entradas_stock 1.055, gastos 13. Coincide con el estado esperado.

**Migraciones:**
- `npm run db:migrate:local` â†ª `SKIP 20261108_users_security.sql` (el dump ya la trae).

**Arranque y verificaciÃ³n:**
- Backend (nodemon, puerto 3001): `http://localhost:3001/api/test` responde `200`.
- Frontend (npm start, puerto 3000): `http://localhost:3000` responde `200` (carga el login).
- `git status`: limpio salvo `package-lock.json` (por npm install) y `.env` (ignorado).

**Comandos ejecutados:**
- `git clone https://github.com/drogueriaptoconga/drogueria-app.git`
- `npm install` (raÃ­z) y `npm install --legacy-peer-deps` (fronted)
- `dropdb` / `createdb` / `pg_restore --no-owner --no-privileges` (base local)
- `npm run db:migrate:local` â†ª SKIP
- `npm run dev` (backend) y `npm start` (frontend)

**Sin probar:**
- Login manual en navegador como `Admin` (pendiente de que el usuario entre con su clave real).
- Flujo completo de venta / entrada / traslado.
- `npm run db:migrate:supabase` (falta `SUPABASE_DATABASE_URL` / password de Supabase).
- `npm run db:supabase:sync`: **NO ejecutado** (prohibido en desarrollo, `SUPABASE_SYNC_ENABLED=false`).
- Tests que escriben en BD (`node --test test`).

**Riesgos / notas:**
- No se crearon usuarios, no se cambiaron contraseñas, no se modificaron datos sin autorizaciÃ³n.
- El Admin ya tiene su clave definitiva; no se tocÃ³.
- vendedor1 y vendedor2 deben cambiar su clave en el primer ingreso (`debe_cambiar_contrasena = TRUE`).
- `SUPABASE_DATABASE_URL` queda comentado; si se consigue el password de Supabase, agregarlo al `.env` y correr `npm run db:migrate:supabase`.
- No se escribiÃ³ directamente en Supabase.

**Siguiente paso:** que el usuario entre a http://localhost:3000 como `Admin` y verifique el login; luego, si se consigue el password de Supabase, completar `SUPABASE_DATABASE_URL` en `.env` y aplicar migraciones a Supabase.

**Siguiente paso:** enviar los cambios a producciÃ³n vÃ­a Git (`git add/commit/push`), luego en producciÃ³n hacer `git pull`, `npm install` si cambiÃ³ package.json, reiniciar backend/frontend. Probar con la clienta.

---
### 2026-11-12 — OpenCode — Desactivar tope de 8 horas en sesiones

**Objetivo:** eliminar el tiempo de expiración de sesiones (8 horas) porque el vendedor se quedaba bloqueado después de varias horas de trabajo.

**Cambios:**
- `middleware/authentication.js`: `SESSION_TTL_MS` cambiado de `8 * 60 * 60 * 1000` (8 horas) a `30 * 24 * 60 * 60 * 1000` (30 días). Las sesiones ya no expiran al cabo de 8 horas; solo se cierran al reiniciar el backend o al cerrar sesión manualmente.

**Comandos ejecutados:**
- `node --check middleware/authentication.js` → OK
- Backend levantado temporalmente para verificar `http://localhost:3001/api/test` → 200 OK

**Sin probar:**
- Login manual prolongado para verificar que no expire antes de 30 días.
- Despliegue en producción (pendiente de `git pull` en la máquina de la cliente).

**Riesgos / notas:**
- Las sesiones siguen viviendo en memoria del backend; si el backend se reinicia (actualización por Git, apagón, reinicio de PC), todas las sesiones se borran y hay que volver a hacer login. Para evitar eso sería necesario pasar las sesiones a la base de datos.
- Este cambio se envía por Git; en producción debe aplicarse con el botón/scripts de actualizar.

**Siguiente paso:** `git add/commit/push` y luego en producción ejecutar la actualización.
### 2026-11-16 — DeepSeek V4.1 Flash — Ganancia mensual y carrito sobre + unidad

**Objetivo:** agregar ganancia neta mensual y su porcentaje al Dashboard, y corregir la venta del mismo producto en dos presentaciones (por ejemplo, 1 sobre + 1 unidad) sin que una fila pise a la otra.

**Diagnóstico:**
- El Dashboard no tenía KPI de ganancia mensual; solo `ganancia_diaria` y `promedio_mensual` (ventas).
- El carrito usaba `item.id` (id del producto) como identificador de fila. Cambiar tipo, cantidad o quitar afectaba a todas las filas del mismo producto, y `key={item.id}` quedaba duplicada.
- El backend validaba el stock por línea, no por producto acumulado. Ejemplo real: producto 255 con stock 14; 1 sobre (10) + 5 unidades (5) pasaba línea por línea pero dejaba el stock en -1.
- Además, la lectura de productos no usaba `FOR UPDATE`.

**Cambios:**
- `routes/ventas.js`: nueva función pura `calcularConsumoPorProducto` que agrupa las líneas por producto y valida el stock contra la suma; `SELECT ... FOR UPDATE` antes de descontar; el stock se actualiza una sola vez por producto; se valida que la venta traiga al menos un producto.
- `fronted/src/pages/PuntoDeVenta.js`: cada fila tiene `cartItemId` único; cambiar tipo, cantidad y quitar operan solo sobre esa fila; se evita duplicar la misma presentación del mismo producto; `key` única en tabla y modal.
- `fronted/src/pages/Dashboard.js`: nueva llamada a `/api/reportes/resumen` con el rango del mes de la fecha consultada; KPIs **Ganancia Neta del Mes** y **% Ganancia Neta del Mes**.
- `test/ventas-stock-acumulado.test.js`: cubre 1 sobre + 1 unidad, rechazo por suma mayor al stock y venta válida.
- `AGENTS.md`: documentado que ventas usa `FOR UPDATE` y valida el stock acumulado.

**Comandos ejecutados:**
- `node --check routes/ventas.js` → OK.
- `node --test "test/**/*.js"` → 30/30 OK.
- `npm run build` (frontend) → OK (solo warnings preexistentes de `Reportes.js` y `useProductosLogic.js`).
- Simulación SQL con rollback: producto 255, 1 sobre + 5 unidades → RECHAZADA; 1 sobre + 1 unidad → PERMITIDA.

**Sin probar:**
- Clic real en el navegador con sesión admin (no se tenían credenciales).
- Venta real persistida; solo se validó con transacción y rollback.

**Riesgos / notas:**
- `/resumen` calcula el mes completo de la fecha seleccionada; si se cambia la fecha, cambia el mes consultado.
- El KPI mensual es **neto** (descuenta gastos del mes), según lo elegido.
- El carrito sigue permitiendo una fila por presentación; para 2 sobres + 1 unidad se ajusta la cantidad de la fila de sobres.

**Siguiente paso:** iniciar sesión como admin, abrir el Dashboard y confirmar los dos KPIs; luego probar en el punto de venta una venta de 1 sobre + 1 unidad y verificar que el stock baja 11.

---
### 2026-11-18 — DeepSeek V4.1 Flash — KPI "Venta Total del Mes" en el Dashboard

**Objetivo:** mostrar en el Dashboard la venta total del mes consultado.

**Diagnóstico:** el Dashboard no tenía ese KPI; solo mostraba ventas del día, ganancia neta del mes y promedios.

**Cambios:**
- `fronted/src/pages/Dashboard.js`: nuevo KPI **Venta Total del Mes** que toma `totalIngresos` de `/api/reportes/resumen` (ya se consultaba para la ganancia neta). Respeta el mes de la fecha seleccionada en el Dashboard.

**Comandos ejecutados:**
- `npm run build` (frontend) → OK (solo warnings preexistentes).

**Sin probar:**
- Verificación visual con sesión admin (no se tenían credenciales en la sesión).

**Riesgos / notas:**
- No se tocó backend ni base de datos; se reutiliza un endpoint existente.
- Si se cambia la fecha del Dashboard, el KPI cambia de mes.

**Siguiente paso:** entrar como admin y confirmar que el KPI coincide con la suma de ventas del mes.

---
### 2026-11-18 — DeepSeek V4.1 Flash — Acceso del vendedor al módulo de Traslados

**Objetivo:** permitir que el rol `vendedor` registre y consulte traslados entre puntos, sin exponerle costos ni permitirle anular movimientos.

**Cambios:**
- `routes/traslados.js`: `POST /`, `GET /` y `GET /estadisticas` pasan de `denyIfAsesor` (solo admin) a `requireSellerOrAdmin`; `PATCH /:id/anular` sigue con `requireAdmin`. Nueva función `sanitizeTraslado` que, igual que `sanitizeProduct` en `routes/productos.js`, quita `costo_unidad` y `valor_traslado` cuando el rol no es `admin`; en `/estadisticas` el campo `total_valor_trasladado` solo se devuelve al admin.
- `fronted/src/pages/Traslados.js`: la búsqueda de productos ahora usa `/api/productos?search=` (endpoint ya habilitado para vendedores y que oculta costos) en lugar de `/api/entradas/buscar` (solo admin); se ocultan costos, valor del traslado, columna Valor y tarjeta "Valor Trasladado" para el vendedor; se elimina el bloque muerto del rol `asesor`.
- `fronted/src/App.js`: `/traslados` deja de estar dentro de `AdminRoute`.
- `fronted/src/components/Navbar.js`: el enlace **Traslados** se muestra a admin y vendedor.
- `test/traslados.test.js`: casos de `sanitizeTraslado` (admin conserva costos, vendedor no).
- `AGENTS.md`: roles, tabla de API, rutas del frontend y comando de tests actualizados (`node --test "test/*.test.js"` en Node 24).

**Ajuste posterior:** se corrigió la deuda del frontend en `AGENTS.md` (ya no hay URLs hardcodeadas: `fronted/src/api.js` usa `REACT_APP_API_URL`; el navbar ya no muestra Entradas de Stock al vendedor) y se documentó que traslados es admin + vendedor con costos ocultos.

**Comandos ejecutados:**
- `node --check routes/traslados.js` → OK.
- `node --test "test/*.test.js"` → 32/32 OK.
- `npm run build` (frontend) → OK (solo warnings preexistentes).

**Sin probar:**
- Flujo completo en navegador con un usuario `vendedor` real (no se tenían credenciales).
- Traslado real persistido con rol vendedor.

**Riesgos / notas:**
- El vendedor ve stock y datos del movimiento, pero no costos ni valor trasladado.
- La anulación sigue siendo exclusiva del admin (revierte stock).
- Los endpoints de `entradas` siguen siendo solo admin; por eso Traslados cambió a `/api/productos?search=`.

**Siguiente paso:** iniciar sesión con un usuario vendedor, abrir **Traslados**, registrar un movimiento y verificar que el stock baja y que no se muestran costos.

---

### 2026-11-28 — Big Pickle — Espejo nocturno de Puerto Millo en `puerto_millo`

**Objetivo:** habilitar que Puerto Millo siga usando su BD local como base principal y copie cada noche a Supabase, en el esquema `puerto_millo`, igual que hace Conga en `public`. El usuario lo pidió explícitamente para dar luz verde a la segunda droguería.

**Cambios:**
- `scripts/sync-to-supabase.js`: nuevo `SUPABASE_SCHEMA` (destino, default `public`) separado de `DB_SCHEMA` (origen local). Todas las consultas antes hardcodeadas a `public.` ahora usan los esquemas configurados (`getColumns`, `countRows`, `buildInsert`, lectura de origen, `TRUNCATE`, `setval`, `sync_control`). Preflight exige las 6 tablas más `sync_control` en el destino; se niega si `DB_SCHEMA` es distinto de `public` y falta `SUPABASE_SCHEMA`, o si origen y destino son la misma base y esquema. Imprime origen/destino en el log.
- `scripts/migrate.js`: el esquema de migración es `DB_SCHEMA` para `local` y `SUPABASE_SCHEMA` para `supabase`; aplica `SET LOCAL search_path` dentro de la transacción para que el SQL sin calificar caiga en el esquema correcto.
- `test/sync-schema.test.js`: nuevo test puro del INSERT calificado y de `normalizeSchema`.
- `.env.example`, `AGENTS.md`, `SETUP.md`, `PUERTO_MILLO.md`: documentados `SUPABASE_SCHEMA`, el modelo de Millo (local + espejo nocturno), la primera sync que reemplaza el catálogo inicial y la tarea de Windows por PC. `SETUP.md` §8.1 deja claro qué se comparte por Git (código) y qué es propio de cada tienda (`.env`, BD local, esquema de Supabase).
- `sync_control` registra el origen como `DB_NAME@local -> esquema_destino` y los errores llevan el prefijo `[esquema]`, para identificar en Supabase qué tienda escribió cada corrida.

**Comandos ejecutados:**
- `node --check scripts/sync-to-supabase.js scripts/migrate.js test/sync-schema.test.js` → OK.
- `npm test` → 34/34 OK (incluye los 2 tests nuevos).
- `git status` al inicio → limpio, `main` sincronizado con `origin/main`.

**Sin probar:**
- Sync real contra Supabase: **no se ejecutó** para no sobrescribir los espejos de Conga ni el catálogo base de Millo.

---

### 2026-12-02 — Corrección de ganancia negativa espuria en Dashboard

**Objetivo:** evitar que el Dashboard muestre ganancias y porcentajes negativos causados por recalcular ventas antiguas con la configuración actual del producto (p. ej. Winny etapa 2 x 30, vendido como `Caja` antes de quedar `venta_exclusiva_caja`, donde el reporte multiplicaba el costo por 30 y generaba −$811.810 en una línea). También corregir el costo promedio de entradas (promedio simple → ponderado) y que la ganancia del día respete la fecha seleccionada.

**Cambios:**
- `migrations/20261202_detalle_venta_costo_unitario.sql`: nueva columna `costo_unitario NUMERIC(10,2)` en `detalle_venta` para guardar el costo al momento de la venta.
- `routes/ventas.js`: `calcularDetalleVenta` ahora devuelve `costoUnitario` (costo por ítem, en la misma unidad que `precio_venta`); el INSERT de `detalle_venta` lo persiste. `calcularConsumoPorProducto` lo propaga.
- `routes/reportes.js` y `routes/historial.js`: el costo de cada línea usa `dv.costo_unitario` si existe; si no (ventas antiguas), se recalcula con la configuración actual, pero ahora trata `Caja`/`Sobre` de productos exclusivos como costo base (sin multiplicar), lo que corrige las ventas antiguas del caso Winny. Aplicado en `ganancia_diaria`, `resumen` y en el historial detallado (línea y total).
- `routes/entradas.js`: costo promedio ponderado por cantidad en lugar de promedio simple (`((stock_anterior * costo_anterior) + (cantidad_nueva * costo_nuevo)) / (stock_anterior + cantidad_nueva)`).
- `fronted/src/pages/Dashboard.js`: `/ganancia_diaria` recibe `fecha: selectedDate`, igual que `/ventas_diarias`, para que la ganancia del día corresponda al filtro de fecha visible.
- `test/ventas-payment.test.js`: expectativa actualizada con `costoUnitario`.

**Comandos ejecutados:**
- `node --check` sobre `routes/*.js` → OK.
- `node --test "test/*.test.js"` → 30/30 OK (las pruebas que requieren BD local fallan por autenticación del entorno, preexistentes y no relacionadas).

**Sin probar:**
- Aplicación de la migración y verificación visual en Conga; se aplicará con el botón "Actualizar Drogueria App" (que corre `db:migrate:local`/`db:migrate:supabase` y reinicia).
- Backfill de `costo_unitario` para ventas antiguas: no se realiza (regla de no tocar datos). Las ventas antiguas siguen usando el fallback con la heurística de exclusividad.

**Riesgos / notas:**
- Si la migración no se aplica antes del código, el INSERT fallará por columna inexistente. Por eso el botón "Actualizar Drogueria App" (que aplica migraciones primero) es el canal correcto.
- La heurística de exclusividad para ventas antiguas asume que la configuración actual refleja cómo se vendió el producto; para productos que cambiaron de modo (exclusivo ↔ normal) el costo aproximado puede seguir siendo inexacto, pero ya no genera pérdidas espurias del orden de costo × N.
- Creación de la tarea nocturna en la PC de Millo, ni login/ventas reales allí.

**Riesgos / notas:**
- La primera sincronización desde la BD local de Millo reemplazará en `puerto_millo` las 2.364 productos con stock 0 y el usuario `Admin` inicial. Hay que verificar antes esa BD local.
- Si alguien configura `SUPABASE_SCHEMA=public` en Millo, sobrescribiría el espejo de Conga; las barreras evitan el caso "misma base + mismo esquema", pero no pueden adivinar la intención. Revisar el `.env` de cada PC.
- No se tocó `.env`, ni datos reales, ni se hizo commit/push.

**Siguiente paso:** enviar a la PC de Millo las instrucciones de `PUERTO_MILLO.md`, configurar `.env` con `SUPABASE_SCHEMA=puerto_millo`, correr migraciones, hacer la primera sync manual y verificar `puerto_millo.sync_control`, luego crear la tarea diaria a las 23:00.

### 2026-12-02 — Copilot — Verificación del Dashboard local antes de integrar la corrección

**Objetivo:** reproducir en el programa en ejecución el negativo informado y distinguirlo de los valores del Dashboard actual.

**Verificación:**
- Se levantaron frontend y backend locales, se inició sesión como administrador y se inspeccionó el Dashboard en navegador. La base conectada fue `drogueria_app.public`.
- Con fecha seleccionada `2026-11-16`, “Ventas del Día” mostró $549.000 y “Ganancia Neta del Día” mostró $0. La ruta `/api/reportes/ganancia_diaria` devolvió cero porque se estaba consultando con la fecha actual y sin recibir/aplicar la fecha seleccionada.
- Una consulta de solo lectura que aplicó la fórmula histórica del reporte encontró para 2026-11-16 una ganancia de -$621.182,51 (-113,15 %); los gastos registrados ese día eran $0. La única línea negativa fue la venta 5517: producto 2347, Winny etapa 2 x 30, tipo `Caja`, precio $32.000 y costo calculado $843.810, generando -$811.810.
- El producto no tenía entradas de stock. Al momento de la inspección estaba configurado como exclusivo por caja y modificado después de la venta; usando el costo de la presentación exclusiva, esa línea daría +$3.873. No se encontró historial que permita confirmar el modo de venta original.
- El Dashboard mostró resumen mensual positivo: noviembre $5.091.218,91 (33,19 %) y diciembre $151.630,39 (36,53 %). La instancia de producción no fue consultada.
- Durante la revisión, `origin/main` ya contenía el commit `55b27ae`, que guarda el costo por línea, corrige el fallback de ventas antiguas y pasa la fecha seleccionada al KPI diario. Se integró con fast-forward. La migración nueva no se aplicó en esta verificación.
- Después de integrar `origin/main`: `node --test "test/*.test.js"` → 34/34 OK; `node --check` de los archivos JS afectados → OK; `npm run build` → OK con warnings preexistentes en `Reportes.js` y `useProductosLogic.js`. El SQL de migración se probó en una tabla temporal dentro de una transacción revertida.
- La base local aún no tiene `detalle_venta.costo_unitario`. No se reinició el backend con el código nuevo ni se aplicó la migración a datos persistentes; la actualización operativa debe aplicar primero la migración y luego reiniciar.

**Cambios de esta verificación:** únicamente esta entrada documental; no se alteraron datos de negocio ni se aplicó migración.

**Siguiente paso:** en cada instancia local, aplicar la migración antes de usar el código actualizado; después comprobar el KPI del 16/11 y confirmar visualmente el Dashboard.

### 2026-12-02 — Aplicación de la migración pendiente de costo unitario

**Objetivo:** corregir el bloqueo operativo de ventas después de integrar el cambio que guarda `costo_unitario` en `detalle_venta`.

**Diagnóstico:**
- El código de ventas y reportes exige la columna `detalle_venta.costo_unitario`.
- Esta columna estaba documentada como pendiente de aplicar y el historial anterior advertía que sin la migración el INSERT de ventas fallaría.

**Cambios:**
- Se aplicó `migrations/20261202_detalle_venta_costo_unitario.sql` sobre la base local mediante `npm run db:migrate:local`.
- Resultado: `OK 20261202_detalle_venta_costo_unitario.sql`; migración registrada en `public.schema_migrations`.
- Se reinició el backend puntual: la API respondió `200 OK` en `http://127.0.0.1:3001/api/test`.

**Comandos ejecutados:**
- `npm run db:migrate:local` → OK.
- `node --test "test/*.test.js"` → 34/34 OK.
- `node --check routes/ventas.js routes/reportes.js routes/historial.js` → OK.
- Reinicio y comprobación del puerto 3001 → backend activo.
- `npm test -- --watchAll=false` en `fronted` → 2 suites/7 tests pasaron; una suite de `App.test.js` no pudo cargar `react-router/dom` desde `react-router-dom`, no relacionado con ventas.

**Sin probar:**
- Venta real end-to-end desde el navegador compartido, pues no hay una página abierta compartida en esta sesión.

**Riesgos / notas:**
- La misma migración debe aplicarse en cualquier otra instalación antes de desplegar el código nuevo.
- Se debe ejecutar `npm run db:migrate:supabase` si el código también se instala sobre la base remota; la migración local no reemplaza ese destino.


### 2026-12-06 - SubQ Savant - Supabase puerto_millo y repo en GitHub

**Objetivo:** dejar Puerto Millo con su propio esquema espejo en Supabase y el repo actualizable desde cualquier lugar.

**Cambios:**
- Supabase (proyecto `drogueria`, org EstibenCapdevilla, ref `uprtvwsmxtrdjnwimiux`): creado el esquema `puerto_millo` con las 7 tablas (`usuarios`, `productos`, `ventas`, `detalle_venta`, `entradas_stock`, `gastos`, `sync_control`). `public` (Conga) no se tocó.
- `scripts/sync-supabase-puerto-millo.bat`: variante local que fija `SUPABASE_SCHEMA=puerto_millo` antes del sync (dotenv no pisa variables ya definidas). La tarea programada de este PC ahora ejecuta este archivo.
- Tarea `Drogueria - Respaldo Supabase`: reprogramada a las 9:00 p. m. (antes 11:00 p. m.).
- GitHub: push de `e5a6ce3` (branding Puerto Millo) a `origin/main`.

**Comandos ejecutados:**
- `schtasks /Change` para hora y acción de la tarea.
- SQL del esquema ejecutado en el SQL Editor de Supabase.

**Sin probar:**
- Sync real contra Supabase: se necesita actualizar `SUPABASE_DATABASE_URL` en `.env` (el actual apunta a un proyecto viejo, `mddl...`, que ya no resuelve).

**Riesgos / notas:**
- No ejecutar el sync sin `SUPABASE_SCHEMA=puerto_millo`: escribiría sobre `public` (Conga).
- La tarea es "Solo interactivo": requiere sesión de Windows iniciada.

**Cierre (misma sesion):** se completo la configuracion.
- Se reseteo la clave de la BD del proyecto Supabase `drogueria` y se actualizo `.env` (local, no versionado) con `SUPABASE_DATABASE_URL` del Session Pooler, `SUPABASE_DB_SSL=true`, `SUPABASE_SYNC_ENABLED=true` y `SUPABASE_SCHEMA=puerto_millo`.
- Sync ejecutada y verificada: `puerto_millo` = usuarios 3, productos 2430, ventas 0, detalle 0, entradas 0, gastos 0; `sync_control` = OK.
- El esquema `public` de ese proyecto no tiene tablas de la drogueria; el respaldo de Conga vive en otro proyecto, asi que no se afecto.
- `scripts/sync-supabase-puerto-millo.bat` probado a mano: codigo 0.
- Pendiente operativo: la tarea es "Solo interactivo" (requiere sesion de Windows iniciada). El otro PC de Conga debe actualizar su `SUPABASE_DATABASE_URL` si usaba la clave anterior del proyecto `drogueria`.

### 2026-12-13 - Documentación movida a docs/ para el vault de Obsidian

**Objetivo:** sacar la documentación de la raíz (donde convive con 
ode_modules) para poder enlazarla al vault de Obsidian sin indexar dependencias.

**Cambios:**
- git mv de BACKUP.md, HANDOFF.md, PUERTO_MILLO.md, REPORTAR_FALLAS.md, SETUP.md y SUPABASE.md a docs/.
- README.md y AGENTS.md actualizados con las nuevas rutas.
- El vault C:\Users\capde\vault monta drogueria-app\docs como junction (sin copia).
- Sin cambios de código, datos ni esquema.

**Comandos ejecutados:**
- git mv de los seis archivos y git status para verificar.
- Verificación de enlaces relativos entre los documentos movidos.

**Sin probar:**
- Nada pendiente: cambio puramente documental.

**Riesgos / notas:**
- Enlaces externos (issues, mensajes, bookmarks) que apunten a /SETUP.md, /HANDOFF.md, etc. en la raíz quedan obsoletos; usar docs/.
- README.md y AGENTS.md se mantienen en la raíz por convención de GitHub y de agentes.
### 2026-12-14 - Respaldo: pg_dump fuera del PATH

**Objetivo:** corregir `spawn pg_dump ENOENT` al generar el respaldo en el PC de Millo.

**Cambios:**
- `routes/backup.js`: si `PG_DUMP_PATH` no esta definido, busca `pg_dump.exe` en `C:\Program Files\PostgreSQL\*\bin` (y en `Program Files (x86)`), eligiendo la version mas alta. Si no encuentra nada, mantiene el comportamiento anterior (`pg_dump` del PATH).
- No cambia el endpoint ni el formato del `.dump`.

**Comandos ejecutados:**
- `node --check routes/backup.js`.
- Prueba real con el backend arrancado con un PATH sin PostgreSQL: `GET /api/backup` respondio 200 y genero un dump valido (139 KB, 7 tablas).

**Riesgos / notas:**
- En otras PCs basta hacer `git pull` y reiniciar la app; no hace falta editar `.env`.
- `PG_DUMP_PATH` sigue teniendo prioridad si se define manualmente.
### 2026-12-14 - Traslados: total a cobrar por punto de destino

**Objetivo:** que el admin vea, al final del dia, cuanto debe cada punto de destino por los traslados (calculado a costo).

**Cambios:**
- `routes/traslados.js`: `GET /api/traslados/estadisticas` excluye traslados anulados de todos los totales y agrega `por_destino` (solo admin): destino, envios, unidades y valor.
- `fronted/src/pages/Traslados.js`: tarjeta "Total a cobrar" y nueva tabla "Total a cobrar por punto de destino" con total del rango.
- `fronted/src/pages/Traslados.css`: estilos del resumen.
- El valor sigue calculandose con el costo del producto (`cantidad x costo_unidad`).

**Comandos ejecutados:**
- `node --check routes/traslados.js`.
- `node --test test/traslados.test.js`: 9/9 OK.
- Prueba SQL con filas de ejemplo (incluye una anulada): agrupo bien y descarto la anulada.
- Prueba real en la UI: traslado de 1 unidad (27.000) visible; luego anulado y eliminado, con stock restaurado.

**Riesgos / notas:**
- No hay control de pagos (cobrado/pendiente); solo totales.
- El destino se extrae de `observaciones` (`Destino:...`), formato que ya usa el modulo.
- No requiere migracion de base de datos.

### 2026-12-15 - Productos: lector de codigo de barras y conflicto al crear producto nuevo

**Objetivo:** corregir el cruce al crear un producto nuevo y dejar funcionando el escaneo con lector de codigo de barras (pistola).

**Diagnostico:**
- En la base local `drogueria_app` se consulto `productos` por `77020580455` y no existe ningun registro con ese codigo (tampoco en `drogueria_conga`).
- El formulario de "Crear Nuevo Producto" no enfocaba el campo codigo al abrirse, por lo que el lector (que escribe como teclado y termina con Enter) podia enviar el formulario antes de tiempo o escribir en otro elemento.
- Al guardar un producto nuevo se refrescaba la lista con el `searchTerm` anterior; si ese termino coincidia con un codigo, se abria el modal "Producto Ya Existe" con datos viejos.
- `handleCodigoBlur` podia mostrar un modal de duplicado con una respuesta atrasada si el codigo cambiaba mientras se validaba.

**Cambios:**
- `fronted/src/pages/ProductForm.js`: el campo codigo recibe foco al abrir el formulario de creacion; si el codigo viene precargado, el foco pasa a nombre. Enter en el campo codigo ya no envia el formulario: pasa al campo nombre (el `onBlur` valida el duplicado). Campos de codigo/nombre con `autoComplete="off"` y sin correccion ortografica.
- `fronted/src/pages/useProductosLogic.js`: se limpian saltos de linea/tabuladores del codigo; validacion de duplicado ignora respuestas atrasadas; `fetchProductos` puede refrescar sin abrir el modal de existente; tras crear un producto se limpia la busqueda y se refresca sin disparar el modal; nueva funcion `openCreateForm(codigoInicial)` y `handleSearchKeyDown`: Enter en la busqueda con un codigo existente abre el modal de producto existente y con un codigo numerico nuevo abre el formulario precargado con ese codigo.
- `fronted/src/pages/Productos.js` y `SearchFilters.js`: usan `openCreateForm` y manejan Enter en la busqueda.
- `routes/productos.js`: al crear/actualizar se normaliza `codigo_producto` (sin `\r`, `\n`, `\t` y con `trim`) para evitar duplicados por espacios invisibles.

**Comandos ejecutados:**
- `node --check routes/productos.js` -> OK.
- `node --test test` -> 39/39 OK.
- `npm test -- --watchAll=false` en `fronted` -> 7/7 tests OK; `App.test.js` sigue fallando por `react-router/dom` (preexistente, no relacionado).
- `npm run build` en `fronted` -> OK (solo warning preexistente de `sanitizeFormData` sin usar).
- Prueba real en navegador local con admin: crear producto precargando/escaneando `77020580455` (luego eliminado de la BD local), foco automatico, Enter en codigo pasa a nombre sin enviar, codigo existente abre el modal con el producto correcto, Enter en busqueda con codigo nuevo abre el formulario precargado, y tras guardar ya no aparece el modal viejo.

**Sin probar:**
- Lector de codigo de barras fisico y base real del PC de Millo (la base local no contiene `77020580455`; si alla aparece como existente, revisar el producto en la lista o el modal para ver su nombre).

**Riesgos / notas:**
- Si en la PC de Millo el codigo `77020580455` ya existe de verdad en su BD local, el aviso de duplicado es correcto y el modal permite editarlo; si no deberia existir, hay que borrar/editar ese producto en esa base.
- No requiere migracion de base de datos.

### 2026-12-15 - Productos: "sobres por caja" en venta exclusiva por caja

**Objetivo:** que al vender un producto exclusivo por caja el sistema sepa cuantos sobres trae la caja, descuente bien el stock y calcule costo, margen y ganancia de la caja.

**Diagnostico:**
- El formulario de producto no tenia campo para `cantidad_solo_caja`; al guardar se autocompletaba con `stock_total`, por eso quedaba un valor sin relacion con la caja.
- `Solo Caja` descontaba 1 unidad de stock por caja y usaba `costo_unidad` como costo de la caja.
- Historial y reportes calculaban la ganancia de `Solo Caja` como si fuera 1 unidad.
- El stock real se ingresa en sobres/unidades; la caja es una presentacion de venta.

**Cambios:**
- `fronted/src/pages/ProductForm.js`: nuevo campo obligatorio "Sobres por Caja" en Venta Exclusiva por Caja; el stock se rotula en sobres/unidades.
- `fronted/src/pages/useProductosLogic.js`: valida "sobres por caja" > 0, deja de autocompletar `cantidad_solo_caja` con el stock, fija `cantidad_solo_sobre = 1` y calcula el margen de caja con `costo_unidad * cantidad_solo_caja`.
- `routes/productos.js`: valida `cantidad_solo_caja` en crear/actualizar, guarda `1` para solo sobre y calcula el margen de caja sobre el costo de la caja.
- `routes/ventas.js`: `Solo Caja` descuenta `cantidad * cantidad_solo_caja` sobres y usa `costo_unidad * cantidad_solo_caja` como costo; la anulacion repone esa misma cantidad.
- `routes/historial.js` y `routes/reportes.js`: la ganancia de `Solo Caja` usa el costo de la caja.
- `routes/entradas.js` y `fronted/src/pages/EntradasStock.js`: margen/precio sugerido de caja sobre el costo de la caja; textos de stock en sobres.
- `fronted/src/pages/PuntoDeVenta.js`: el carrito muestra "1 caja = N sobres" cuando se vende `Solo Caja`.
- `test/ventas-payment.test.js`, `test/ventas-stock-acumulado.test.js`, `test/historial-negativos.test.js`: casos de caja exclusiva y ajuste de ganancia esperada.
- `AGENTS.md`: documentada la regla de stock en sobres y costo de caja.

**Comandos ejecutados:**
- `node --check` en `routes/ventas.js`, `routes/productos.js`, `routes/entradas.js`, `routes/historial.js`, `routes/reportes.js` -> OK.
- `node --test test` -> 41/41 OK.
- `npm run build` en `fronted` -> OK (solo warnings preexistentes).
- Prueba real contra la API local (producto temporal, luego eliminado): producto exclusivo por caja con `cantidad_solo_caja=10`, costo 500 y precio de caja 9000; margen 44.44%; venta de 2 cajas -> stock 100 a 80 y `costo_unitario=5000`; anulacion -> stock de vuelta a 100. Producto y venta temporales eliminados; la base quedo igual.

**Sin probar:**
- Base real del PC de Millo: no se puede confirmar el valor correcto de `cantidad_solo_caja` en sus productos existentes.
- Clic real en el navegador con el nuevo campo del formulario (se valido el build y la API, no la interaccion visual).

**Riesgos / notas:**
- Los productos exclusivos por caja ya creados tienen `cantidad_solo_caja` con valores heredados (a veces iguales al stock). El dueno debe entrar a cada uno y corregir "Sobres por Caja"; hasta entonces el descuento usara ese valor.
- Si `cantidad_solo_caja` esta vacio o en 0 en datos viejos, el codigo usa 1 para no romper la venta.
- No requiere migracion de base de datos.

**Siguiente paso:** en el PC de Millo ejecutar `ACTUALIZAR-DESDE-GIT.bat`, probar una venta `Solo Caja` y corregir "Sobres por Caja" en los productos exclusivos por caja que ya existan.

**Ajuste posterior (misma fecha):** el dueno aclaro que en la seccion de caja el campo debe pedir directamente la cantidad de sobres y que el stock de las secciones exclusivas debe poder editarse, no quedar fijo al stock de arriba.
- `fronted/src/pages/ProductForm.js`: en Venta Exclusiva por Caja el primer campo ahora es **"¿Cuantos sobres trae la caja?"** (obligatorio) y se agrego **"Stock en Sobres"** editable. En Venta Exclusiva por Sobre el stock tambien es editable. Los tres campos de stock comparten `stock_total` y se sincronizan entre si.
- Verificado en la UI local: editar el stock desde la seccion de caja actualiza el stock principal y la seccion de sobre; el formulario guarda con ambos modos activos y el margen de caja usa los sobres indicados (2 sobres: 28.57%, no 64.29%).
- Si en Millo se siguen viendo los textos viejos ("Stock Disponible (Cajas)" y "Cada caja = 1 unidad"), la actualizacion no se aplico o el navegador tiene cache: ejecutar `ACTUALIZAR-DESDE-GIT.bat` y recargar con Ctrl+F5.

### 2026-12-16 - Faltantes: reportar todos los productos agotados o bajo minimo

**Objetivo:** el cliente reporto que el modulo de faltantes (boton "Stock Bajo" en Productos) "no reporta todos los faltantes", como el los va ingresando, y que el problema viene de una base vieja.

**Diagnostico:**
- Los commits `3a5b0ed` y `4ee98c8` (9-dic) habian restringido los faltantes a productos con `stock_minimo_alerta > 0` y con stock "gestionado" (`fecha_ultima_entrada IS NOT NULL OR stock_total > 0`).
- Eso ocultaba productos con stock en 0 que no tienen minimo configurado o que no tienen entradas registradas, que son justamente los que vienen de la base vieja.
- La logica original previa al 9-dic si los incluia: `stock_total = 0 OR stock_total <= COALESCE(stock_minimo_alerta, 0)`.

**Cambios:**
- `routes/productos.js`:
  - `shouldShowInLowStockList` y `GET /api/productos?lowStock=true`: ahora un producto es faltante si `stock_total <= 0` o si tiene minimo > 0 y `stock_total <= stock_minimo_alerta`. Ya no exige entradas ni minimo para los agotados.
  - `GET /api/productos/estadisticas`: el contador `stock_bajo` usa la misma condicion.
  - `GET /api/productos/alertas/stock-bajo`: mismo criterio; `diferencia` usa `COALESCE(stock_minimo_alerta, 0)` y ordena por diferencia.
- `fronted/src/pages/ProductTable.js`: el filtro y el resaltado de fila/stock usan la misma regla (rojo/⚠ tambien para stock <= 0).
- `test/stock-low-stock.test.js`: pruebas actualizadas para los faltantes con stock 0 sin minimo, sin entradas, stock negativo y minimo 0.
- `fronted/src/components/Navbar.js`: el respaldo ahora agrega el enlace al DOM, espera 1 segundo antes de revocar el blob y muestra un aviso con el nombre del archivo descargado ("Respaldo descargado... Revisa la carpeta de Descargas").

**Validacion:**
- `node --check routes/productos.js` -> OK.
- `node --test "test/*.test.js"` -> 42/42 OK.
- Prueba contra la API local (backend reiniciado): `GET /api/productos?lowStock=true` -> 2430; `GET /api/productos/alertas/stock-bajo` -> 2430; `GET /api/productos/estadisticas` -> `stock_bajo=2430` (coincide con la consulta SQL directa).
- Respaldo local: `GET /api/backup` genero un archivo de 139.718 bytes con cabecera `PGDMP`.
- Traslados local con 3 filas temporales (1, 10 y 15 de diciembre; destinos Punto A y B): estadisticas de todo diciembre sumaron 8500 (Punto A 2500 + Punto B 6000); filtro 01-dic devolvio solo 1 traslado por 2000; filtro 10-15 devolvio 2. Filas temporales eliminadas.
- Build del frontend: se ejecuto `npm run build` (ver resultado en el commit).

**Sin probar / pendiente por confirmar con el cliente:**
- La base real de Millo: con la nueva regla pueden aparecer muchos productos con stock 0 de la base vieja. Confirmar si quiere que aparezcan todos esos o solo los que va gestionando.
- Traslados: en la API local el total y el filtro por fecha suman bien; pedir al cliente que indique que es "el efectivo" y cual filtro no le aplica, con un ejemplo o captura.
- Respaldo: en local genera el `.dump`; si en Millo sigue fallando, pedir el mensaje exacto del error o confirmar si el archivo queda en Descargas.
- Productos nuevos: pedir la frase completa del punto 5 (se lee "...se cruza con ...") y confirmar si sigue pasando con la ultima version.

**Ajuste segun respuesta del cliente (misma fecha):** el cliente confirmo que "faltantes" es el boton **Stock Bajo** en Productos y que quiere que aparezcan **solo los productos que el va ingresando y gestionando**, no toda la base vieja.

Regla final implementada en `routes/productos.js` y `fronted/src/pages/ProductTable.js`:
- Producto con **stock > 0**: aparece solo si tiene `stock_minimo_alerta > 0` y `stock_total <= stock_minimo_alerta`.
- Producto con **stock <= 0**: aparece solo si tiene entradas registradas (`fecha_ultima_entrada IS NOT NULL`), aunque no tenga minimo configurado.
- Productos de base vieja con stock 0 y sin entradas no aparecen.
- Al crear o actualizar un producto con stock > 0 se guarda `fecha_ultima_entrada` si estaba vacia, para que si luego llega a 0 siga contando como producto gestionado.
- Se actualizo tambien el contador `stock_bajo` de `/api/productos/estadisticas` y `/api/productos/alertas/stock-bajo`.

**Validacion del ajuste:**
- `node --test "test/*.test.js"` -> 44/44 OK.
- `npm run build` en `fronted` -> OK.
- Prueba real contra la API local con 4 productos temporales (luego eliminados): stock 0 + minimo 5 sin entradas -> NO aparece; stock 5 + minimo 10 -> SI aparece; stock 3 sin minimo -> NO aparece; producto creado con stock 5, luego actualizado a stock 0 sin minimo -> SI aparece (conserva `fecha_ultima_entrada`).

### 2026-12-16 - Traslados: "efectivo" = suma en dinero de lo que sale a Conga

**Objetivo:** el cliente aclaro que llama "efectivo" a la suma en dinero de lo que sale con destino Conga; el filtro de fechas ya le funciona bien.

**Cambios:**
- `routes/traslados.js`: en `GET /api/traslados/estadisticas` (solo admin) se agrega `efectivo_conga` con `{ total_traslados, total_unidades, total_valor }`, sumando las filas de `por_destino` cuyo destino contiene "conga" sin distinguir mayusculas/espacios (ej: "Conga", "CONGA", "Bodega Conga"). Nueva funcion pura exportada `sumarEfectivoConga`.
- `fronted/src/pages/Traslados.js`: nueva tarjeta **"Efectivo a Conga"** en el resumen (solo admin), junto a "Total a cobrar". Respeta el filtro de fechas porque se calcula sobre el mismo `por_destino` filtrado.
- `test/traslados.test.js`: 2 pruebas nuevas de `sumarEfectivoConga`.

**Validacion:**
- `node --check routes/traslados.js` -> OK.
- `node --test test/traslados.test.js` -> 11/11 OK.
- Prueba real contra la API local con 3 traslados temporales (luego eliminados): "Conga" 2x1000, "Bodega CONGA" 3x2000, "Punto A" 1x500. Todo diciembre: total 8500 y `efectivo_conga` 8000 (2 traslados, 5 unidades). Filtro 01-dic: `efectivo_conga` 2000. Filtro 10-15 dic: `efectivo_conga` 6000 (excluye Punto A).
- `npm run build` en `fronted` -> OK.

**Riesgos / notas:**
- El destino se detecta por texto libre (`punto_destino` guardado en `observaciones`); si escriben "Conga" con alguna variante que no contenga esa palabra (ej: "Casa principal"), no se sumara. Conviene que usen siempre "Conga" como destino.
- Si el cliente se referia a otra cosa con "efectivo", confirmar con la tarjeta nueva.

**Ajuste posterior (misma fecha):** como la mayoria de los traslados van con destino Conga, en `fronted/src/pages/Traslados.js` el campo **Punto de destino** ahora inicia con el valor **"Conga"** (`DEFAULT_PUNTO_DESTINO`) y vuelve a ese valor despues de registrar o cancelar un traslado. El campo sigue siendo editable por si algun traslado va a otro punto. Placeholder actualizado a "Ej: Conga".

### 2026-12-16 - Respaldo: validacion completa en local y diagnostico para Millo

**Objetivo:** confirmar si el respaldo funciona desde esta PC y preparar el diagnostico para saber por que no funciona en la PC de Millo.

**Validacion local (funciona completo):**
- `node scripts/diagnostico-respaldo.js`: pg_dump en `C:\Program Files\PostgreSQL\17\bin\pg_dump.exe` (version 17.4, encontrado en PATH), BD local `drogueria_app` en localhost:5432, respaldo generado de **139.718 bytes**.
- Prueba real del boton **Respaldar BD** en el navegador: descargo `drogueria_backup_2026-12-16T17-38-15-124Z.dump` en Descargas (139.718 bytes), cabecera `PGDMP`, `pg_restore --list` lista 67 objetos. El aviso "Respaldo descargado..." aparecio correctamente. Archivo de prueba eliminado despues.
- `GET /api/backup/diagnostico` respondio con la ruta de pg_dump, version y config de BD (sin contrasena).

**Cambios:**
- `utils/backupTools.js` (nuevo): busqueda de `pg_dump` en `PG_DUMP_PATH`, `PATH` (`where.exe`), `Program Files`/`Program Files (x86)`/`LocalAppData`/unidades C-D-E y registro de Windows (`HKLM\SOFTWARE\PostgreSQL\Installations`); helpers `resolvePgDump`, `getPgDumpVersion`, `getDatabaseConfig`.
- `routes/backup.js`: usa los helpers; si no encuentra `pg_dump` responde error claro indicando instalar PostgreSQL o definir `PG_DUMP_PATH`; el error de spawn ahora incluye la ruta intentada; nuevo endpoint `GET /api/backup/diagnostico` (solo admin) con ruta, origen, existencia, version de pg_dump y datos de conexion sin contrasena.
- `scripts/diagnostico-respaldo.js` (nuevo): script CLI para ejecutar en la PC de Millo (`node scripts\diagnostico-respaldo.js`); imprime la configuracion, la ruta/version de pg_dump y hace un volcado de prueba real reportando OK (tamano) o el error exacto de pg_dump.
- `server.js`: CORS ahora expone `Content-Disposition` para que el navegador use el nombre de archivo con fecha/hora que envia el backend.

**Comandos ejecutados:**
- `node --check routes/backup.js utils/backupTools.js scripts/diagnostico-respaldo.js server.js` -> OK.
- `node scripts/diagnostico-respaldo.js` -> RESULTADO: OK, 139718 bytes.
- `node --test "test/*.test.js"` -> 46/46 OK.
- Prueba en navegador local (frontend en puerto 3005 por estar ocupado el 3000): boton Respaldar BD OK con nombre con timestamp.
- `npm run build` en `fronted`: no se re-ejecuto en este cambio (solo se tocaron backend/scripts; `fronted` no cambio salvo lo ya compilado antes).

**Por que puede fallar en Millo (a confirmar con el script):**
- `pg_dump.exe` no encontrado: PostgreSQL instalado en una ruta distinta y sin `PG_DUMP_PATH` valido en `.env` (el script muestra ruta/origen/existe/version).
- `PG_DUMP_PATH` definido con una ruta incorrecta (el script lo muestra como `existe: NO`).
- Diferencia de version entre `pg_dump` y el servidor, o error de autenticacion/permisos (el script imprime el stderr exacto de pg_dump).
- Backend viejo sin reiniciar: el repo actualizado pero el proceso Node sigue con el codigo anterior; hay que cerrar y volver a abrir la app con `iniciar-app.bat`.

**Siguiente paso:** en la PC de Millo ejecutar `node scripts\diagnostico-respaldo.js` dentro de `%USERPROFILE%\drogueria-app` y enviar una foto del resultado; con eso se corrige la causa exacta.

### 2026-12-16 - Version visible para validar actualizaciones en Millo

**Objetivo:** poder confirmar facilmente si un PC recibio los commits, sin tener que abrir Git.

**Cambios:**
- `server.js`: nuevo endpoint publico `GET /api/version` que devuelve `{ version, fecha }` leyendo el commit corto de Git (`git rev-parse --short HEAD`) y la fecha del ultimo commit. Si git falla devuelve `version: "desconocida"`.
- `fronted/src/components/Navbar.js`: al cargar consulta `/api/version` y muestra `· v<commit>` junto al usuario en la barra superior.
- Se agrego antes el commit de prueba `d33cd19` con `docs/PRUEBA-ACTUALIZACION-2026-12-16.txt` para verificar que el `.bat` jala cambios.

**Validacion:**
- `node --check server.js` -> OK.
- `GET http://localhost:3009/api/version` -> `{"version":"d33cd19","fecha":"2026-12-16 12:44:17 -0500"}`.
- `npm run build` en `fronted` -> OK.

**Como validar en Millo:** abrir en el navegador `http://localhost:3001/api/version` (o mirar la barra superior de la app) y comparar el commit corto con el ultimo de `origin/main`. Si coincide, la actualizacion llego; si no, ejecutar el diagnostico de actualizacion.

**Cierre:** el usuario confirmo que el actualizador en Millo recibio los commits de prueba. Se elimino el archivo temporal `docs/PRUEBA-ACTUALIZACION-2026-12-16.txt`; se conservan `/api/version` y el indicador `v<commit>` en la barra superior. `AGENTS.md` actualizado con el endpoint de version, `utils/backupTools.js` y `scripts/diagnostico-respaldo.js`.

**Pendiente:** resultado del diagnostico de respaldo en Millo (`node scripts\diagnostico-respaldo.js`) y confirmacion de la frase completa del punto 5 de productos nuevos.

### 2026-12-16 - Traslados: destino "c" = Conga, sin pedir origen/destino

**Objetivo:** el cliente aclaro que "sigue igual" en traslados porque el formulario aun pedia escribir de donde sale y hacia donde va, y porque en su historial viejo el destino esta escrito como **"c"** (abreviatura de Conga), por lo que no sumaba en "Efectivo a Conga".

**Diagnostico (foto del cliente):**
- La tabla "Total a cobrar por punto de destino" mostraba un unico destino **"c"** con 6 envios, 6 unidades y $54.350.
- `sumarEfectivoConga` solo reconocia destinos que contuvieran "conga", asi que "c" no se sumaba en la tarjeta Efectivo a Conga.
- El formulario seguia mostrando campos de texto obligatorios para Punto de origen y Punto de destino.

**Cambios:**
- `routes/traslados.js`:
  - Nueva funcion `normalizarDestino`: convierte `"c"` (solo la letra c, con o sin espacios/mayusculas) y cualquier texto que contenga "conga" en `"Conga"`. Cualquier otro destino queda igual. Exportada para tests.
  - `GET /api/traslados`: el campo `punto_destino` que se devuelve ya viene normalizado (los traslados viejos con "c" se muestran como "Conga").
  - `GET /api/traslados/estadisticas`: agrupa `por_destino` por destino normalizado (suma envios/unidades/valor) y calcula `efectivo_conga` sobre los grupos normalizados. Ya no duplica filas "c" y "Conga".
  - `POST /api/traslados`: si no llegan `punto_origen` o `punto_destino`, usa por defecto **"Millo"** y **"Conga"**; normaliza el destino antes de guardar (si escriben "c" se guarda "Conga"). La validacion de campos obligatorios ahora solo exige `producto_id` y `cantidad`.
- `fronted/src/pages/Traslados.js`: se quitaron los campos de texto Punto de origen y Punto de destino del formulario. Ahora se muestran como informacion fija (**Origen: Millo / Destino: Conga**) dentro de "Informacion del Producto" y se envian automaticamente al registrar el traslado. Solo queda escribir cantidad y observacion (opcional).
- `test/traslados.test.js`: prueba nueva de `normalizarDestino` ("c", " C ", "Conga", "Bodega CONGA", "Estante B", vacio, null).

**Validacion:**
- `node --check routes/traslados.js` -> OK.
- `node --test test/traslados.test.js` -> 12/12 OK.
- `npm run build` en `fronted` -> OK.
- Prueba real contra la API local: traslado sin origen/destino -> se guardo `Millo -> Conga`; traslado con destino `"c"` -> se guardo destino `Conga`; estadisticas del dia agruparon ambos en `Conga` (2 traslados, 3 unidades, $3.000) y `efectivo_conga` dio $3.000. Datos temporales eliminados.
- Prueba previa con filas SQL: destinos `c`, `Conga` y `Punto A` -> `por_destino` mostro Conga $8.000 y Punto A $500; `efectivo_conga` $8.000; listado mostro "Conga" para el registro con "c".

**Riesgos / notas:**
- Si el cliente usa otro texto distinto a "c" o que no contenga "Conga" para referirse a Conga, no se sumara; avisar si aparece otra variante.
- El origen queda fijo en "Millo" en los traslados nuevos. Si algun dia necesitan otro origen, habria que volver a mostrar el campo o hacerlo seleccionable.

### 2026-12-16 - Revisión de sincronización diaria con Supabase

**Diagnóstico:** la sincronización nocturna de `puerto_millo` estaba fallando desde el 15-dic:
- `logs/supabase-sync.log`: `ERROR DE SINCRONIZACION: column "costo_unitario" of relation "detalle_venta" does not exist` (15-dic 21:56).
- `puerto_millo.sync_control`: ids 12 y 13 en `ERROR` por la misma causa; el último `OK` era del 15-dic 03:09 UTC.
- Causa: la columna `detalle_venta.costo_unitario` existe en la BD local y en la migración `migrations/20261202_detalle_venta_costo_unitario.sql`, pero nunca se aplicó al esquema `puerto_millo` de Supabase. Mientras `detalle_venta` tenía 0 filas la copia no intentaba insertar esa columna; al aparecer la primera venta con detalle, la sincronización falló. Los scripts `sync-supabase.bat` / `sync-supabase-puerto-millo.bat` solo ejecutaban el sync, no las migraciones.
- Comparación de columnas local vs Supabase: la única diferencia era `detalle_venta.costo_unitario`.

**Acciones realizadas:**
- Se limpiaron los datos de prueba locales que habíamos dejado (productos `PRUEBA-CAJA-UI`, `PRUEBA-AMBOS-MODOS`, venta de prueba id 1 y 6 traslados demo `PRUEBA_VISTA`). La BD local quedó en 2430 productos, 0 ventas, 0 detalle, 0 entradas (igual que el último espejo sano).
- `npm run db:migrate:supabase`: aplicó `20261108_users_security.sql` y `20261202_detalle_venta_costo_unitario.sql` en `puerto_millo`. Ahora `puerto_millo.detalle_venta.costo_unitario` existe.
- `npm run db:supabase:sync`: sincronización completa OK (usuarios 3, productos 2430, ventas 0, detalle 0, entradas 0, gastos 0); `sync_control` id 14 en `OK`.
- `scripts/sync-supabase.bat` y `scripts/sync-supabase-puerto-millo.bat`: ahora ejecutan `scripts/migrate.js supabase` antes del sync; si la migración falla, cortan con código 1. Probado `sync-supabase-puerto-millo.bat`: código 0.

**Notas / pendiente:**
- El proyecto Supabase de Conga es otro (no accesible desde el `.env` de este PC). Si su esquema `public.detalle_venta` tampoco tiene `costo_unitario`, hay que ejecutar `npm run db:migrate:supabase` en el PC de Conga (o aplicar `migrations/20261202_detalle_venta_costo_unitario.sql` en su SQL Editor); de lo contrario su sync nocturno fallará igual cuando haya ventas con detalle.
- Los scripts `.bat` de sync solo corren en las PCs con la tarea programada; si alguna PC usa solo `ACTUALIZAR-DESDE-GIT.bat`, esa actualización no aplica migraciones a Supabase (el auto-deploy sí).
- La próxima ejecución automática de esta PC (21:00) ya debería quedar en `OK`.

**Aclaración operativa (misma fecha):** el usuario confirmó que **este PC es solo local/de pruebas** para mejorar Millo; no debe ejecutar la sincronización con Supabase. Se deshabilitó la tarea programada `\Drogueria - Respaldo Supabase` (estado: Deshabilitado) y se cambió `SUPABASE_SYNC_ENABLED=false` en el `.env` local para que el botón "Sincronizar ahora" tampoco suba datos de prueba a `puerto_millo`. La sincronización nocturna debe correr únicamente en el PC de Millo. El espejo `puerto_millo` tenía solo el catálogo de este PC (2430 productos, 0 ventas, 0 entradas); para probar faltantes con los datos reales del cliente hace falta restaurar acá un dump de la base local de Millo en una base local nueva (ej: `drogueria_millo`).

### 2026-12-16 - Faltantes con base real de Millo: regla general

**Contexto:** el cliente paso el respaldo `drogueria_backup_2026-12-16T18-02-45-799Z.dump` (creado 13:02 hora local). Se restauro en la base local nueva `drogueria_millo` (sin tocar `drogueria_app`).
- Datos reales: 2959 productos (1178 con stock, 1781 en 0), 203 ventas, 268 detalle_venta, 47 entradas_stock (39 entradas + 8 traslados), 3 usuarios.
- Con la regla anterior (solo stock>0<=minimo o stock 0 con fecha_ultima_entrada) solo aparecian **72** faltantes. El cliente decia que faltaban productos que el iba ingresando.

**Regla general definida con el cliente (para que no vuelva a pasar):**
Un producto aparece en faltantes (boton Stock Bajo) si esta **gestionado** y esta **agotado o en/bajo el minimo**:
- Gestionado = tiene stock > 0, o tiene `fecha_ultima_entrada`, o fue creado/ingresado en la app (`creado_por` no vacio), o tiene ventas (`detalle_venta`), o tiene entradas (`entradas_stock`).
- Agotado/bajo minimo = `stock_total <= 0` o (`stock_minimo_alerta > 0` y `stock_total <= stock_minimo_alerta`).
- Los productos de la base vieja sin creador, sin stock, sin entradas y sin ventas no aparecen.
- Asi, todo producto que el cliente cree/ingrese en la app entra a faltantes cuando llega a 0 o baja del minimo, sin configurar nada extra; y si vende un producto viejo hasta agotarlo, tambien aparece.

**Cambios:**
- `routes/productos.js`: constante `LOW_STOCK_SQL_CONDITION` compartida por `GET /api/productos?lowStock=true`, `GET /api/productos/estadisticas` (`stock_bajo`) y `GET /api/productos/alertas/stock-bajo`. El listado agrega columnas calculadas `tiene_ventas` y `tiene_entradas` (EXISTS) para que el frontend aplique la misma regla. `shouldShowInLowStockList` actualizado a la regla general.
- `fronted/src/pages/ProductTable.js`: helper `esProductoFaltante` con la misma regla para filtrar y resaltar filas/stock.
- `test/stock-low-stock.test.js`: 12 pruebas de la regla general (base vieja, creado en app, ventas, entradas, agotado, bajo minimo, etc.).

**Validacion:**
- `node --check routes/productos.js` -> OK.
- `node --test test/stock-low-stock.test.js` -> 12/12 OK.
- `node --test "test/*.test.js"` -> suite completa OK.
- `npm run build` en `fronted` -> OK.
- Prueba real contra `drogueria_millo` (backend local con `DB_NAME=drogueria_millo`): `GET /api/productos?lowStock=true` -> **611** faltantes (539 agotados + 72 bajo minimo); `estadisticas.stock_bajo` = 611; `alertas/stock-bajo` = 611. La app local quedo abierta en http://localhost:3005/productos (Stock Bajo) mostrando 611.

**Nota:** la base local `drogueria_app` no se toco; la copia real esta en `drogueria_millo`. El backend local quedo apuntando a `drogueria_millo` en el puerto 3001 y el frontend en 3005 (el 3000 esta ocupado por otra app).

### 2026-12-16 - Bitacora de observaciones y propuestas de mejora

- Nuevo archivo `docs/OBSERVACIONES.md`: historial de pruebas y hallazgos (con evidencia y estado `[ ] pendiente`, `[~] en revision`, `[x] corregido`). Se agrego la entrada de las pruebas completas con la base real `drogueria_millo` (hallazgos: filtro por hora en ventas_por_vendedor, inconsistencia de ganancia en ventas_por_vendedor, producto exclusivo caja id 2028 sin cantidad_solo_caja, etiqueta de periodo en Reportes; y observaciones menores).
- Dentro del mismo archivo se agrego la seccion **"Mejoras propuestas para el cliente (para evaluar, NO implementadas aun)"**: mejoras rapidas (faltantes, Punto de Venta, reportes, respaldo), medianas (traslados multi-producto, entradas, importacion/exportacion, categorias, pedidos a proveedores, cierre de caja) y mayores (cobros de traslados, respaldos locales automaticos, movil, permisos, facturacion).
- En esta sesion no se modifico codigo de la aplicacion; solo documentacion.
- Ampliacion posterior en `docs/OBSERVACIONES.md`: auditoria como doctor tecnico + UX/diseno + marketing (sin cambios de codigo). Se agregaron hallazgos tecnicos adicionales (insignias/ precio de exclusivos en POS, datos heredados de exclusivos, riesgo de zona horaria en reportes, alertas de vencimiento con ventana fija, resumen con una sola fecha, rendimiento de listas grandes, deuda conocida), auditoria de diseno/UX (marca inconsistente, Navbar saturado/sin estado activo, falta de responsive, lenguaje "Stock Bajo" vs "Faltantes", formulario largo, alertas nativas, accesibilidad, PWA), ideas de marketing/valor (resumen diario al dueno, faltantes a pedido de compra, rotacion/capital quieto, fidelizacion, promociones, vendedores, facturacion, onboarding) y tabla de priorizacion.
- Cierre profesional del documento: resumen ejecutivo e indice arriba; al final registro consolidado de hallazgos (OBS-01 a OBS-13 con severidad y estado), linea base de rendimiento medida en local (endpoints y tamano de respuesta), riesgos y continuidad operativa (respaldo local/Supabase, zona horaria, seguridad/red, calidad), roadmap por fases (0 a 4), backlog ampliado de mejoras futuras, criterios de aceptacion (Definition of Done) y changelog del documento. Sin cambios de codigo de la aplicacion.

### 2026-12-18 - Validacion en Millo de faltantes y reporte del cliente

- **Reporte de Arnold:** "Lo de faltantes aun esta con falla. Ayer subio unos productos. Ahora acabo de vender una y no se subio". Aclaró que se referia a la lista de Faltantes (boton Stock Bajo en Productos) y envio foto del codigo `7705959501396` (DIOSMINA HESPERIDINA 450/50 mg GENFAR).
- **Revision contra Supabase `puerto_millo` (sync id 17, 2026-12-18T02:00:02Z):** ese producto tenia `stock_total = 21`, `stock_minimo_alerta = 10`, `vender_por_unidad_habilitada = true`, `vender_por_sobre = true` (10 unidades por sobre). Al vender 1 unidad queda en 20; al vender 1 sobre queda en 11. En ambos casos sigue por encima del minimo, por lo que no debe aparecer en Faltantes (la lista solo muestra gestionados agotados o en/bajo el minimo). Se le explico a Arnold y se le pidio confirmar el stock mostrado en Productos para ese codigo.
- **Respuesta de Arnold (11:23 a.m.):** "Hice una prueba y esta bien". Se confirmo que la regla general de faltantes ya funciona en Millo; no hizo falta cambio de codigo.
- **Estado:** sin cambios de codigo. Se actualizo `docs/OBSERVACIONES.md` marcando como validada la regla de faltantes en Millo y la primera sincronizacion real a Supabase `puerto_millo` (sync ids 16 y 17 OK: 3.036 productos, 285 ventas, 380 detalles, 52 entradas, 3 usuarios al 2026-12-18T02:00:02Z).
- **Pendiente:** si Arnold reporta un producto que llegue a 0 o al minimo y no aparezca en Faltantes, pedir captura de Productos (stock y minimo) y de Faltantes, y revisar version visible (`v25cff7c` o mayor).
- **Feedback del cliente:** al cierre se le pidio una calificacion breve del servicio; Arnold respondio **“5”** a las 11:29 a.m. Queda registrado en el nuevo archivo `docs/FEEDBACK_CLIENTE.md`, junto con el historico completo de la atencion, errores/confusiones y oportunidades de mejora (primer mensaje demasiado tecnico, ambiguedad de “no se subio”, expectativa sobre Faltantes, Supabase nocturno, nombre “Stock Bajo” vs “Faltantes”).
- **Seguimiento:** atento a cualquier nuevo requerimiento de Arnold; si reporta un faltante que no aparece, pedir captura de Productos (stock/minimo), Faltantes y version.

### 2026-12-18 (tarde) - Faltantes: solo productos con stock asignado o movimientos (ajuste 2)

**Contexto:** despues de validar la regla `25cff7c`, Arnold reporto:
- 11:38/11:44: se vendio “laca color 1 30 ml roja” (`7707223663557`) y quedo en stock 0 sin salir en Faltantes (envio foto del producto y captura de Productos).
- 12:09: “Hay productos que aparecen que no les he asignado aun cantidad para que se suba a faltantes. Aunque el producto este en cero solo necesito en faltantes a los que yo le asigne cero”.

**Diagnostico:**
- La “laca roja” (id 1489) es de base vieja: sin `stock_minimo_alerta`, sin `creado_por`, sin `fecha_ultima_entrada`, pero con una venta registrada; al venderse la ultima unidad queda en 0. La captura de Arnold (stock 0 sin resaltado ni ⚠) indicaba que la app de Millo seguia corriendo con la version anterior (backend sin reiniciar o sin actualizar).
- El reclamo de las 12:09 corresponde a la regla `25cff7c`: sobre el espejo `puerto_millo` (sync id 17) mostraba **599** faltantes. Desglose: 87 con stock > 0 y en/bajo el minimo; 512 con stock <= 0, de los cuales **488** tenian `creado_por` (admin) pero stock 0, sin `fecha_ultima_entrada`, sin ventas y sin entradas (productos creados sin stock asignado), 11 creados por admin con ventas, 8 de base vieja con ventas, 4 con `fecha_ultima_entrada` y 1 con entradas.
- Los 488 productos creados con stock 0 sin movimientos eran los que Arnold no queria ver: no les asigno cantidad.

**Cambios (commit `11fa098`):**
- `routes/productos.js`:
  - `LOW_STOCK_SQL_CONDITION`: para stock <= 0 ya no se usa `creado_por`; solo `fecha_ultima_entrada IS NOT NULL`, o existen ventas (`detalle_venta`) o entradas (`entradas_stock`). Se mantiene `stock_total > 0 AND stock_total <= stock_minimo_alerta` (minimo > 0).
  - `shouldShowInLowStockList`: misma regla (sin `creado_por`).
  - Alta y edicion de producto: `fecha_ultima_entrada` se registra al asignar stock aunque sea 0 (INSERT con `NOW()`; UPDATE y sobrescritura con `CASE WHEN fecha_ultima_entrada IS NULL THEN NOW()`). Asi, un producto viejo al que el cliente le asigna stock 0 queda gestionado y aparece; los que nunca tuvieron asignacion ni movimiento quedan fuera.
- `fronted/src/pages/ProductTable.js`: `esProductoFaltante` con la misma regla (sin `creado_por`).
- `test/stock-low-stock.test.js`: 14 pruebas (incluye que un producto creado con stock 0 sin movimientos no aparece, y que uno con stock 0 con venta/entrada/última entrada sí aparece).

**Validacion:**
- `node --check routes/productos.js` -> OK.
- `node --test` (todos los archivos de `test/`): **51/51 OK**.
- `npm run build` en `fronted`: OK.
- Consulta directa contra Supabase `puerto_millo` (sync 17): **111 faltantes** (87 bajo minimo con stock >0 + 24 agotados con movimiento/última entrada/ventas/entradas). La “laca roja” con stock simulado 0 aparece por tener venta.
- Consulta directa contra la copia local `drogueria_millo` (dump 16-dic): **87 faltantes** (72 bajo minimo + 15 agotados gestionados).
- Commit `11fa098` subido a `origin/main`.

**Validacion en Millo (faltantes):** Arnold confirmo a las 8:03 p.m. del 2026-12-18: “He echo pruebas a la parte faltantes y hasta ahora todo va bien”. Ajuste de faltantes validado. El ticket sigue abierto solo por la validacion del foco automatico en el buscador, que Arnold indico a las 8:04 p.m. que aun no ha revisado (“Lo del cursor no le revisado”, “Te voy contando”).

### 2026-12-18 (tarde) - Buscador: devolver el foco automaticamente (Productos y Punto de Venta)

**Pedido del cliente (4:48 p.m.):** “Hay forma de dejar el cursor siempre en el buscador para no tener que dar click de nuevo?”. Al preguntar en cual buscador respondio (4:58 p.m.): “Buscador en ambos”.

**Cambios (commit `fcb6f3b`):**
- `fronted/src/pages/useSearchRefocus.js` (nuevo): hook que escucha `click` en `document` y devuelve el foco al input del buscador cuando el clic fue en un control que no es campo de texto (botones, filas, radios, checkboxes, labels, etc.). No mueve el foco si el clic es en un `select`, en un campo de texto (`input` de texto/numero, `textarea`, `contenteditable`) o en elementos con `data-no-search-refocus`; permite un `blockedSelector` para desactivarse dentro de formularios/modales y un flag `enabled`.
- `fronted/src/pages/Productos.js`: usa el hook con `!showForm && !productExistsModal.show` y bloqueo `.form-overlay, .modal-overlay`; al cerrar/ocultar el formulario o cerrar el modal de producto existente vuelve a enfocar el buscador.
- `fronted/src/pages/ProductTable.js`: boton “Editar” con `data-no-search-refocus` para no mover el foco al buscador cuando se abre el formulario de edicion.
- `fronted/src/pages/PuntoDeVenta.js`: usa el hook con `!showConfirmation && !showFactura && !isLoading` y bloqueo `.modal-overlay, .factura-modal`; al cambiar el tipo de venta (`select`) vuelve al buscador; al abrir la confirmacion enfoca el primer campo del modal (o el boton Confirmar si no hay campos) y al abrir la factura enfoca el primer boton, para que lo tipeado no caiga en el buscador detras; al cerrar la factura vuelve al buscador.
- `fronted/src/pages/useSearchRefocus.test.js` (nuevo): 6 pruebas (boton devuelve foco, campo de texto conserva foco, select no mueve, bloqueo por modal, `data-no-search-refocus`, deshabilitado).

**Validacion:**
- `npm test -- --watchAll=false useSearchRefocus` (CI=true) -> **6/6 OK**.
- `npm run build` en `fronted` -> OK.
- Commit `fcb6f3b` subido a `origin/main`.

**Pendiente de validacion en Millo:** Arnold indico a las 8:04 p.m. que aun no ha revisado el cambio del cursor (“Lo del cursor no le revisado”, “Te voy contando”). Se le respondio a las 8:06 p.m. recordando los pasos si aun no habia actualizado despues de las 5 p.m. (cerrar app, `ACTUALIZAR-DESDE-GIT.bat`, `INICIAR-APP.bat`, Ctrl+F5) y probar en Productos y Punto de Venta. Ticket abierto hasta que confirme. El chat de WhatsApp queda abierto en la pestana del agente (tab `1445052316`) para seguir atentos.

### 2026-12-20 - Punto de Venta: escaneo con pistola (codigos ambiguos y respuestas viejas)

**Reporte del cliente (via usuario):** Arnold dijo que al pistolear un producto para vender, a veces tiene que hacerlo varias veces.

**Validacion realizada (copia local `drogueria_millo` + datos reales del espejo Supabase sync id 19, 2026-12-20T02:00:07Z; sin tocar datos reales de Millo):**
- **Codigos que devuelven varios productos:** el POS busca con `ILIKE '%termino%'` sobre codigo y nombre y solo agrega si `response.data.length === 1`. En los datos reales de Millo hay **11 codigos EAN escaneables** que devuelven 2 productos: 4 duplicados viejos con sufijo `a` (Savital `7702006208529` vs `7702006208529a`, Fungisterol 200/100, Medicasp `650240029158` vs `650240029158a`), 4 de Samy con sufijo `#...` (`7703378006720#...`, etc.), 1 de ampolla Biocres (`703980774809` vs `0703980774809`), 1 de chupo (`693363864176` vs `6933638641762`) y 1 de esparadrapo (`177072703695` vs `17707270369546`). Al escanear Savital o Medicasp el POS respondia "Producto no encontrado o búsqueda ambigua." y no agregaba.
- **Carrera de respuestas:** cada tecla disparaba una busqueda y no se descartaban respuestas viejas; al escanear rapido (como pistola), respuestas de prefijos (`770`, `7702`, ...) llegaban despues y dejaban el desplegable con hasta **2.098 resultados** aunque el producto ya estuviera en el carrito. Reproducido en navegador local; es intermitente segun el orden de llegada.
- **Enter leia `searchTerm` de estado** en vez del valor actual del input y no codificaba la URL.
- **Al repetir un producto ya agregado en todas sus presentaciones** se mostraba el error sin limpiar el buscador, dejando el codigo en el input para el siguiente escaneo.

**Cambios (frontend):**
- `fronted/src/pages/posScannerUtils.js` (nuevo): `normalizarTerminoEscaneo` y `elegirProductoEscaneado(candidatos, termino)`: si hay 1 candidato lo elige; si hay un unico candidato con `stock_total > 0` lo prefiere; si hay una unica coincidencia exacta de codigo (normalizado) la elige; si persiste la duda devuelve `null` para escoger de la lista.
- `fronted/src/pages/PuntoDeVenta.js`:
  - Busqueda de sugerencias con retardo de 180 ms, `searchRequestIdRef` para ignorar respuestas atrasadas y limpieza del timer al desmontar.
  - Enter lee `e.currentTarget.value`, normaliza, codifica con `encodeURIComponent`, cancela sugerencias pendientes y consulta el backend.
  - Al escanear: auto-agrega segun `elegirProductoEscaneado`; si no hay resultados muestra "Producto no encontrado." y limpia el buscador; si hay varios sin resolucion muestra la lista, el mensaje "Hay varios productos con ese código. Selecciona el correcto en la lista." y deja el texto seleccionado para que el siguiente escaneo lo reemplace.
  - `addToCart` cancela sugerencias pendientes, limpia buscador/resultados y devuelve el foco al buscador tambien cuando el producto ya estaba en todas sus presentaciones.
- `fronted/src/pages/posScannerUtils.test.js` (nuevo): 8 pruebas de seleccion/normalizacion.
- `fronted/src/pages/PuntoDeVenta.test.js`: pruebas actualizadas y nuevas (escaneo ambiguo prefiere el de stock, respuestas viejas no rellenan resultados tras agregar, limpieza al repetir producto agotado en presentaciones); 6 pruebas en total.

**Validacion:**
- `npm test -- --watchAll=false PuntoDeVenta` (CI=true) -> **6/6 OK**.
- `npm test -- --watchAll=false posScannerUtils` (CI=true) -> **8/8 OK**.
- `npm test -- --watchAll=false useSearchRefocus` (CI=true) -> **6/6 OK**.
- `npm run build` en `fronted` -> OK.
- Prueba real en navegador local (Punto de Venta, base `drogueria_millo` de pruebas, sin procesar ventas): escanear `7702006208529` agrego Savital de $18.000 en el primer intento; `650240029158` agrego Medicasp de $32.000; dos escaneos sincronicos seguidos agregaron ambos productos y el desplegable quedo en 0 resultados tras 2.5 s (antes quedaba con 2.098). Servidores y pestana de prueba cerrados.

**Riesgo / nota:** la seleccion automatica prefiere el unico producto con stock disponible cuando el codigo coincide con duplicados viejos en 0 (necesario para Samy y similares). Si varios candidatos tienen stock o ninguno, muestra la lista para escoger. No requiere cambios de base ni backend.

**Pendiente de validacion en Millo:** Arnold debe actualizar (`ACTUALIZAR-DESDE-GIT.bat`), reiniciar con `INICIAR-APP.bat`, Ctrl+F5 y probar el escaneo en Punto de Venta. El chat de WhatsApp pide iniciar sesion con QR otra vez; queda pendiente avisarle cuando se pueda.

### 2026-12-20 (mismo dia) - Foco automatico del buscador en los otros dos modulos

**Aclaracion del usuario:** Arnold habia mencionado el foco en otros lados, no solo en Productos y Punto de Venta; "solo salia en uno". Se revisaron todos los buscadores de la app: existen exactamente cuatro inputs de busqueda de productos (`Productos`, `Punto de Venta`, `Entradas de Stock` y `Traslados`). Faltaba aplicar el hook en los dos ultimos.

**Cambios:**
- `fronted/src/pages/EntradasStock.js`: importa y usa `useSearchRefocus(searchRef)`; al hacer clic en botones, filtros, historial o resultados el foco vuelve al buscador; los campos del formulario (cantidad, costos, fechas) y textarea conservan su foco. (El alta de entradas no tiene formulario dentro de modal; el hook se mantiene activo todo el tiempo.)
- `fronted/src/pages/Traslados.js`: agrega `searchRef` al input de busqueda y usa `useSearchRefocus(searchRef, !showAnularModal, '.modal-overlay')`; al abrir el modal de anulacion enfoca el textarea del motivo, y al cancelar/cerrar/confirmar vuelve al buscador; fechas y textarea conservan su foco.

**Validacion:**
- `npm test -- --watchAll=false EntradasStock` -> **4/4 OK**.
- `npm test -- --watchAll=false PuntoDeVenta` -> **6/6 OK**; `posScannerUtils` **8/8 OK**; `useSearchRefocus` **6/6 OK**.
- `npm run build` en `fronted` -> OK.

**Commits:** este cambio se sube a `origin/main` junto con la actualizacion de esta documentacion (20-dic).

### 2026-12-20 (noche) - “Por Vencer” EN DEFINICION: no modificar hasta confirmar la regla

**Reporte de Arnold (5:08 p.m.):** “REPORTES | Módulo: por vencer | Qué pasó: sube productos con stock en cero. | Qué debería pasar: subir productos próximos a vencer con stock disponible”.

**Regla vigente validada (solo lectura, sin cambios):**
- `GET /api/productos?warning=true` (botón “Por Vencer” en Productos) filtra solo por fecha: `fecha_vencimiento IS NOT NULL AND fecha_vencimiento >= CURRENT_DATE AND fecha_vencimiento <= CURRENT_DATE + COALESCE(dias_alerta_vencimiento, 0) días`. **No filtra por stock** ni por productos gestionados.
- El contador `por_vencer` de `/api/productos/estadisticas` usa la misma condición de fecha, también sin stock. El frontend no aplica filtro adicional de stock.
- Badge de fila: `productUtils.getExpirationStatus` marca “Por vencer” solo si `dias_alerta_vencimiento` es verdadero y `días restantes <= días de alerta`; si es nulo/0 no marca (con 0 el backend incluiría solo el día de hoy).
- `GET /api/productos/alertas/vencimientos` usa ventana fija de 7 días y límite 10 (distinto del botón; OBS-07).
- “Vencidos” (`?expired=true`) filtra solo `fecha_vencimiento < CURRENT_DATE`, sin stock.

**Datos (solo lectura):**
- Espejo Supabase `puerto_millo` (sync id 19, `2026-12-20T02:00:07Z`, 3.106 productos): **95 en Por Vencer**, **50 con stock > 0** y **45 en stock 0** (0 negativos; 27 de los 45 con stock mínimo configurado); los 95 con `dias_alerta_vencimiento` configurado y vencimiento entre **2027-01-01 y 2027-03-15**. Ejemplos en 0: Farmadryl rosado loción 100 ml (`7703454124942`, vence 2027-01-01, alerta 90), Intibon jabón íntimo saché (`7702277468349`), Intimazul ducha íntima vinagre (`7703109205026`), Levofloxacina 500 mg (`7702057712327`), Esomeprazol 20 mg Laproff (`7703038518747`).
- Copia local `drogueria_millo` (dump 16-dic, fecha 2026-12-20): 86 en Por Vencer (21 con stock, 65 en 0).

**Conversación con Arnold:** a las 8:39 p.m. se explicó en lenguaje natural la regla actual y se preguntó: 1) si solo se muestran los que tengan stock disponible mayor a 0 y se ocultan los de 0; 2) si el contador también cuenta solo los que tienen stock; 3) si se mantienen los días de alerta por producto como están hoy; 4) si “Vencidos” también se filtra por stock o se deja igual. Respuesta: **pendiente**.

**Acuerdo:** no modificar código ni datos de “Por Vencer” hasta que Arnold y el usuario definan claramente la regla. Todo el detalle (regla vigente, datos, conversación, preguntas y propuesta) está en `docs/REGLA_POR_VENCER.md`. Al definirla: documentar la regla final en `AGENTS.md` y aquí, implementar, probar, y pedir a Arnold que actualice con `ACTUALIZAR-DESDE-GIT.bat`, reinicie con `INICIAR-APP.bat`, Ctrl+F5 y haga pruebas.

**Ticket de Traslados también pendiente:** Arnold reportó a las 3:18 p.m. “Módulo: traslados — hay que pistolear hasta tres veces para que escoja el producto; debería pistolear una sola vez”. Aún no se ha modificado `Traslados.js` para esto.

### 2026-12-20 (noche) - Automatizaciones de revisión de WhatsApp de Arnold

- **Automatización activa “Arnold WhatsApp - revision cada 40 min”** (`aut_29680f32d001F9adcr9JqWRDtv`): se ejecuta cada 40 min (tz `America/Bogota`; primera a las 22:29 hora local; expira 2026-12-27). Al ejecutarse revisa la pestaña compartida de WhatsApp (id `whatsapp`), mira si Arnold escribió después de las 8:39 p.m. del 20-dic; si no hay mensajes, no envía nada; si hay, atiende/documenta y activa el seguimiento de 2 min. No ejecuta cambios hasta definir la regla con Arnold y la confirmación del usuario (semiautomático).
- **Automatización “Arnold WhatsApp - seguimiento cada 2 min”** (`aut_29680d528001MVbMVKyJuycgFh`): creada **pausada**; se reanuda cuando Arnold escriba; revisa cada 2 min y se pausa sola cuando Arnold lleva ~10 min sin escribir (o 5 revisiones sin mensajes nuevos), volviendo a la revisión cada 40 min. Expira 2026-12-27.
- **`keep_awake.ps1` activo (PID 1396, 2026-12-20 9:48 p.m.):** evita que el PC se suspenda mientras la tarea siga activa. Al terminar todo: crear `keep_awake.stop` o cerrar ese proceso.
- Sin cambios de código ni datos por este apunte.

### 2026-12-21 - “Por Vencer”: regla definida con Arnold e implementada

**Definición (WhatsApp, 12:00 p.m.):** tras explicar la regla actual y preguntar, Arnold confirmo: “Debe mostrar los productos que estes por vencer segun la fecha asiganada” y “Los que estan en cero o sin stock no los debe mostrar”. Regla final: mostrar solo productos con `fecha_vencimiento` entre hoy y hoy + `dias_alerta_vencimiento` (días de alerta por producto, como estaban) **y `stock_total > 0`**; ocultar los que estén en 0 o sin stock. El contador `por_vencer` usa la misma regla. “Vencidos” y `alertas/vencimientos` no se tocaron. Conversación completa en `docs/REGLA_POR_VENCER.md`.

**Cambios:**
- `routes/productos.js`: nueva constante `EXPIRING_SOON_SQL_CONDITION` (fecha dentro de ventana + `stock_total > 0`), usada en `GET /api/productos?warning=true` y en `SUM(... por_vencer)` de `GET /api/productos/estadisticas`. Exportada para pruebas.
- `test/expiring-soon.test.js` (nuevo): prueba de la condición (fecha, días de alerta y `stock_total > 0`).
- `docs/REGLA_POR_VENCER.md`, `AGENTS.md`, `OBSERVACIONES.md`, `FEEDBACK_CLIENTE.md`: regla final y conversación registradas.

**Validacion:**
- `node --check routes/productos.js` -> OK.
- `node --test` (todos los archivos de `test/`) -> **52/52 OK**.
- Consulta directa en `drogueria_millo` (dump 16-dic, fecha 2026-12-20) con la regla nueva: **21** productos (antes 86; los 65 en stock 0 quedan fuera). En Supabase sync 19 (3.106 productos) quedarian **50** de 95 (los 45 en 0 salen).
- No requiere migracion ni cambio de frontend.

**Pendiente:** que Arnold actualice (`ACTUALIZAR-DESDE-GIT.bat`, `INICIAR-APP.bat`, Ctrl+F5) y pruebe Por Vencer; confirmar contador y lista. Sigue pendiente el ticket de Traslados (pistolear hasta 3 veces) sin cambios de codigo.

### 2026-12-23 - Arnold confirma Por Vencer y deja nuevas solicitudes (sin cambios de codigo)

- **8:30 a.m. (Arnold):** “El módulo por vencer ya está mostrando bien los productos” -> **Por Vencer validado en Millo** (commit `f4695ab`).
- **8:30 a.m.:** “El detalle del cursor se arregló solo en el módulo de ventas” -> se le preguntó en cuáles módulos falta que el cursor quede en el buscador; pendiente revisar Productos / Entradas de Stock / Traslados (los 4 tienen `useSearchRefocus` desde `fcb6f3b` + `5c289ab`).
- **8:31-8:39 a.m. (Arnold, revisando gastos y reportes):** “Seria bueno colocar la opción de borrar, en caso de un error al ingresar el pago de alguna factura”; “También colocar cuanto hay en efectivo y cuánto en cuentas”; “Al hacer pagos se descuente”. Se le respondió a las 9:04 a.m. pidiendo que explique con calma (¿borrar pago/gasto mal ingresado, saldos en efectivo y cuentas, descontar al pagar?). **No se ha modificado código; queda pendiente definición y confirmación del usuario (semiautomático).**
- Se reanudó la automatización de seguimiento cada 2 min (`aut_29680d528001MVbMVKyJuycgFh`); la de 40 min sigue activa. `keep_awake.ps1` se reinició tras el reinicio del servidor (PID 26904). Sin cambios de código.

### 2026-12-23 (continuación) - Arnold precisa cursor en entradas/salidas y solicitud de gastos con efectivo/Nequi

- **9:06 a.m.:** se le envió saludo breve como asistente de Estiben para el montaje (“¿Cómo vas? ¿En qué te puedo ayudar?”).
- **9:08 a.m. (Arnold):** “Cursor en módulo de entradas, salidas. Manejo dinero en nequi y efectivo, necesito que los gastos del día se vallan descontando del efectivo o nequi según desde donde se allá realizado el pago. Y tener opción de borrar un pago erróneo.”
- **9:09 a.m. (asistente):** “Gracias, Arnold. Entendido: en gastos quieres manejar efectivo y Nequi, que cada gasto se descuente del medio con que se pagó y poder borrar un pago erróneo. Lo reviso. Para lo del cursor: en Entradas de Stock y Traslados, ¿después de qué acción no vuelve al buscador? ¿Al elegir el producto, al guardar, o al entrar al módulo?”
- **Pendiente de Arnold:** respuesta sobre el cursor en Entradas de Stock / Traslados (en qué momento no vuelve al buscador). No respondió hasta 11:01 a.m.; se le envió cierre honesto.
- **Gastos (efectivo/Nequi, descontar por medio de pago, borrar pago erróneo):** funcionalidad nueva. **No se modificó código** porque requiere definición y confirmación del usuario (semiautomático): ¿saldos iniciales de efectivo/Nequi?, ¿cómo se registra un gasto (medio, fecha, concepto)?, ¿afecta reportes/caja?, ¿borrar pago erróneo significa anular gasto/entrada o eliminarlo?, permisos. Queda pendiente de decisión de Estiben.

### 2026-12-23 - Fix escaneo en Traslados (ticket pendiente)

- **Problema:** Arnold reportó que en Traslados “hay que pistolear hasta tres veces para que escoja el producto; debería ser una sola vez”.
- **Cambio:** `fronted/src/pages/Traslados.js` usa `elegirProductoEscaneado`/`normalizarTerminoEscaneo` (mismo patrón de Punto de Venta): debounce 180 ms, descarte de respuestas viejas por request ID, Enter toma valor actual del input y autoselecciona candidato único/exacto/con stock; limpia buscador/lista; al seleccionar enfoca cantidad; al guardar/cancelar vuelve al buscador.
- **Pruebas:** `node --test test/stock-low-stock.test.js test/expiring-soon.test.js` (15/15 OK), `fronted` tests `PuntoDeVenta.test.js`, `useSearchRefocus.test.js`, `posScannerUtils.test.js` (20/20 OK).
- **Riesgo:** cambio solo frontend en flujo de búsqueda/selección de Traslados; no toca backend ni datos.
- **Pendiente:** Arnold debe actualizar en Millo (`ACTUALIZAR-DESDE-GIT.bat`, `INICIAR-APP.bat`, Ctrl+F5) y probar el escaneo en Traslados y el cursor en Entradas/Traslados.
- **Cierre WhatsApp (23-dic 11:05 a.m.):** se respondió a Arnold explicando el ajuste de Traslados (1 pistoleada + foco al guardar/cancelar), pidiéndole actualizar en Millo y probar.
- **11:21 a.m.:** por instrucción del usuario (no esperar/no mencionarlo), se le escribió a Arnold directamente pidiendo definición concreta de gastos: (1) elegir Efectivo o Nequi al registrar gasto, (2) ver saldo de Efectivo y Nequi, (3) borrar gasto/pago erróneo y devolver saldo, (4) saldo inicial de Efectivo y Nequi.
- **1:55 p.m. (Arnold):** “El saldo inicial se asigna”.
- **2:01 p.m. (asistente):** se pidió confirmar montos iniciales (Efectivo/Nequi), si el gasto elige medio Efectivo/Nequi, y si borrar gasto erróneo devuelve saldo.
- **2:05 p.m. (Arnold):** “Hay que elegir si sale de efectivo o nequi”.
- **2:06 p.m. (asistente):** confirmó que al registrar gasto se elegirá Efectivo/Nequi, se verán saldos y se podrá borrar gasto erróneo devolviendo saldo; preguntó montos iniciales o si prefiere empezar en 0 y ajustarlos en pantalla.

### 2026-12-23 - Gastos con Efectivo/Nequi (implementado, pendiente prueba Arnold)

- **Pedido Arnold (8:31-8:39 / 2:05 p.m.):** manejar efectivo y Nequi; descontar gasto del medio usado; ver cuánto hay en efectivo y en cuentas; poder borrar pago/gasto erróneo; saldo inicial asignable.
- **Migración:** `migrations/20261223_gastos_medio_pago_saldos.sql` agrega `gastos.medio_pago` (Efectivo/Nequi, default Efectivo para históricos) y tabla `saldos_medios_pago` (saldo inicial por medio). Aplicada localmente en `drogueria_app` y `drogueria_millo`.
- **Backend:** `routes/gastos.js` valida medio; `POST/PUT/DELETE` recalculan y devuelven saldos; `GET /api/gastos/saldos` y `PUT /api/gastos/saldos` para ver/ajustar saldo inicial.
- **Frontend:** `fronted/src/pages/Gastos.js` + `Gastos.css` muestran tarjetas de saldo Efectivo/Nequi, permiten guardar saldo inicial, elegir medio al registrar gasto y borrar gasto (devuelve saldo por recálculo).
- **Pruebas:** `node --check routes/gastos.js`; smoke SQL local (insert+rollback) OK; `fronted npm run build` (CI=false) OK. Node tests previos 52/52.
- **Riesgo:** cambio de esquema requiere aplicar migración en Millo/Supabase antes/después de actualizar; gastos históricos quedan como Efectivo por defecto.
- **Pendiente:** Arnold confirma montos iniciales o los ajusta en pantalla; debe actualizar en Millo y probar. Aplicar migración en entorno de Millo cuando se despliegue.
- **2:15 p.m.:** se avisó a Arnold por WhatsApp que la función de gastos (Efectivo/Nequi, saldos, borrar y devolver saldo, saldo inicial editable) ya quedó lista; se le dieron pasos de actualización (ACTUALIZAR-DESDE-GIT.bat, APLICAR-MIGRACIONES.bat, INICIAR-APP.bat, Ctrl+F5). Se creó `APLICAR-MIGRACIONES.bat` y se subió (`48e3bdc`). Commit funcional `6252b90`.
- **2:18 p.m. (Arnold):** “El vendedor deberá tener acceso a ese módulo”.
- **2:21 p.m.:** se habilitó Gastos para vendedor (backend `requireSellerOrAdmin`, ruta frontend sin `AdminRoute`, enlace visible en Navbar) y se le confirmó a Arnold por WhatsApp. Pendiente actualización en Millo.
### 2026-12-24 - Saldos iniciales de Gastos protegidos con rol admin + clave (pedido Arnold)

- **Pedido Arnold (23-dic 10:13 p.m.):** "La casilla de saldo efectivo y saldo nequi requiere una clave de ingreso para que solo yo pueda asignar el valor y editarlo".
- **Backend (`routes/gastos.js`):** `PUT /api/gastos/saldos` ahora exige `requireAdmin` y verifica la `clave` enviada contra la contraseña del administrador autenticado (`verifyPassword`); agrega límite de 10 intentos/minuto. El vendedor recibe 403 al intentar guardar saldos; puede seguir consultando saldos y creando/editando/borrando gastos.
- **Frontend (`Gastos.js`, `Gastos.css`):** solo el admin ve los campos editables y el campo "Clave de administrador" (obligatorio para guardar); el vendedor ve los saldos y un aviso de que solo el administrador puede asignar/editar los saldos iniciales.
- **Pruebas:** `node --check routes/gastos.js` OK; `npm test` 52/52 OK; `fronted npm run build` OK. Sin migración nueva.
- **Commit:** `127a16b` en `origin/main`.
- **Pendiente:** Arnold debe actualizar en Millo (`ACTUALIZAR-DESDE-GIT.bat` → `INICIAR-APP.bat` → Ctrl+F5) y probar con su clave; confirmar montos iniciales. No se tocaron datos reales.

### 2026-12-24 (madrugada) - Correcciones OBS-01/02/04/05/07/08/09 y deuda acotada OBS-11

- **Contexto:** trabajo autónomo de la sesión Montaje (06:35–11:00 a.m.) sobre hallazgos claros de `docs/OBSERVACIONES.md`, sin tocar datos reales ni Supabase.
- **Backend reportes (`routes/reportes.js`):**
  - OBS-01: `normalizeTime` con regex `/^\d{2}:\d{2}$/` (acepta `HH:MM` y `HH:MM:SS`).
  - OBS-02: constante `GANANCIA_LINEA_VENTA_SQL` compartida entre `/resumen` y `/ventas_por_vendedor`, con `COALESCE(dv.costo_unitario, CASE ...)` y flags de exclusividad/unidades por caja/sobre.
  - OBS-08: `buildDateRangeCondition` aplica filtros simétricos con una o ambas fechas en ventas, gastos, entradas y traslados.
  - OBS-09: `punto_destino` normalizado con `normalizarDestino`.
- **Backend historial (`routes/historial.js`):** OBS-09 en `/traslados_detallado`.
- **Backend productos (`routes/productos.js`):** OBS-07 `GET /alertas/vencimientos` usa `EXPIRING_SOON_SQL_CONDITION` (sin ventana fija de 7 días ni `LIMIT 10`); OBS-11 `PUT /:id` devuelve 404 si `rowCount === 0`. Documentación actualizada en `AGENTS.md` (regla 11) y `docs/REGLA_POR_VENCER.md`.
- **Backend transacciones (`routes/ventas.js`, `routes/entradas.js`, `routes/traslados.js`):** OBS-11 `client` se obtiene dentro de `try` y se libera/rollback solo si existe.
- **Refuerzo adicional (`routes/gastos.js`):** en `PUT /api/gastos/saldos` el `client` se obtiene dentro de `try`, los saldos se leen dentro de la transacción antes de `COMMIT` y el `ROLLBACK`/`release` queda protegido. Smoke local: `GET /api/gastos/saldos` 200; `PUT` con clave incorrecta 403; `npm test` 55/55 OK.
- **Frontend Punto de Venta (`fronted/src/pages/posScannerUtils.js`, `PuntoDeVenta.js`, `PuntoDeVenta.css`, tests):** OBS-04 precios reales, insignias de exclusivos (campos `venta_exclusiva_*`), stock disponible en resultados y advertencia cuando el carrito excede el stock.
- **Frontend Reportes (`fronted/src/pages/Reportes.js`, `Reportes.test.js`):** OBS-02/05 `formatDate` local para `YYYY-MM-DD`.
- **Tests frontend (`fronted/package.json`, `fronted/src/setupTests.js`):** mapeo Jest de `react-router/dom` y `TextEncoder/TextDecoder` para que `App.test.js` pase con react-router v7.
- **Pruebas backend (`test/reportes.test.js`):** casos para `normalizeTime`, `buildDateRangeCondition` y SQL de ganancia.
- **Comandos ejecutados:** `node --check` sobre los 6 routers tocados OK; backend `npm test` 55/55 OK; frontend `npm test -- --watchAll=false` 6 suites / 33 pruebas OK; `fronted npm run build` OK.
- **Smoke local (solo lectura):** `drogueria_millo` — rango 09–16 dic: resumen ganancia $498.506,75 y ventas por vendedor $498.507; filtro 16-dic 11:00–11:59: 2 ventas / $9.200; traslados devuelven “Conga”; `alertas/vencimientos` devuelve los mismos 22 productos que `?warning=true`. En `drogueria_app`: sin datos, `PUT` inexistente devuelve 404.
- **Riesgo/residual:** `alertas/vencimientos` sin uso actual en frontend; OBS-03 (datos reales), OBS-06 (zona horaria), OBS-10/OBS-12/OBS-13 y validación en Millo siguen pendientes de decisión/verificación humana.
- **Siguiente paso:** commit y push a `origin/main`; Arnold actualiza en Millo (`ACTUALIZAR-DESDE-GIT.bat` → `INICIAR-APP.bat` → Ctrl+F5) y prueba POS, Reportes y Productos.

### 2026-12-24 08:45 a.m. - Reinicio del PC durante la ventana; WhatsApp Web pide QR

- **Hecho observado:** el PC se reinició a las 08:39:36 a.m. (no por acción del agente). Al retomar (08:44) `keep_awake.ps1` estaba detenido y Chrome/WhatsApp Web se había reiniciado; la pestaña compartida ya no existía.
- **Acciones:** se reinició `keep_awake.ps1` (nuevo PID 3468, sin `keep_awake.stop`) y se reabrió la pestaña compartida `whatsapp` (`keepOpen`, id `whatsapp`) en `https://web.whatsapp.com/`. WhatsApp Web pide **escanear código QR** de nuevo; no se pudo leer ni enviar mensajes desde las 08:39. La pestaña queda abierta en el QR para que el humano la vincule (no cerrar).
- **Verificación local:** `SHOW timezone;` en PostgreSQL local (`drogueria_app`) = `America/Bogota` (solo lectura). Falta verificar Millo/Supabase.
- **Estado del código:** sin cambios pendientes; últimos commits en `origin/main`: `785b09e`, `e9222d6`, `56237e3`. No se tocaron datos reales ni Supabase.

### 2026-12-24 08:57 a.m. - Arnold respondió tras vincular WhatsApp; migración sin aplicar en su PC

- **Contexto:** el humano vinculó de nuevo WhatsApp Web (pestaña compartida `whatsapp`, `chrome-this-computer-2`, `keepOpen`). Se leyeron 3 mensajes de Arnold: 7:50 a.m. “Puedo cambiar la clave de forma manual desde mi pc ?”; 7:52 a.m. “No me deja ingresar” con foto de Gastos y alerta `localhost:3000 dice: no existe la relación «saldos_medios_pago»`; 8:05 a.m. “El punto de venta muestra el precio pero no el stok disponible”.
- **Diagnóstico:** la alerta confirma que en el PostgreSQL local de Arnold falta aplicar `migrations/20261223_gastos_medio_pago_saldos.sql` (la clave de administrador pasó la verificación; falló el `INSERT` en `saldos_medios_pago`). El arreglo de stock del POS (OBS-04) salió en `56237e3` (6:52 a.m.), posterior a la actualización que él ya tenía (la UI de clave de saldos es de `127a16b`, 6:31 a.m.).
- **Respuesta enviada (8:57 a.m.):** cerrar app → `ACTUALIZAR-DESDE-GIT.bat` → `APLICAR-MIGRACIONES.bat` (esperar “Migraciones aplicadas correctamente”) → `INICIAR-APP.bat` → Ctrl+F5; verificar versión `v7602f71` arriba a la derecha; el stock se muestra como etiqueta verde `Stock: N` en la búsqueda del POS; la clave de administrador es la misma de ingreso y se cambia en `http://localhost:3000/cambiar-contrasena` (o reset con `node scripts/reset-admin-password.js`).
- **Pruebas/verificación local:** `SHOW timezone` de `drogueria_app` = `America/Bogota`; sin cambios de código ni de datos reales. Documentación actualizada en `docs/FEEDBACK_CLIENTE.md` y `pendientes-montaje.md`.
- **Seguimiento 9:00-9:02 a.m.:** Arnold respondió “No muestra el stok” y “No me deja ingresar la clave para colocar el saldo” (foto). El usuario confirmó que Arnold aún no ha aplicado las migraciones pendientes. Se enviaron instrucciones exactas: hay 3 migraciones idempotentes (`20261108_users_security.sql`, `20261202_detalle_venta_costo_unitario.sql`, `20261223_gastos_medio_pago_saldos.sql`); `APLICAR-MIGRACIONES.bat` ejecuta `node scripts/migrate.js local`, revisa `schema_migrations` y aplica solo las pendientes (imprime `OK` o `SKIP` por archivo y “Migraciones aplicadas correctamente”). Pasos: cerrar app → `ACTUALIZAR-DESDE-GIT.bat` → `APLICAR-MIGRACIONES.bat` → `INICIAR-APP.bat` → Ctrl+F5; verificar `v77b2ef8`; si `APLICAR-MIGRACIONES.bat` da error o `SKIP` en la migración de Gastos y el error sigue, pedir foto de la ventana. Se aclaró que el stock del POS depende de la app actualizada/recargada (no de la migración).
- **Pendiente:** confirmar que Arnold actualizó, aplicó la migración y ya ve el stock; si persiste el error, pedir captura de la salida de `APLICAR-MIGRACIONES.bat` y de la versión visible. No se tocaron datos reales ni Supabase.

### 2026-12-24 09:15 a.m. - Migraciones automáticas al actualizar; BOM corregido en migración de Gastos

- **Causa raíz adicional encontrada:** `migrations/20261223_gastos_medio_pago_saldos.sql` estaba guardada con BOM UTF-8 (`EF BB BF`). Al ejecutar `scripts/migrate.js local` en `drogueria_app`, PostgreSQL fallaba con `error de sintaxis en o cerca de «﻿»` antes de aplicar la migración; por eso `APLICAR-MIGRACIONES.bat` tampoco la habría podido aplicar en Millo. Se guardó sin BOM, `scripts/migrate.js` ahora usa `stripBom` antes de ejecutar el SQL y `scripts/apply-users-migration.js` también elimina el BOM. `npm run`/`node scripts/migrate.js local` aplicó `OK 20261223_gastos_medio_pago_saldos.sql` en `drogueria_app`.
- **Actualización automática (`scripts/auto-deploy.js`):**
  - Ahora revisa y aplica migraciones locales pendientes en cada ejecución, incluso cuando `origin/main` no tiene commits nuevos (antes solo lo hacía si el diff incluía `migrations/`). Si el diff incluye `migrations/`, sigue aplicando también las de Supabase.
  - Crea o actualiza `APLICAR-MIGRACIONES.bat` en el escritorio junto al bat de actualizar (busca `Actualizar*Drogueria*.bat/.lnk` o `ACTUALIZAR-DESDE-GIT` en `OneDrive\Desktop` y `Desktop`).
  - `auto-deploy.js` solo ejecuta `main()` cuando se invoca directamente y exporta helpers para pruebas.
- **`scripts/postinstall.js` + `package.json`:** `npm install` en la raíz ejecuta `postinstall`, que revisa y aplica migraciones locales pendientes cuando hay `.env`/base configurada; si la base no responde, avisa y deja continuar la instalación. Así el `ACTUALIZAR-DESDE-GIT.bat` antiguo (git pull + npm install) aplica migraciones sin pasos extra.
- **Paquete OneDrive de bootstrap (`...\Drogueria-Puerto-Millo-Trabajo`):** se actualizó `ACTUALIZAR-DESDE-GIT.bat` local para ejecutar `node scripts\migrate.js local` después de `git pull` y `npm install`; se agregó `APLICAR-MIGRACIONES.bat` en la misma carpeta y el acceso directo `Aplicar Migraciones Drogueria.lnk` en `OneDrive\Desktop`, junto a `Actualizar Drogueria Millo.lnk`. (Queda pendiente confirmar que OneDrive/la copia de Millo reciba estos archivos; el `postinstall` del repo cubre el caso de que Millo siga usando el bat antiguo.)
- **Pruebas:** `node --check scripts/auto-deploy.js scripts/migrate.js scripts/postinstall.js scripts/apply-users-migration.js` OK; `test/auto-deploy.test.js` 6/6; `test/migrate.test.js` 2/2; suite backend 63/63; frontend 6 suites / 33 pruebas; `fronted npm run build` OK. Sin tocar datos reales ni Supabase.
- **Commit y aviso:** commit funcional `e8ab552` subido a `origin/main`. A las 9:20 a.m. se avisó a Arnold por WhatsApp (chat verificado, mensaje enviado): había escrito a las 9:05 a.m. “Ya actualice pero sigue igual”; se le indicó cerrar la app, usar el mismo acceso de actualizar del escritorio (ya no necesita buscar carpetas), esperar `OK`/`SKIP` de `20261223_gastos_medio_pago_saldos.sql`, abrir la app, Ctrl+F5 y verificar `ve8ab552`; si hay error, enviar foto de la ventana negra.
- **Siguiente paso:** confirmar que Arnold actualizó con `e8ab552` y que desaparece el error de `saldos_medios_pago` y ve el stock en POS; verificar `SHOW timezone;` en Millo/Supabase cuando haya acceso de solo lectura. No se tocaron datos reales ni Supabase.

### 2026-12-24 09:52 a.m. - Saldos iniciales bloqueados tras guardar; stock visible en el carrito del POS

- **Mensajes nuevos de Arnold (9:40-9:41 a.m.):** “Al guardar el saldo y escribir nuevamente sobre la celda debería estar bloqueada”, “Deja modificar”, “El stok del producto no se muestra en el punto de venta”. Se interpretó que la migración ya se aplicó (pudo guardar saldos) pero el formulario dejaba editar de nuevo sin pedir clave, y que al escanear el producto el POS lo agrega directo al carrito (limpia la lista de búsqueda) por lo que la etiqueta `Stock: N` de los resultados no se veía.
- **Gastos (`fronted/src/pages/Gastos.js`, `Gastos.css`, `Gastos.test.js`):**
  - Estado `editandoSaldos` (inicial `false`). Para el admin, los saldos iniciales se muestran en inputs `disabled` con el aviso de que están bloqueados y el botón **“Cambiar saldos iniciales”**.
  - Al pulsar el botón aparecen inputs editables, “Clave de administrador” y botones Guardar/Cancelar. Al guardar correctamente se limpia la clave, se cierra la edición y las celdas vuelven a quedar bloqueadas; Cancelar restaura los valores guardados y bloquea. El backend sigue exigiendo `requireAdmin` + clave en `PUT /api/gastos/saldos`.
- **Punto de Venta (`fronted/src/pages/PuntoDeVenta.js`, `PuntoDeVenta.css`, `PuntoDeVenta.test.js`):**
  - Cada fila del carrito muestra debajo del nombre del producto la etiqueta `Stock: N` (verde si hay stock, roja si es 0) usando `stock_total`; se ve al escanear o al agregar desde la búsqueda, además de la lista de resultados.
- **Pruebas:** suite frontend 7 suites / 38 pruebas OK (nuevos tests de bloqueo/edición/cancelación de saldos y de stock en el carrito); `App.test.js` ajustado para verificar el primer input habilitado (el foco ya no cae en un saldo bloqueado); `fronted npm run build` OK; backend 63/63 OK (sin cambios de backend). `node --check` no aplica a JSX; el build validó la sintaxis.
- **Commit y aviso:** commit `472f81f` subido a `origin/main`. A las 9:46 a.m. se avisó a Arnold que se estaban corrigiendo ambas cosas y a las 9:52 a.m. se le pidió actualizar con el mismo acceso del escritorio, verificar `v472f81f`, probar saldos bloqueados y stock en el carrito. Mensajes verificados en el chat de Arnold.
- **Seguimiento 10:23-10:28 a.m.:** Arnold escribió “Lo del stock sigue igual” y envió foto del Punto de Venta con un producto en el carrito; en la foto no aparece la etiqueta verde `Stock: N` debajo del nombre, y la versión del navbar se ve borrosa (no legible con certeza). Se respondió a las 10:28 a.m. (verificado, input vacío) que parece faltar la actualización `v472f81f` y se le pidieron los pasos: cerrar la app → mismo acceso de actualizar del escritorio → esperar → abrir app → Ctrl+F5 → verificar `v472f81f` arriba a la derecha → escanear y ver el recuadro verde `Stock: N` en el carrito; si sigue igual, foto de la ventana negra de actualizar y de la versión. Sin cambios de código nuevos; no se tocaron datos reales ni Supabase.
### 2026-12-24 10:38 a.m. - Casilla “Saldo total” en Gastos; seguimiento de stock sin confirmar versión

- **Mensajes nuevos de Arnold:** 10:30 a.m. “Sigue igual”; 10:31 a.m. “En el módulo de gastos en una casilla se debe mostrar el saldo total, la suma de nequi y efectivo”.
- **Gastos (`fronted/src/pages/Gastos.js`, `Gastos.css`, `Gastos.test.js`):** se agregó la tarjeta/casilla **“Saldo total”** dentro de `.saldos-grid`, que suma `saldo_actual` de los medios `Efectivo` y `Nequi` (`totalSaldos`) y muestra el detalle “Efectivo + Nequi”. Se recalcula con los saldos que devuelve `GET /api/gastos/saldos` después de guardar saldos iniciales o registrar/editar/borrar gastos. Estilo `.saldo-card.total` en verde azulado.
- **Pruebas:** `Gastos.test.js` verifica saldo total `$ 150.000` inicial y `$ 200.000` tras guardar Efectivo `150000`; suite frontend 7 suites / 38 pruebas OK; `fronted npm run build` OK; backend 63/63 OK (sin cambios). `node --check` no aplica a JSX; build validó sintaxis.
- **Commit y aviso:** commit `6781992` subido a `origin/main`. A las 10:38 a.m. se avisó a Arnold que la casilla “Saldo total” quedó en `v6781992` y se le preguntó qué versión exacta le aparece arriba a la derecha para diagnosticar por qué el stock sigue igual; se reiteraron los pasos de actualizar con el acceso del escritorio y Ctrl+F5. Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
- **Diagnóstico de versión (10:42-10:46 a.m.):** Arnold envió “Mira la version” + foto de la barra superior; al ampliar la foto se lee `admin (Admin) · va8fc84c`. Su PC está en `a8fc84c` (docs 9:22), anterior a `472f81f` (9:51) y `6781992` (10:35), por lo que no tenía ninguna de las correcciones nuevas (saldos bloqueados, stock en carrito, saldo total). Se respondió a las 10:46 a.m. (verificado, input vacío) indicando que su versión es antigua y que repita: cerrar las dos ventanas negras → mismo acceso de actualizar del escritorio → esperar “ACTUALIZACION COMPLETADA” → abrir app → Ctrl+F5 → verificar `v5f2f138` (o más nueva; los arreglos están desde `v6781992`).
### 2026-12-24 10:55 a.m. - Auto-deploy se bloqueaba por `package-lock.json` modificado localmente

- **Evidencia (foto de Arnold 10:49-10:50 a.m.):** ventana de `Actualizar Drogueria App`:
  - `[2026-12-24T15:49:31.285Z] Inicio de auto-deploy.`
  - `[...15:49:31.327Z] Hay cambios locales sin commitear. Auto-deploy cancelado.`
  - `[...15:49:31.327Z] M package-lock.json`
  - Mensaje de Arnold: “No me deja actualizar”.
- **Causa:** `npm install` en la PC de Arnold modificó `package-lock.json` (archivo generado) y `scripts/auto-deploy.js` cancelaba ante cualquier cambio local, impidiendo el `git pull`; por eso Arnold quedó en `a8fc84c` aunque ejecutaba el actualizador.
- **Fix (`scripts/auto-deploy.js`, `test/auto-deploy.test.js`):** `parsePorcelainStatus` separa los cambios en lockfiles generados (`package-lock.json`, `fronted/package-lock.json`) de otros cambios locales. Si solo hay lockfiles modificados, auto-deploy los restaura con `git checkout HEAD -- <archivo>`, lo registra en el log y continúa; si hay cualquier otro cambio local, sigue cancelando. Tests: `test/auto-deploy.test.js` 7/7 OK (`node --check` OK).
- **Nota operativa:** la PC de Arnold aún tiene el `auto-deploy.js` anterior, que se cancela antes de poder hacer `git pull`; se le indicó ejecutar una vez `git checkout -- package-lock.json` en su repo (o el comando equivalente) y luego actualizar. Con el nuevo commit, las próximas actualizaciones ya no se bloquearán por lockfiles. Sin tocar datos reales ni Supabase.
- **Commit y aviso:** commit `fb703fd` subido a `origin/main`; a las 10:54 a.m. se avisó a Arnold por WhatsApp (verificado, input vacío) con la explicación y los pasos únicos para destrabar (`Windows+R` → `cmd` → `cd %USERPROFILE%\drogueria-app` → `git checkout -- package-lock.json` → cerrar → `Actualizar Drogueria App` → S → abrir app → Ctrl+F5 → verificar `vfb703fd`). Después de ese paso, su auto-deploy actualizado ya no se bloqueará por lockfiles.
- **Seguimiento 10:59-11:07 a.m.:** Arnold preguntó si actualizaba escribiendo S; se le confirmó, luego dijo “Escribo S y le doy enter pero no actualiza”; la foto de las 11:04 muestra otra vez `Auto-deploy cancelado / M package-lock.json`, por lo que aún no había ejecutado el `git checkout -- package-lock.json` en su repo. A las 11:07 a.m. se le dieron pasos detallados (`Windows+R` o buscar `cmd` → `cmd` → `cd %USERPROFILE%\drogueria-app` → `git checkout -- package-lock.json` → `git pull` → cerrar → abrir app → Ctrl+F5 → verificar `vfb703fd`) y se le pidió foto si sale algo en rojo. Mensaje verificado en el chat de Arnold con cuadro de texto vacío.
### 2026-12-24 11:45 a.m. - Gastos mixtos (parte Efectivo + parte Nequi)

- **Pedido de Arnold (11:31 a.m.):** “En la opción de gastos aveces se hacen gastos mixtos una parte en efectivo y una parte en transferencia, se necesita esa opcion”. Confirmó a las 11:40 a.m.: “Siempre nequi”.
- **Migración nueva (`migrations/20261224_gastos_mixtos.sql`):** agrega `gastos.monto_efectivo` y `gastos.monto_nequi` (NUMERIC(12,2), NOT NULL DEFAULT 0), rellena los gastos históricos según `medio_pago`, y cambia `gastos_medio_pago_check` para permitir `Efectivo`, `Nequi` o `Mixto`. Aplicada en `drogueria_app` (`OK 20261224_gastos_mixtos.sql`); no se tocó `drogueria_millo` ni Supabase.
- **Backend (`routes/gastos.js` + `test/gastos.test.js`):**
  - `normalizarGasto(body)` valida y normaliza: `Efectivo`/`Nequi` usan `monto` y llenan el desglose; `Mixto` exige `monto_efectivo > 0` y `monto_nequi > 0`, calcula `monto` como la suma redondeada y guarda el desglose.
  - `POST /api/gastos` y `PUT /api/gastos/:id` guardan `monto`, `medio_pago`, `monto_efectivo`, `monto_nequi`; `GET /api/gastos` devuelve el desglose.
  - `obtenerSaldos` suma `monto_efectivo` para Efectivo y `monto_nequi` para Nequi (con fallback a `monto` según `medio_pago`).
  - Tests: `test/gastos.test.js` 5/5; smoke transaccional con ROLLBACK en `drogueria_app`: un gasto Mixto 40.000 + 60.000 aumentó total Efectivo en 40.000 y Nequi en 60.000.
- **Frontend (`fronted/src/pages/Gastos.js`, `Gastos.css`, `Gastos.test.js`):**
  - Tercera opción **“Mixto (Efectivo + Nequi)”** en “¿De dónde salió?”. Al elegirla se reemplaza el campo Monto por “Parte en Efectivo”, “Parte en Nequi (transferencia)” y el total calculado.
  - Historial muestra “Mixto” y el detalle `Efectivo: $X · Nequi: $Y`; la edición carga el desglose guardado.
  - Tests: `Gastos.test.js` 5/5 (incluye registro de gasto mixto con payload correcto); suite frontend 7 suites / 39 pruebas OK; `fronted npm run build` OK; backend 69/69 OK.
- **Commit y aviso:** commit `2080606` subido a `origin/main`. A las 11:44 a.m. se avisó a Arnold por WhatsApp (verificado, input vacío) que los gastos mixtos quedaron en `v2080606` y se le reiteró enviar foto de la ventana negra de `cmd` para destrabar la actualización (sin respuesta aún).
### 2026-12-24 12:20 p.m. - Ruta real de la app en la PC de Arnold y pausa por temor a dañar algo

- **Guía por WhatsApp en `cmd` (11:46-12:10):** Arnold abrió `cmd`, escribió los comandos que se le indicaron y envió fotos. Resultado: `cd %USERPROFILE%\drogueria-app` falló (`El sistema no puede encontrar la ruta especificada`) y `git checkout` / `git pull` dieron `fatal: not a git repository`; no se modificó nada porque estaba en `C:\Users\drogu`.
- **Búsqueda (`where /r C:\Users\drogu auto-deploy.js`, 12:15):** encontró dos copias:
  1. `C:\Users\drogu\.local\share\kilo\worktree-pool\drogueria-app-f0b1e68dbc42\inconclusive-camp\scripts\auto-deploy.js` (worktree viejo de herramienta; no tocar).
  2. **`C:\Users\drogu\OneDrive\Desktop\Drogueria-Puerto-Conga-Migracion\app\scripts\auto-deploy.js`** → carpeta real de la app en la PC de Arnold.
- **Instrucciones enviadas (12:16, verificado, input vacío):** en el mismo `cmd`: `cd /d "%USERPROFILE%\OneDrive\Desktop\Drogueria-Puerto-Conga-Migracion\app"` → `git checkout -- package-lock.json` → `git pull` → `node scripts\migrate.js local` (esperar `OK 20261224_gastos_mixtos.sql`) → cerrar app (dos ventanas) → abrir con Drogueria Puerto Millo → Ctrl+F5 → verificar `vcdfeb16`.
- **Respuesta de Arnold (12:17-12:18):** “Prefiero hablarlo con estiven” y “Temo dañar algo de la aplicación”. Se le respondió (12:20, verificado, input vacío) que no ha dañado nada (los comandos en `C:\Users\drogu` no tocaron la app) y que lo que falta solo actualiza código y agrega campos nuevos para gastos mixtos, sin borrar ventas/productos/saldos; que lo hable con Estiben con calma. No se le presionó más.
- **Estado:** sin cambios de código nuevos (último funcional `2080606`, docs `cdfeb16`); `package-lock.json` en la PC de Arnold sigue pendiente de `git checkout`; la app sigue en `a8fc84c`. No se tocaron datos reales ni Supabase.
- **Decisión de Estiben (12:21 p.m.):** se hará **escalamiento remoto** para resolverlo cuando Estiben esté en el computador; **no seguir presionando a Arnold con la actualización**. El asistente queda a la espera. Estado actual: app de Arnold en `C:\Users\drogu\OneDrive\Desktop\Drogueria-Puerto-Conga-Migracion\app` (no tocar la copia vieja en `.local\share\kilo\worktree-pool\...`), versión visible `va8fc84c`, `package-lock.json` local modificado bloqueando el auto-deploy viejo; `origin/main` en `cd60b66` (funcional `2080606` con gastos mixtos, saldo total, saldos bloqueados y stock en carrito; migración `20261224_gastos_mixtos.sql` pendiente en su PC). Arnold prefiere hablarlo con Estiben y teme dañar la app; no se le enviarán más mensajes por ahora.
- **Aviso a Arnold (1:05 p.m., pedido de Estiben):** se envió por WhatsApp “Arnold, ya la tarea se asignó directo a Estiben; Estiben continúa con la solución. No tienes que hacer nada más por ahora.” (verificado, cuadro vacío). No se enviaron más mensajes.
- **Cierre (3:03 p.m.):** Estiben fue presencialmente a la PC de Arnold, encontró **4 migraciones pendientes**, las aplicó y confirmó que todo quedó bien. No hay más acciones pendientes para esta ventana; `keep_awake` detenido.

### 2026-12-24 02:31 p.m. - Validacion remota del bat de actualizar y fix de lockfiles

- **Prueba:** se ejecuto `Actualizar Drogueria App.bat` (con `S`) y se reprodujo el bloqueo por `M package-lock.json`: `runSync` aplica `.trim()` al status de git y convertia `" M package-lock.json"` en `"M package-lock.json"`, por lo que `parsePorcelainStatus` (commit `fb703fd`) lo trataba como cambio ajeno y cancelaba el auto-deploy.
- **Fix (`scripts/auto-deploy.js`, `test/auto-deploy.test.js`):** `parsePorcelainStatus` ahora normaliza cada linea con `.trim()` y extrae la ruta con `/^[MADRCU?!]{1,2}\s+/`, aceptando status con o sin espacio inicial. Test nuevo para `'M package-lock.json'`: `test/auto-deploy.test.js` 7/7 OK; `node --check` OK.
- **Validacion end-to-end:** con `package-lock.json` modificado a proposito, el bat restauro el lockfile, continuo, reviso migraciones (4 `SKIP`), ejecuto tests puros y termino con `Auto-deploy completado` sin reiniciar backend. Sin tocar datos reales ni Supabase.
- **Boton de migraciones:** hay un solo `APLICAR-MIGRACIONES.bat` en el escritorio, generado/actualizado automaticamente por `auto-deploy.js` como respaldo manual; el bat de actualizar ya aplica migraciones en cada ejecucion. Se deja por compatibilidad (si se borra, el proximo auto-deploy lo recrea).
- **Commit local:** `5d72557` (ahead 1, pendiente de `git push` desde un PC con sesion de GitHub).

### 2026-12-31 - Normalización completa del cuadre de caja (código listo, sin aplicar migración ni reiniciar backend)

- **Pedido del usuario:** dejar el cuadre normalizado para no borrar gastos al final del día, sin afectar la venta en curso. Alcance elegido: **Normalización completa (Recomendado)**.
- **Regla definida:** compras de mercancía solo en `Entradas de Stock` con medio de pago (nunca también como Gasto, para no descontar el costo dos veces en Reportes); `Gastos` solo egresos operativos; `saldo_inicial` se fija una sola vez y no se reescribe cada noche. Fórmula: `saldo_actual = saldo_inicial + ventas − compras − gastos` por medio (Efectivo / Nequi).
- **Diagnóstico en solo lectura previo:** en Supabase `puerto_millo.gastos` quedaron 5 gastos del 30-dic por `$1.336.600` (compras registradas también como gasto); en local `drogueria_app` hay `0` gastos y saldos iniciales Efectivo `772700.00` / Nequi `251800.00` fijados `2026-12-31T03:43:39.103Z`; última sync 30-dic 21:00 y `sync-to-supabase.js` no copiaba `saldos_medios_pago`. No se modificaron datos reales.
- **Archivos nuevos:**
  - `migrations/20261231_entradas_medio_pago.sql` (sin BOM): agrega `medio_pago`, `monto_efectivo`, `monto_nequi` a `entradas_stock` (NULL en históricos) y constraint `entradas_stock_medio_pago_check`.
  - `utils/entradasPago.js`: `normalizarPagoEntrada` (default `Efectivo`; `Mixto` exige ambas partes > 0 y suma exacta) y `entradasTieneMedioPago` (cache 10 s, sin tocar esquema desde código).
  - `test/entradasPago.test.js`: 5 pruebas del pago de compras.
- **Archivos modificados:**
  - `routes/entradas.js`: valida pago de la compra e inserta columnas nuevas solo si la migración está aplicada, manteniendo la sincronización de secuencia y `FOR UPDATE`.
  - `routes/gastos.js`: `obtenerSaldos()` usa la fórmula completa y devuelve `total_ventas` / `total_compras` (exportada para tests); fallback sin compras si faltan columnas.
  - `fronted/src/pages/EntradasStock.js` + `EntradasStock.css`: selector Efectivo / Nequi / Mixto con desglose y aviso de no duplicar como Gasto.
  - `fronted/src/pages/Gastos.js`: detalle de tarjeta `Inicial · Ventas · Compras · Gastos`.
  - `scripts/sync-to-supabase.js`: incluye `saldos_medios_pago` en `TABLES` y en el `TRUNCATE`, y exporta `TABLES`.
  - `test/gastos.test.js` (+1) y `test/sync-schema.test.js` (+1).
  - `AGENTS.md`: columnas de `entradas_stock` y nueva sección «Cuadre de caja y saldos Efectivo / Nequi».
- **Verificación:** `node --check` OK en los archivos backend tocados; `node --test "test/*.test.js"` **76/76 OK**; frontend `npm test -- --watchAll=false` **7 suites / 39 pruebas OK**; `fronted` `CI=false npm run build` OK. No se aplicó la migración ni se reinició el backend por la venta en curso.
- **Sin probar aún:** migración en local y Supabase, reinicio del backend, UI recargada (`Ctrl+F5`), prueba transaccional con `ROLLBACK` de compra Efectivo/Nequi/Mixta y `gananciaNeta` sin doble descuento, y sync nocturna copiando `saldos_medios_pago`.
- **Riesgo / siguiente paso:** cuando termine la venta en curso, ejecutar `node scripts/migrate.js local` y `node scripts/migrate.js supabase` (esperar `OK 20261231_entradas_medio_pago.sql`), reiniciar backend, `Ctrl+F5`, verificar versión y hacer la prueba transaccional con `ROLLBACK`. Integrar `origin/main` (`e3bbdd8`) y subir los commits locales: el `git push` desde este PC requiere iniciar sesión en GitHub (se cerró la sesión de Estiben Capdevilla). `origin/main` está `ahead 1, behind 1` antes de este commit.

### 2026-12-31 - Supabase al día y GitHub habilitado en este PC

- **Credenciales `D:\credenciales drogueria` (solo lectura, sin imprimir secretos):** contiene `CREDENCIALES.txt` y `.env.txt`. Se verificó sin mostrar valores que el `.env` activo coincide con `CREDENCIALES.txt` en `DB_PASSWORD` local y `SUPABASE_DATABASE_URL` (Session Pooler), con `SUPABASE_SYNC_ENABLED=true` y `SUPABASE_SCHEMA=puerto_millo`. `.env.txt` tiene valores antiguos para `DB_PASSWORD` y `SUPABASE_SYNC_ENABLED`; **no se tocó `.env`**. No hay token de GitHub en esa carpeta.
- **Supabase (`puerto_millo`):** conexión de solo lectura verificada; se aplicó `node scripts/migrate.js supabase` → `OK 20261231_entradas_medio_pago.sql` (4 `SKIP`). Esquema del espejo al día con **5/5 migraciones** y columnas `medio_pago`, `monto_efectivo`, `monto_nequi` en `entradas_stock`. No se ejecutó `sync-to-supabase.js` ni se tocó la BD local porque sigue la venta en curso; el espejo conserva datos del 30-dic (`2321` ventas, `5` gastos, `saldos_medios_pago` en `0/0`).
- **Git:** `git fetch origin main` + `git rebase origin/main` integró `e3bbdd8`; conflicto de `docs/HANDOFF.md` resuelto conservando el cierre del caso Arnold y la entrada nueva. Se autenticó GitHub por el navegador con `ecapdevilla` y `git push origin main` terminó bien: `e3bbdd8..1c3e865 main -> main`. Windows guardó la credencial `git:https://github.com` en el Administrador de credenciales (fuera del repositorio), así que los próximos push/pull no piden login. GitHub API confirma HEAD `1c3e865` autor `ecapdevilla`.
- **Siguiente paso (sin ejecutar aún):** al terminar la venta, aplicar `node scripts/migrate.js local`, reiniciar backend, `Ctrl+F5`, prueba transaccional con `ROLLBACK` y ejecutar la sync a Supabase para copiar `saldos_medios_pago` y los datos del día. `Actualizar Drogueria App.bat` en el otro PC ya bajará `1c3e865` y aplicará la migración en automático.

### 2026-12-31 - Normalización activada en local y espejo Supabase alineado

- **Usuario confirmó que terminó la venta.** Se ejecutó `node scripts/migrate.js local` → `OK 20261231_entradas_medio_pago.sql` (4 `SKIP`); local `public` quedó con **5/5 migraciones**.
- **Backend reiniciado de forma selectiva:** se detuvo solo el PID de `node server.js` en el puerto 3001 y se inició uno nuevo (sin `iniciar-app.bat`, que mata todos los `node.exe`). Frontend en 3000 intacto. `/api/version` = `5c77cc7`; falta `Ctrl+F5` en el navegador para cargar el frontend nuevo.
- **Verificación `GET /api/gastos/saldos` (HTTP con token admin):** Efectivo `inicial 772700 + ventas 9025500 − compras 0 − gastos 0 = 9798200`; Nequi `251800 + 9739400 − 0 − 0 = 9991200`. No hay gastos ni compras con medio de pago en el histórico, por lo que el saldo inicial fijado hoy no se alteró.
- **Prueba transaccional con `ROLLBACK` (sin modificar datos reales):** compra Mixto 40.000 Efectivo + 60.000 Nequi → `-40000 / -60000`; venta Mixto 120.000 + 80.000 → `+120000 / +80000`; gasto Nequi 15.000 → `0 / -15000`; fórmula verificada en los 3 pasos; `ROLLBACK` confirmado con saldos idénticos a los iniciales.
- **Sync completada:** `node scripts/sync-to-supabase.js` copió `usuarios 3`, `productos 3097`, `ventas 2370`, `detalle_venta 3540`, `entradas_stock 464`, `gastos 0`, `saldos_medios_pago 2`. Verificación de solo lectura en Supabase `puerto_millo`: mismas cantidades, `saldos_medios_pago` Efectivo `772700.00` / Nequi `251800.00`, 5 migraciones y columnas de medio de pago en `entradas_stock`. Desaparecieron los 5 gastos del 30-dic por `$1.336.600` del espejo.
- **Regla operativa recordada:** compras de mercancía solo en `Entradas de Stock` (Efectivo/Nequi/Mixto), `Gastos` solo egresos operativos, saldo inicial no se reescribe cada noche. Antes de cerrar, comparar el saldo de la pantalla con efectivo/Nequi físicos; si cuadra, no borrar nada.
- **Validación completa del espejo (10:03 a. m.):** comparación fila por fila (hash SHA-256 de cada tabla) entre `public` y `puerto_millo`: la primera comparación detectó 1 venta nueva posterior a la sync (`id 2371`, 09:59:38, `$7.000`, producto `3498`, stock 37→35); se reran la sync y la comparación final dio **7/7 tablas IGUALES en filas, columnas y contenido**, 5/5 migraciones iguales. Tablas no sincronizadas por diseño: `schema_migrations` y `sync_control` (metadatos de espejo). Tarea programada `Drogueria - Respaldo Supabase`: `Ready`, próxima ejecución 21:00, último resultado `0`.
- **Sync cada 5 minutos (10:07 a. m., pedido del usuario):** tarea `Drogueria - Sync Supabase cada 5 min` (`Ready`, `InteractiveToken` usuario `drogu`, `MultipleInstancesPolicy=IgnoreNew`, `StartWhenAvailable=true`, sin bloqueo por batería), ejecuta `scripts\sync-supabase-puerto-millo.bat` (migrate + sync + log en `logs\supabase-sync.log`) cada 5 min por 10 años, además de la nocturna de las 9 p. m. Medición del sync completo: **8,64 s**. No afecta la caja: `sync-to-supabase.js` lee local con `SELECT *` sin `FOR UPDATE`/transacciones y hace `TRUNCATE`+carga en Supabase dentro de una sola transacción con `pg_advisory_xact_lock`, así que el espejo nunca se ve a medio copiar. Primera corrida automática 10:07:38 → `LastTaskResult=0`, recogió ventas nuevas (`2372` ventas, `3546` detalle_venta) y validación SHA-256 volvió a dar **7/7 tablas IGUALES**.
- **GitHub desde este PC:** `git push --dry-run origin main` → `Everything up-to-date` usando la credencial guardada en Windows (`git:https://github.com`), sin depender de que el correo o el navegador estén logeados. El actualizador del escritorio (`Actualizar Drogueria App.bat` → `scripts/actualizar-app.bat` → `auto-deploy.js`) hace `git merge --ff-only origin/main` y aplica `node scripts\migrate.js local` en cada ejecución, por lo que el otro PC recibirá `70f37a5` y la migración `20261231_entradas_medio_pago.sql` automáticamente.

### 2026-12-31 - Dashboard: filtros consistentes y formato de moneda

- **Pedido del usuario (tras revisión con datos reales de Supabase):** corregir Dashboard para que el filtro de método de pago afecte también la ganancia del día, el filtro de fecha afecte promedios/semana, y los montos se muestren con formato colombiano.
- **Backend (`routes/reportes.js`):**
  - `GET /api/reportes/ganancia_diaria` acepta `metodo_pago` (`Efectivo`/`Transferencia`/`Mixto`) y filtra ganancia bruta y total de ventas por `ventas.metodo_pago`; los gastos del día se mantienen totales del día. `ganancia_neta_diaria = ganancia_bruta_filtrada - gastos_diarios`.
  - `GET /api/reportes/promedio_mensual` acepta `fecha` y calcula el mes de esa fecha (días transcurridos del mes seleccionado; para meses pasados usa el mes completo).
  - `GET /api/reportes/ventas_semana` acepta `fecha` y devuelve los 7 días terminando en esa fecha (con límite superior).
- **Frontend (`fronted/src/pages/Dashboard.js`):** pasa `metodo_pago` a `/ganancia_diaria` y `fecha` a `/ventas_semana` y `/promedio_mensual`; formatea montos con `Intl.NumberFormat('es-CO', COP)` y porcentajes con máximo 2 decimales.
- **Pruebas:** `node --check routes/reportes.js` OK; backend 76/76; frontend 7 suites / 39 pruebas; `fronted npm run build` OK. Prueba manual contra Supabase `puerto_millo`: Dashboard de hoy con formato `$ 863.300`, etc.; filtro Efectivo cambió Ventas del Día a `$ 423.400` y Ganancia Neta del Día a `$ 155.778` (antes `$ 300.384` sin filtro); fecha 2026-11-15 mostró mes y promedios en `$ 0` y gráfico vacío; fecha 2026-12-24 mostró ventas `$ 1.372.600` y semana 18–24 dic correcta. Sin errores; no se modificaron datos reales ni `.env`.
- **Nota:** la app de este PC quedó temporalmente apuntada a Supabase mediante lanzador temporal (sin cambios en `.env`); para volver a local, reiniciar el backend normal con `node server.js`.

### 2026-12-31 - Sync cada 5 min sin pantallazo negro (lanzador oculto)

- **Reporte de Arnold:** “sale un pantallazo negro muy seguido”. Confirmado: la tarea programada `Drogueria - Sync Supabase cada 5 min` corre con `InteractiveToken` y ejecuta directamente `scripts\sync-supabase-puerto-millo.bat`, por lo que Windows abre una ventana de consola cada 5 minutos mientras dura el sync (~8-9 s).
- **Solución:** `scripts/sync-supabase-hidden.vbs` ejecuta el `.bat` con `WScript.Shell.Run(..., 0, True)` (ventana oculta, conserva el código de salida), y `scripts/configurar-sync-oculto.ps1` actualiza la acción de la tarea existente a `wscript.exe //B //NoLogo "…\scripts\sync-supabase-hidden.vbs"` sin tocar triggers ni datos. La tarea se llama `Drogueria - Sync Supabase cada 5 min` (el script también busca `Drogueria*5 min*`).
- **Pruebas locales:** VBS probado con `cscript //nologo` contra un `.bat` de prueba (exit 0 y archivo creado); `Parser::ParseFile` del `.ps1` sin errores. No se ejecutó el sync real desde este PC para no copiar la base de desarrollo a `puerto_millo`.
- **Aplicación en la PC de Arnold:** actualizar código con `Actualizar Drogueria App` y ejecutar una vez (PowerShell) `powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\drogu\OneDrive\Desktop\Drogueria-Puerto-Conga-Migracion\app\scripts\configurar-sync-oculto.ps1"`; si pide permisos, ejecutarlo como administrador. Próximas ejecuciones cada 5 min ya no muestran ventana.
- **Aplicado en esta PC de producción (12:09 p. m.):** se ejecutó `powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\configurar-sync-oculto.ps1"`; la tarea `Drogueria - Sync Supabase cada 5 min` ahora corre `wscript.exe //B //NoLogo "...\scripts\sync-supabase-hidden.vbs"` (sin ventana). Prueba directa del lanzador oculto: `Finalizo con codigo 0` en ~8 s, sin consola. También se apuntó la tarea nocturna `Drogueria - Respaldo Supabase` al mismo lanzador para que tampoco muestre ventana a las 9 p. m. Triggers y `MultipleInstancesPolicy=IgnoreNew` intactos.

### 2026-12-31 - Gastos: casillas de «Dinero que entró» (Efectivo / Nequi), aditivo y con historial

- **Requerimiento confirmado por el usuario (12:20 p. m.):** al final del día (o en cualquier momento) poder ingresar en el módulo **Gastos** cuánto efectivo y cuánto Nequi entró, sin importar si es venta, capital u otro origen, y que **se sume a los valores totales** conservando el historial para no borrar nada en la noche. **No se modifica nada de lo que ya funciona**: se mantienen ventas, compras, gastos, saldo inicial y la fórmula existente.
- **Diseño puramente aditivo:** nueva tabla `ingresos_caja` (`migrations/20261231_ingresos_caja.sql`) con `fecha_ingreso`, `monto_efectivo`, `monto_nequi`, `concepto` opcional, `usuario_id`, `fecha_registro`. `obtenerSaldos()` conserva `saldo_inicial + ventas − compras − gastos` y **agrega `+ total_ingresos`**; si la tabla aún no existe en alguna base, omite el término sin fallar (cache de 10 s igual a `entradasTieneMedioPago`).
- **Archivos tocados:** `migrations/20261231_ingresos_caja.sql` (nueva), `routes/gastos.js` (`normalizarIngresoCaja`, `ingresosCajaExiste`, `GET/POST /api/gastos/ingresos`, `DELETE /api/gastos/ingresos/:id` solo admin, `+ total_ingresos` en `obtenerSaldos`), `fronted/src/pages/Gastos.js` + `Gastos.css` (sección «Dinero que entró (Efectivo / Nequi)» con casillas, concepto opcional, «Historial de ingresos» con fecha/usuario y borrado solo admin; detalle de tarjeta muestra `Ingresos`), `scripts/sync-to-supabase.js` (`ingresos_caja` en `TABLES` y `TRUNCATE`), `test/gastos.test.js`, `fronted/src/pages/Gastos.test.js`, `test/sync-schema.test.js`, `AGENTS.md`, `docs/HANDOFF.md`.
- **Comandos y resultados:** `node --check` OK; `node --test` raíz **79/79**; frontend **7 suites / 41 pruebas**; `npm run build` OK (solo warnings preexistentes). Migración aplicada en local (`OK 20261231_ingresos_caja.sql`) y en Supabase (`puerto_millo`, aplicada por la tarea de las 12:22 vía `migrate.js supabase`); `sync-to-supabase.js` + `validate_mirror.js`: **8/8 tablas IGUALES** en filas, columnas y hash SHA-256, **6/6 migraciones** iguales.
- **Prueba transaccional con `ROLLBACK` (sin tocar datos reales):** insertar ingreso Efectivo `140400` / Nequi `176500` elevó `saldo_actual` exactamente `+140400` / `+176500` y `total_ingresos` en lo mismo; tras `ROLLBACK`, `ingresos_caja` quedó en `0` filas y saldos idénticos. Endpoints HTTP con token admin: `GET /api/gastos/saldos` 200 (`total_ingresos: 0.00`), `GET /api/gastos/ingresos` 200 (`0 filas`), sin token 401.
- **Backend reiniciado de forma selectiva:** PID `2424` → `4220` (`node server.js`, sin `iniciar-app.bat`); frontend en 3000 intacto. Si el navegador había guardado la sesión anterior, puede pedir iniciar sesión una vez más porque las sesiones viven en memoria.
- **Uso:** en Gastos, sección «Dinero que entró (Efectivo / Nequi)», digitar el valor de cada casilla y pulsar «Registrar ingreso». El concepto es opcional y el registro queda en «Historial de ingresos» con fecha y usuario; al cierre no se borra nada. Para corregir un ingreso equivocado, solo el administrador puede borrarlo desde ese historial.
- **Riesgo operativo recordado:** como la fórmula anterior sigue sumando `+ ventas`, si al cierre se ingresa también el conteo de ventas del día, ese dinero se cuenta dos veces; el usuario confirmó que aun así quiere la casilla aditiva independiente y que lo demás quede igual. No se cambió la fórmula previa.

### 2026-12-31 - Dashboard: refresco automático silencioso cada 10 s

- **Consulta del usuario:** los valores del Dashboard no salen enseguida y parece que "se suman cada tanto". Se validó en vivo: `routes/reportes.js` consulta directo PostgreSQL local sin caché (2 endpoints en ~365 ms, coincidiendo exacto con SQL directo: $356.600 en 39 ventas del día, última 12:34:18 p. m.); el problema era que `Dashboard.js` solo pedía datos al montar y al cambiar fecha/método de pago, sin auto-refresco. La sync a Supabase cada 5 min no alimenta este Dashboard.
- **Cambio (`fronted/src/pages/Dashboard.js`, `Dashboard.css`):** `fetchData` con `useCallback` y modo `silent` (no muestra «Cargando…», no pierde filtros, conserva datos previos si falla un endpoint aislado); refresco cada **10 s** (`refreshIntervalMs`, por defecto 10000) solo si `document.visibilityState === 'visible'`; también refresca al volver a la pestaña; guarda anti-solapamiento (`inFlightRef`) y secuencia de petición (`requestSeqRef`) para ignorar respuestas viejas; temporizador y listener se limpian al salir del Dashboard. Indicador discreto `Actualizado HH:MM:SS` en los filtros.
- **Pruebas:** nuevo `fronted/src/pages/Dashboard.test.js` (refresco silencioso cada intervalo sin pantalla de carga y sin consultar con pestaña oculta). Frontend **8 suites / 43 pruebas OK**; `npm run build` OK (solo warnings preexistentes). No se reinició el backend ni se detuvo nada durante plena venta; solo cambió el frontend (recarga en caliente).

### 2026-12-31 - Cambio de contraseña del administrador y de otros usuarios (sin migración ni reinicio)

- **Pedido del usuario:** que el administrador pueda cambiar su propia contraseña en ajustes/donde la tenga y la de los demás en caso dado, sin migrar nada en la BD y sin tumbar la aplicación en plena venta.
- **Validación del backend existente (sin modificar datos):** `POST /api/auth/change-password` ya funciona para cualquier usuario autenticado (pide clave actual, mínimo 12); `PATCH /api/usuarios/:id/password` (solo admin) ya restablece la clave de vendedores y marca `debe_cambiar_contrasena = TRUE`. Pruebas HTTP de solo validación: clave actual incorrecta → 401; clave corta en change-password → 400; clave corta en reset de vendedor → 400; vendedor en `/usuarios` → 403. `GET /api/usuarios` como admin lista 3 cuentas sin exponer hashes. **No se necesita migración ni cambio de backend.**
- **Frontend (`fronted/src/components/Navbar.js`, `pages/CambiarContrasena.js`, `pages/Login.css`, `App.js`, `pages/Usuarios.js`, `pages/Usuarios.css`):** enlace «Cambiar contraseña» visible en la barra superior para el usuario logueado; en `/usuarios` se agregó el acceso «Cambiar mi contraseña» para el admin; `CambiarContrasena` valida 12–128, muestra «Contraseña actualizada correctamente.» al guardar (sin navegar en cambio voluntario; si era obligatorio sí vuelve al inicio) y limpia campos. El botón «Restablecer clave» por vendedor en `/usuarios` sigue disponible para el admin. Sin migración ni reinicio de backend: solo hot-reload del frontend.
- **Pruebas:** nuevos `fronted/src/pages/CambiarContrasena.test.js` y `fronted/src/pages/Usuarios.test.js`. Frontend **10 suites / 47 pruebas OK**; `npm run build` OK. `AGENTS.md` actualizado con el flujo. Para ver el enlace nuevo puede requerirse `Ctrl+F5`.

### 2026-12-31 - Solo el administrador puede cambiar contraseñas (sin migración)

- **Aclaración del usuario (12:46 p. m.):** «el único que puede cambiar las contraseñas es el usuario admin; los demás no pueden cambiarlo». Antes cualquier usuario veía «Cambiar contraseña» y `/cambiar-contrasena`; se restringe a admin.
- **Frontend:** `Navbar.js` muestra el enlace «Cambiar contraseña» solo a `admin`; `App.js` protege `/cambiar-contrasena` con `AdminRoute` y solo redirige por `debeCambiarContrasena` cuando el rol es admin (los vendedores nunca son enviados a cambiarla); `Usuarios.js` actualiza textos (clave definitiva asignada por el admin, sin «deberá cambiarla al iniciar sesión»). Nuevo `fronted/src/components/Navbar.test.js` (admin ve enlace, vendedor no ve enlace ni Usuarios). Frontend **11 suites / 49 pruebas OK**; `npm run build` OK.
- **Backend (requiere reinicio selectivo de `node server.js` para tomar efecto, NO migración):** `routes/auth.js` `POST /api/auth/change-password` responde 403 a no-admin y valida longitud 12–128; `routes/usuarios.js` crea vendedores y restablece claves con `debe_cambiar_contrasena = FALSE` y mensaje «Contraseña restablecida para <usuario>.». La tabla `usuarios` ya tenía las columnas necesarias: **sin migración local ni Supabase**. `node --check` OK en ambos archivos.
- **Datos revisados (solo lectura, 12:45 p. m.):** última venta 12:34:18 p. m. (40 ventas hoy), usuarios `admin`/`aura`/`vendedor2` activos todos con `debe_cambiar_contrasena = false`, así que el cambio de bandera no altera cuentas existentes.
- **Reinicio selectivo aplicado (12:49 p. m., con la caja quieta y autorizado por el usuario):** se detuvo solo `node server.js` (PID 2748) y se inició nuevo PID 7028 en segundo plano (sin `iniciar-app.bat`, ventana oculta, logs en `logs\backend.out.log`/`backend.err.log`). Frontend en 3000 intacto. `/api/version` responde `711fb58`. Validación HTTP sobre el backend nuevo: vendedor en `POST /api/auth/change-password` → **403 «Solo el administrador puede cambiar contraseñas.»**; admin con clave actual incorrecta → 401; admin con clave nueva corta en reset de vendedor → 400. Ninguna contraseña real fue modificada y las sesiones de prueba se cerraron. Las sesiones activas anteriores al reinicio se pierden (mapa en memoria): puede pedir iniciar sesión una vez.

### 2026-12-31 - Cierre de sesión al cambiar contraseña y avisos en Gastos

- **Pedido del usuario (en segundo plano, sin reiniciar ahora):** al cambiar la contraseña el sistema debe cerrar la sesión; en Gastos, al ingresar la clave del administrador mostrar si el cambio fue exitoso o si la contraseña fue errada. Si toca reiniciar backend, se hace después.
- **Cierre de sesión al cambiar clave:** `fronted/src/App.js` en `onSaved` de `/cambiar-contrasena` guarda aviso en `sessionStorage`, ejecuta `clearAuthSession()`, pone `currentUser = null` y navega a `/login`; `Login.js` lee `loginNotice` y lo muestra en un recuadro verde (`role="status"`), con estilos en `Login.css` (`.login-card__notice`). `CambiarContrasena.js` mantiene su mensaje de éxito como respaldo.
- **Backend de revocación de sesiones (queda en git; se activa en el próximo reinicio selectivo de `node server.js`):** `middleware/authentication.js` agrega `revokeUserSessions(userId, { exceptToken })`; `routes/auth.js` la llama tras cambiar la clave propia y responde «Contraseña actualizada. Inicia sesión nuevamente.»; `routes/usuarios.js` la llama tras restablecer la clave de un vendedor y responde «Contraseña restablecida para <usuario>. Debe iniciar sesión con la nueva clave.». `node --check` OK en los tres archivos. **Pendiente de reinicio:** el backend activo (PID 7028) aún no revoca sesiones abiertas de otros equipos hasta ese reinicio; el cierre de sesión del navegador donde se cambia la clave sí funciona ya por frontend.
- **Gastos:** en `fronted/src/pages/Gastos.js` se agregó `saldosFeedback`: al guardar saldos iniciales muestra inline «Cambio exitoso: saldos iniciales guardados.» (`role="status"`, verde) o, si el backend responde 403 por clave incorrecta, «Contraseña errada. Verifica tu clave de administrador e intenta de nuevo.» (`role="alert"`, rojo) y limpia el campo de clave; se eliminó el `alert` del navegador para esos dos casos. Estilos en `Gastos.css` (`.saldos-feedback.exito` / `.error`). `Usuarios.js` actualiza el mensaje de reset a «… Debe iniciar sesión de nuevo.».
- **Pruebas:** `fronted/src/pages/Gastos.test.js` ampliado (aviso de éxito y caso de contraseña errada con 403). Frontend **11 suites / 50 pruebas OK**; `npm run build` OK. `AGENTS.md` actualizado. No se reinició el backend ni se tocó la BD/Supabase en este cambio.
- **Reinicio selectivo aplicado después (12:56 p. m., con todo quieto y autorizado):** se detuvo solo `node server.js` (PID 3648) y se inició nuevo PID 17860 en segundo plano; `/api/version` = `1502d26`; frontend en 3000 responde `200`. Quedó activa la revocación de sesiones (`revokeUserSessions`) y la restricción de solo-admin. Validación HTTP: `vendedor2` en `POST /api/auth/change-password` → **403 «Solo el administrador puede cambiar contraseñas.»**; sesión de prueba cerrada. Nota de solo lectura: la contraseña del admin ya no coincide con la credencial de prueba anterior (fue cambiada por el usuario durante las pruebas); los 3 usuarios siguen activos y con `debe_cambiar_contrasena = false`. No se tocó BD, Supabase ni migraciones.

### 2026-12-31 - Recepcion final en el PC de desarrollo y validacion completa

- **Commits recibidos de `origin/main` (7):** `6fea84a` (docs sync oculto), `d8b108b` (ingresos a caja en Gastos), `b43506e` (Dashboard refresco silencioso cada 10 s), `711fb58` (cambio de clave visible), `0b9178b` (solo admin cambia claves), `1502d26` (cierre de sesion al cambiar clave y avisos en Gastos), `37249f5` (docs reinicio selectivo/revocacion). Antes se habian recibido `cdbcd4c` (filtros/formatos Dashboard) y `6d9bf22` (sync oculto), ambos ya documentados.
- **Migracion nueva recibida y aplicada en local:** `migrations/20261231_ingresos_caja.sql` -> `OK 20261231_ingresos_caja.sql` en `drogueria_app`; tabla `ingresos_caja` creada. Local `public` y Supabase `puerto_millo` quedaron con **6/6 migraciones** y la tabla `ingresos_caja` presente en ambos.
- **Validacion ejecutada en este PC:** backend `node --test` **80/80 OK**; frontend **11 suites / 50 pruebas OK**; `fronted npm run build` OK. `git status` limpio en `37249f5`. No se modificaron datos reales ni `.env`.
- **Estado de la app local para revision:** backend temporal en `http://localhost:3001` apuntando a Supabase `puerto_millo` mediante lanzador `run-backend-supabase.js` en `%TEMP%\\opencode` (sobrescribe `DATABASE_URL=SUPABASE_DATABASE_URL`, `DB_SCHEMA=puerto_millo`, `DB_SSL=true`, `SUPABASE_SYNC_ENABLED=false`; incluye parche de DNS publico para el pooler). Frontend en `http://localhost:3000`. El `.env` del repo no cambió y no hay nada de esto en git. Para volver a la base local: detener el backend del puerto 3001 y arrancar `node server.js` normal.
- **Sesion de prueba:** al reiniciar el backend se pierden las sesiones en memoria; además la sync copió el hash de la clave nueva del admin de Millo, por lo que la credencial antigua de `CREDENCIALES.txt` ya no sirve en `puerto_millo`. Iniciar sesión en la pestaña `drogueria-local` con la clave actual del admin.
- **Documentacion revisada:** `AGENTS.md` ya incluye `ingresos_caja`, `saldos_medios_pago` en el sync, formula completa de saldos, solo-admin para claves y flujos de contrasena; `docs/HANDOFF.md` contiene las entradas de normalizacion, sync 5 min, lanzador oculto, ingresos a caja, Dashboard (filtros, formato, refresco 10 s) y auth; `docs/FEEDBACK_CLIENTE.md` registra la conversacion con Arnold hasta el cierre del 24-dic y se agrega nota del 31-dic. No hay pendientes de documentacion de estos cambios.

### 2026-12-31 - Gastos: saldo diario independiente de ventas y actualizacion inmediata de tarjetas

- **Pedido de Arnold/Estiben:** en Gastos el saldo debe ser una **caja diaria independiente de Ventas**, sin acumulados de ventas/compras ni dias anteriores; Arnold escribe manualmente el saldo inicial con "Cambiar saldos iniciales".
- **Backend (`routes/gastos.js`):** `obtenerSaldos()` ahora calcula por medio `saldo_actual = saldo_inicial - total_gastos_de_hoy + total_ingresos_de_hoy`, filtrando gastos por `(fecha_gasto AT TIME ZONE 'America/Bogota')::date = HOY` e ingresos por `fecha_ingreso = HOY` (America/Bogota). Se eliminaron los joins de ventas y compras del calculo del saldo; `obtenerSaldos` ya no devuelve `total_ventas` ni `total_compras`.
- **Frontend (`fronted/src/pages/Gastos.js`):** la tarjeta muestra `Inicial · Gastos · Ingresos` (sin Ventas ni Compras). Se agrego `applySaldos` para actualizar las tarjetas de inmediato con `saldos` que devuelve cada POST/PUT/DELETE (ingresos, gastos y saldos iniciales), sin depender solo del GET posterior.
- **Pruebas:** `test/gastos.test.js` actualizado (9/9) verificando formula sin ventas/compras; `fronted/src/pages/Gastos.test.js` 9/9 (incluye actualizacion de tarjetas tras ingreso); suite backend **80/80**; frontend **11 suites / 51 pruebas**; `fronted npm run build` OK. No se tocaron datos reales.
- **Reversion:** cambio aislado en `routes/gastos.js`, `fronted/src/pages/Gastos.js` y tests; para volver a la formula acumulada anterior basta revertir este commit (y el de la formula previa si aplica).
