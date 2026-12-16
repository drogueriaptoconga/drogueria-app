const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(rootDir, '.env') });

const { resolvePgDump, getPgDumpVersion, getDatabaseConfig } = require('../utils/backupTools');

function main() {
    console.log('=== DIAGNOSTICO DE RESPALDO - DROGUERIA ===');
    console.log('Carpeta del proyecto:', rootDir);
    console.log('Plataforma:', process.platform);

    const pgDump = resolvePgDump();
    console.log('pg_dump ruta:', pgDump.path);
    console.log('pg_dump origen:', pgDump.source);
    console.log('pg_dump existe:', pgDump.exists ? 'SI' : 'NO');
    console.log('PG_DUMP_PATH definido en .env:', process.env.PG_DUMP_PATH ? 'SI' : 'NO');
    if (pgDump.exists) {
        console.log('pg_dump version:', getPgDumpVersion(pgDump.path) || '(no se pudo leer)');
    }

    let database;
    try {
        database = getDatabaseConfig();
    } catch (error) {
        console.error('ERROR: configuracion de BD invalida:', error.message);
        process.exit(1);
    }

    console.log('BD host:', database.host, '| puerto:', database.port, '| base:', database.database, '| usuario:', database.user);
    console.log('BD SSL:', database.sslMode || 'no', '| DATABASE_URL definido:', process.env.DATABASE_URL ? 'SI' : 'NO', '| password:', database.password ? 'SI' : 'NO');
    if (process.env.DB_SCHEMA) console.log('DB_SCHEMA:', process.env.DB_SCHEMA);

    if (!pgDump.exists) {
        console.error('RESULTADO: FALLO - No se encontro pg_dump.exe. Instale PostgreSQL o defina PG_DUMP_PATH en .env con la ruta completa al ejecutable.');
        process.exit(1);
    }

    const tmp = path.join(os.tmpdir(), `drogueria_diag_${Date.now()}.dump`);
    const args = [
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        '--host', database.host,
        '--port', database.port,
        '--username', database.user,
        '--dbname', database.database,
        '--file', tmp,
    ];
    const env = { ...process.env };
    if (database.password) env.PGPASSWORD = database.password;
    else delete env.PGPASSWORD;
    if (database.sslMode) env.PGSSLMODE = database.sslMode;
    else delete env.PGSSLMODE;

    console.log('Probando generar el respaldo...');
    const result = spawnSync(pgDump.path, args, { env, encoding: 'utf8' });

    if (result.error) {
        console.error('RESULTADO: FALLO -', result.error.message);
        process.exit(1);
    }
    if (result.status !== 0) {
        console.error('RESULTADO: FALLO - pg_dump termino con codigo', result.status);
        if (result.stderr) console.error(result.stderr.trim());
        try { fs.unlinkSync(tmp); } catch (error) { /* nada */ }
        process.exit(1);
    }

    const size = fs.statSync(tmp).size;
    console.log('RESULTADO: OK - respaldo generado de', size, 'bytes');
    try { fs.unlinkSync(tmp); } catch (error) { /* nada */ }
}

main();
