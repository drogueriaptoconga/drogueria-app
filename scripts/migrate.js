const fs = require('fs');
const path = require('path');

const {
    buildLocalConfig,
    createConnectedClient,
    createSupabaseClient,
    normalizeSchema,
} = require('./sync-to-supabase');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

function stripBom(sql) {
    return String(sql).replace(/^\uFEFF/, '');
}

function getMigrationSchema(target) {
    const isSupabase = target === 'supabase';
    const value = isSupabase
        ? process.env.SUPABASE_SCHEMA || 'public'
        : process.env.DB_SCHEMA || 'public';
    return normalizeSchema(value, isSupabase ? 'SUPABASE_SCHEMA' : 'DB_SCHEMA');
}

async function main() {
    const target = String(process.argv[2] || '').toLowerCase();

    if (!['local', 'supabase'].includes(target)) {
        console.error('Uso: node scripts/migrate.js local|supabase');
        process.exitCode = 1;
        return;
    }

    const TARGET_SCHEMA = getMigrationSchema(target);

    const client = target === 'supabase'
        ? await createSupabaseClient()
        : await createConnectedClient(buildLocalConfig, 'PostgreSQL local');

    try {
        await client.query(
            `CREATE TABLE IF NOT EXISTS "${TARGET_SCHEMA}".schema_migrations (
                filename text PRIMARY KEY,
                applied_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
            )`
        );

        const files = fs.readdirSync(MIGRATIONS_DIR)
            .filter((file) => file.toLowerCase().endsWith('.sql'))
            .sort();

        if (!files.length) {
            console.log('No hay archivos de migracion.');
            return;
        }

        for (const file of files) {
            const exists = await client.query(
                `SELECT 1 FROM "${TARGET_SCHEMA}".schema_migrations WHERE filename = $1`,
                [file]
            );

            if (exists.rowCount) {
                console.log(`SKIP ${file}`);
                continue;
            }

            const sql = stripBom(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));

            await client.query('BEGIN');
            try {
                await client.query(`SET LOCAL search_path = "${TARGET_SCHEMA}", public`);
                await client.query(sql);
                await client.query(
                    `INSERT INTO "${TARGET_SCHEMA}".schema_migrations (filename) VALUES ($1)`,
                    [file]
                );
                await client.query('COMMIT');
                console.log(`OK   ${file}`);
            } catch (error) {
                await client.query('ROLLBACK');
                throw new Error(`${file}: ${error.message}`);
            }
        }

        console.log(`Migraciones aplicadas en ${target} (${TARGET_SCHEMA}).`);
    } finally {
        await client.end().catch(() => {});
    }
}

if (require.main === module) {
    main().catch((error) => {
        console.error('ERROR DE MIGRACION:', error.message);
        process.exitCode = 1;
    });
}

module.exports = { stripBom };
