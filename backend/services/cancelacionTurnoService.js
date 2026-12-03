const { conTransaccionAgenda } = require('../utils/transaccionAgenda');
const { crearError } = require('../utils/errores');

function idPositivo(valor) {
    if (!['number', 'string'].includes(typeof valor) ||
        (typeof valor === 'string' && !/^[1-9]\d*$/.test(valor)) ||
        !Number.isSafeInteger(Number(valor)) || Number(valor) <= 0) {
        throw crearError('El ID del turno debe ser un número entero positivo.', 400);
    }
    return Number(valor);
}

async function cancelar(idValor) {
    const id = idPositivo(idValor);

    return conTransaccionAgenda(async conexion => {
        const [turnos] = await conexion.execute(`
            SELECT id_turno, estado_turno
            FROM turno
            WHERE id_turno = ?
            FOR UPDATE`, [id]);

        if (turnos.length === 0) {
            throw crearError('Turno no encontrado.', 404);
        }

        const turno = turnos[0];
        if (turno.estado_turno === 'Cancelado') {
            throw crearError('El turno ya está cancelado.', 409);
        }
        if (!['Reservado', 'Confirmado'].includes(turno.estado_turno)) {
            throw crearError('Solo se pueden cancelar turnos Reservados o Confirmados.', 409);
        }

        // La relación con el médico y los datos de confirmación se conservan
        // como historial. Las consultas de disponibilidad ignoran Cancelado.
        const [cambio] = await conexion.execute(`
            UPDATE turno
            SET estado_turno = 'Cancelado'
            WHERE id_turno = ?
              AND estado_turno IN ('Reservado', 'Confirmado')`, [id]);

        if (cambio.affectedRows !== 1) {
            throw crearError('El estado del turno cambió. Actualizá el listado.', 409);
        }

        return {
            mensaje: 'Turno cancelado correctamente; el horario puede volver a asignarse.',
            id_turno: id,
            estado_turno: 'Cancelado'
        };
    });
}

module.exports = { cancelar };
