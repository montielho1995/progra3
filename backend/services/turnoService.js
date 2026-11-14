
const db = require('../config/database');


function crearError(mensaje, estado = 400) {
    const error = new Error(mensaje);
    error.estado = estado;
    return error;
}


async function verificarPaciente(conexion, dniPaciente) {

    const [pacientes] = await conexion.execute(
        'SELECT dni_paciente FROM paciente WHERE dni_paciente = ?',
        [dniPaciente]
    );

    if (pacientes.length === 0) {
        throw crearError(
            'El paciente no está registrado',
            400
        );
    }

    return pacientes[0];
}


async function verificarPractica(conexion, idPractica, inicio, cierre) {

    const [practicas] = await conexion.execute(
        'SELECT id_servicio, duracion FROM practica WHERE id_practica = ?',
        [idPractica]
    );

    // Comprobar que la práctica exista
    if (practicas.length === 0) {
        throw crearError(
            'La práctica no existe',
            400
        );
    }

    const { id_servicio, duracion } = practicas[0];

    // Calcular la hora de finalización en minutos
    const fin = inicio + duracion;

    // Verificar que la práctica termine dentro del horario
    if (duracion <= 0 || fin > cierre) {
        throw crearError(
            'La práctica excede el horario de atención',
            400
        );
    }

    return {
        id_servicio,
        duracion,
        fin
    };
}



async function verificarMedico(
    conexion,
    matriculaMedico,
    idPractica,
    idServicio
) {
    const [medicos] = await conexion.execute(`
        SELECT m.matricula_medico
        FROM medico m
        INNER JOIN practica_medico pm
            ON pm.matricula_medico = m.matricula_medico
        WHERE m.matricula_medico = ?
          AND pm.id_practica = ?
          AND m.id_servicio = ?
    `, [matriculaMedico, idPractica, idServicio]);

    if (medicos.length === 0) {
        throw crearError(
            'El médico no está habilitado para esta práctica',
            400
        );
    }

    return medicos[0];
}



async function verificarEquipo(
    conexion,
    idEquipo,
    idPractica,
    idServicio
) {
    const [equipos] = await conexion.execute(`
        SELECT e.id_equipo
        FROM equipo e
        INNER JOIN practica_equipo pe
            ON pe.id_equipo = e.id_equipo
        WHERE e.id_equipo = ?
          AND pe.id_practica = ?
          AND e.id_servicio = ?
    `, [idEquipo, idPractica, idServicio]);

    if (equipos.length === 0) {
        throw crearError(
            'El equipo no es compatible con la práctica',
            400
        );
    }

    return equipos[0];
}



async function verificarDisponibilidad(
    conexion,
    idDisponibilidad,
    matriculaMedico,
    dia,
    inicio,
    fin
) {
    const [disponibilidades] = await conexion.execute(`
        SELECT d.dia, d.hora_desde, d.hora_hasta
        FROM disponibilidad d
        INNER JOIN medico_disponibilidad md
            ON md.id_disponibilidad = d.id_disponibilidad
        WHERE d.id_disponibilidad = ?
          AND md.matricula_medico = ?
    `, [idDisponibilidad, matriculaMedico]);

    if (disponibilidades.length === 0) {
        throw crearError(
            'El médico no tiene esa disponibilidad',
            400
        );
    }

    const disponibilidad = disponibilidades[0];

    // Convertir una hora HH:mm:ss a minutos
    const convertirMinutos = (hora) => {
        const [horas, minutos] = String(hora)
            .split(':')
            .map(Number);

        return horas * 60 + minutos;
    };

    if (
        disponibilidad.dia !== dia ||
        inicio < convertirMinutos(disponibilidad.hora_desde) ||
        fin > convertirMinutos(disponibilidad.hora_hasta)
    ) {
        throw crearError(
            'El turno está fuera de la disponibilidad médica',
            400
        );
    }

    return disponibilidad;
}



