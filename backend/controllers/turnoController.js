
const db = require('../config/database');
const turnoService = require('../services/turnoService');

// ======================================================
// CONSTANTES Y FUNCIONES AUXILIARES
// ======================================================

const DIAS = [
    'Domingo',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado'
];

const HORAS = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function minutos(hora) {
    const [h, m, s = 0] = String(hora).split(':').map(Number);
    return h * 60 + m + s / 60;
}

function formatearHora(totalMinutos) {
    const horas = Math.floor(totalMinutos / 60);
    const mins = Math.floor(totalMinutos % 60);

    return (
        String(horas).padStart(2, '0') +
        ':' +
        String(mins).padStart(2, '0')
    );
}

function esIdValido(valor) {
    return (
        valor !== undefined &&
        valor !== null &&
        valor !== '' &&
        Number.isSafeInteger(Number(valor)) &&
        Number(valor) > 0
    );
}

function fechaValida(fecha) {
    if (
        typeof fecha !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {
        return false;
    }

    const objeto = new Date(fecha + 'T00:00:00Z');

    return (
        !Number.isNaN(objeto.getTime()) &&
        objeto.toISOString().slice(0, 10) === fecha
    );
}

function fechaHoyArgentina() {
    const partes = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Argentina/Buenos_Aires',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());

    const obtener = tipo =>
        partes.find(parte => parte.type === tipo).value;

    return (
        obtener('year') +
        '-' +
        obtener('month') +
        '-' +
        obtener('day')
    );
}

function fechaSQL(valor) {
    if (valor instanceof Date) {
        return valor.toISOString().slice(0, 10);
    }

    return String(valor).slice(0, 10);
}

async function liberarConexion(
    conexion,
    transaccion,
    bloqueo
) {
    if (!conexion) {
        return;
    }

    try {
        if (transaccion) {
            await conexion.rollback();
        }
    } catch (error) {
        console.error('Error al revertir transacción:', error);
    }

    try {
        if (bloqueo) {
            await conexion.query(
                "SELECT RELEASE_LOCK('consultorio_reservas')"
            );
        }
    } catch (error) {
        console.error('Error al liberar bloqueo:', error);
    }

    conexion.release();
}

// ======================================================
// 1. OBTENER TODOS LOS TURNOS
// ======================================================

async function obtenerTurnos(req, res) {
    try {
        const turnos = await turnoService.obtenerTodos();

        return res.status(200).json(turnos);

    } catch (error) {
        console.error('Error al obtener turnos:', error);

        return res.status(500).json({
            error: 'Error al obtener los turnos'
        });
    }
}

// ======================================================
// 2. CONSULTAR HORARIOS DISPONIBLES
// Función interna compartida por ambas rutas
// ======================================================

async function consultarDisponibilidad(
    req,
    res,
    datos,
    turnoExcluido = 0
) {
    try {
        const {
            fecha,
            id_practica,
            matricula_medico,
            id_equipo
        } = datos;

        if (
            !esIdValido(id_practica) ||
            !esIdValido(matricula_medico) ||
            !esIdValido(id_equipo)
        ) {
            return res.status(400).json({
                error: 'Los identificadores deben ser enteros positivos'
            });
        }

        if (!fechaValida(fecha)) {
            return res.status(400).json({
                error: 'La fecha no es válida o tiene un formato incorrecto'
            });
        }

        if (fecha < fechaHoyArgentina()) {
            return res.status(400).json({
                error: 'No se pueden consultar fechas anteriores'
            });
        }

        const fechaObjeto = new Date(fecha + 'T00:00:00Z');
        const diaNumero = fechaObjeto.getUTCDay();

        if (diaNumero === 0) {
            return res.status(200).json({
                fecha,
                horarios_disponibles: []
            });
        }

        const dia = DIAS[diaNumero];

        // Consultar práctica
        const [practicas] = await db.execute(
            `SELECT id_servicio, duracion
             FROM practica
             WHERE id_practica = ?`,
            [id_practica]
        );

        if (practicas.length === 0) {
            return res.status(404).json({
                error: 'La práctica no existe'
            });
        }

        const { id_servicio, duracion } = practicas[0];
        const duracionMinutos = Number(duracion);

        if (
            !Number.isFinite(duracionMinutos) ||
            duracionMinutos <= 0
        ) {
            return res.status(400).json({
                error: 'La práctica tiene una duración inválida'
            });
        }

        // Verificar médico habilitado
        const [medicos] = await db.execute(`
            SELECT m.matricula_medico
            FROM medico m
            INNER JOIN practica_medico pm
                ON pm.matricula_medico = m.matricula_medico
            WHERE m.matricula_medico = ?
              AND pm.id_practica = ?
              AND m.id_servicio = ?
        `, [
            matricula_medico,
            id_practica,
            id_servicio
        ]);

        if (medicos.length === 0) {
            return res.status(400).json({
                error: 'El médico no está habilitado para esta práctica'
            });
        }

        // Verificar equipo compatible
        const [equipos] = await db.execute(`
            SELECT e.id_equipo
            FROM equipo e
            INNER JOIN practica_equipo pe
                ON pe.id_equipo = e.id_equipo
            WHERE e.id_equipo = ?
              AND pe.id_practica = ?
              AND e.id_servicio = ?
        `, [
            id_equipo,
            id_practica,
            id_servicio
        ]);

        if (equipos.length === 0) {
            return res.status(400).json({
                error: 'El equipo no es compatible con la práctica'
            });
        }

        // Disponibilidad del médico
        const [disponibilidades] = await db.execute(`
            SELECT
                d.id_disponibilidad,
                d.hora_desde,
                d.hora_hasta
            FROM disponibilidad d
            INNER JOIN medico_disponibilidad md
                ON md.id_disponibilidad = d.id_disponibilidad
            WHERE md.matricula_medico = ?
              AND d.dia = ?
        `, [
            matricula_medico,
            dia
        ]);

        // Turnos ocupados.
        // La ruta pública usa turnoExcluido = 0.
        // La ruta protegida puede excluir el turno editado.
        const [ocupados] = await db.execute(`
            SELECT
                t.hora_turno,
                p.duracion
            FROM turno t
            INNER JOIN practica p
                ON p.id_practica = t.id_practica
            LEFT JOIN registra r
                ON r.id_turno = t.id_turno
            WHERE t.fecha_turno = ?
              AND t.estado_turno IN ('Reservado', 'Confirmado')
              AND t.id_turno <> ?
              AND (
                  t.id_equipo = ?
                  OR r.matricula_medico = ?
              )
        `, [
            fecha,
            turnoExcluido,
            id_equipo,
            matricula_medico
        ]);

        const apertura = 8 * 60;
        const cierre = diaNumero === 6
            ? 14 * 60
            : 20 * 60;

        const horarios = [];
        const vistos = new Set();

        for (const disponibilidad of disponibilidades) {
            const desde = Math.max(
                apertura,
                minutos(disponibilidad.hora_desde)
            );

            const hasta = Math.min(
                cierre,
                minutos(disponibilidad.hora_hasta)
            );

            const primerInicio = Math.ceil(desde / 30) * 30;

            for (
                let inicio = primerInicio;
                inicio + duracionMinutos <= hasta;
                inicio += 30
            ) {
                const fin = inicio + duracionMinutos;

                const haySuperposicion = ocupados.some(turno => {
                    const ocupadoDesde = minutos(
                        turno.hora_turno
                    );

                    const ocupadoHasta =
                        ocupadoDesde + Number(turno.duracion);

                    return (
                        inicio < ocupadoHasta &&
                        fin > ocupadoDesde
                    );
                });

                if (haySuperposicion) {
                    continue;
                }

                const hora = formatearHora(inicio);

                if (vistos.has(hora)) {
                    continue;
                }

                vistos.add(hora);

                horarios.push({
                    hora_inicio: hora,
                    hora_fin: formatearHora(fin),
                    id_disponibilidad:
                        disponibilidad.id_disponibilidad
                });
            }
        }

        horarios.sort((a, b) =>
            a.hora_inicio.localeCompare(b.hora_inicio)
        );

        return res.status(200).json({
            fecha,
            id_practica: Number(id_practica),
            matricula_medico: Number(matricula_medico),
            id_equipo: Number(id_equipo),
            duracion_minutos: duracionMinutos,
            horarios_disponibles: horarios
        });

    } catch (error) {
        console.error(
            'Error al consultar disponibilidad:',
            error
        );

        return res.status(500).json({
            error: 'No se pudieron consultar los horarios disponibles'
        });
    }
}

// ======================================================
// 3. DISPONIBILIDAD PÚBLICA
// No permite excluir turnos
// ======================================================

async function obtenerHorariosDisponibles(req, res) {
    const {
        fecha,
        id_practica,
        matricula_medico,
        id_equipo,
        id_turno_excluir
    } = req.query;

    if (id_turno_excluir !== undefined) {
        return res.status(403).json({
            error: 'La exclusión de turnos requiere autorización'
        });
    }

    return consultarDisponibilidad(
        req,
        res,
        {
            fecha,
            id_practica,
            matricula_medico,
            id_equipo
        },
        0
    );
}

// ======================================================
// 4. DISPONIBILIDAD PARA MODIFICAR UN TURNO
// Debe utilizarse únicamente con ruta protegida
// ======================================================

async function obtenerDisponibilidadModificacion(req, res) {
    try {
        const id = Number(req.params.id);
        const { fecha } = req.query;

        if (!esIdValido(id)) {
            return res.status(400).json({
                error: 'El ID del turno no es válido'
            });
        }

        // Obtener los datos originales desde MySQL
        const turno = await turnoService.obtenerPorId(id);

        if (!turno) {
            return res.status(404).json({
                error: 'Turno no encontrado'
            });
        }

        if (
            turno.estado_turno !== 'Reservado' &&
            turno.estado_turno !== 'Confirmado'
        ) {
            return res.status(409).json({
                error: 'Este turno no se puede modificar'
            });
        }

        if (!esIdValido(turno.matricula_medico)) {
            return res.status(400).json({
                error: 'El turno no tiene un médico válido'
            });
        }

        return consultarDisponibilidad(
            req,
            res,
            {
                fecha,
                id_practica: turno.id_practica,
                matricula_medico: turno.matricula_medico,
                id_equipo: turno.id_equipo
            },
            id
        );

    } catch (error) {
        console.error(
            'Error al consultar disponibilidad de modificación:',
            error
        );

        return res.status(500).json({
            error: 'No se pudo consultar la disponibilidad'
        });
    }
}

// ======================================================
// 5. OBTENER TURNO POR ID
// ======================================================

async function obtenerTurnoPorId(req, res) {
    try {
        const id = Number(req.params.id);

        if (!esIdValido(id)) {
            return res.status(400).json({
                error: 'El ID debe ser un número entero positivo'
            });
        }

        const turno = await turnoService.obtenerPorId(id);

        if (!turno) {
            return res.status(404).json({
                error: 'Turno no encontrado'
            });
        }

        return res.status(200).json(turno);

    } catch (error) {
        console.error('Error al buscar turno:', error);

        return res.status(500).json({
            error: 'Error al obtener el turno'
        });
    }
}

// ======================================================
// 6. CREAR TURNO
// ======================================================

async function crearTurno(req, res, next) {
    try {
        const resultado = await turnoService.crear(req.body);

        return res.status(201).json(resultado);

    } catch (error) {
        return next(error);
    }
}

// ======================================================
// 7. MODIFICAR TURNO
// ======================================================

async function modificarTurno(req, res) {
    let conexion;
    let bloqueo = false;
    let transaccion = false;

    try {
        const id = Number(req.params.id);

        if (!esIdValido(id)) {
            return res.status(400).json({
                error: 'El ID debe ser un número entero positivo'
            });
        }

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

        const campos = [
            fecha_turno,
            hora_turno,
            medio_solicitado,
            dni_paciente,
            id_practica,
            id_equipo,
            matricula_medico,
            id_disponibilidad
        ];

        if (campos.some(valor =>
            valor === undefined ||
            valor === null ||
            valor === ''
        )) {
            return res.status(400).json({
                error: 'Faltan campos obligatorios'
            });
        }

        if (
            !esIdValido(dni_paciente) ||
            !esIdValido(id_practica) ||
            !esIdValido(id_equipo) ||
            !esIdValido(matricula_medico) ||
            !esIdValido(id_disponibilidad)
        ) {
            return res.status(400).json({
                error: 'Los identificadores deben ser enteros positivos'
            });
        }

        if (
            ![
                'Teléfono',
                'Correo electrónico',
                'Web'
            ].includes(medio_solicitado)
        ) {
            return res.status(400).json({
                error: 'Medio de solicitud no permitido'
            });
        }

        if (
            !fechaValida(fecha_turno) ||
            typeof hora_turno !== 'string' ||
            !HORAS.test(hora_turno)
        ) {
            return res.status(400).json({
                error: 'Formato de fecha u hora inválido'
            });
        }

        if (fecha_turno < fechaHoyArgentina()) {
            return res.status(400).json({
                error: 'No se permiten turnos en fechas anteriores'
            });
        }

        const fechaObjeto = new Date(
            fecha_turno + 'T00:00:00Z'
        );

        const diaNumero = fechaObjeto.getUTCDay();
        const dia = DIAS[diaNumero];
        const inicio = minutos(hora_turno);

        const cierre = diaNumero === 6
            ? 14 * 60
            : 20 * 60;

        if (
            diaNumero === 0 ||
            inicio < 480 ||
            inicio >= cierre
        ) {
            return res.status(400).json({
                error: 'Fuera del horario de atención'
            });
        }

        conexion = await db.getConnection();

        const [[lock]] = await conexion.query(
            "SELECT GET_LOCK('consultorio_reservas', 10) AS obtenido"
        );

        if (lock.obtenido !== 1) {
            return res.status(503).json({
                error: 'Sistema ocupado. Intentá nuevamente'
            });
        }

        bloqueo = true;

        await conexion.beginTransaction();
        transaccion = true;

        // Buscar turno original
        const [turnos] = await conexion.execute(
            `SELECT *
             FROM turno
             WHERE id_turno = ?
             FOR UPDATE`,
            [id]
        );

        if (turnos.length === 0) {
            return res.status(404).json({
                error: 'Turno no encontrado'
            });
        }

        const turnoAnterior = turnos[0];

        if (turnoAnterior.estado_turno === 'Cancelado') {
            return res.status(409).json({
                error: 'No se puede modificar un turno cancelado'
            });
        }

        // Verificar paciente
        const [pacientes] = await conexion.execute(
            `SELECT dni_paciente
             FROM paciente
             WHERE dni_paciente = ?`,
            [dni_paciente]
        );

        if (pacientes.length === 0) {
            return res.status(400).json({
                error: 'El paciente no está registrado'
            });
        }

        // Consultar práctica
        const [practicas] = await conexion.execute(
            `SELECT id_servicio, duracion
             FROM practica
             WHERE id_practica = ?`,
            [id_practica]
        );

        if (practicas.length === 0) {
            return res.status(400).json({
                error: 'La práctica no existe'
            });
        }

        const { id_servicio, duracion } = practicas[0];
        const duracionMinutos = Number(duracion);
        const fin = inicio + duracionMinutos;

        if (
            !Number.isFinite(duracionMinutos) ||
            duracionMinutos <= 0 ||
            fin > cierre
        ) {
            return res.status(400).json({
                error: 'La práctica excede el horario de atención'
            });
        }

        // Verificar médico habilitado
        const [medicos] = await conexion.execute(`
            SELECT m.matricula_medico
            FROM medico m
            INNER JOIN practica_medico pm
                ON pm.matricula_medico = m.matricula_medico
            WHERE m.matricula_medico = ?
              AND pm.id_practica = ?
              AND m.id_servicio = ?
        `, [
            matricula_medico,
            id_practica,
            id_servicio
        ]);

        if (medicos.length === 0) {
            return res.status(400).json({
                error: 'El médico no está habilitado para esta práctica'
            });
        }

        // Verificar equipo compatible
        const [equipos] = await conexion.execute(`
            SELECT e.id_equipo
            FROM equipo e
            INNER JOIN practica_equipo pe
                ON pe.id_equipo = e.id_equipo
            WHERE e.id_equipo = ?
              AND pe.id_practica = ?
              AND e.id_servicio = ?
        `, [
            id_equipo,
            id_practica,
            id_servicio
        ]);

        if (equipos.length === 0) {
            return res.status(400).json({
                error: 'El equipo no es compatible con la práctica'
            });
        }

        // Verificar disponibilidad médica
        const [disponibilidades] = await conexion.execute(`
            SELECT
                d.dia,
                d.hora_desde,
                d.hora_hasta
            FROM disponibilidad d
            INNER JOIN medico_disponibilidad md
                ON md.id_disponibilidad = d.id_disponibilidad
            WHERE d.id_disponibilidad = ?
              AND md.matricula_medico = ?
        `, [
            id_disponibilidad,
            matricula_medico
        ]);

        if (disponibilidades.length === 0) {
            return res.status(400).json({
                error: 'El médico no tiene esa disponibilidad'
            });
        }

        const disponibilidad = disponibilidades[0];

        if (
            disponibilidad.dia !== dia ||
            inicio < minutos(disponibilidad.hora_desde) ||
            fin > minutos(disponibilidad.hora_hasta)
        ) {
            return res.status(400).json({
                error: 'El turno está fuera de la disponibilidad médica'
            });
        }

        
        // Buscar superposiciones excluyendo el propio turno
        const [ocupados] = await conexion.execute(`
            SELECT
                t.id_turno,
                t.dni_paciente = ? AS conflicto_paciente,
                r.matricula_medico = ? AS conflicto_medico,
                t.id_equipo = ? AS conflicto_equipo
            FROM turno t
            INNER JOIN practica p
                ON p.id_practica = t.id_practica
            LEFT JOIN registra r
                ON r.id_turno = t.id_turno
            WHERE t.id_turno <> ?
              AND t.fecha_turno = ?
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
            dni_paciente,
            matricula_medico,
            id_equipo,
            id,
            fecha_turno,
            id_equipo,
            matricula_medico,
            dni_paciente,
            Math.round(fin * 60),
            Math.round(inicio * 60)
        ]);

        if (ocupados.length > 0) {
            const conflicto = ocupados[0];

            let mensaje = 'Ya existe un turno superpuesto';

            if (conflicto.conflicto_paciente) {
                mensaje = 'El paciente ya tiene un turno superpuesto';
            } else if (conflicto.conflicto_medico) {
                mensaje = 'El médico ya tiene un turno superpuesto';
            } else if (conflicto.conflicto_equipo) {
                mensaje = 'El equipo ya tiene un turno superpuesto';
            }

            return res.status(409).json({
                error: mensaje
            });
        }


        if (ocupados.length > 0) {
            return res.status(409).json({
                error: 'El médico o el equipo ya tiene un turno superpuesto'
            });
        }

        // Detectar cambios de fecha u hora
        const fechaAnterior = fechaSQL(
            turnoAnterior.fecha_turno
        );

        const horaAnterior = turnoAnterior.hora_turno;

        const cambioHorario =
            fechaAnterior !== fecha_turno ||
            minutos(horaAnterior) !== minutos(hora_turno);

        const reiniciarConfirmacion =
            turnoAnterior.estado_turno === 'Confirmado' &&
            cambioHorario;

        // Actualizar turno
        await conexion.execute(`
            UPDATE turno
            SET fecha_turno = ?,
                hora_turno = ?,
                medio_solicitado = ?,
                dni_paciente = ?,
                id_practica = ?,
                id_equipo = ?,
                id_disponibilidad = ?,
                estado_turno = CASE
                    WHEN ? = 1 THEN 'Reservado'
                    ELSE estado_turno
                END,
                fecha_confirmacion = CASE
                    WHEN ? = 1 THEN NULL
                    ELSE fecha_confirmacion
                END,
                medico_confirmacion = CASE
                    WHEN ? = 1 THEN NULL
                    ELSE medico_confirmacion
                END
            WHERE id_turno = ?
        `, [
            fecha_turno,
            hora_turno,
            medio_solicitado,
            dni_paciente,
            id_practica,
            id_equipo,
            id_disponibilidad,
            reiniciarConfirmacion ? 1 : 0,
            reiniciarConfirmacion ? 1 : 0,
            reiniciarConfirmacion ? 1 : 0,
            id
        ]);

        // Actualizar relación con el médico
        await conexion.execute(
            'DELETE FROM registra WHERE id_turno = ?',
            [id]
        );

        await conexion.execute(`
            INSERT INTO registra (
                matricula_medico,
                id_turno,
                id_disponibilidad
            )
            VALUES (?, ?, ?)
        `, [
            matricula_medico,
            id,
            id_disponibilidad
        ]);

        await conexion.commit();
        transaccion = false;

        return res.status(200).json({
            mensaje: 'Turno modificado correctamente',
            id_turno: id,
            fecha_turno,
            hora_turno,
            estado_turno: reiniciarConfirmacion
                ? 'Reservado'
                : turnoAnterior.estado_turno
        });

    } catch (error) {
        console.error('Error al modificar turno:', error);

        return res.status(500).json({
            error: 'No se pudo modificar el turno'
        });

    } finally {
        await liberarConexion(
            conexion,
            transaccion,
            bloqueo
        );
    }
}

// ======================================================
// 8. CONFIRMAR TURNO
// ======================================================

async function confirmarTurno(req, res) {
    let conexion;
    let bloqueo = false;
    let transaccion = false;

    try {
        const id = Number(req.params.id);
        const { matricula_medico } = req.body || {};

        if (!esIdValido(id)) {
            return res.status(400).json({
                error: 'El ID debe ser un número entero positivo'
            });
        }

        if (!esIdValido(matricula_medico)) {
            return res.status(400).json({
                error: 'La matrícula del médico es obligatoria y debe ser válida'
            });
        }

        conexion = await db.getConnection();

        const [[lock]] = await conexion.query(
            "SELECT GET_LOCK('consultorio_reservas', 10) AS obtenido"
        );

        if (lock.obtenido !== 1) {
            return res.status(503).json({
                error: 'Sistema ocupado. Intentá nuevamente'
            });
        }

        bloqueo = true;

        await conexion.beginTransaction();
        transaccion = true;

        const [turnos] = await conexion.execute(
            `SELECT estado_turno
             FROM turno
             WHERE id_turno = ?
             FOR UPDATE`,
            [id]
        );

        if (turnos.length === 0) {
            return res.status(404).json({
                error: 'Turno no encontrado'
            });
        }

        if (turnos[0].estado_turno !== 'Reservado') {
            return res.status(409).json({
                error: 'El turno no está en estado Reservado'
            });
        }

        // Verificar médico asignado
        const [medicos] = await conexion.execute(`
            SELECT matricula_medico
            FROM registra
            WHERE id_turno = ?
              AND matricula_medico = ?
        `, [
            id,
            matricula_medico
        ]);

        if (medicos.length === 0) {
            return res.status(400).json({
                error: 'El médico no está asignado a este turno'
            });
        }

        await conexion.execute(`
            UPDATE turno
            SET estado_turno = 'Confirmado',
                fecha_confirmacion = NOW(),
                medico_confirmacion = ?
            WHERE id_turno = ?
        `, [
            matricula_medico,
            id
        ]);

        await conexion.commit();
        transaccion = false;

        return res.status(200).json({
            mensaje: 'Turno confirmado correctamente',
            id_turno: id,
            estado_turno: 'Confirmado',
            medico_confirmacion: Number(matricula_medico)
        });

    } catch (error) {
        console.error('Error al confirmar turno:', error);

        return res.status(500).json({
            error: 'No se pudo confirmar el turno'
        });

    } finally {
        await liberarConexion(
            conexion,
            transaccion,
            bloqueo
        );
    }
}

// ======================================================
// 9. CANCELAR TURNO
// ======================================================

async function cancelarTurno(req, res) {
    let conexion;
    let bloqueo = false;
    let transaccion = false;

    try {
        const id = Number(req.params.id);

        if (!esIdValido(id)) {
            return res.status(400).json({
                error: 'El ID debe ser un número entero positivo'
            });
        }

        conexion = await db.getConnection();

        const [[lock]] = await conexion.query(
            "SELECT GET_LOCK('consultorio_reservas', 10) AS obtenido"
        );

        if (lock.obtenido !== 1) {
            return res.status(503).json({
                error: 'Sistema ocupado. Intentá nuevamente'
            });
        }

        bloqueo = true;

        await conexion.beginTransaction();
        transaccion = true;

        const [turnos] = await conexion.execute(
            `SELECT estado_turno
             FROM turno
             WHERE id_turno = ?
             FOR UPDATE`,
            [id]
        );

        if (turnos.length === 0) {
            return res.status(404).json({
                error: 'Turno no encontrado'
            });
        }

        if (turnos[0].estado_turno === 'Cancelado') {
            return res.status(409).json({
                error: 'El turno ya está cancelado'
            });
        }

        await conexion.execute(`
            UPDATE turno
            SET estado_turno = 'Cancelado',
                fecha_confirmacion = NULL,
                medico_confirmacion = NULL
            WHERE id_turno = ?
        `, [id]);

        await conexion.commit();
        transaccion = false;

        return res.status(200).json({
            mensaje: 'Turno cancelado correctamente',
            id_turno: id,
            estado_turno: 'Cancelado'
        });

    } catch (error) {
        console.error('Error al cancelar turno:', error);

        return res.status(500).json({
            error: 'No se pudo cancelar el turno'
        });

    } finally {
        await liberarConexion(
            conexion,
            transaccion,
            bloqueo
        );
    }
}


async function obtenerMisTurnosMedico(req, res) {
    try {
        const idUsuario = req.usuario.id_usuario;

        const turnos = await turnoService.obtenerMisTurnosMedico(
            idUsuario
        );

        return res.status(200).json(turnos);

    } catch (error) {
        console.error(
            'Error al obtener los turnos del médico:',
            error
        );

        return res.status(500).json({
            error: 'Error al consultar los turnos del médico'
        });
    }
}


async function obtenerMisTurnosPaciente(req, res) {
    try {
        // Obtener el ID del paciente desde el JWT verificado
        const idUsuario = req.usuario.id_usuario;

        // Consultar los turnos asociados a ese usuario
        const turnos = await turnoService.obtenerMisTurnosPaciente(
            idUsuario
        );

        // Devolver los turnos encontrados
        return res.status(200).json(turnos);

    } catch (error) {
        console.error(
            'Error al obtener los turnos del paciente:',
            error
        );

        return res.status(500).json({
            error: 'Error al consultar los turnos del paciente'
        });
    }
}



// ======================================================
// 10. EXPORTAR FUNCIONES
// ======================================================

module.exports = {
    obtenerTurnos,
    obtenerHorariosDisponibles,
    obtenerDisponibilidadModificacion,
    obtenerTurnoPorId,
    crearTurno,
    modificarTurno,
    confirmarTurno,
    cancelarTurno,
    obtenerMisTurnosMedico,
    obtenerMisTurnosPaciente
};
