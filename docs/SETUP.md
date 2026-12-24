# Montar el proyecto en otra máquina

Esta guía es para pasar de la máquina de **producción** (donde está la caja) a una
máquina de **desarrollo**, y luego bajar los cambios de vuelta por Git.

## 1. Requisitos

- Node.js 20 o superior (probado con 24).
- PostgreSQL 18 local (o compatible) con `pg_dump`, `pg_restore` y `createdb`.
- Git.
- npm.

En Windows, los binarios de PostgreSQL suelen estar en:

```text
C:\Program Files\PostgreSQL\18\bin
```

## 2. Clonar e instalar

```bash
git clone https://github.com/drogueriaptoconga/drogueria-app.git
cd drogueria-app
npm install
cd fronted
npm install
cd ..
```

## 3. Crear el `.env`

Copiar `.env.example` a `.env` y completar. **El `.env` no se versiona.**

```env
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=tu_password
DB_NAME=drogueria_app
DB_SSL=false
# DB_SCHEMA=puerto_millo   # solo para la segunda droguería
```

Para Supabase (solo si vas a aplicar migraciones de esquema o sincronizar datos):

```env
SUPABASE_DATABASE_URL=postgresql://postgres.mddlmovkbnjsbbeukska:TU_PASSWORD@aws-1-us-west-2.pooler.supabase.com:5432/postgres
SUPABASE_DB_SSL=true

# IMPORTANTE: en desarrollo dejar en false.
# Solo la máquina de producción lo pone en true.
SUPABASE_SYNC_ENABLED=false
```

> No pongas la URL de Supabase en `DATABASE_URL`. Esa variable tiene prioridad y la app
> usaría Supabase como base principal. `SUPABASE_DATABASE_URL` es solo para el respaldo.

## 4. Preparar la base local

### Opción A: restaurar el dump de producción (recomendada)

En la máquina de producción se generó el archivo:

```text
C:\xampp\htdocs\drogueria_app_para_dev.dump
```

Cópialo a la máquina de desarrollo (USB, red interna o nube; **no por Git**). Luego:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres drogueria_app
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -U postgres -d drogueria_app --no-owner --no-privileges "C:\ruta\drogueria_app_para_dev.dump"
```

Ese dump incluye las 6 tablas, los índices, las secuencias, los 3 usuarios y los datos.
También incluye `schema_migrations`, así que el runner no repetirá la migración ya aplicada.

### Opción B: dump desde Supabase

Si no tienes el archivo anterior, puedes bajar una copia desde Supabase:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" "postgresql://postgres.mddlmovkbnjsbbeukska:TU_PASSWORD@aws-1-us-west-2.pooler.supabase.com:5432/postgres" -Fc -f drogueria.dump
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres drogueria_app
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -U postgres -d drogueria_app --no-owner --no-privileges drogueria.dump
```

Si el DNS local falla, resuelve el host con `nslookup aws-1-us-west-2.pooler.supabase.com`
y usa `-h <IP>` en el `pg_dump`.

### Opción C: base nueva desde el esquema

```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres drogueria_app
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d drogueria_app -f supabase\schema.sql
npm run db:migrate:local
```

Queda sin datos y sin usuarios. Para poder entrar necesitas crear un Admin o restaurar
una copia con datos. Para desarrollo normal, usa la Opción A o B.

## 5. Migraciones de esquema

Cada cambio de base de datos va en un archivo nuevo dentro de `migrations/`, por ejemplo:

```text
migrations/20261109_agregar_columna_ejemplo.sql
```

Luego se aplica en los dos lados:

```bash
npm run db:migrate:local
npm run db:migrate:supabase
```

El runner crea la tabla `schema_migrations` en el esquema activo (`public` por defecto) y
registra cada archivo aplicado, así no se repite. `supabase/schema.sql` es el esquema
inicial de referencia; para cambios posteriores usa migraciones.

Para la segunda droguería, define `DB_SCHEMA=puerto_millo` en el `.env` de esa instalación;
así `npm run db:migrate:supabase` aplica sobre `puerto_millo.schema_migrations` y no toca
`public`.

