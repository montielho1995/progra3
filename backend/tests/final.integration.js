const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Prueba de integración real. Nunca conecta la aplicación a la base habitual.
// Requiere CREATE DATABASE, DROP DATABASE y TRIGGER en una instalación local.
const LOCK = 'consultorio_reservas';
const BACKEND = path.resolve(__dirname, '..');
const REPORT_PATH = path.resolve(process.env.TEST_REPORT_PATH || path.join(BACKEND, 'test-results', 'final.json'));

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
        solicitud: 'SC-001 a SC-004', inicio: new Date().toISOString(), entorno_aislado: true,
        descripcion: 'HTTP, autenticación y MySQL reales; sin mocks ni credenciales en el reporte.',
        fecha_turnos: lunesFuturo(), casos: [], limpieza: {}, correcto: false
    };
    let admin;
    let observation;
    let pool;
    let server;
    let databaseCreated = false;
    let originalDatabase;
    const database = 'final_test_' + crypto.randomBytes(10).toString('hex');
    const extraConnections = new Set();
    let mysql;
    let configuration;
    let baseUrl;
    let solicitudActual = 'SC-001';

    function checkDatabaseName() {
        assert(/^final_test_[a-f0-9]{20}$/.test(database), 'El nombre temporal no cumple la guarda de seguridad.');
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
        const [bloqueos] = await observation.execute(`
            SELECT id_bloqueo, matricula_medico,
                   DATE_FORMAT(desde, '%Y-%m-%d %H:%i:%s') AS desde,
                   DATE_FORMAT(hasta, '%Y-%m-%d %H:%i:%s') AS hasta, motivo, creado_por
            FROM bloqueo_agenda ORDER BY id_bloqueo`);
        const [auditorias] = await observation.execute(`
            SELECT id_bloqueo, id_turno, estado_anterior,
                   DATE_FORMAT(fecha_confirmacion_anterior, '%Y-%m-%d %H:%i:%s') AS fecha_confirmacion_anterior,
                   medico_confirmacion_anterior
            FROM bloqueo_agenda_turno ORDER BY id_bloqueo, id_turno`);
        return {
            turnos, relaciones, bloqueos, auditorias, total_turnos: turnos.length,
            total_confirmados: turnos.filter(row => row.estado_turno === 'Confirmado').length
        };
    }

    // Solo fixtures de datos ficticios: permite representar reservas heredadas
    // incompatibles que el alta normal ya rechaza.
    async function insertarReserva(reserva, index = 0) {
        await requireTemporaryConnection(observation);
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
                reserva.dni || (index % 2 === 0 ? 90000001 : 90000002), medico === 101 ? 1 : 2]);
        if (reserva.sin_medico !== true) {
            await observation.execute(
                'INSERT INTO registra (matricula_medico, id_turno, id_disponibilidad) VALUES (?, ?, 1)', [medico, id]
            );
        }
    }

    async function reset(reservas) {
        await requireTemporaryConnection(observation);
        await observation.beginTransaction();
        try {
            await observation.execute('DELETE FROM bloqueo_agenda_turno');
            await observation.execute('DELETE FROM bloqueo_agenda');
            await observation.execute('DELETE FROM registra');
            await observation.execute('DELETE FROM turno');
            for (const [index, reserva] of reservas.entries()) await insertarReserva(reserva, index);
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
        assert.equal(jobs.length, 2, 'La barrera se prepara para dos solicitudes.');
        const normalizados = jobs.map(job => job.endpoint ? job : {
            method: 'PATCH', endpoint: `/api/turnos/${job.id}/confirmar`, token: job.token,
            body: { matricula_medico: job.medico }
        });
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
                    if (!normalizados.some(job => job.method === req.method &&
                        job.endpoint.split('?')[0] === req.url.split('?')[0])) return;
                    const label = req.headers['x-prueba-operador'];
                    if (!['A', 'B'].includes(label)) return;
                    if (arrivals.some(arrival => arrival.operador === label)) return;
                    arrivals.push({ operador: label, metodo: req.method, ruta: req.url.split('?')[0], recibido: new Date().toISOString() });
                    if (arrivals.length === 2) resolve();
                };
                server.on('request', listener);
            });
            pending = normalizados.map((job, i) => http(job.method, job.endpoint, job.token, job.body, i === 0 ? 'A' : 'B'));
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
            report.casos.push({ solicitud: solicitudActual, nombre, correcto: true, duracion_ms: Math.round(performance.now() - start), ...details });
            console.log('OK - ' + nombre);
        } catch (error) {
            report.casos.push({ solicitud: solicitudActual, nombre, correcto: false, duracion_ms: Math.round(performance.now() - start), detalle: detalleSeguro(error) });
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
        await requireTemporaryConnection(observation);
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

        const cancelar = (id, token = tokens[0]) => http('PATCH', `/api/turnos/${id}/cancelar`, token);
        const datosAlta = (hora = '09:00:00', cambios = {}) => ({
            fecha_turno: report.fecha_turnos, hora_turno: hora, medio_solicitado: 'Web',
            dni_paciente: 90000001, id_practica: 1, id_equipo: 1,
            matricula_medico: 101, id_disponibilidad: 1, ...cambios
        });
        const alta = datos => http('POST', '/api/turnos', null, datos);
        const periodo = (desde = '09:00:00', hasta = '10:00:00', medico = 101) => ({
            matricula_medico: medico, desde: `${report.fecha_turnos}T${desde}`,
            hasta: `${report.fecha_turnos}T${hasta}`
        });
        const previa = (datos, token = tokens[0]) => http('GET', '/api/bloqueos/afectados?' + new URLSearchParams(datos), token);
        const bloquear = (datos, esperados = [], token = tokens[0]) => http('POST', '/api/bloqueos', token,
            { ...datos, motivo: 'Ausencia ficticia de prueba', turnos_esperados: esperados });
        const lote = (turnos, token = tokens[0]) => http('POST', '/api/asignaciones-masivas', token, { turnos });
        const disponibilidad = () => http('GET', '/api/turnos/disponibles?' + new URLSearchParams({
            fecha: report.fecha_turnos, id_practica: 1, matricula_medico: 101, id_equipo: 1
        }));
        const incluyeHora = (respuesta, hora) => respuesta.body.horarios_disponibles.some(
            slot => String(slot.hora_inicio).slice(0, 5) === hora.slice(0, 5)
        );
        const verificarHttp = (respuesta, esperado) => assert.equal(respuesta.status, esperado,
            `Se esperaba HTTP ${esperado}; llegó ${respuesta.status}: ${respuesta.body.error || respuesta.body.mensaje || 'sin mensaje'}`);
        const detalleConcurrencia = (concurrente, despues) => ({
            http: concurrente.responses.map(response => response.status), solicitudes: concurrente.arrivals,
            ambas_recibidas_antes_de_liberar: concurrente.ambas_recibidas_antes_de_liberar,
            respuestas: concurrente.responses.map(response => ({
                http: response.status,
                mensaje: response.body.error || response.body.mensaje
            })), despues
        });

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
        await runCase('Reserva heredada sin médico se informa y no puede confirmarse', async () => {
            await reset([{ sin_medico: true }]);
            const before = await snapshot();
            const detail = await http('GET', '/api/turnos/1', tokens[0]);
            verificarHttp(detail, 200);
            assert.equal(detail.body.matricula_medico, null);
            const response = await confirm(1);
            verificarHttp(response, 400);
            assert.match(response.body.error, /asignado/i);
            assert.deepEqual(await snapshot(), before);
            return { http: [detail.status, response.status], matricula_ausente: true, sin_modificaciones: true };
        });

        solicitudActual = 'SC-002';
        for (const estado of ['Reservado', 'Confirmado']) {
            await runCase(`Cancelación de ${estado} conserva historial`, async () => {
                await reset([{ estado }]);
                const before = await snapshot();
                const response = await cancelar(1);
                verificarHttp(response, 200);
                const after = await snapshot();
                assert.equal(after.turnos[0].estado_turno, 'Cancelado');
                assert.equal(after.turnos[0].fecha_confirmacion, before.turnos[0].fecha_confirmacion);
                assert.equal(after.turnos[0].medico_confirmacion, before.turnos[0].medico_confirmacion);
                assert.deepEqual(after.relaciones, before.relaciones);
                assert.equal(after.total_turnos, before.total_turnos);
                return { http: [response.status], antes: before, despues: after, historial_conservado: true };
            });
        }
        await runCase('Cancelación repetida y estado no cancelable', async () => {
            const responses = [];
            for (const estado of ['Cancelado', 'Atendido']) {
                await reset([{ estado }]);
                const before = await snapshot();
                const response = await cancelar(1);
                verificarHttp(response, 409);
                assert.deepEqual(await snapshot(), before);
                responses.push(response.status);
            }
            return { http: responses, sin_modificaciones: true };
        });
        await runCase('Cancelación inexistente e identificadores inválidos', async () => {
            await reset([]);
            const responses = [await cancelar(999), await cancelar('abc'), await cancelar('0'), await cancelar('1.5')];
            assert.deepEqual(responses.map(response => response.status), [404, 400, 400, 400]);
            assert.equal((await snapshot()).total_turnos, 0);
            return { http: responses.map(response => response.status), sin_modificaciones: true };
        });
        await runCase('Dos operadores cancelan el mismo turno simultáneamente', async () => {
            await reset([{ estado: 'Confirmado' }]);
            const before = await snapshot();
            const concurrent = await simultaneous([
                { method: 'PATCH', endpoint: '/api/turnos/1/cancelar', token: tokens[0] },
                { method: 'PATCH', endpoint: '/api/turnos/1/cancelar', token: tokens[1] }
            ]);
            assert.deepEqual(concurrent.responses.map(response => response.status).sort(), [200, 409]);
            const after = await snapshot();
            assert.equal(after.turnos[0].estado_turno, 'Cancelado');
            assert.equal(after.turnos[0].fecha_confirmacion, before.turnos[0].fecha_confirmacion);
            assert.deepEqual(after.relaciones, before.relaciones);
            assert(await lockDisponible(), 'La cancelación dejó el bloqueo ocupado.');
            return { ...detalleConcurrencia(concurrent, after), bloqueo_liberado: true };
        });
        await runCase('Cancelar recupera disponibilidad y permite nueva asignación', async () => {
            await reset([{}]);
            const occupied = await disponibilidad();
            verificarHttp(occupied, 200);
            assert.equal(incluyeHora(occupied, '09:00'), false);
            const cancel = await cancelar(1);
            verificarHttp(cancel, 200);
            const available = await disponibilidad();
            verificarHttp(available, 200);
            assert.equal(incluyeHora(available, '09:00'), true);
            const created = await alta(datosAlta('09:00:00', { dni_paciente: 90000002 }));
            verificarHttp(created, 201);
            const after = await snapshot();
            assert.equal(after.total_turnos, 2);
            assert.equal(after.turnos.filter(turno => turno.estado_turno === 'Cancelado').length, 1);
            assert.equal(after.turnos.filter(turno => turno.estado_turno === 'Reservado').length, 1);
            assert.equal(after.relaciones.length, 2);
            return { http: [cancel.status, available.status, created.status], horario_recuperado: true, despues: after };
        });
        await runCase('Error SQL al cancelar revierte y permite reintento', async () => {
            await reset([{ estado: 'Confirmado' }]);
            const before = await snapshot();
            await requireTemporaryConnection(observation);
            await observation.query(`CREATE TRIGGER final_fallo_cancelacion BEFORE UPDATE ON turno FOR EACH ROW
                BEGIN IF NEW.estado_turno = 'Cancelado' THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fallo controlado SC002';
                END IF; END`);
            let response;
            try {
                response = await cancelar(1);
                verificarHttp(response, 500);
                assert.deepEqual(await snapshot(), before);
                assert(await lockDisponible(), 'El error dejó el bloqueo ocupado.');
            } finally {
                await observation.query('DROP TRIGGER IF EXISTS final_fallo_cancelacion');
            }
            const retry = await cancelar(1);
            verificarHttp(retry, 200);
            return { http: [response.status, retry.status], error_sql_real: true, sin_cambios_ante_error: true, bloqueo_liberado: true };
        });
        await runCase('Autenticación y permisos de cancelación', async () => {
            await reset([{}]);
            const before = await snapshot();
            const responses = [await cancelar(1, null), await cancelar(1, tokens[2])];
            assert.deepEqual(responses.map(response => response.status), [401, 403]);
            assert.deepEqual(await snapshot(), before);
            return { http: responses.map(response => response.status), sin_modificaciones: true };
        });

        solicitudActual = 'SC-003';
        await runCase('Vista previa identifica superposición parcial y respeta fronteras', async () => {
            await reset([
                { id: 1, hora: '09:00:00', estado: 'Confirmado' },
                { id: 2, hora: '09:30:00' },
                { id: 3, hora: '10:00:00' },
                { id: 4, hora: '08:45:00' },
                { id: 5, hora: '09:30:00', medico: 102 },
                { id: 6, hora: '09:15:00', estado: 'Cancelado' }
            ]);
            const before = await snapshot();
            const response = await previa(periodo('09:15:00', '10:00:00'));
            verificarHttp(response, 200);
            assert.equal(response.body.total_afectados, 2);
            assert.deepEqual([...response.body.turnos_esperados].sort((a, b) => a - b), [1, 2]);
            assert.deepEqual(await snapshot(), before);
            return {
                http: [response.status], ids_afectados: response.body.turnos_esperados,
                sin_modificaciones: true, fronteras_excluidas: [3, 4], medico_distinto_excluido: 5, cancelado_excluido: 6
            };
        });
        await runCase('Bloqueo cancela afectados, conserva historial y registra auditoría', async () => {
            await reset([
                { id: 1, hora: '09:00:00', estado: 'Confirmado' },
                { id: 2, hora: '09:30:00' },
                { id: 3, hora: '10:00:00' }
            ]);
            const before = await snapshot();
            const preview = await previa(periodo('09:15:00', '10:00:00'));
            verificarHttp(preview, 200);
            const response = await bloquear(periodo('09:15:00', '10:00:00'), preview.body.turnos_esperados);
            verificarHttp(response, 201);
            const after = await snapshot();
            assert.equal(after.bloqueos.length, 1);
            assert.equal(after.auditorias.length, 2);
            assert.deepEqual(after.turnos.map(turno => turno.estado_turno), ['Cancelado', 'Cancelado', 'Reservado']);
            assert.deepEqual(after.relaciones, before.relaciones);
            assert.equal(after.turnos[0].fecha_confirmacion, before.turnos[0].fecha_confirmacion);
            assert.equal(after.turnos[0].medico_confirmacion, before.turnos[0].medico_confirmacion);
            assert.equal(after.auditorias[0].estado_anterior, 'Confirmado');
            assert.equal(after.auditorias[0].fecha_confirmacion_anterior, before.turnos[0].fecha_confirmacion);
            assert.equal(after.auditorias[0].medico_confirmacion_anterior, 101);
            assert.equal(after.auditorias[1].estado_anterior, 'Reservado');
            const detail = await http('GET', `/api/bloqueos/${response.body.id_bloqueo}`, tokens[0]);
            const list = await http('GET', '/api/bloqueos', tokens[0]);
            verificarHttp(detail, 200);
            verificarHttp(list, 200);
            assert.equal(detail.body.total_afectados, 2);
            assert.equal(list.body.bloqueos.length, 1);
            return {
                http: [preview.status, response.status, detail.status, list.status], antes: before, despues: after,
                auditoria_conservada: true
            };
        });
        await runCase('Agenda bloqueada rechaza alta y permite el límite final y otro médico', async () => {
            await reset([]);
            const block = await bloquear(periodo());
            verificarHttp(block, 201);
            const before = await snapshot();
            const rejected = await alta(datosAlta());
            verificarHttp(rejected, 409);
            assert.match(rejected.body.error, /bloquead/i);
            assert.deepEqual(await snapshot(), before);
            const boundary = await alta(datosAlta('10:00:00'));
            const another = await alta(datosAlta('09:00:00', { matricula_medico: 102, id_equipo: 2, dni_paciente: 90000002 }));
            verificarHttp(boundary, 201);
            verificarHttp(another, 201);
            return {
                http: [block.status, rejected.status, boundary.status, another.status], frontera_final_permitida: true,
                medico_distinto_permitido: true, despues: await snapshot()
            };
        });
        await runCase('La disponibilidad omite horarios bloqueados', async () => {
            await reset([]);
            const before = await disponibilidad();
            verificarHttp(before, 200);
            assert(incluyeHora(before, '09:00'));
            assert(incluyeHora(before, '09:30'));
            verificarHttp(await bloquear(periodo()), 201);
            const after = await disponibilidad();
            verificarHttp(after, 200);
            assert.equal(incluyeHora(after, '09:00'), false);
            assert.equal(incluyeHora(after, '09:30'), false);
            assert.equal(incluyeHora(after, '10:00'), true);
            return { http: [before.status, after.status], omitidos: ['09:00', '09:30'], frontera_permitida: '10:00' };
        });
        await runCase('Bloqueo impide reprogramar y confirmar una reserva heredada dentro del período', async () => {
            await reset([{ id: 1, hora: '11:00:00' }]);
            verificarHttp(await bloquear(periodo()), 201);
            const before = await snapshot();
            const modified = await http('PUT', '/api/turnos/1', tokens[0], datosAlta());
            verificarHttp(modified, 409);
            assert.match(modified.body.error, /bloquead/i);
            assert.deepEqual(await snapshot(), before);
            // Solo fixture temporal: simula un registro heredado por fuera del alta protegida.
            await insertarReserva({ id: 2, hora: '09:00:00', dni: 90000002 });
            const beforeConfirm = await snapshot();
            const confirmed = await confirm(2);
            verificarHttp(confirmed, 409);
            assert.match(confirmed.body.error, /bloquead/i);
            assert.deepEqual(await snapshot(), beforeConfirm);
            return { http: [modified.status, confirmed.status], sin_modificaciones_ante_rechazo: true, despues: await snapshot() };
        });
        await runCase('Bloqueo duplicado se rechaza sin cambios', async () => {
            await reset([]);
            verificarHttp(await bloquear(periodo()), 201);
            const before = await snapshot();
            const response = await bloquear(periodo());
            const preview = await previa(periodo());
            verificarHttp(response, 409);
            verificarHttp(preview, 409);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status, preview.status], sin_modificaciones: true };
        });
        await runCase('Vista previa obsoleta obliga a consultar nuevamente', async () => {
            await reset([]);
            const preview = await previa(periodo());
            verificarHttp(preview, 200);
            assert.deepEqual(preview.body.turnos_esperados, []);
            verificarHttp(await alta(datosAlta()), 201);
            const before = await snapshot();
            const response = await bloquear(periodo(), preview.body.turnos_esperados);
            verificarHttp(response, 409);
            assert.match(response.body.error, /agenda cambió|vista previa/i);
            assert.deepEqual(await snapshot(), before);
            assert.equal(before.bloqueos.length, 0);
            return { http: [preview.status, response.status], sin_modificaciones: true, requiere_actualizar_vista_previa: true };
        });
        await runCase('Datos inválidos de bloqueo y médico inexistente', async () => {
            await reset([]);
            const responses = [
                await bloquear(periodo('10:00:00', '09:00:00')),
                await bloquear({ ...periodo(), desde: '2027-02-30T09:00:00' }),
                await bloquear(periodo('09:00:00', '10:00:00', 999)),
                await http('POST', '/api/bloqueos', tokens[0], { ...periodo(), motivo: 'Prueba' }),
                await bloquear(periodo(), [1, 1]),
                await http('POST', '/api/bloqueos', tokens[0], { ...periodo(), motivo: '', turnos_esperados: [] })
            ];
            assert.deepEqual(responses.map(response => response.status), [400, 400, 404, 400, 400, 400]);
            const after = await snapshot();
            assert.equal(after.bloqueos.length, 0);
            assert.equal(after.total_turnos, 0);
            return { http: responses.map(response => response.status), sin_modificaciones: true };
        });
        await runCase('Error al registrar auditoría revierte bloqueo y cancelaciones', async () => {
            await reset([{ estado: 'Confirmado' }, { hora: '09:30:00' }]);
            const before = await snapshot();
            const preview = await previa(periodo());
            verificarHttp(preview, 200);
            await requireTemporaryConnection(observation);
            await observation.query(`CREATE TRIGGER final_fallo_auditoria BEFORE INSERT ON bloqueo_agenda_turno FOR EACH ROW
                SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fallo controlado SC003'`);
            let response;
            try {
                response = await bloquear(periodo(), preview.body.turnos_esperados);
                verificarHttp(response, 500);
                assert.deepEqual(await snapshot(), before);
                assert(await lockDisponible(), 'El error de auditoría dejó el bloqueo ocupado.');
            } finally {
                await observation.query('DROP TRIGGER IF EXISTS final_fallo_auditoria');
            }
            const retry = await bloquear(periodo(), preview.body.turnos_esperados);
            verificarHttp(retry, 201);
            return {
                http: [response.status, retry.status], error_sql_real: true, sin_cambios_ante_error: true,
                bloqueo_liberado: true, despues_del_reintento: await snapshot()
            };
        });
        await runCase('Alta y bloqueo simultáneos mantienen una agenda coherente', async () => {
            await reset([]);
            const preview = await previa(periodo());
            verificarHttp(preview, 200);
            const concurrent = await simultaneous([
                { method: 'POST', endpoint: '/api/turnos', body: datosAlta() },
                {
                    method: 'POST', endpoint: '/api/bloqueos', token: tokens[1], body: {
                        ...periodo(), motivo: 'Ausencia ficticia de prueba', turnos_esperados: preview.body.turnos_esperados
                    }
                }
            ]);
            assert.deepEqual(concurrent.responses.map(response => response.status).sort(), [201, 409]);
            const after = await snapshot();
            if (concurrent.responses[0].status === 201) {
                assert.equal(after.bloqueos.length, 0);
                assert.equal(after.total_turnos, 1);
                assert.equal(after.turnos[0].estado_turno, 'Reservado');
            } else {
                assert.equal(after.bloqueos.length, 1);
                assert.equal(after.total_turnos, 0);
            }
            assert.equal(after.auditorias.length, 0);
            assert(await lockDisponible(), 'La carrera dejó el bloqueo ocupado.');
            return { ...detalleConcurrencia(concurrent, after), estado_final_coherente: true, bloqueo_liberado: true };
        });
        await runCase('Autenticación y permisos de bloqueo', async () => {
            await reset([]);
            const before = await snapshot();
            const responses = [await previa(periodo(), null), await previa(periodo(), tokens[2]),
            await bloquear(periodo(), [], null), await bloquear(periodo(), [], tokens[2])];
            assert.deepEqual(responses.map(response => response.status), [401, 403, 401, 403]);
            assert.deepEqual(await snapshot(), before);
            return { http: responses.map(response => response.status), sin_modificaciones: true };
        });

        solicitudActual = 'SC-004';
        await runCase('Lote válido registra varias asignaciones con resumen', async () => {
            await reset([]);
            const response = await lote([datosAlta(), datosAlta('10:00:00', { dni_paciente: 90000002 })]);
            verificarHttp(response, 201);
            assert.equal(response.body.politica, 'todo_o_nada');
            assert.equal(response.body.total_solicitados, 2);
            assert.equal(response.body.total_creados, 2);
            assert.equal(response.body.turnos.length, 2);
            assert.deepEqual(response.body.turnos.map(turno => turno.indice_asignacion), [1, 2]);
            const after = await snapshot();
            assert.equal(after.total_turnos, 2);
            assert.equal(after.relaciones.length, 2);
            assert(after.turnos.every(turno => turno.estado_turno === 'Reservado'));
            return { http: [response.status], total_solicitados: 2, total_creados: response.body.total_creados, despues: after };
        });
        await runCase('Segunda asignación inválida revierte el lote completo', async () => {
            await reset([]);
            const before = await snapshot();
            const response = await lote([datosAlta(), datosAlta('10:00:00', { dni_paciente: 90000002, id_practica: 999 })]);
            verificarHttp(response, 400);
            assert.equal(response.body.total_creados, 0);
            assert.equal(response.body.indice_asignacion, 2);
            assert.deepEqual(await snapshot(), before);
            assert(await lockDisponible(), 'El lote inválido dejó el bloqueo ocupado.');
            return { http: [response.status], indice_rechazado: 2, total_creados: 0, sin_modificaciones: true, bloqueo_liberado: true };
        });
        await runCase('Duplicados y conflictos internos de médico, paciente y equipo se rechazan', async () => {
            const scenarios = [
                [datosAlta(), datosAlta()],
                [datosAlta(), datosAlta('09:00:00', { dni_paciente: 90000002, id_equipo: 2 })],
                [datosAlta(), datosAlta('09:00:00', { matricula_medico: 102, id_equipo: 2 })],
                [datosAlta(), datosAlta('09:00:00', { matricula_medico: 102, dni_paciente: 90000002 })]
            ];
            const codes = [];
            for (const turnos of scenarios) {
                await reset([]);
                const before = await snapshot();
                const response = await lote(turnos);
                verificarHttp(response, 409);
                assert.equal(response.body.total_creados, 0);
                assert.deepEqual(await snapshot(), before);
                codes.push(response.status);
            }
            return { http: codes, conflictos: ['duplicado', 'médico', 'paciente', 'equipo'], sin_modificaciones: true };
        });
        await runCase('Lote incompatible con una reserva existente no modifica registros', async () => {
            await reset([{}]);
            const before = await snapshot();
            const response = await lote([datosAlta('09:00:00', { dni_paciente: 90000002 })]);
            verificarHttp(response, 409);
            assert.equal(response.body.total_creados, 0);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        await runCase('Estructuras malformadas y exceso de asignaciones devuelven 400', async () => {
            await reset([]);
            const before = await snapshot();
            const bodies = [{}, { turnos: [] }, { turnos: 'incorrecto' }, { turnos: [null] },
            { turnos: Array.from({ length: 51 }, () => datosAlta()) }, { turnos: [datosAlta('09:00:00', { medio_solicitado: 'SMS' })] }];
            const responses = [];
            for (const body of bodies) {
                const response = await http('POST', '/api/asignaciones-masivas', tokens[0], body);
                verificarHttp(response, 400);
                responses.push(response.status);
            }
            assert.deepEqual(await snapshot(), before);
            return { http: responses, sin_modificaciones: true };
        });
        await runCase('Error SQL en el segundo INSERT revierte turnos y relaciones del lote', async () => {
            await reset([]);
            const before = await snapshot();
            await requireTemporaryConnection(observation);
            await observation.query(`CREATE TRIGGER final_fallo_lote BEFORE INSERT ON turno FOR EACH ROW
                BEGIN IF NEW.hora_turno = '10:00:00' THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Fallo controlado SC004';
                END IF; END`);
            let response;
            const assignments = [datosAlta(), datosAlta('10:00:00', { dni_paciente: 90000002 })];
            try {
                response = await lote(assignments);
                verificarHttp(response, 500);
                assert.equal(response.body.total_creados, 0);
                assert.equal(response.body.indice_asignacion, 2);
                assert.deepEqual(await snapshot(), before);
                assert(await lockDisponible(), 'El error SQL del lote dejó el bloqueo ocupado.');
            } finally {
                await observation.query('DROP TRIGGER IF EXISTS final_fallo_lote');
            }
            const retry = await lote(assignments);
            verificarHttp(retry, 201);
            assert.equal((await snapshot()).total_turnos, 2);
            return {
                http: [response.status, retry.status], error_sql_real: true, indice_rechazado: 2,
                sin_cambios_ante_error: true, bloqueo_liberado: true, reintento_valido: true
            };
        });
        await runCase('Dos lotes incompatibles simultáneos completan solamente uno', async () => {
            await reset([]);
            const body = { turnos: [datosAlta(), datosAlta('10:00:00', { dni_paciente: 90000002 })] };
            const concurrent = await simultaneous([
                { method: 'POST', endpoint: '/api/asignaciones-masivas', token: tokens[0], body },
                { method: 'POST', endpoint: '/api/asignaciones-masivas', token: tokens[1], body }
            ]);
            assert.deepEqual(concurrent.responses.map(response => response.status).sort(), [201, 409]);
            const after = await snapshot();
            assert.equal(after.total_turnos, 2);
            assert.equal(after.relaciones.length, 2);
            assert(after.turnos.every(turno => turno.estado_turno === 'Reservado'));
            assert(await lockDisponible(), 'La carrera entre lotes dejó el bloqueo ocupado.');
            return { ...detalleConcurrencia(concurrent, after), un_solo_lote_completo: true, bloqueo_liberado: true };
        });
        await runCase('Lote respeta los bloqueos de agenda sin registros parciales', async () => {
            await reset([]);
            verificarHttp(await bloquear(periodo()), 201);
            const before = await snapshot();
            const response = await lote([datosAlta('11:00:00'), datosAlta('09:00:00', { dni_paciente: 90000002 })]);
            verificarHttp(response, 409);
            assert.equal(response.body.total_creados, 0);
            assert.equal(response.body.indice_asignacion, 2);
            assert.deepEqual(await snapshot(), before);
            return { http: [response.status], sin_modificaciones: true };
        });
        await runCase('Autenticación y permisos de asignación masiva', async () => {
            await reset([]);
            const before = await snapshot();
            const responses = [await lote([datosAlta()], null), await lote([datosAlta()], tokens[2])];
            assert.deepEqual(responses.map(response => response.status), [401, 403]);
            assert.deepEqual(await snapshot(), before);
            return { http: responses.map(response => response.status), sin_modificaciones: true };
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
        report.tipo_error = String(error.name || 'Error').replace(/[^A-Za-z0-9_]/g, '');
        console.error('Tipo de error de ejecución: ' + report.tipo_error);
        for (const frame of String(error.stack || '').split('\n').slice(1)) {
            if (/^\s+at\s/.test(frame)) console.error(frame);
        }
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
        report.resumen_por_solicitud = Object.fromEntries(['SC-001', 'SC-002', 'SC-003', 'SC-004'].map(solicitud => {
            const casos = report.casos.filter(caso => caso.solicitud === solicitud);
            return [solicitud, { total: casos.length, satisfactorios: casos.filter(caso => caso.correcto).length, fallidos: casos.filter(caso => !caso.correcto).length }];
        }));
        report.resumen = {
            total: report.casos.length, satisfactorios: report.casos.filter(test => test.correcto).length,
            fallidos: report.casos.filter(test => !test.correcto).length
        };
        fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
        fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
        if (report.casos.length) {
            console.log(`Final: ${report.resumen.satisfactorios}/${report.resumen.total} comprobaciones satisfactorias.`);
        } else {
            console.log('Final: no se ejecutaron casos de aceptación; revisá el error de conexión o configuración.');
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
