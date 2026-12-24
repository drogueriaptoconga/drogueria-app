const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

function hasDatabaseConfig() {
    if (process.env.DATABASE_URL || process.env.DB_PASSWORD) return true;
    return fs.existsSync(ENV_PATH);
}

function main() {
    if (process.env.SKIP_DB_MIGRATIONS === '1') return;

    if (!hasDatabaseConfig()) {
        console.log('[postinstall] Sin configuracion de base de datos; no se revisan migraciones.');
        return;
    }

    console.log('[postinstall] Revisando migraciones locales pendientes...');
    const result = spawnSync(process.execPath, [path.join(__dirname, 'migrate.js'), 'local'], {
        cwd: ROOT,
        stdio: 'inherit',
    });

    if (result.error || result.status !== 0) {
        console.warn(
            '[postinstall] No se pudieron aplicar las migraciones locales. ' +
            'La instalacion continua; revisa la conexion y ejecuta APLICAR-MIGRACIONES.bat.'
        );
    }
}

main();
