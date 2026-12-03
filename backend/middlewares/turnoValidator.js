
function validarTurno(req, res, next) {

    const {
        fecha_turno,
        hora_turno,
        medio_solicitado,
        dni_paciente,
        id_practica,
        id_equipo,
        matricula_medico,
        id_disponibilidad
    } = req.body || {};

    // Verificar campos obligatorios
    if (
        !fecha_turno ||
        !hora_turno ||
        !medio_solicitado ||
        !dni_paciente ||
        !id_practica ||
        !id_equipo ||
        !matricula_medico ||
        !id_disponibilidad
    ) {
        return res.status(400).json({
            error: 'Faltan campos obligatorios para crear el turno'
        });
    }

    // Verificar medio de solicitud
    const mediosPermitidos = [
        'Teléfono',
        'Correo electrónico',
        'Web'
    ];

    if (!mediosPermitidos.includes(medio_solicitado)) {
        return res.status(400).json({
            error: 'Medio de solicitud no permitido'
        });
    }
    

    // Validación adicional:
    // Los identificadores deben ser enteros positivos

    const identificadores = {
        dni_paciente,
        id_practica,
        id_equipo,
        matricula_medico,
        id_disponibilidad
    };

    for (const [campo, valor] of Object.entries(identificadores)) {

        if (
            typeof valor !== 'number' ||
            !Number.isSafeInteger(valor) ||
            valor <= 0
        ) {
            return res.status(400).json({
                error: `El campo ${campo} debe ser un número entero positivo`
            });
        }
    }



    // Si las validaciones son correctas,
    // continuar hacia el controlador
    next();
}

module.exports = validarTurno;
