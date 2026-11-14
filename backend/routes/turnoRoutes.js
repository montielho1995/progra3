
const express = require('express');
const router = express.Router();

const turnoController = require('../controllers/turnoController');
const validarTurno = require('../middlewares/turnoValidator');

// Middlewares de seguridad
const verificarToken = require('../middlewares/authMiddleware');
const autorizarRol = require('../middlewares/rolMiddleware');

// ======================================================
// 1. OBTENER TODOS LOS TURNOS
// Solo administrador y recepcionista
// ======================================================

router.get(
    '/',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    turnoController.obtenerTurnos
);

// ======================================================
// 2. CONSULTAR HORARIOS DISPONIBLES
// Acceso público para reservas de pacientes
// ======================================================

router.get(
    '/disponibles',
    turnoController.obtenerHorariosDisponibles
);

// ======================================================
// 3. CONSULTAR DISPONIBILIDAD PARA MODIFICAR UN TURNO
// Solo administrador y recepcionista
// ======================================================

router.get(
    '/:id/disponibles-modificacion',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    turnoController.obtenerDisponibilidadModificacion
);


// ======================================================
// CONSULTAR MIS TURNOS - MÉDICO
// Solo el médico autenticado
// ======================================================

router.get(
    '/mis-turnos-medico',
    verificarToken,
    autorizarRol('medico'),
    turnoController.obtenerMisTurnosMedico
);


router.get(
    '/mis-turnos-paciente',
    verificarToken,
    autorizarRol('paciente'),
    turnoController.obtenerMisTurnosPaciente
);


// ======================================================
// 4. OBTENER UN TURNO POR ID
// Solo administrador y recepcionista
// ======================================================

router.get(
    '/:id',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    turnoController.obtenerTurnoPorId
);

// ======================================================
// 5. CREAR UN NUEVO TURNO
// Acceso público para conservar las reservas
// ======================================================

router.post(
    '/',
    validarTurno,
    turnoController.crearTurno
);

// ======================================================
// 6. MODIFICAR UN TURNO EXISTENTE
// Solo administrador y recepcionista
// ======================================================

router.put(
    '/:id',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    turnoController.modificarTurno
);

// ======================================================
// 7. CONFIRMAR UN TURNO
// Solo administrador y recepcionista
// ======================================================

router.patch(
    '/:id/confirmar',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    turnoController.confirmarTurno
);

// ======================================================
// 8. CANCELAR UN TURNO
// Solo administrador y recepcionista
// ======================================================

router.patch(
    '/:id/cancelar',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    turnoController.cancelarTurno
);

module.exports = router;
