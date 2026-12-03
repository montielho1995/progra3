const db = require('../config/database');
const { crearError } = require('../utils/errores');
const { conTransaccionAgenda } = require('../utils/transaccionAgenda');

const ESTADOS_ACTIVOS = ['Reservado', 'Confirmado'];
const POLITICA = 'cancelar_turnos_activos';

function idValido(valor, campo) {
    const numero = typeof valor === 'number'
        ? valor
        : typeof valor === 'string' && /^\d+$/.test(valor.trim())
            ? Number(valor.trim())
            : NaN;
    if (!Number.isSafeInteger(numero) || numero <= 0) {
        throw crearError(`El campo ${campo} debe ser un entero positivo`, 400);
    }
    return numero;
}

function fechaValida(valor, campo = 'fecha') {
    if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        throw crearError(`El campo ${campo} debe tener formato YYYY-MM-DD`, 400);
    }
    const fecha = new Date(valor + 'T00:00:00Z');
    if (Number(valor.slice(0, 4)) < 1000 || Number.isNaN(fecha.getTime()) ||
        fecha.toISOString().slice(0, 10) !== valor) {
        throw crearError(`El campo ${campo} contiene una fecha inválida`, 400);
    }
    return valor;
}

// Se guarda fecha/hora local del consultorio, sin transformar el horario a UTC.
function fechaHoraValida(valor, campo) {
    if (typeof valor !== 'string') {
        throw crearError(`El campo ${campo} es obligatorio`, 400);
    }
    const partes = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(valor.trim());
    if (!partes) {
        throw crearError(`El campo ${campo} debe contener una fecha y hora válidas`, 400);
    }
    return `${fechaValida(partes[1], campo)} ${partes[2]}:${partes[3]}:${partes[4] || '00'}`;
}

function validarPeriodo(datos = {}) {
    const matricula = idValido(datos.matricula_medico, 'matricula_medico');
    const desde = fechaHoraValida(datos.desde, 'desde');
    const hasta = fechaHoraValida(datos.hasta, 'hasta');
    if (desde >= hasta) {
        throw crearError('El inicio del bloqueo debe ser anterior a su finalización', 400);
    }
    return { matricula_medico: matricula, desde, hasta };
}

function validarEsperados(valor) {
    if (!Array.isArray(valor)) {
        throw crearError('Consultá primero los turnos afectados y enviá turnos_esperados como una lista de identificadores', 400);
    }
    const ids = valor.map(id => idValido(id, 'turnos_esperados'));
    if (new Set(ids).size !== ids.length) {
        throw crearError('La lista de turnos esperados contiene duplicados', 400);
    }
    return ids.sort((a, b) => a - b);
}

async function buscarMedico(conexion, matricula) {
    const [filas] = await conexion.execute(
        `SELECT matricula_medico, nombre_medico, apellido_medico
         FROM medico WHERE matricula_medico = ?`, [matricula]
    );
    if (!filas.length) throw crearError('El médico no existe', 404);
    return filas[0];
}

async function verificarBloqueoSolapado(conexion, periodo) {
    const [filas] = await conexion.execute(
        `SELECT id_bloqueo FROM bloqueo_agenda
         WHERE matricula_medico = ? AND desde < ? AND hasta > ?
         LIMIT 1`,
        [periodo.matricula_medico, periodo.hasta, periodo.desde]
    );
    if (filas.length) {
        throw crearError('El médico ya tiene un bloqueo que se superpone con ese período', 409);
    }
}

