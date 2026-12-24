const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
    buildMigrationBatContent,
    ensureDesktopMigrationBat,
    getDesktopCandidates,
    parsePorcelainStatus,
} = require('../scripts/auto-deploy');

function createTempDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'auto-deploy-test-'));
}

test('getDesktopCandidates incluye OneDrive Desktop y Desktop', () => {
    const dirs = getDesktopCandidates('C:\\Users\\drogu');
    assert.deepEqual(dirs, [
        path.join('C:\\Users\\drogu', 'OneDrive', 'Desktop'),
        path.join('C:\\Users\\drogu', 'Desktop'),
    ]);
});

test('buildMigrationBatContent apunta a la app y ejecuta migrate.js local', () => {
    const content = buildMigrationBatContent('C:\\Users\\drogu\\drogueria-app');
    assert.match(content, /set "APP=C:\\Users\\drogu\\drogueria-app"/);
    assert.match(content, /node scripts\\migrate\.js local/);
    assert.match(content, /Migraciones aplicadas correctamente/);
    assert.match(content, /pause/);
});

test('ensureDesktopMigrationBat crea APLICAR-MIGRACIONES.bat junto al bat de actualizar', () => {
    const home = createTempDir();
    const desktop = path.join(home, 'OneDrive', 'Desktop');
    fs.mkdirSync(desktop, { recursive: true });
    fs.writeFileSync(path.join(desktop, 'Actualizar Drogueria App.bat'), '@echo off\r\n', 'utf8');

    const updated = ensureDesktopMigrationBat({
        desktopDirs: [desktop],
        appRoot: 'C:\\Users\\drogu\\drogueria-app',
    });

    const target = path.join(desktop, 'APLICAR-MIGRACIONES.bat');
    assert.deepEqual(updated, [target]);
    assert.match(fs.readFileSync(target, 'utf8'), /node scripts\\migrate\.js local/);
});

test('ensureDesktopMigrationBat tambien reconoce accesos directos de actualizar', () => {
    const home = createTempDir();
    const desktop = path.join(home, 'Desktop');
    fs.mkdirSync(desktop, { recursive: true });
    fs.writeFileSync(path.join(desktop, 'Actualizar Drogueria Millo.lnk'), 'lnk', 'utf8');

    const updated = ensureDesktopMigrationBat({
        desktopDirs: [desktop],
        appRoot: 'C:\\Users\\drogu\\drogueria-app',
    });

    assert.equal(updated.length, 1);
    assert.ok(fs.existsSync(path.join(desktop, 'APLICAR-MIGRACIONES.bat')));
});

test('ensureDesktopMigrationBat no hace nada si no hay bat de actualizar en el escritorio', () => {
    const home = createTempDir();
    const desktop = path.join(home, 'Desktop');
    fs.mkdirSync(desktop, { recursive: true });

    const updated = ensureDesktopMigrationBat({
        desktopDirs: [desktop],
        appRoot: 'C:\\Users\\drogu\\drogueria-app',
    });

    assert.deepEqual(updated, []);
    assert.equal(fs.existsSync(path.join(desktop, 'APLICAR-MIGRACIONES.bat')), false);
});

test('parsePorcelainStatus separa lockfiles generados por npm de otros cambios', () => {
    assert.deepEqual(parsePorcelainStatus(''), { lockFiles: [], otherFiles: [] });
    assert.deepEqual(parsePorcelainStatus(' M package-lock.json'), {
        lockFiles: ['package-lock.json'],
        otherFiles: [],
    });
    assert.deepEqual(parsePorcelainStatus(' M package-lock.json\n M routes/gastos.js'), {
        lockFiles: ['package-lock.json'],
        otherFiles: ['routes/gastos.js'],
    });
    assert.deepEqual(parsePorcelainStatus('M  fronted/package-lock.json'), {
        lockFiles: ['fronted/package-lock.json'],
        otherFiles: [],
    });
    // runSync aplica .trim(), por lo que el espacio inicial del status puede faltar.
    assert.deepEqual(parsePorcelainStatus('M package-lock.json'), {
        lockFiles: ['package-lock.json'],
        otherFiles: [],
    });
});

test('ensureDesktopMigrationBat no reescribe el archivo si ya esta igual', () => {
    const home = createTempDir();
    const desktop = path.join(home, 'Desktop');
    fs.mkdirSync(desktop, { recursive: true });
    fs.writeFileSync(path.join(desktop, 'Actualizar Drogueria App.bat'), '@echo off\r\n', 'utf8');

    const options = { desktopDirs: [desktop], appRoot: 'C:\\Users\\drogu\\drogueria-app' };
    const first = ensureDesktopMigrationBat(options);
    const second = ensureDesktopMigrationBat(options);

    assert.equal(first.length, 1);
    assert.deepEqual(second, []);
});
