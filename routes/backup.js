const express = require('express');
const { spawn } = require('child_process');
const { requireAdmin } = require('../middleware/roles');
const { resolvePgDump, getPgDumpVersion, getDatabaseConfig } = require('../utils/backupTools');

const router = express.Router();

// Diagnostico del respaldo: util para revisar en la PC donde falla el boton.
router.get('/diagnostico', requireAdmin, (req, res) => {
    let database;
    try {
        database = getDatabaseConfig();
    } catch (error) {
        return res.status(500).json({ error: 'La configuracion de conexion de la base de datos no es valida.' });
    }

    const pgDump = resolvePgDump();
    res.json({
        plataforma: process.platform,
        pg_dump: {
            ruta: pgDump.path,
            origen: pgDump.source,
            existe: pgDump.exists,
            version: pgDump.exists ? getPgDumpVersion(pgDump.path) : null,
            pg_dump_path_definido: Boolean(process.env.PG_DUMP_PATH),
        },
        base_de_datos: {
            host: database.host,
            puerto: database.port,
            usuario: database.user,
            nombre: database.database,
            sslMode: database.sslMode || null,
            usa_database_url: Boolean(process.env.DATABASE_URL),
            tiene_password: Boolean(database.password),
            esquema: process.env.DB_SCHEMA || null,
        },
    });
});

router.get('/', requireAdmin, (req, res) => {
    let database;
    try {
        database = getDatabaseConfig();
    } catch (error) {
        return res.status(500).json({ error: 'La configuración de conexión de la base de datos no es válida.' });
    }

    const pgDumpInfo = resolvePgDump();
    if (!pgDumpInfo.exists) {
        return res.status(500).json({
            error: 'No se encontró pg_dump.exe en este equipo. Instale PostgreSQL o defina PG_DUMP_PATH en el archivo .env con la ruta completa al ejecutable.',
        });
    }

    const env = { ...process.env };
    env.PGHOST = database.host;
    env.PGPORT = database.port;
    env.PGUSER = database.user;
    env.PGDATABASE = database.database;
    if (database.password) env.PGPASSWORD = database.password;
    else delete env.PGPASSWORD;
    if (database.sslMode) env.PGSSLMODE = database.sslMode;
    else delete env.PGSSLMODE;

    const filename = `drogueria_backup_${new Date().toISOString().replace(/[:.]/g, '-')}.dump`;
    const dump = spawn(pgDumpInfo.path, [
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        '--host', database.host,
        '--port', database.port,
        '--username', database.user,
        '--dbname', database.database
    ], { env });
    let stderr = '';
    let failedToStart = false;

    dump.stderr.on('data', (chunk) => {
        stderr = `${stderr}${chunk}`.slice(-8000);
    });
    dump.on('error', (error) => {
        failedToStart = true;
        if (!res.headersSent) {
            res.status(500).json({ error: `No se pudo iniciar pg_dump (${pgDumpInfo.path}): ${error.message}` });
        } else {
            res.destroy(error);
        }
    });
    dump.on('close', (code) => {
        if (code !== 0 && !failedToStart) {
            if (!res.headersSent) {
                res.status(500).json({ error: `Falló la creación del respaldo. ${stderr.trim()}` });
            } else if (!res.destroyed && !res.writableEnded) {
                res.destroy(new Error('Falló la creación del respaldo.'));
            }
        }
    });

    req.on('aborted', () => dump.kill());
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    dump.stdout.pipe(res);
});

module.exports = router;
