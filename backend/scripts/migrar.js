const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({
    path: process.env.APP_ENV_FILE || path.join(__dirname, '..', '.env')
});
const mysql = require('mysql2/promise');

async function main() {
    let conexion;
    try {
        if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_NAME) {
            throw Object.assign(new Error('Falta configuración local.'), { code: 'CONFIGURACION_REQUERIDA' });
        }
        conexion = await mysql.createConnection({
            host: process.env.DB_HOST,
            port: Number(process.env.DB_PORT || 3306),
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD,
            database: process.env.DB_NAME,
            multipleStatements: true
        });
        // SQL fijo del repositorio. Solo crea las tablas adicionales si faltan.
        const archivo = path.join(__dirname, '..', '..', 'database', 'migrations', '001_bloqueo_agenda.sql');
        await conexion.query(fs.readFileSync(archivo, 'utf8'));
        console.log('Migración de bloqueos de agenda aplicada correctamente.');
    } catch (error) {
        console.error('No se pudo aplicar la migración. Código:', error.code || 'ERROR_DE_MIGRACION');
        process.exitCode = 1;
    } finally {
        if (conexion) await conexion.end();
    }
}

if (require.main === module) main();
module.exports = { main };
