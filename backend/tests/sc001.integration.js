const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Prueba de integración real. Nunca conecta la aplicación a la base habitual.
// Requiere CREATE DATABASE, DROP DATABASE y TRIGGER en una instalación local.
const LOCK = 'consultorio_reservas';
const BACKEND = path.resolve(__dirname, '..');
const REPORT_PATH = path.resolve(process.env.TEST_REPORT_PATH || path.join(BACKEND, 'test-results', 'sc001.json'));

function fechaArgentina() {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const get = type => parts.find(part => part.type === type).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
}

function lunesFuturo() {
    const date = new Date(fechaArgentina() + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + 7);
    while (date.getUTCDay() !== 1) date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
}

function sumarDias(fecha, cantidad) {
    const date = new Date(fecha + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + cantidad);
    return date.toISOString().slice(0, 10);
}

function detalleSeguro(error) {
    if (error && error.code === 'ERR_ASSERTION') return error.message;
    const code = String(error && error.code || 'ERROR_DE_PRUEBA').replace(/[^A-Z0-9_]/g, '');
    return `La comprobación no se completó. Código: ${code || 'ERROR_DE_PRUEBA'}.`;
}

async function main() {
    const report = {
        solicitud: 'SC-001', inicio: new Date().toISOString(), entorno_aislado: true,
        descripcion: 'HTTP, autenticación y MySQL reales; sin mocks ni credenciales en el reporte.',
        fecha_turnos: lunesFuturo(), casos: [], limpieza: {}, correcto: false
    };
    let admin;
    let observation;
    let pool;
    let server;
    let databaseCreated = false;
    let originalDatabase;
    const database = 'sc001_test_' + crypto.randomBytes(10).toString('hex');
    const extraConnections = new Set();
    let mysql;
    let configuration;
    let baseUrl;

    function checkDatabaseName() {
        assert(/^sc001_test_[a-f0-9]{20}$/.test(database), 'El nombre temporal no cumple la guarda de seguridad.');
        assert.notEqual(database, originalDatabase, 'La base temporal debe ser distinta de la configuración habitual.');
    }

    async function requireTemporaryConnection(connection) {
        checkDatabaseName();
        const [[row]] = await connection.query('SELECT DATABASE() AS actual');
        assert.equal(row.actual, database, 'Se canceló una escritura fuera de la base temporal.');
    }

    async function http(method, endpoint, token, body, operator) {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = 'Bearer ' + token;
        if (operator) headers['X-Prueba-Operador'] = operator;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        const start = performance.now();
        try {
            const response = await fetch(baseUrl + endpoint, {
                method, headers, signal: controller.signal,
                ...(body === undefined ? {} : { body: JSON.stringify(body) })
            });
            const text = await response.text();
            let json;
            try { json = JSON.parse(text); }
            catch { assert.fail('La API no devolvió una respuesta JSON.'); }
            return { status: response.status, body: json, duracion_ms: Math.round(performance.now() - start) };
        } finally { clearTimeout(timeout); }
    }

    async function snapshot() {
        const [turnos] = await observation.execute(`
            SELECT id_turno, estado_turno,
                   DATE_FORMAT(fecha_turno, '%Y-%m-%d') AS fecha_turno,
                   TIME_FORMAT(hora_turno, '%H:%i:%s') AS hora_turno,
                   DATE_FORMAT(fecha_confirmacion, '%Y-%m-%d %H:%i:%s') AS fecha_confirmacion,
                   medico_confirmacion
            FROM turno ORDER BY id_turno`);
        const [relaciones] = await observation.execute(
            'SELECT matricula_medico, id_turno, id_disponibilidad FROM registra ORDER BY id_turno, matricula_medico'
        );
        return {
            turnos, relaciones, total_turnos: turnos.length,
            total_confirmados: turnos.filter(row => row.estado_turno === 'Confirmado').length
        };
    }

    // Las reservas incompatibles representan datos anteriores a esta mejora.
    // Se preparan directamente en la base temporal porque el alta ya los rechaza.
    async function reset(reservas) {
        await requireTemporaryConnection(observation);
        await observation.beginTransaction();
        try {
            await observation.execute('DELETE FROM registra');
            await observation.execute('DELETE FROM turno');
            for (const [index, reserva] of reservas.entries()) {
                const id = reserva.id || index + 1;
                const state = reserva.estado || 'Reservado';
                const medico = reserva.medico || 101;
                await observation.execute(`
                    INSERT INTO turno (id_turno, fecha_turno, hora_turno, medio_solicitado,
                        estado_turno, fecha_confirmacion, medico_confirmacion,
                        dni_paciente, id_practica, id_equipo, id_disponibilidad)
                    VALUES (?, ?, ?, 'Web', ?, ?, ?, ?, 1, ?, 1)`,
                    [id, reserva.fecha || report.fecha_turnos, reserva.hora || '09:00:00', state,
                        state === 'Confirmado' ? report.fecha_turnos + ' 08:00:00' : null,
                        state === 'Confirmado' ? medico : null,
                        index % 2 === 0 ? 90000001 : 90000002, medico === 101 ? 1 : 2]);
                await observation.execute(
                    'INSERT INTO registra (matricula_medico, id_turno, id_disponibilidad) VALUES (?, ?, 1)', [medico, id]
                );
            }
            await observation.commit();
        } catch (error) {
            await observation.rollback();
            throw error;
        }
    }

    async function lockDisponible() {
        const [[row]] = await observation.execute('SELECT GET_LOCK(?, 0) AS obtenido', [LOCK]);
        const disponible = Number(row.obtenido) === 1;
        if (disponible) await observation.execute('SELECT RELEASE_LOCK(?) AS liberado', [LOCK]);
        return disponible;
    }

    async function simultaneous(jobs) {
        const gate = await mysql.createConnection({ ...configuration, database, dateStrings: true });
        extraConnections.add(gate);
        const arrivals = [];
        let held = false;
        let timer;
        let listener;
        let pending = [];
        try {
            const [[lock]] = await gate.execute('SELECT GET_LOCK(?, 10) AS obtenido', [LOCK]);
            assert.equal(Number(lock.obtenido), 1, 'No se pudo adquirir la barrera de la prueba concurrente.');
            held = true;
            const bothArrived = new Promise((resolve, reject) => {
                timer = setTimeout(() => reject(new Error('No llegaron las dos solicitudes concurrentes.')), 5000);
                listener = req => {
                    if (req.method !== 'PATCH' || !/^\/api\/turnos\/\d+\/confirmar$/.test(req.url)) return;
                    const label = req.headers['x-prueba-operador'];
                    if (!['A', 'B'].includes(label)) return;
                    arrivals.push({ operador: label, recibido: new Date().toISOString() });
                    if (arrivals.length === 2) resolve();
                };
                server.on('request', listener);
            });
            pending = jobs.map((job, i) => http('PATCH', `/api/turnos/${job.id}/confirmar`, job.token,
                { matricula_medico: job.medico }, i === 0 ? 'A' : 'B'));
            // Registrar los rechazos desde el inicio evita promesas sin manejar
            // si la conexión HTTP falla antes de que lleguen ambas peticiones.
            const collected = Promise.allSettled(pending);
            await bothArrived;
            // Ambas peticiones ya entraron al servidor mientras la barrera
            // impedía completar la sección crítica real de MySQL.
            await gate.execute('SELECT RELEASE_LOCK(?) AS liberado', [LOCK]);
            held = false;
            const settled = await collected;
            const failed = settled.find(result => result.status === 'rejected');
            if (failed) throw failed.reason;
            const responses = settled.map(result => result.value);
            return { responses, arrivals, ambas_recibidas_antes_de_liberar: arrivals.length === 2 };
        } finally {
            clearTimeout(timer);
            if (listener) server.off('request', listener);
            if (held) {
                try { await gate.execute('SELECT RELEASE_LOCK(?) AS liberado', [LOCK]); } catch { /* cerrar libera el bloqueo */ }
            }
            await Promise.allSettled(pending);
            await gate.end();
            extraConnections.delete(gate);
        }
    }

    async function runCase(nombre, prueba) {
        const start = performance.now();
        try {
            const details = await prueba();
            report.casos.push({ nombre, correcto: true, duracion_ms: Math.round(performance.now() - start), ...details });
            console.log('OK - ' + nombre);
        } catch (error) {
            report.casos.push({ nombre, correcto: false, duracion_ms: Math.round(performance.now() - start), detalle: detalleSeguro(error) });
            console.error('FALLO - ' + nombre + ': ' + detalleSeguro(error));
        }
    }

    try {
        if (process.env.TEST_ALLOW_DATABASE_CREATE !== '1') {
            const error = new Error('Para ejecutar esta prueba local, habilitá TEST_ALLOW_DATABASE_CREATE=1. Se creará y eliminará exclusivamente una base temporal.');
            error.code = 'OPT_IN_REQUERIDO';
            throw error;
        }
        const dotenv = require('dotenv');
        mysql = require('mysql2/promise');
        const bcrypt = require('bcryptjs');
        const envPath = path.resolve(process.env.TEST_ENV_FILE || path.join(BACKEND, '.env'));
        const fileValues = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
        const read = key => process.env[key] === undefined ? fileValues[key] : process.env[key];
        originalDatabase = read('DB_NAME');
        configuration = {
            host: read('DB_HOST'), port: Number(read('DB_PORT') || 3306),
            user: read('DB_USER'), password: read('DB_PASSWORD'), connectTimeout: 5000
        };
        if (!configuration.host || !configuration.user || !originalDatabase || configuration.user === 'COMPLETAR_USUARIO_LOCAL') {
            const error = new Error('Completá la configuración local de MySQL antes de ejecutar la prueba.');
            error.code = 'CONFIGURACION_REQUERIDA';
            throw error;
        }
        checkDatabaseName();
        admin = await mysql.createConnection(configuration);
        await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
        databaseCreated = true;
        observation = await mysql.createConnection({ ...configuration, database, dateStrings: true, multipleStatements: true });
        await requireTemporaryConnection(observation);
        await observation.query(fs.readFileSync(path.join(BACKEND, '..', 'database', 'schema.sql'), 'utf8'));
        await observation.query(fs.readFileSync(path.join(BACKEND, '..', 'database', 'migrations', '001_bloqueo_agenda.sql'), 'utf8'));

        await observation.execute('INSERT INTO servicio (id_servicio, nombre_servicio) VALUES (?, ?)', [1, 'Servicio de prueba']);
        await observation.execute('INSERT INTO practica (id_practica, nombre_practica, id_servicio, duracion) VALUES (?, ?, ?, ?)', [1, 'Practica de prueba', 1, 30]);
        for (const [i, medico] of [101, 102].entries()) {
            await observation.execute('INSERT INTO medico (matricula_medico, apellido_medico, nombre_medico, id_servicio) VALUES (?, ?, ?, ?)', [medico, 'Prueba', 'Profesional ' + (i + 1), 1]);
            await observation.execute('INSERT INTO equipo (id_equipo, nombre_equipo, id_servicio) VALUES (?, ?, ?)', [i + 1, 'Equipo de prueba ' + (i + 1), 1]);
            await observation.execute('INSERT INTO practica_medico (matricula_medico, id_practica) VALUES (?, ?)', [medico, 1]);
            await observation.execute('INSERT INTO practica_equipo (id_practica, id_equipo) VALUES (?, ?)', [1, i + 1]);
        }
        await observation.execute('INSERT INTO disponibilidad (id_disponibilidad, dia, hora_desde, hora_hasta) VALUES (?, ?, ?, ?)', [1, 'Lunes', '08:00:00', '20:00:00']);
        for (const medico of [101, 102]) await observation.execute('INSERT INTO medico_disponibilidad (matricula_medico, id_disponibilidad) VALUES (?, ?)', [medico, 1]);

        const credentials = [];
        for (const [index, role] of ['recepcionista', 'recepcionista', 'paciente'].entries()) {
            const password = crypto.randomBytes(20).toString('hex');
            const email = crypto.randomBytes(8).toString('hex') + '@example.invalid';
            const hash = await bcrypt.hash(password, 12);
            await observation.execute('INSERT INTO usuario (id_usuario, nombre, email, password, rol, activo) VALUES (?, ?, ?, ?, ?, 1)', [index + 1, 'Cuenta ficticia ' + (index + 1), email, hash, role]);
            credentials.push({ email, password });
        }
        for (const [index, dni] of [90000001, 90000002].entries()) {
            await observation.execute('INSERT INTO paciente (dni_paciente, nombre_paciente, apellido_paciente, fec_nac_paciente, id_usuario) VALUES (?, ?, ?, ?, ?)', [dni, 'Paciente', 'Prueba ' + (index + 1), '2000-01-01', index === 0 ? 3 : null]);
        }

        process.env.DB_HOST = configuration.host;
        process.env.DB_PORT = String(configuration.port);
        process.env.DB_USER = configuration.user;
        process.env.DB_PASSWORD = configuration.password || '';
        process.env.DB_NAME = database;
        process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
        process.env.JWT_EXPIRES_IN = '1h';
        const app = require('../app');
        pool = require('../config/database');
        await requireTemporaryConnection(pool);
        server = await new Promise((resolve, reject) => {
            const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
            instance.once('error', reject);
        });
        baseUrl = 'http://127.0.0.1:' + server.address().port;
        const tokens = [];
        for (const credential of credentials) {
            const login = await http('POST', '/api/auth/login', null, credential);
            assert.equal(login.status, 200, 'No se pudo autenticar una cuenta ficticia.');
            assert.equal(typeof login.body.token, 'string', 'La autenticación no devolvió un token.');
            tokens.push(login.body.token);
        }
        const confirm = (id, medico = 101, token = tokens[0]) => http('PATCH', `/api/turnos/${id}/confirmar`, token, { matricula_medico: medico });

        await runCase('Confirmación disponible', async () => {
            await reset([{}]);
            const before = await snapshot();
            const response = await confirm(1);
            const after = await snapshot();
            assert.equal(response.status, 200);
            assert.equal(after.turnos[0].estado_turno, 'Confirmado');
            assert.equal(after.turnos[0].medico_confirmacion, 101);
            assert(after.turnos[0].fecha_confirmacion);
            assert.equal(after.total_turnos, before.total_turnos);
            assert.deepEqual(after.relaciones, before.relaciones);
            return { http: [response.status], antes: before, despues: after };
        });
        await runCase('Confirmación repetida', async () => {
            await reset([{ estado: 'Confirmado' }]);
            const before = await snapshot();
            const response = await confirm(1);
            assert.equal(response.status, 409);
            assert.match(response.body.error, /Reservado|confirmado/i);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        await runCase('Turno inexistente', async () => {
            await reset([]);
            const response = await confirm(999);
            assert.equal(response.status, 404);
            assert.equal((await snapshot()).total_turnos, 0);
            return { http: [response.status] };
        });
        await runCase('Identificadores inválidos', async () => {
            await reset([{}]);
            const before = await snapshot();
            const responses = [await confirm('abc'), await confirm(1, 0), await confirm(1, true), await confirm(1, Number.MAX_SAFE_INTEGER + 1)];
            for (const response of responses) assert.equal(response.status, 400);
            assert.deepEqual(await snapshot(), before);
            return { http: responses.map(response => response.status), sin_modificaciones: true };
        });
        await runCase('Médico no asignado', async () => {
            await reset([{}]);
            const before = await snapshot();
            const response = await confirm(1, 102);
            assert.equal(response.status, 400);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        await runCase('Estado cancelado', async () => {
            await reset([{ estado: 'Cancelado' }]);
            const before = await snapshot();
            const response = await confirm(1);
            assert.equal(response.status, 409);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        for (const [name, hour] of [['Mismo horario ya confirmado', '09:00:00'], ['Superposición parcial ya confirmada', '09:15:00']]) {
            await runCase(name, async () => {
                await reset([{ estado: 'Confirmado' }, { hora: hour }]);
                const before = await snapshot();
                const response = await confirm(2);
                assert.equal(response.status, 409);
                assert.match(response.body.error, /médico.*confirmado/i);
                assert.deepEqual(await snapshot(), before);
                return { http: [response.status], sin_modificaciones: true, total_confirmados: 1 };
            });
        }
        await runCase('Turnos consecutivos permitidos', async () => {
            await reset([{ estado: 'Confirmado' }, { hora: '09:30:00' }]);
            const response = await confirm(2);
            assert.equal(response.status, 200);
            assert.equal((await snapshot()).total_confirmados, 2);
            return { http: [response.status], total_confirmados: 2, intervalos_consecutivos: true };
        });
        await runCase('Otro médico en el mismo horario', async () => {
            await reset([{ estado: 'Confirmado' }, { medico: 102 }]);
            const response = await confirm(2, 102);
            assert.equal(response.status, 200);
            assert.equal((await snapshot()).total_confirmados, 2);
            return { http: [response.status], total_confirmados: 2, medicos_distintos: true };
        });
        await runCase('Otra fecha del mismo médico', async () => {
            await reset([{ estado: 'Confirmado' }, { fecha: sumarDias(report.fecha_turnos, 7) }]);
            const response = await confirm(2);
            assert.equal(response.status, 200);
            assert.equal((await snapshot()).total_confirmados, 2);
            return { http: [response.status], total_confirmados: 2, fechas_distintas: true };
        });
        await runCase('Dos operadores confirman reservas incompatibles simultáneamente', async () => {
            await reset([{}, {}]);
            const concurrent = await simultaneous([{ id: 1, medico: 101, token: tokens[0] }, { id: 2, medico: 101, token: tokens[1] }]);
            const states = concurrent.responses.map(response => response.status);
            assert.deepEqual([...states].sort(), [200, 409]);
            const after = await snapshot();
            assert.equal(after.total_confirmados, 1);
            assert.equal(after.total_turnos, 2);
            assert.equal(after.turnos.filter(row => row.estado_turno === 'Reservado').length, 1);
            assert(await lockDisponible(), 'El bloqueo no quedó disponible al terminar.');
            return {
                http: states, latencias_ms: concurrent.responses.map(response => response.duracion_ms), solicitudes: concurrent.arrivals,
                respuestas: concurrent.responses.map(response => ({ http: response.status, mensaje: response.body.error || response.body.mensaje })),
                ambas_recibidas_antes_de_liberar: concurrent.ambas_recibidas_antes_de_liberar, despues: after, bloqueo_liberado: true
            };
        });
        await runCase('Dos operadores confirman el mismo turno simultáneamente', async () => {
            await reset([{}]);
            const concurrent = await simultaneous([{ id: 1, medico: 101, token: tokens[0] }, { id: 1, medico: 101, token: tokens[1] }]);
            const states = concurrent.responses.map(response => response.status);
            assert.deepEqual([...states].sort(), [200, 409]);
            const after = await snapshot();
            assert.equal(after.total_confirmados, 1);
            assert.equal(after.total_turnos, 1);
            assert(await lockDisponible(), 'El bloqueo no quedó disponible al terminar.');
            return {
                http: states, latencias_ms: concurrent.responses.map(response => response.duracion_ms), solicitudes: concurrent.arrivals,
                respuestas: concurrent.responses.map(response => ({ http: response.status, mensaje: response.body.error || response.body.mensaje })),
                ambas_recibidas_antes_de_liberar: concurrent.ambas_recibidas_antes_de_liberar, despues: after, bloqueo_liberado: true
            };
        });
        await runCase('Acceso sin autenticación', async () => {
            await reset([{}]);
            const before = await snapshot();
            const response = await confirm(1, 101, null);
            assert.equal(response.status, 401);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        await runCase('Rol paciente sin permiso', async () => {
            await reset([{}]);
            const before = await snapshot();
            const response = await confirm(1, 101, tokens[2]);
            assert.equal(response.status, 403);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        await runCase('Error real de SQL revierte y libera el bloqueo', async () => {
            await reset([{}]);
            await requireTemporaryConnection(observation);
            const before = await snapshot();
            await observation.query(`CREATE TRIGGER sc001_fallo_confirmacion
                BEFORE UPDATE ON turno FOR EACH ROW
                BEGIN
                    IF NEW.estado_turno = 'Confirmado' THEN
                        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fallo controlado de la prueba SC001';
                    END IF;
                END`);
            let response;
            try {
                response = await confirm(1);
                assert.equal(response.status, 500);
                assert.deepEqual(await snapshot(), before);
                assert(await lockDisponible(), 'El error dejó el bloqueo ocupado.');
            } finally {
                await requireTemporaryConnection(observation);
                await observation.query('DROP TRIGGER IF EXISTS sc001_fallo_confirmacion');
            }
            const retry = await confirm(1);
            assert.equal(retry.status, 200);
            assert.equal((await snapshot()).total_confirmados, 1);
            return {
                http: [response.status, retry.status], error_sql_real: 'SIGNAL SQLSTATE 45000',
                sin_cambios_ante_error: true, bloqueo_liberado: true, reintento_valido: true
            };
        });
        report.correcto = report.casos.length > 0 && report.casos.every(test => test.correcto);
        report.consultas_verificacion = [
            "SELECT id_turno, estado_turno, fecha_confirmacion, medico_confirmacion FROM turno ORDER BY id_turno;",
            'SELECT matricula_medico, id_turno, id_disponibilidad FROM registra ORDER BY id_turno, matricula_medico;',
            "SELECT COUNT(*) FROM turno WHERE estado_turno = 'Confirmado';",
            'SELECT GET_LOCK(?, 0) AS obtenido; SELECT RELEASE_LOCK(?) AS liberado;'
        ];
    } catch (error) {
        report.error_ejecucion = detalleSeguro(error);
        if (['OPT_IN_REQUERIDO', 'CONFIGURACION_REQUERIDA'].includes(error.code)) {
            report.error_ejecucion = error.message;
        }
        console.error(report.error_ejecucion);
    } finally {
        const cleanupErrors = [];
        const clean = async (name, operation) => {
            try {
                await operation();
                report.limpieza[name] = true;
            } catch (error) {
                report.limpieza[name] = false;
                cleanupErrors.push(detalleSeguro(error));
            }
        };
        await clean('servidor_cerrado', async () => {
            if (server) {
                await new Promise((resolve, reject) => {
                    server.close(error => error ? reject(error) : resolve());
                    if (server.closeIdleConnections) server.closeIdleConnections();
                });
            }
        });
        await clean('pool_cerrado', async () => {
            if (pool) await pool.end();
        });
        await clean('conexiones_auxiliares_cerradas', async () => {
            for (const connection of extraConnections) await connection.end();
        });
        await clean('observacion_cerrada', async () => {
            if (observation) await observation.end();
        });
        await clean('base_temporal_retirada', async () => {
            if (databaseCreated) {
                checkDatabaseName();
                await admin.query('DROP DATABASE ??', [database]);
            }
            report.limpieza.base_temporal_eliminada = databaseCreated;
        });
        await clean('administracion_cerrada', async () => {
            if (admin) await admin.end();
        });
        report.limpieza.correcta = cleanupErrors.length === 0;
        if (cleanupErrors.length) {
            report.limpieza.errores = cleanupErrors;
            report.correcto = false;
            console.error('No se pudo completar la limpieza de la prueba temporal.');
        }
        report.fin = new Date().toISOString();
        report.resumen = {
            total: report.casos.length, satisfactorios: report.casos.filter(test => test.correcto).length,
            fallidos: report.casos.filter(test => !test.correcto).length
        };
        fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
        fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
        if (report.casos.length) {
            console.log(`SC-001: ${report.resumen.satisfactorios}/${report.resumen.total} comprobaciones satisfactorias.`);
        } else {
            console.log('SC-001: no se ejecutaron casos de aceptación; revisá el error de conexión o configuración.');
        }
        console.log('Reporte JSON escrito sin credenciales, hashes, tokens ni datos de pacientes reales.');
        if (!report.correcto) process.exitCode = 1;
    }
    return report;
}

if (require.main === module) {
    main().catch(error => {
        console.error(detalleSeguro(error));
        process.exitCode = 1;
    });
}

module.exports = { main };
