const asignacionMasivaService = require('../services/asignacionMasivaService');

async function crearAsignacionesMasivas(req, res) {
    try {
        const resultado = await asignacionMasivaService.asignarTurnosMasivos(req.body?.turnos);
        return res.status(201).json(resultado);
    } catch (error) {
        const estado = Number.isInteger(error?.estado) && error.estado >= 400 && error.estado <= 599
            ? error.estado
            : 500;
        const indeterminado = error?.resultado_indeterminado === true;
        const indice = Number.isSafeInteger(error?.indice_asignacion) ? error.indice_asignacion : null;
        const mensaje = estado === 500
            ? (indeterminado
                ? 'No se pudo determinar el resultado del lote. Consultá los turnos antes de repetir la operación.'
                : 'No se pudo completar la asignación masiva. No se guardó ningún turno.')
            : (typeof error.message === 'string' ? error.message : 'La asignación no cumple las reglas del sistema.');
        const respuesta = {
            error: indice ? `Asignación ${indice}: ${mensaje}` : mensaje,
            politica: 'todo_o_nada',
            total_solicitados: Number.isSafeInteger(error?.total_solicitados)
                ? error.total_solicitados
                : (Array.isArray(req.body?.turnos) ? req.body.turnos.length : 0),
            total_creados: indeterminado ? null : 0,
            resultado_indeterminado: indeterminado,
        };
        if (indice) {
            respuesta.indice_asignacion = indice;
        }
        if (estado === 500) {
            console.error('No se pudo completar una asignación masiva.');
        }
        return res.status(estado).json(respuesta);
    }
}

module.exports = { crearAsignacionesMasivas };
