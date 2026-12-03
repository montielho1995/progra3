const { conTransaccionAgenda } = require('../utils/transaccionAgenda');
const { crearError } = require('../utils/errores');
const bloqueoAgendaService = require('./bloqueoAgendaService');

function idPositivo(valor, campo) {
    if (!['number', 'string'].includes(typeof valor) ||
        (typeof valor === 'string' && !/^[1-9]\d*$/.test(valor)) ||
        !Number.isSafeInteger(Number(valor)) || Number(valor) <= 0) {
        throw crearError(`${campo} debe ser un número entero positivo.`, 400);
    }
    return Number(valor);
}

async function confirmar(idValor, matriculaValor) {
    const id = idPositivo(idValor, 'El ID del turno');
    const matricula = idPositivo(matriculaValor, 'La matrícula del médico');
    return conTransaccionAgenda(async conexion => {
        const [turnos] = await conexion.execute(`
            SELECT t.id_turno, t.estado_turno,
                   DATE_FORMAT(t.fecha_turno, '%Y-%m-%d') AS fecha_turno,
                   TIME_FORMAT(t.hora_turno, '%H:%i:%s') AS hora_turno,
                   p.duracion
            FROM turno t INNER JOIN practica p ON p.id_practica = t.id_practica
            WHERE t.id_turno = ? FOR UPDATE`, [id]);
        if (!turnos.length) throw crearError('Turno no encontrado.', 404);
        const turno = turnos[0];
        if (turno.estado_turno !== 'Reservado') {
            throw crearError('Solo se puede confirmar un turno Reservado.', 409);
        }
        const [asignaciones] = await conexion.execute(
            'SELECT matricula_medico FROM registra WHERE id_turno = ? AND matricula_medico = ?',
            [id, matricula]
        );
        if (!asignaciones.length) throw crearError('El médico no está asignado a este turno.', 400);
        const [h, m, s] = turno.hora_turno.split(':').map(Number);
        const inicio = h * 3600 + m * 60 + s;
        const duracion = Number(turno.duracion);
        if (!Number.isFinite(duracion) || duracion <= 0) throw crearError('La duración de la práctica no es válida.', 400);

        await bloqueoAgendaService.verificarSinBloqueo(
            conexion, matricula, turno.fecha_turno, inicio / 60, inicio / 60 + duracion
        );

        // Se consulta después de adquirir el bloqueo: la segunda solicitud ve
        // el commit de la primera y encuentra el turno que quedó Confirmado.
        const [conflictos] = await conexion.execute(`
            SELECT t.id_turno
            FROM turno t
            INNER JOIN registra r ON r.id_turno = t.id_turno
            INNER JOIN practica p ON p.id_practica = t.id_practica
            WHERE r.matricula_medico = ? AND t.fecha_turno = ?
              AND t.estado_turno = 'Confirmado' AND t.id_turno <> ?
              AND TIME_TO_SEC(t.hora_turno) < ?
              AND TIME_TO_SEC(t.hora_turno) + p.duracion * 60 > ?
            LIMIT 1`, [matricula, turno.fecha_turno, id, inicio + duracion * 60, inicio]);
        if (conflictos.length) {
            throw crearError('El médico ya tiene otro turno confirmado que se superpone con ese horario.', 409);
        }
        const [cambio] = await conexion.execute(`
            UPDATE turno SET estado_turno = 'Confirmado', fecha_confirmacion = NOW(), medico_confirmacion = ?
            WHERE id_turno = ? AND estado_turno = 'Reservado'`, [matricula, id]);
        if (cambio.affectedRows !== 1) throw crearError('El estado del turno cambió. Actualizá el listado.', 409);
        return { mensaje: 'Turno confirmado correctamente', id_turno: id, estado_turno: 'Confirmado', medico_confirmacion: matricula };
    });
}

module.exports = { confirmar };