> Orden recomendado: aplicar y probar en local, luego en Supabase, y por último correr
> el sync de datos desde **producción**.

## 6. Ejecutar la app

Backend:

```bash
npm run dev
```

Frontend (otra terminal):

```bash
cd fronted
npm start
```

- Backend: `http://localhost:3001`
- Frontend: `http://localhost:3000`
- Entra con el usuario `Admin` que viene en el dump.

## 7. Sincronización con Supabase

- Manual en producción: `npm run db:supabase:sync`
- Desde la app: botón **“Sincronizar ahora”** (solo admin)
- Automática: tarea de Windows `Drogueria - Respaldo Supabase`, diaria a las 23:00.
- Esquema destino: `SUPABASE_SCHEMA` (por defecto `public`). Puerto Conga usa `public`;
  Puerto Millo usa `SUPABASE_SCHEMA=puerto_millo` con su BD local como origen. Ver
  [`PUERTO_MILLO.md`](./PUERTO_MILLO.md).

### Candado de seguridad

`SUPABASE_SYNC_ENABLED=true` **solo en las PCs de producción** (Conga y Millo). En desarrollo
debe quedar en `false` (o ausente). Si alguien pulsa el botón en desarrollo, el script se
niega a correr y no sobrescribe el espejo de producción. El script también se niega si el
origen y el destino son la misma base y esquema, o si `DB_SCHEMA` apunta a un esquema
local distinto de `public` y falta `SUPABASE_SCHEMA`.

Las **migraciones de esquema** sí se pueden aplicar a Supabase desde desarrollo
(`npm run db:migrate:supabase`); lo que no se debe hacer desde desarrollo es el **sync de datos**.

Si necesitas probar el botón/sync en desarrollo, crea un proyecto de Supabase aparte para
desarrollo y apunta ahí `SUPABASE_DATABASE_URL`.

## 8. Flujo entre las dos máquinas

### Máquina de desarrollo

1. `git pull`
2. Desarrollar.
3. Si cambió la base: crear migración, `npm run db:migrate:local`, probar, `npm run db:migrate:supabase`.
4. Probar: `node --test test` y `npm run build` (frontend).
5. `git add`, `git commit`, `git push`.

### Máquina de producción (esta)

1. Doble clic en **Actualizar Drogueria App** (escritorio) o ejecuta
   `scripts\actualizar-app.bat`.
2. Si el script falla, revisa `logs/auto-deploy.log` y `logs/backend.log`.
3. Si hubo cambios de backend, la sesión se cierra: vuelve a entrar.
4. La tarea diaria de Supabase de las 23:00 sigue funcionando.

### Actualizar producción (manual, sin tareas cada 5 minutos)

La actualización se hace **solo cuando tú quieras**, con el acceso del escritorio
**`Actualizar Drogueria App`** (o `scripts\actualizar-app.bat`):

- Pide confirmación antes de empezar.
- Si el único cambio local es en `package-lock.json` o `fronted/package-lock.json` (lockfiles que puede modificar `npm install`), los restaura desde `HEAD` y continúa; cualquier otro cambio local sin commitear cancela la actualización.
- Revisa `origin/main` y solo avanza con `--ff-only`.
- Siempre (haya o no cambios) revisa y aplica las migraciones locales pendientes con
  `scripts/migrate.js local`. Si en el escritorio hay un bat de actualizar, crea o actualiza
  `APLICAR-MIGRACIONES.bat` al lado para ejecutar migraciones manualmente.
- Si hay cambios: valida sintaxis de los JS, instala dependencias si cambiaron, compila el
  frontend y corre los tests puros. Si en el diff llegan archivos en `migrations/`, también
  aplica migraciones en Supabase.
- `npm install` en la raíz ejecuta `scripts/postinstall.js`, que aplica migraciones locales
  pendientes cuando `.env`/base están disponibles. Así, el `ACTUALIZAR-DESDE-GIT.bat` antiguo
  (que hace `git pull` + `npm install`) también aplica migraciones; el paquete de bootstrap
  actualizado además las ejecuta explícitamente al final.
- Hace un **preflight del backend en el puerto 3002**. Si responde, recién ahí reinicia
  el backend en el 3001.
