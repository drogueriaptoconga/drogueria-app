const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function findPgDumpInPath() {
    try {
        const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
        const output = execFileSync(cmd, ['pg_dump'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 4000,
        });
        const line = output.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
        if (line && fs.existsSync(line)) return line;
    } catch (error) {
        // pg_dump no esta en PATH
    }
    return null;
}

function findPgDumpCandidates() {
    if (process.platform !== 'win32') return [];

    const roots = [];
    const addRoot = (root) => {
        if (!root) return;
        const trimmed = String(root).trim().replace(/\\+$/, '');
        if (!trimmed) return;
        const isPgRoot = /PostgreSQL$/i.test(trimmed);
        roots.push(isPgRoot ? trimmed : path.join(trimmed, 'PostgreSQL'));
    };

    addRoot(process.env.ProgramFiles);
    addRoot(process.env.ProgramW6432);
    addRoot(process.env['ProgramFiles(x86)']);
    if (process.env.LOCALAPPDATA) addRoot(path.join(process.env.LOCALAPPDATA, 'Programs'));
    for (const drive of ['C:', 'D:', 'E:']) addRoot(`${drive}\\PostgreSQL`);

    const candidates = [];
    const seenRoots = new Set();
    for (const pgRoot of roots) {
        if (seenRoots.has(pgRoot)) continue;
        seenRoots.add(pgRoot);

        let versions = [];
        try {
            versions = fs.readdirSync(pgRoot);
        } catch (error) {
            continue;
        }
        for (const version of versions) {
            const candidate = path.join(pgRoot, version, 'bin', 'pg_dump.exe');
            if (fs.existsSync(candidate)) {
                candidates.push({ path: candidate, version });
            }
        }
    }

    // Instalaciones registradas en Windows (cubre rutas personalizadas).
    try {
        const output = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\PostgreSQL\\Installations', '/s'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 4000,
        });
        const matches = output.matchAll(/Base Directory\s+REG_\w+\s+([^\r\n]+)/gi);
        for (const match of matches) {
            const base = String(match[1] || '').trim().replace(/\\+$/, '');
            if (!base) continue;
            const candidate = path.join(base, 'bin', 'pg_dump.exe');
            if (fs.existsSync(candidate)) {
                candidates.push({ path: candidate, version: path.basename(base) });
            }
        }
    } catch (error) {
        // Sin entradas de registro
    }

    const unique = new Map();
    for (const candidate of candidates) {
        if (!unique.has(candidate.path)) unique.set(candidate.path, candidate);
    }
    return [...unique.values()].sort((a, b) =>
        b.version.localeCompare(a.version, undefined, { numeric: true })
    );
}

function resolvePgDump() {
    if (process.env.PG_DUMP_PATH) {
        const configured = process.env.PG_DUMP_PATH.trim().replace(/^"|"$/g, '');
        return { path: configured, source: 'PG_DUMP_PATH', exists: fs.existsSync(configured) };
    }

    const inPath = findPgDumpInPath();
    if (inPath) {
        return { path: inPath, source: 'PATH', exists: true };
    }

    const candidates = findPgDumpCandidates();
    if (candidates.length) {
        return { path: candidates[0].path, source: 'Program Files / registro', exists: true };
    }

    return { path: 'pg_dump', source: 'no encontrado', exists: false };
}

function getPgDumpVersion(pgDumpPath) {
    if (!pgDumpPath) return null;
    try {
        const output = execFileSync(pgDumpPath, ['--version'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 5000,
        });
        return output.trim();
    } catch (error) {
        return null;
    }
}

function getDatabaseConfig() {
    if (process.env.DATABASE_URL) {
        const connection = new URL(process.env.DATABASE_URL);
        return {
            host: connection.hostname,
            port: connection.port || '5432',
            user: decodeURIComponent(connection.username),
            password: decodeURIComponent(connection.password),
            database: decodeURIComponent(connection.pathname.replace(/^\//, '')),
            sslMode: connection.searchParams.get('sslmode') || (process.env.DB_SSL === 'true' ? 'require' : undefined),
        };
    }

    return {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || '5432',
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'drogueria_app',
        sslMode: process.env.DB_SSL === 'true' ? 'require' : undefined,
    };
}

module.exports = {
    findPgDumpInPath,
    findPgDumpCandidates,
    resolvePgDump,
    getPgDumpVersion,
    getDatabaseConfig,
};