async function consultarAfectados(conexion, periodo, bloquear = false) {
    // EXISTS evita duplicar turnos si registra contiene más de una disponibilidad.
    const [filas] = await conexion.execute(
        `SELECT t.id_turno, t.dni_paciente, t.estado_turno,
                DATE_FORMAT(t.fecha_turno, '%Y-%m-%d') AS fecha_turno,
                TIME_FORMAT(t.hora_turno, '%H:%i:%s') AS hora_turno,
                DATE_FORMAT(TIMESTAMP(t.fecha_turno, t.hora_turno), '%Y-%m-%d %H:%i:%s') AS inicio,
                DATE_FORMAT(DATE_ADD(TIMESTAMP(t.fecha_turno, t.hora_turno), INTERVAL p.duracion MINUTE), '%Y-%m-%d %H:%i:%s') AS fin,
                DATE_FORMAT(t.fecha_confirmacion, '%Y-%m-%d %H:%i:%s') AS fecha_confirmacion_anterior,
                t.medico_confirmacion AS medico_confirmacion_anterior
         FROM turno t
         INNER JOIN practica p ON p.id_practica = t.id_practica
         WHERE EXISTS (
             SELECT 1 FROM registra r
             WHERE r.id_turno = t.id_turno AND r.matricula_medico = ?
         )
           AND t.estado_turno IN ('Reservado', 'Confirmado')
           AND TIMESTAMP(t.fecha_turno, t.hora_turno) < ?
           AND DATE_ADD(TIMESTAMP(t.fecha_turno, t.hora_turno), INTERVAL p.duracion MINUTE) > ?
         ORDER BY t.fecha_turno, t.hora_turno, t.id_turno` + (bloquear ? ' FOR UPDATE' : ''),
        [periodo.matricula_medico, periodo.hasta, periodo.desde]
    );
    return filas;
}

async function listarMedicos() {
    const [filas] = await db.execute(
        `SELECT m.matricula_medico, m.nombre_medico, m.apellido_medico,
                s.nombre_servicio
         FROM medico m INNER JOIN servicio s ON s.id_servicio = m.id_servicio
         ORDER BY m.apellido_medico, m.nombre_medico, m.matricula_medico`
    );
    return filas;
}

async function previsualizar(query) {
    const periodo = validarPeriodo(query);
    const medico = await buscarMedico(db, periodo.matricula_medico);
    await verificarBloqueoSolapado(db, periodo);
    const afectados = await consultarAfectados(db, periodo);
    return {
        ...periodo, medico, politica: POLITICA,
        total_afectados: afectados.length, turnos_afectados: afectados,
        turnos_esperados: afectados.map(turno => turno.id_turno)
    };
}

async function crear(datos = {}, idUsuario) {
    const periodo = validarPeriodo(datos);
    const usuario = idValido(idUsuario, 'id_usuario');
    if (typeof datos.motivo !== 'string' || !datos.motivo.trim() || datos.motivo.trim().length > 255) {
        throw crearError('El motivo es obligatorio y debe tener hasta 255 caracteres', 400);
    }
    const motivo = datos.motivo.trim();
    const esperados = validarEsperados(datos.turnos_esperados);

    return conTransaccionAgenda(async conexion => {
        await buscarMedico(conexion, periodo.matricula_medico);
        const [usuarios] = await conexion.execute(
            'SELECT id_usuario FROM usuario WHERE id_usuario = ? AND activo = 1', [usuario]
        );
        if (!usuarios.length) throw crearError('La cuenta ya no está activa. Iniciá sesión nuevamente', 401);
        await verificarBloqueoSolapado(conexion, periodo);
        const afectados = await consultarAfectados(conexion, periodo, true);
        const actuales = afectados.map(turno => turno.id_turno).sort((a, b) => a - b);
        if (esperados.length !== actuales.length || esperados.some((id, indice) => id !== actuales[indice])) {
            throw crearError('La agenda cambió desde la vista previa. Consultá nuevamente los turnos afectados', 409);
        }

        const [insertado] = await conexion.execute(
            `INSERT INTO bloqueo_agenda (matricula_medico, desde, hasta, motivo, creado_por)
             VALUES (?, ?, ?, ?, ?)`,
            [periodo.matricula_medico, periodo.desde, periodo.hasta, motivo, usuario]
        );
        const idBloqueo = insertado.insertId;
        for (const turno of afectados) {
            await conexion.execute(
                `INSERT INTO bloqueo_agenda_turno
                 (id_bloqueo, id_turno, estado_anterior, fecha_confirmacion_anterior, medico_confirmacion_anterior)
                 VALUES (?, ?, ?, ?, ?)`,
                [idBloqueo, turno.id_turno, turno.estado_turno, turno.fecha_confirmacion_anterior, turno.medico_confirmacion_anterior]
            );
        }
        if (actuales.length) {
            const marcadores = actuales.map(() => '?').join(', ');
            const [actualizacion] = await conexion.execute(
                `UPDATE turno SET estado_turno = 'Cancelado'
                 WHERE id_turno IN (${marcadores}) AND estado_turno IN ('Reservado', 'Confirmado')`,
                actuales
            );
            if (actualizacion.affectedRows !== actuales.length) {
                throw crearError('Cambió el estado de un turno. La operación se revirtió; consultá nuevamente la agenda', 409);
            }
        }
        // El helper confirma juntos el bloqueo, la auditoría y las cancelaciones.
        return {
            mensaje: 'Agenda bloqueada correctamente', id_bloqueo: idBloqueo,
            ...periodo, motivo, politica: POLITICA, total_afectados: afectados.length,
            turnos_afectados: afectados.map(turno => ({
                ...turno, estado_anterior: turno.estado_turno, estado_turno: 'Cancelado'
            }))
        };
    });
}

