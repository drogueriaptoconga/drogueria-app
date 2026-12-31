const path = require('path');
const os = require('os');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Resolver } = require('dns').promises;
const { Client, types } = require('pg');

// Mantener timestamps sin zona y fechas como texto para una copia exacta.
types.setTypeParser(1114, (value) => value);
types.setTypeParser(1082, (value) => value);

const TABLES = [
    'usuarios',
    'productos',
    'ventas',
    'detalle_venta',
    'entradas_stock',
    'gastos',
    'ingresos_caja',
    'saldos_medios_pago',
];
const REQUIRED_TARGET_TABLES = [...TABLES, 'sync_control'];
const BATCH_SIZE = 500;

function normalizeSchema(value, label) {
    const schema = (value || '').trim() || 'public';
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) {
        throw new Error(`${label} no es un nombre de esquema valido.`);
    }
    return schema;
}

// Origen: esquema local donde corre la app. Destino: esquema del espejo en Supabase.
const SOURCE_SCHEMA = normalizeSchema(process.env.DB_SCHEMA, 'DB_SCHEMA');
const TARGET_SCHEMA = normalizeSchema(process.env.SUPABASE_SCHEMA, 'SUPABASE_SCHEMA');

function buildSchemaOptions(schema) {
    return { options: `-c search_path=${schema},public` };
}

function buildLocalConfig() {
    if (process.env.DATABASE_URL) {
        return {
            connectionString: process.env.DATABASE_URL,
            ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
            ...buildSchemaOptions(SOURCE_SCHEMA),
        };
    }
    return {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME || 'drogueria_app',
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        ...buildSchemaOptions(SOURCE_SCHEMA),
    };
}

function buildSupabaseConfig() {
    const connectionString = process.env.SUPABASE_DATABASE_URL;
    if (!connectionString) {
        throw new Error('Falta SUPABASE_DATABASE_URL en .env. Usa la cadena del Session Pooler de Supabase.');
    }
    return {
        connectionString,
        ssl: process.env.SUPABASE_DB_SSL === 'false' ? undefined : { rejectUnauthorized: false },
        connectionTimeoutMillis: 20000,
        application_name: 'drogueria-sync',
        ...buildSchemaOptions(TARGET_SCHEMA),
    };
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createConnectedClient(configFactory, label, attempts = 3) {
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const client = new Client(configFactory());
        try {
            await client.connect();
            return client;
        } catch (error) {
            lastError = error;
            await client.end().catch(() => {});
            if (attempt < attempts) {
                console.log(
                    `No se pudo conectar a ${label} (intento ${attempt}/${attempts}): ${error.message}. Reintentando en 5 s...`
                );
                await sleep(5000);
            }
        }
    }

    throw lastError;
}

async function resolveWithPublicDns(connectionString) {
    const url = new URL(connectionString);
    const resolver = new Resolver();
    resolver.setServers(['8.8.8.8', '1.1.1.1']);

    const addresses = await resolver.resolve4(url.hostname);
    if (!addresses.length) {
        throw new Error(`El DNS publico no devolvio direcciones para ${url.hostname}`);
    }

    return {
        host: addresses[0],
        port: Number(url.port || 5432),
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.replace(/^\//, '')),
        ssl: process.env.SUPABASE_DB_SSL === 'false' ? undefined : { rejectUnauthorized: false },
        connectionTimeoutMillis: 20000,
        application_name: 'drogueria-sync',
        ...buildSchemaOptions(TARGET_SCHEMA),
    };
}

async function createSupabaseClient(attempts = 3) {
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const client = new Client(buildSupabaseConfig());
        try {
            await client.connect();
            return client;
        } catch (error) {
            lastError = error;
            await client.end().catch(() => {});

            if (error.code === 'ENOTFOUND' || error.code === 'EAI_AGAIN') {
                let fallbackClient;
                try {
                    console.log('El DNS local fallo; intentando resolver con DNS publico (8.8.8.8)...');
                    fallbackClient = new Client(await resolveWithPublicDns(process.env.SUPABASE_DATABASE_URL));
                    await fallbackClient.connect();
                    console.log('Conectado a Supabase por DNS publico.');
                    return fallbackClient;
                } catch (fallbackError) {
                    lastError = fallbackError;
                    if (fallbackClient) await fallbackClient.end().catch(() => {});
                }
            }

            if (attempt < attempts) {
                console.log(
                    `No se pudo conectar a Supabase (intento ${attempt}/${attempts}): ${lastError.message}. Reintentando en 5 s...`
                );
                await sleep(5000);
            }
        }
    }

    throw lastError;
}

