function crearError(mensaje, estado = 400) {
    const error = new Error(mensaje);
    error.estado = estado;
    return error;
}

module.exports = { crearError };