async function verificarSuperposiciones(
    conexion,
    fechaTurno,
    idEquipo,
    matriculaMedico,
    dniPaciente,
    inicio,
    fin
) {
    const [ocupados] = await conexion.execute(`
        SELECT
            t.id_turno,
            t.dni_paciente,
            t.id_equipo,
            r.matricula_medico
        FROM turno t
        INNER JOIN practica p
            ON p.id_practica = t.id_practica
        LEFT JOIN registra r
            ON r.id_turno = t.id_turno
        WHERE t.fecha_turno = ?
          AND t.estado_turno IN ('Reservado', 'Confirmado')
          AND (
              t.id_equipo = ?
              OR r.matricula_medico = ?
              OR t.dni_paciente = ?
          )
          AND TIME_TO_SEC(t.hora_turno) < ?
          AND TIME_TO_SEC(t.hora_turno)
                + p.duracion * 60 > ?
        LIMIT 1
    `, [
        fechaTurno,
        idEquipo,
        matriculaMedico,
        dniPaciente,
        Math.round(fin * 60),
        Math.round(inicio * 60)
    ]);

    if (ocupados.length > 0) {
        const conflicto = ocupados[0];

        if (String(conflicto.dni_paciente) === String(dniPaciente)) {
            throw crearError(
                'El paciente ya tiene un turno superpuesto',
                409
            );
        }

        throw crearError(
            'El médico o el equipo ya tiene un turno superpuesto',
            409
        );
    }

    return true;
}


async function insertarTurno(conexion, datosTurno) {

    const {
        fecha_turno,
        hora_turno,
        medio_solicitado,
        dni_paciente,
        id_practica,
        id_equipo,
        matricula_medico,
        id_disponibilidad
    } = datosTurno;

    // 1. Insertar el turno en la base de datos
    const [resultado] = await conexion.execute(`
        INSERT INTO turno (
            fecha_turno,
            hora_turno,
            medio_solicitado,
            estado_turno,
            fecha_confirmacion,
            medico_confirmacion,
            dni_paciente,
            id_practica,
            id_equipo,
            id_disponibilidad
        )
        VALUES (?, ?, ?, 'Reservado', NULL, NULL, ?, ?, ?, ?)
    `, [
        fecha_turno,
        hora_turno,
        medio_solicitado,
        dni_paciente,
        id_practica,
        id_equipo,
        id_disponibilidad
    ]);

    // 2. Obtener el identificador generado
    const idTurno = resultado.insertId;

    // 3. Asociar el médico al turno
    await conexion.execute(`
        INSERT INTO registra (
            matricula_medico,
            id_turno,
            id_disponibilidad
        )
        VALUES (?, ?, ?)
    `, [
        matricula_medico,
        idTurno,
        id_disponibilidad
    ]);

    // 4. Devolver los datos del turno creado
    return {
        mensaje: 'Turno creado correctamente',
        id_turno: idTurno,
        estado_turno: 'Reservado'
    };
}


// ========================================
// OBTENER TODOS LOS TURNOS
// ========================================

async function obtenerTodos() {

    const [turnos] = await db.query(`
        SELECT *
        FROM turno
        ORDER BY fecha_turno, hora_turno
    `);

    return turnos;
}


async function obtenerMisTurnosMedico(idUsuario) {

    const [turnos] = await db.query(`
        SELECT DISTINCT
            t.id_turno,
            t.fecha_turno,
            t.hora_turno,
            t.estado_turno
        FROM turno AS t
        INNER JOIN registra AS r
            ON t.id_turno = r.id_turno
        INNER JOIN medico AS m
            ON r.matricula_medico = m.matricula_medico
        WHERE m.id_usuario = ?
        ORDER BY t.fecha_turno, t.hora_turno
    `, [idUsuario]);

    return turnos;
}



async function obtenerPorId(id) {

    const [turnos] = await db.execute(
        `
        SELECT
            t.*,
            r.matricula_medico
        FROM turno t
        LEFT JOIN registra r
            ON r.id_turno = t.id_turno
        WHERE t.id_turno = ?
        `,
        [id]
    );

    return turnos[0] || null;
}



