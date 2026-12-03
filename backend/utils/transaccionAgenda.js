const db = require('../config/database');
const { crearError } = require('./errores');

const NOMBRE_BLOQUEO = 'consultorio_reservas';

// Todas las escrituras de agenda comparten el mismo bloqueo de MySQL.
// Es deliberadamente global y compatible con las operaciones de agenda existentes.
async function conTransaccionAgenda(operacion) {
    let conexion;
    let bloqueo = false;
    let transaccion = false;
    let descartar = false;
    let confirmando = false;
    try {
        conexion = await db.getConnection();
        const [[resultado]] = await conexion.execute(
            'SELECT GET_LOCK(?, ?) AS obtenido', [NOMBRE_BLOQUEO, 10]
        );
        if (Number(resultado.obtenido) !== 1) {
            throw crearError('La agenda está siendo actualizada. Intentá nuevamente.', 503);
        }
        bloqueo = true;
        await conexion.beginTransaction();
        transaccion = true;
        const resultadoOperacion = await operacion(conexion);
        confirmando = true;
        await conexion.commit();
        confirmando = false;
        transaccion = false;
        return resultadoOperacion;
    } catch (error) {
        // Si se pierde la conexión durante COMMIT no se puede afirmar al
        // cliente si el servidor alcanzó a confirmar. Se debe consultar el estado.
        if (confirmando) {
            error.resultado_indeterminado = true;
            descartar = true;
        }
        if (conexion && transaccion) {
            try {
                await conexion.rollback();
                transaccion = false;
            } catch {
                // Una conexión cuya limpieza falló no vuelve al pool.
                descartar = true;
                error.resultado_indeterminado = true;
                console.error('No se pudo revertir la operación; se descarta la conexión.');
            }
        }
        throw error;
    } finally {
        if (conexion) {
            if (bloqueo && !descartar) {
                try {
                    const [[liberacion]] = await conexion.execute(
                        'SELECT RELEASE_LOCK(?) AS liberado', [NOMBRE_BLOQUEO]
                    );
                    if (Number(liberacion.liberado) !== 1) descartar = true;
                } catch {
                    descartar = true;
                }
            }
            // Desconectar también libera los bloqueos de sesión en MySQL.
            if (descartar) conexion.destroy();
            else conexion.release();
        }
    }
}

module.exports = { conTransaccionAgenda };
