// server.js
const express = require('express');
const cors = require('cors');
const path = require('path');

const db = require('./db'); // <-- RUTA CORREGIDA AQUÍ
const productosRouter = require('./routes/productos');
const ventasRouter = require('./routes/ventas');
const entradasRouter = require('./routes/entradas');
const gastosRouter = require('./routes/gastos');
const reportesRouter = require('./routes/reportes');
const historialRouter = require('./routes/historial');
const trasladosRouter = require('./routes/traslados');
const backupRouter = require('./routes/backup');
const supabaseSyncRouter = require('./routes/supabaseSync');
const authRouter = require('./routes/auth');
const usuariosRouter = require('./routes/usuarios');
const { authenticate } = require('./middleware/authentication');

const app = express();
const port = process.env.PORT || 3001;

async function syncDatabaseSequences() {
    try {
        const client = await db.pool.connect();
        try {
            const sync = async (table, seq) => {
                const result = await client.query(`SELECT COALESCE(MAX(id), 0) AS max_id FROM ${table}`);
                const maxId = parseInt(result.rows[0]?.max_id || '0', 10);
                if (maxId <= 0) {
                    await client.query('SELECT setval($1, 1, false)', [seq]);
                } else {
                    await client.query('SELECT setval($1, $2, true)', [seq, maxId]);
                }
            };
            await sync('ventas', 'public.ventas_id_seq');
            await sync('detalle_venta', 'public.detalle_venta_id_seq');
        } finally {
            client.release();
        }
    } catch (error) {
        console.warn('⚠️ No se pudieron sincronizar las secuencias al iniciar:', error.message);
    }
}

// Middlewares
const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
    : ['http://localhost:3000'];
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

app.get('/api/test', (req, res) => {
    res.send('Servidor del backend de la Droguería funcionando!');
});

app.use('/api/auth', authRouter);
app.use('/api', authenticate);
app.use('/api/usuarios', usuariosRouter);
app.use('/api/productos', productosRouter);
app.use('/api/ventas', ventasRouter);
app.use('/api/entradas', entradasRouter);
app.use('/api/gastos', gastosRouter);
app.use('/api/reportes', reportesRouter);
app.use('/api/historial', historialRouter);
app.use('/api/traslados', trasladosRouter);
app.use('/api/backup', backupRouter);
app.use('/api/supabase', supabaseSyncRouter);

app.use((req, res) => {
    res.status(404).send('Ruta no encontrada');
});

app.listen(port, async () => {
    await syncDatabaseSequences();
    console.log(`Servidor escuchando en http://localhost:${port}`);
});