async function crear(datosTurno) {
    let conexion;
    let bloqueo = false;
    let transaccion = false;

    try {
        const {
            fecha_turno,
            hora_turno,
            medio_solicitado,
            dni_paciente,
            id_practica,
            id_equipo,
            matricula_medico,
            id_disponibilidad
        } = datosTurno;

        // 1. Validar campos obligatorios
        const campos = [
            fecha_turno, hora_turno, medio_solicitado,
            dni_paciente, id_practica, id_equipo,
            matricula_medico, id_disponibilidad
        ];

        if (campos.some(valor =>
            valor === undefined ||
            valor === null ||
            valor === ''
        )) {
            throw crearError('Faltan campos obligatorios', 400);
        }

        // 2. Validar identificadores
        const ids = [
            dni_paciente, id_practica, id_equipo,
            matricula_medico, id_disponibilidad
        ];

        if (ids.some(id =>
            !Number.isSafeInteger(Number(id)) ||
            Number(id) <= 0
        )) {
            throw crearError(
                'Los identificadores deben ser enteros positivos',
                400
            );
        }

        // 3. Validar medio de solicitud
        if (![
            'Teléfono',
            'Correo electrónico',
            'Web'
        ].includes(medio_solicitado)) {
            throw crearError(
                'Medio de solicitud no permitido',
                400
            );
        }

        // 4. Validar fecha y hora
        if (
            typeof fecha_turno !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(fecha_turno) ||
            typeof hora_turno !== 'string' ||
            !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(hora_turno)
        ) {
            throw crearError(
                'Formato de fecha u hora inválido',
                400
            );
        }

        const fecha = new Date(fecha_turno + 'T00:00:00Z');

        if (
            Number.isNaN(fecha.getTime()) ||
            fecha.toISOString().slice(0, 10) !== fecha_turno
        ) {
            throw crearError('La fecha no es válida', 400);
        }

        const hoy = new Date().toLocaleDateString('en-CA', {
            timeZone: 'America/Argentina/Buenos_Aires',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });

        if (fecha_turno < hoy) {
            throw crearError(
                'No se permiten turnos en fechas anteriores',
                400
            );
        }

        // 5. Validar horario de atención
        const dias = [
            'Domingo', 'Lunes', 'Martes', 'Miércoles',
            'Jueves', 'Viernes', 'Sábado'
        ];

        const diaNumero = fecha.getUTCDay();
        const dia = dias[diaNumero];

        const [horas, minutosHora] = hora_turno
            .split(':')
            .map(Number);

        const inicio = horas * 60 + minutosHora;
        const cierre = diaNumero === 6
            ? 14 * 60
            : 20 * 60;

        if (
            diaNumero === 0 ||
            inicio < 8 * 60 ||
            inicio >= cierre
        ) {
            throw crearError(
                'Fuera del horario de atención',
                400
            );
        }

        // 6. Obtener conexión MySQL
        conexion = await db.getConnection();

        // 7. Bloquear reservas simultáneas
        const [[lock]] = await conexion.query(
            "SELECT GET_LOCK('consultorio_reservas', 10) AS obtenido"
        );

        if (lock.obtenido !== 1) {
            throw crearError(
                'Sistema ocupado. Intentá nuevamente',
                503
            );
        }

        bloqueo = true;

        // 8. Iniciar transacción
        await conexion.beginTransaction();
        transaccion = true;

        // 9. Verificar paciente
        await verificarPaciente(conexion, dni_paciente);

        // 10. Verificar práctica y duración
        const { id_servicio, fin } = await verificarPractica(
            conexion,
            id_practica,
            inicio,
            cierre
        );

        // 11. Verificar médico
        await verificarMedico(
            conexion,
            matricula_medico,
            id_practica,
            id_servicio
        );

        // 12. Verificar equipo
        await verificarEquipo(
            conexion,
            id_equipo,
            id_practica,
            id_servicio
        );

        // 13. Verificar disponibilidad médica
        await verificarDisponibilidad(
            conexion,
            id_disponibilidad,
            matricula_medico,
            dia,
            inicio,
            fin
        );

        // 14. Verificar superposiciones
        
        await verificarSuperposiciones(
        conexion,
        fecha_turno,
        id_equipo,
        matricula_medico,
        dni_paciente,
        inicio,
        fin
        );


        // 15. Insertar turno y asociar médico
        const resultado = await insertarTurno(
            conexion,
            datosTurno
        );

        // 16. Confirmar transacción
        await conexion.commit();
        transaccion = false;

        return resultado;

    } catch (error) {
        throw error;

    } finally {
        // Revertir cambios si algo falló
        if (conexion) {
            try {
                if (transaccion) {
                    await conexion.rollback();
                }
            } finally {
                try {
                    if (bloqueo) {
                        await conexion.query(
                            "SELECT RELEASE_LOCK('consultorio_reservas')"
                        );
                    }
                } finally {
                    conexion.release();
                }
            }
        }
    }
}


// ========================================
// EXPORTAR FUNCIONES
// ========================================



async function obtenerMisTurnosPaciente(idUsuario) {

    const [turnos] = await db.query(`
        SELECT
            t.id_turno,
            t.fecha_turno,
            t.hora_turno,
            t.estado_turno
        FROM turno AS t
        INNER JOIN paciente AS p
            ON t.dni_paciente = p.dni_paciente
        WHERE p.id_usuario = ?
        ORDER BY t.fecha_turno, t.hora_turno
    `, [idUsuario]);

    return turnos;
}


module.exports = {
    obtenerTodos,
    obtenerPorId,
    crear,
    obtenerMisTurnosMedico,
};