async function getColumns(client, table, schema) {
    const { rows } = await client.query(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = $2
         ORDER BY ordinal_position`,
        [schema, table]
    );
    if (!rows.length) throw new Error(`No existe ${schema}.${table} en la base de origen.`);
    return rows.map((row) => row.column_name);
}

async function countRows(client, table, schema) {
    const { rows } = await client.query(`SELECT count(*)::int AS total FROM "${schema}"."${table}"`);
    return rows[0].total;
}

function buildInsert(table, columns, rows, schema) {
    const params = [];
    let position = 1;
    const groups = rows.map(() => {
        const placeholders = columns.map(() => `$${position++}`);
        return `(${placeholders.join(', ')})`;
    });
    for (const row of rows) params.push(...row);

    return {
        sql: `INSERT INTO "${schema}"."${table}" (${columns.map((column) => `"${column}"`).join(', ')}) VALUES ${groups.join(', ')}`,
        params,
    };
}

function isSameDatabase() {
    const target = new URL(process.env.SUPABASE_DATABASE_URL);
    let sourceHost;
    let sourceDb;

    if (process.env.DATABASE_URL) {
        const source = new URL(process.env.DATABASE_URL);
        sourceHost = source.hostname;
        sourceDb = source.pathname;
    } else {
        sourceHost = process.env.DB_HOST || 'localhost';
        sourceDb = `/${process.env.DB_NAME || 'drogueria_app'}`;
    }

    return sourceHost === target.hostname && sourceDb === target.pathname;
}

async function main() {
    let source;
    let destination;

    try {
        if (process.env.SUPABASE_SYNC_ENABLED !== 'true') {
            throw new Error(
                'Sincronizacion deshabilitada en esta maquina. Define SUPABASE_SYNC_ENABLED=true solo en la maquina de produccion.'
            );
        }

        if (!process.env.SUPABASE_DATABASE_URL) {
            throw new Error('Falta SUPABASE_DATABASE_URL en .env. Usa la cadena del Session Pooler de Supabase.');
        }

        if (SOURCE_SCHEMA !== 'public' && !process.env.SUPABASE_SCHEMA) {
            throw new Error(
                'DB_SCHEMA define un esquema local distinto de public pero falta SUPABASE_SCHEMA. Define el esquema destino del espejo (por ejemplo puerto_millo) para no escribir en public.'
            );
        }

        if (SOURCE_SCHEMA === TARGET_SCHEMA && isSameDatabase()) {
            throw new Error(
                'El origen y el destino apuntan a la misma base y esquema. El sync borraria datos reales; revisa DATABASE_URL/DB_HOST y SUPABASE_DATABASE_URL.'
            );
        }

        console.log(`Origen: esquema ${SOURCE_SCHEMA}. Destino: Supabase/esquema ${TARGET_SCHEMA}.`);

        source = await createConnectedClient(buildLocalConfig, 'PostgreSQL local');
        console.log('Conectado a PostgreSQL local.');
        destination = await createSupabaseClient();
        console.log('Conectado a Supabase.');

        const { rows: destinationTables } = await destination.query(
            `SELECT table_name
             FROM information_schema.tables
             WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
            [TARGET_SCHEMA]
        );
        const existing = new Set(destinationTables.map((row) => row.table_name));
        const missing = REQUIRED_TARGET_TABLES.filter((table) => !existing.has(table));
        if (missing.length) {
            throw new Error(
                `Faltan tablas en Supabase/${TARGET_SCHEMA}: ${missing.join(', ')}. Crea el esquema destino antes de sincronizar.`
            );
        }

        const counts = {};
        const payload = {};

        for (const table of TABLES) {
            const columns = await getColumns(source, table, SOURCE_SCHEMA);
            const { rows } = await source.query({
                text: `SELECT * FROM "${SOURCE_SCHEMA}"."${table}"`,
                rowMode: 'array',
            });
            payload[table] = { columns, rows };
            counts[table] = rows.length;
            console.log(`Origen ${table}: ${rows.length} filas.`);
        }

        await destination.query('BEGIN');
        try {
            await destination.query('SET LOCAL statement_timeout = 0');
            await destination.query("SET LOCAL lock_timeout = '20s'");
            await destination.query("SELECT pg_advisory_xact_lock(hashtext('drogueria_app_sync')::bigint)");

            await destination.query(
                `TRUNCATE TABLE
                    "${TARGET_SCHEMA}".detalle_venta,
                    "${TARGET_SCHEMA}".entradas_stock,
                    "${TARGET_SCHEMA}".gastos,
                    "${TARGET_SCHEMA}".ingresos_caja,
                    "${TARGET_SCHEMA}".productos,
                    "${TARGET_SCHEMA}".saldos_medios_pago,
                    "${TARGET_SCHEMA}".ventas,
                    "${TARGET_SCHEMA}".usuarios
                 RESTART IDENTITY CASCADE`
            );

            for (const table of TABLES) {
                const { columns, rows } = payload[table];
                for (let index = 0; index < rows.length; index += BATCH_SIZE) {
                    const batch = rows.slice(index, index + BATCH_SIZE);
                    const { sql, params } = buildInsert(table, columns, batch, TARGET_SCHEMA);
                    await destination.query(sql, params);
                }
                console.log(`Copiado ${table}: ${rows.length} filas.`);
            }

            for (const table of TABLES) {
                await destination.query(
                    `SELECT setval(
                        pg_get_serial_sequence('${TARGET_SCHEMA}.${table}', 'id'),
                        COALESCE((SELECT MAX(id) FROM "${TARGET_SCHEMA}"."${table}"), 1),
                        (SELECT COUNT(*) > 0 FROM "${TARGET_SCHEMA}"."${table}")
                    )`
                );
            }

            for (const table of TABLES) {
                const destinationCount = await countRows(destination, table, TARGET_SCHEMA);
                if (destinationCount !== counts[table]) {
                    throw new Error(
                        `Conteo distinto en ${table}: local ${counts[table]}, Supabase/${TARGET_SCHEMA} ${destinationCount}`
                    );
                }
            }

            await destination.query(
                `INSERT INTO "${TARGET_SCHEMA}".sync_control (origen, estado, detalle, filas)
                 VALUES ($1, 'OK', $2, $3::jsonb)`,
                [
                    `${process.env.DB_NAME || 'drogueria_app'}@${os.hostname()} -> ${TARGET_SCHEMA}`,
                    `Sincronizacion completa en ${TARGET_SCHEMA}`,
                    JSON.stringify(counts),
                ]
            );

            await destination.query('COMMIT');
            console.log('Sincronizacion completada y confirmada.');
            console.log('Filas copiadas:', counts);
        } catch (error) {
            await destination.query('ROLLBACK').catch(() => {});
            try {
                await destination.query(
                    `INSERT INTO "${TARGET_SCHEMA}".sync_control (origen, estado, detalle)
                     VALUES ($1, 'ERROR', $2)`,
                    [
                        `${process.env.DB_NAME || 'drogueria_app'}@${os.hostname()} -> ${TARGET_SCHEMA}`,
                        `[${TARGET_SCHEMA}] ${String(error.message)}`.slice(0, 2000),
                    ]
                );
            } catch (_) {
                // Si ni siquiera se puede registrar el error, se reporta por consola.
            }
            throw error;
        }
    } finally {
        if (source) await source.end().catch(() => {});
        if (destination) await destination.end().catch(() => {});
    }
}

if (require.main === module) {
    main().catch((error) => {
        console.error('ERROR DE SINCRONIZACION:', error.message);
        process.exitCode = 1;
    });
}

module.exports = {
    TABLES,
    buildLocalConfig,
    buildInsert,
    createConnectedClient,
    createSupabaseClient,
    normalizeSchema,
    SOURCE_SCHEMA,
    TARGET_SCHEMA,
    TABLES,
};
