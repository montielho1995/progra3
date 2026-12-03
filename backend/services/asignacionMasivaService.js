const { conTransaccionAgenda } = require('../utils/transaccionAgenda');
const { crearError } = require('../utils/errores');
const { crearEnConexion } = require('./turnoService');

const MAX_ASIGNACIONES = 50;
const POLITICA = 'todo_o_nada';

function errorDeLote(error, totalSolicitados, indiceAsignacion) {
    const estado = Number.isInteger(error?.estado) && error.estado >= 400 && error.estado <= 599
        ? error.estado
        : 500;
    const indeterminado = error?.resultado_indeterminado === true;
    const mensaje = estado === 500
        ? (indeterminado
            ? 'No se pudo determinar el resultado del lote. Consultá los turnos antes de repetir la operación.'
            : 'No se pudo completar la asignación masiva. No se guardó ningún turno.')
        : (typeof error.message === 'string' ? error.message : 'La asignación no cumple las reglas del sistema.');
    const publico = crearError(mensaje, estado);
    publico.total_solicitados = totalSolicitados;
    publico.total_creados = indeterminado ? null : 0;
    publico.resultado_indeterminado = indeterminado;
    if (Number.isSafeInteger(indiceAsignacion)) {
        publico.indice_asignacion = indiceAsignacion;
    }
    return publico;
}

async function asignarTurnosMasivos(turnos) {
    const totalSolicitados = Array.isArray(turnos) ? turnos.length : 0;

    if (!Array.isArray(turnos) || totalSolicitados === 0) {
        throw errorDeLote(crearError('Ingresá al menos una asignación en el arreglo turnos.', 400), totalSolicitados);
    }
    if (totalSolicitados > MAX_ASIGNACIONES) {
        throw errorDeLote(crearError(`Se permiten hasta ${MAX_ASIGNACIONES} asignaciones por operación.`, 400), totalSolicitados);
    }

    try {
        // Una conexión, un bloqueo y una transacción para todo el lote.
        // Las consultas del alta ven las inserciones previas de esta misma transacción.
        const creados = await conTransaccionAgenda(async (conexion) => {
            const resultados = [];
            for (let indice = 0; indice < totalSolicitados; indice += 1) {
                const turno = turnos[indice];
                try {
                    if (!turno || typeof turno !== 'object' || Array.isArray(turno)) {
                        throw crearError('Cada asignación debe ser un objeto con los datos del turno.', 400);
                    }
                    // Reutilizar la validación y escritura del alta sin abrir otra transacción.
                    const creado = await crearEnConexion(conexion, turno);
                    resultados.push({
                        ...creado,
                        indice_asignacion: indice + 1,
                    });
                } catch (error) {
                    throw errorDeLote(error, totalSolicitados, indice + 1);
                }
            }
            return resultados;
        });

        // La respuesta de éxito se construye después de que el helper confirmó el COMMIT.
        return {
            mensaje: 'Todas las asignaciones se registraron correctamente.',
            politica: POLITICA,
            total_solicitados: totalSolicitados,
            total_creados: creados.length,
            turnos: creados,
        };
    } catch (error) {
        // Ante conflicto o error, el helper revierte también las altas anteriores del lote.
        throw errorDeLote(error, totalSolicitados, error?.indice_asignacion);
    }
}

module.exports = { asignarTurnosMasivos, MAX_ASIGNACIONES };
