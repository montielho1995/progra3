function errorHandler(err, req, res, next) {
    console.error('Error detectado:', err);
    const jsonInvalido = err.type === 'entity.parse.failed';
    const estado = Number.isInteger(err.estado) && err.estado >= 400 && err.estado <= 599
        ? err.estado : jsonInvalido ? 400 : 500;
    const indeterminado = err.resultado_indeterminado === true;
    const mensaje = jsonInvalido ? 'El cuerpo de la petición debe ser JSON válido.'
        : estado === 500
            ? (indeterminado
                ? 'No se pudo determinar el resultado. Consultá el estado antes de repetir la operación.'
                : 'Error interno del servidor')
            : err.message;
    const respuesta = { error: mensaje };
    if (indeterminado) respuesta.resultado_indeterminado = true;
    return res.status(estado).json(respuesta);
}

module.exports = errorHandler;
