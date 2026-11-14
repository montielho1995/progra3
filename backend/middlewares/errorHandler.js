
function errorHandler(err, req, res, next) {

    console.error('Error detectado:', err);

    const estado = Number.isInteger(err.estado) &&
        err.estado >= 400 &&
        err.estado <= 599
        ? err.estado
        : 500;

    const mensaje = estado === 500
        ? 'Error interno del servidor'
        : err.message;

    return res.status(estado).json({
        error: mensaje
    });
}

module.exports = errorHandler;