async function listar(query = {}) {
    const condiciones = [];
    const parametros = [];
    if (query.matricula_medico !== undefined && query.matricula_medico !== '') {
        condiciones.push('b.matricula_medico = ?');
        parametros.push(idValido(query.matricula_medico, 'matricula_medico'));
    }
    const desde = query.desde ? fechaHoraValida(query.desde, 'desde') : null;
    const hasta = query.hasta ? fechaHoraValida(query.hasta, 'hasta') : null;
    if (desde && hasta && desde >= hasta) throw crearError('El período de consulta es inválido', 400);
    if (desde) { condiciones.push('b.hasta > ?'); parametros.push(desde); }
    if (hasta) { condiciones.push('b.desde < ?'); parametros.push(hasta); }
    const [filas] = await db.execute(
        `SELECT b.id_bloqueo, b.matricula_medico, m.nombre_medico, m.apellido_medico,
                DATE_FORMAT(b.desde, '%Y-%m-%d %H:%i:%s') AS desde,
                DATE_FORMAT(b.hasta, '%Y-%m-%d %H:%i:%s') AS hasta,
                b.motivo, b.creado_por,
                DATE_FORMAT(b.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
                (SELECT COUNT(*) FROM bloqueo_agenda_turno bt WHERE bt.id_bloqueo = b.id_bloqueo) AS total_afectados
         FROM bloqueo_agenda b INNER JOIN medico m ON m.matricula_medico = b.matricula_medico` +
         (condiciones.length ? ' WHERE ' + condiciones.join(' AND ') : '') +
         ' ORDER BY b.desde DESC, b.id_bloqueo DESC', parametros
    );
    return filas;
}

async function obtenerPorId(id) {
    const numero = idValido(id, 'id_bloqueo');
    const [filas] = await db.execute(
        `SELECT b.id_bloqueo, b.matricula_medico, m.nombre_medico, m.apellido_medico,
                DATE_FORMAT(b.desde, '%Y-%m-%d %H:%i:%s') AS desde,
                DATE_FORMAT(b.hasta, '%Y-%m-%d %H:%i:%s') AS hasta,
                b.motivo, b.creado_por,
                DATE_FORMAT(b.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en
         FROM bloqueo_agenda b INNER JOIN medico m ON m.matricula_medico = b.matricula_medico
         WHERE b.id_bloqueo = ?`, [numero]
    );
    if (!filas.length) throw crearError('El bloqueo no existe', 404);
    const [afectados] = await db.execute(
        `SELECT bt.id_turno, bt.estado_anterior, t.estado_turno, t.dni_paciente,
                DATE_FORMAT(t.fecha_turno, '%Y-%m-%d') AS fecha_turno,
                TIME_FORMAT(t.hora_turno, '%H:%i:%s') AS hora_turno,
                DATE_FORMAT(bt.fecha_confirmacion_anterior, '%Y-%m-%d %H:%i:%s') AS fecha_confirmacion_anterior,
                bt.medico_confirmacion_anterior
         FROM bloqueo_agenda_turno bt INNER JOIN turno t ON t.id_turno = bt.id_turno
         WHERE bt.id_bloqueo = ? ORDER BY t.fecha_turno, t.hora_turno, t.id_turno`, [numero]
    );
    return { ...filas[0], politica: POLITICA, total_afectados: afectados.length, turnos_afectados: afectados };
}

