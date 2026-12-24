# Droguería Puerto Millo (segunda droguería)

## Estado actual del esquema en Supabase

- Esquema **`puerto_millo`** creado en el **mismo proyecto de Supabase** (`mddlmovkbnjsbbeukska`).
- Tablas: `usuarios`, `productos`, `ventas`, `detalle_venta`, `entradas_stock`, `gastos`, `schema_migrations` y `sync_control`.
- Catálogo inicial: **2.364 productos** copiados desde `public`, con `stock_total = 0`, sin fecha de vencimiento y sin fecha de última entrada.
- Usuarios: solo `Admin` (rol admin, activo, debe cambiar la clave en el primer ingreso).
- Ventas, detalles, entradas y gastos: **vacíos**.
- El esquema `public` de Puerto Conga **no se modifica**.

## Modelo de datos vigente

- **Puerto Millo usa su base de datos local como base principal**, igual que Puerto Conga.
- Cada noche se copia la BD local a Supabase:
  - Conga → esquema `public`.
  - Millo → esquema `puerto_millo`.
- El esquema destino del espejo se elige con **`SUPABASE_SCHEMA`** en el `.env` de cada PC (por defecto `public`).
- `DB_SCHEMA` define el esquema que usa la app en su BD local. En Millo se deja **sin definir** si la BD local usa `public`.
- **Nunca apuntes `DATABASE_URL` de Millo a Supabase**: el sync reemplaza el esquema destino y borraría datos reales.

## Cómo desplegar la app para Puerto Millo

En el equipo de Puerto Millo:

1. Clonar el repo e instalar dependencias:

   ```bash
   git clone https://github.com/drogueriaptoconga/drogueria-app.git
   cd drogueria-app
   npm install
   cd fronted && npm install && cd ..
   ```

2. Preparar la **BD local de Millo** (dump propio, no el dump de Conga). Ver [`SETUP.md`](./SETUP.md).

3. Crear `.env`:

   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=tu_password
   DB_NAME=drogueria_app
   DB_SSL=false
   # DB_SCHEMA sin definir: la app usa public en la BD local

   SUPABASE_DATABASE_URL=postgresql://postgres.mddlmovkbnjsbbeukska:TU_PASSWORD@aws-1-us-west-2.pooler.supabase.com:5432/postgres
   SUPABASE_DB_SSL=true
   SUPABASE_SCHEMA=puerto_millo
   SUPABASE_SYNC_ENABLED=true

   PORT=3001
   ```

   - `SUPABASE_DATABASE_URL` apunta al **Session Pooler** (puerto 5432). No es la base principal de la app.
   - `SUPABASE_SCHEMA=puerto_millo` es la clave que evita escribir en `public` (Conga).
   - Si `DB_SCHEMA` define un esquema local distinto de `public`, `SUPABASE_SCHEMA` es obligatorio: el script se niega a adivinar el destino.

4. Aplicar migraciones:

   ```bash
   npm run db:migrate:local
   npm run db:migrate:supabase
   ```

   Con `SUPABASE_SCHEMA=puerto_millo`, la segunda usa `puerto_millo.schema_migrations` y aplica la migración en ese esquema. Debe mostrar `SKIP 20261108_users_security.sql` porque el esquema ya trae el baseline.

5. Hacer la **primera sincronización** (manual):

   ```bash
   npm run db:supabase:sync
   ```

   > ⚠️ Esta primera corrida **reemplaza** el catálogo inicial de 2.364 productos con stock 0 y el usuario `Admin` del esquema `puerto_millo` por lo que tenga la BD local de Millo. Verifica antes que esa BD local tenga el catálogo y los usuarios correctos. El script es transaccional: si falla, no deja datos a medias y registra el error en `puerto_millo.sync_control`.

6. Arrancar backend y frontend:

   ```bash
   npm run dev
   # otra terminal
   cd fronted && npm start
   ```

7. Entrar como **`Admin`** con la clave de la BD local de Millo (o la temporal si se creó el esquema desde cero) y verificar productos, stock y usuarios.

## Sincronización nocturna

- En la PC de Millo, crear una tarea de Windows (por ejemplo **`Drogueria Millo - Respaldo Supabase`**) que ejecute `scripts\sync-supabase.bat` todos los días a las 23:00. El script lee el `.env` de esa PC, así que usa `SUPABASE_SCHEMA=puerto_millo`.
- Conga conserva su tarea **`Drogueria - Respaldo Supabase`** y sigue escribiendo en `public`.
- El botón **“Sincronizar ahora”** funciona en ambas PCs (solo admin) con `SUPABASE_SYNC_ENABLED=true`.
- Logs: `logs/supabase-sync.log` en cada PC. `sync_control` registra `OK`/`ERROR` en el esquema correspondiente.
- El botón **“Actualizar Drogueria App”** también sirve en Millo: conserva el `.env`, revisa y aplica en cada actualización las migraciones locales pendientes (aunque no haya commits nuevos), crea/actualiza `APLICAR-MIGRACIONES.bat` en el escritorio junto al acceso de actualizar y, si llegan migraciones nuevas, también las aplica en `puerto_millo`.

## Crear el esquema de nuevo

`scripts/create-puerto-millo.js` crea el esquema y copia el catálogo desde `public` en el mismo proyecto:

```bash
PUERTO_MILLO_ADMIN_PASSWORD='UnaClaveDe12+' npm run db:create-puerto-millo
```

- Requiere `SUPABASE_DATABASE_URL` en el `.env`.
- Aborta si `puerto_millo.productos` ya existe.
- No toca `public`.
- `PUERTO_MILLO_ADMIN_PASSWORD` es opcional; si no se define, no crea Admin.
- Para otro proyecto de Supabase, cambia `SUPABASE_DATABASE_URL`. El catálogo se copia desde el `public` de ese proyecto; debe tener productos.

## Reglas

- **No ejecutar `db:create-puerto-millo`** si el esquema ya existe.
- **No poner `SUPABASE_SCHEMA=public` en Millo**: sobrescribiría el espejo de Conga.
- **No apuntar `DATABASE_URL` de Millo a Supabase**: Supabase es el espejo, no la base principal.
- Si se usa la API de Supabase (no la app), hay que exponer el esquema `puerto_millo` y dar grants; la app usa conexión directa `pg` y no lo necesita.
- Los datos de ambas droguerías quedan aislados por esquema dentro del mismo proyecto de Supabase.
