# Droguería App

Aplicación fullstack (Express + React) para inventario y ventas de la droguería.

## Documentación

- [`SETUP.md`](./docs/SETUP.md): montar el proyecto en otra máquina y flujo entre desarrollo y producción.
- [`SUPABASE.md`](./docs/SUPABASE.md): respaldo espejo en Supabase.
- [`PUERTO_MILLO.md`](./docs/PUERTO_MILLO.md): segunda droguería en el esquema `puerto_millo`.
- [`BACKUP.md`](./docs/BACKUP.md): respaldos locales con `pg_dump`.
- [`REPORTAR_FALLAS.md`](./docs/REPORTAR_FALLAS.md): guía para reportar fallas y novedades de forma precisa.
- [`AGENTS.md`](./AGENTS.md) y [`HANDOFF.md`](./docs/HANDOFF.md): guía y bitácora para agentes.

## Inicio rápido

1. Clonar el repo:

```bash
git clone https://github.com/drogueriaptoconga/drogueria-app.git
cd drogueria-app
```

2. Instalar dependencias del backend:

```bash
npm install
```

3. Instalar dependencias del frontend:

```bash
cd fronted
npm install
cd ..
```

4. Crear el `.env` desde `.env.example` (NO se versiona):

```env
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=tu_password
DB_NAME=drogueria_app
DB_SSL=false
```

5. Preparar la base local. La opción recomendada es restaurar desde Supabase o desde un dump; ver [`SETUP.md`](./SETUP.md).

6. Aplicar migraciones:

```bash
npm run db:migrate:local
# Si vas a actualizar también Supabase:
npm run db:migrate:supabase
```

7. Ejecutar el backend:

```bash
npm run dev
```

8. Ejecutar el frontend (otra terminal):

```bash
cd fronted
npm start
```

## Actualizar producción

En la máquina de producción, doble clic en **`Actualizar Drogueria App`** del escritorio
(o ejecuta `scripts\actualizar-app.bat`). Revisa `origin/main`, aplica los cambios, revisa y
aplica las migraciones locales pendientes (aunque no haya commits nuevos) y reinicia el backend
solo si hace falta. Si en el escritorio hay un `.bat` de actualizar, el script crea o actualiza
`APLICAR-MIGRACIONES.bat` al lado para aplicar migraciones manualmente. Si el único cambio local
es en `package-lock.json` o `fronted/package-lock.json` (generados por `npm install`), el script
los restaura automáticamente y continúa; cualquier otro cambio local sin commitear cancela la
actualización.

También `npm install` en la raíz ejecuta `scripts/postinstall.js`, que aplica las migraciones
locales pendientes cuando `.env` está configurado y la base responde; si no puede, avisa y deja
continuar la instalación. No ejecutes la actualización en medio de una venta.

## Base de datos y Supabase

- La app usa el PostgreSQL local por defecto.
- `DATABASE_URL` tiene prioridad sobre `DB_*`. No la apuntes a Supabase salvo que quieras que la app use Supabase como base principal.
- El respaldo de datos a Supabase se ejecuta con `npm run db:supabase:sync` o con el botón **“Sincronizar ahora”** del admin.
- `SUPABASE_SYNC_ENABLED=true` solo debe estar en la máquina de producción. En desarrollo déjalo en `false` para no sobrescribir el espejo de producción.
- Las migraciones de esquema sí se pueden aplicar a Supabase desde desarrollo con `npm run db:migrate:supabase`.

## Usuarios

- Las contraseñas usan `scrypt` (`utils/passwords.js`).
- Si necesitas resetear la clave del Admin: `node scripts/reset-admin-password.js` (interactivo, sin eco).
- Los vendedores se crean desde la pantalla **Usuarios** y deben cambiar la clave en el primer ingreso.
- Las sesiones son tokens Bearer en memoria, duran 8 horas y se pierden al reiniciar el backend.

## Seguridad

- No commitear `.env`, dumps, logs ni `node_modules`.
- No compartir la `SUPABASE_DATABASE_URL` ni la `service_role`/secret key.
- Si una clave se compartió por chat, rotarla en el dashboard de Supabase.