- Si algo falla antes del reinicio, el backend anterior sigue corriendo.
- **No** ejecuta el sync de datos; eso sigue en la tarea diaria de las 23:00.
- Logs: `logs/auto-deploy.log` y `logs/backend.log`.
- También se puede ejecutar desde terminal: `npm run deploy:auto` o
  `node scripts/auto-deploy.js --force-restart`.
- No lo ejecutes en medio de una venta: si hay cambios de backend, la sesión se cierra.

Si algún día quieres automatizarlo, se puede crear una tarea a una hora fija (por ejemplo
11:30 p. m.) que ejecute `scripts\auto-deploy.bat`. No se recomienda cada pocos minutos.

### Reglas

- Nunca commitear `.env`, dumps, logs ni `node_modules`.
- No ejecutar el sync de datos desde desarrollo.
- No escribir directamente en Supabase: el sync reemplaza las tablas del esquema indicado en `SUPABASE_SCHEMA` (`public` en Conga, `puerto_millo` en Millo).
- La tarea programada de Windows es específica de cada máquina; en desarrollo no hace falta.

## 8.1 Segunda droguería (Puerto Millo)

Puerto Millo vive en el **mismo proyecto de Supabase**, en el esquema `puerto_millo`.
Para desplegarla, sigue [`PUERTO_MILLO.md`](./PUERTO_MILLO.md). Lo esencial:

- Puerto Millo usa su **BD local** como base principal (al igual que Conga).
- Su `.env` lleva `SUPABASE_SCHEMA=puerto_millo` y `SUPABASE_SYNC_ENABLED=true`.
- `DB_SCHEMA` se deja sin definir en Millo: la app usa `public` en su BD local.
- `db:supabase:sync` y la tarea de las 23:00 **sí se ejecutan** en Millo, pero escriben
  en `puerto_millo`; Conga sigue escribiendo en `public`.
- Las migraciones se aplican con el `.env` de cada PC: locales en `DB_SCHEMA` y en
  Supabase en `SUPABASE_SCHEMA`.

### Qué se comparte entre Conga y Millo (y qué no)

| Se comparte por Git (`main`) | Es propio de cada PC (nunca se commitea) |
|---|---|
| Código del backend y del frontend | `.env` (credenciales y `SUPABASE_SCHEMA`) |
| Scripts, migraciones y tests | BD local: productos, stock, ventas, usuarios |
| Documentación y correcciones de bugs | Esquema destino en Supabase (`public` / `puerto_millo`) |
| Versión del repo que tiene cada tienda | Tarea programada de Windows y sus logs |

Por eso un cambio de código llega a **las dos** droguerías al actualizar desde `main`;
eso es lo que queremos: la lógica de negocio es la misma en ambas. Cada tienda maneja
sus propios datos, precios y cantidades en su BD local. Lo que nunca debe mezclarse es
la configuración ni los datos.
En los commits se usa el prefijo `[ambas]` por defecto; `[conga]` o `[millo]` solo si
un cambio aplica exclusivamente a una tienda (y aun así se evita meter datos en el repo).

## 9. Checklist de la nueva máquina

- [ ] Repo clonado.
- [ ] `npm install` en raíz y en `fronted`.
- [ ] `.env` creado (local + Supabase + `SUPABASE_SYNC_ENABLED=false`).
- [ ] Base local restaurada (dump o Supabase).
- [ ] `npm run db:migrate:local` sin errores.
- [ ] Backend y frontend arrancan.
- [ ] Login con Admin funciona.
- [ ] Si vas a tocar Supabase: `npm run db:migrate:supabase` funciona.
- [ ] Si es Puerto Millo: `SUPABASE_SCHEMA=puerto_millo`, `DB_SCHEMA` sin definir y `SUPABASE_SYNC_ENABLED=true`.
- [ ] Confirmaste que el botón “Sincronizar ahora” está bloqueado en desarrollo.

## 10. Seguridad

- El `.env` contiene la contraseña de PostgreSQL y la de Supabase. No compartirlo.
- Rotar cualquier clave de Supabase que se haya compartido por chat.
- Los dumps contienen hashes de contraseñas y datos reales: tratarlos como confidenciales.