async function listarBloqueosDelDia(conexion, fecha, matricula) {
    const dia = fechaValida(fecha);
    const condiciones = ['b.desde < DATE_ADD(?, INTERVAL 1 DAY)', 'b.hasta > ?'];
    const parametros = [dia, dia];
    if (matricula !== undefined && matricula !== null) {
        condiciones.push('b.matricula_medico = ?');
        parametros.push(idValido(matricula, 'matricula_medico'));
    }
    const [filas] = await conexion.execute(
        `SELECT b.matricula_medico,
                DATE_FORMAT(b.desde, '%Y-%m-%d %H:%i:%s') AS desde,
                DATE_FORMAT(b.hasta, '%Y-%m-%d %H:%i:%s') AS hasta
         FROM bloqueo_agenda b WHERE ` + condiciones.join(' AND ') + ' ORDER BY b.desde', parametros
    );
    return filas;
}

async function verificarHorarioNoBloqueado(conexion, matricula, fecha, hora, duracion) {
    const medico = idValido(matricula, 'matricula_medico');
    const inicio = fechaHoraValida(`${fechaValida(fecha)} ${hora}`, 'horario');
    const minutos = Number(duracion);
    if (!Number.isSafeInteger(minutos) || minutos <= 0) throw crearError('La duración de la práctica es inválida', 400);
    const [filas] = await conexion.execute(
        `SELECT id_bloqueo FROM bloqueo_agenda
         WHERE matricula_medico = ? AND desde < DATE_ADD(?, INTERVAL ? MINUTE) AND hasta > ?
         LIMIT 1`, [medico, inicio, minutos, inicio]
    );
    if (filas.length) throw crearError('El médico tiene la agenda bloqueada en el horario solicitado', 409);
    return true;
}

// Variante para los servicios existentes, que calculan los intervalos en minutos.
// DATE_ADD permite comparar también una práctica que termina al día siguiente.
async function verificarSinBloqueo(conexion, matricula, fecha, inicioMin, finMin) {
    const medico = idValido(matricula, 'matricula_medico');
    const dia = fechaValida(fecha);
    if (!Number.isFinite(inicioMin) || !Number.isFinite(finMin) || inicioMin < 0 || finMin <= inicioMin) {
        throw crearError('El intervalo del turno es inválido', 400);
    }
    const [filas] = await conexion.execute(
        `SELECT id_bloqueo FROM bloqueo_agenda
         WHERE matricula_medico = ?
           AND desde < DATE_ADD(TIMESTAMP(?, '00:00:00'), INTERVAL ? SECOND)
           AND hasta > DATE_ADD(TIMESTAMP(?, '00:00:00'), INTERVAL ? SECOND)
         LIMIT 1`, [medico, dia, Math.round(finMin * 60), dia, Math.round(inicioMin * 60)]
    );
    if (filas.length) throw crearError('El médico tiene la agenda bloqueada en el horario solicitado', 409);
    return true;
}

module.exports = {
    crear, previsualizar, listar, obtenerPorId, listarMedicos,
    verificarSinBloqueo, verificarHorarioNoBloqueado, listarBloqueosDelDia
};
