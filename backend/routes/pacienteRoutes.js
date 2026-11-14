

const express = require('express');
const router = express.Router();

const pacienteController = require('../controllers/pacienteController');

// Middlewares de seguridad
const verificarToken = require('../middlewares/authMiddleware');
const autorizarRol = require('../middlewares/rolMiddleware');

// ======================================================
// 1. LISTAR OBRAS SOCIALES
// Solo administrador y recepcionista
// ======================================================

router.get(
    '/obras-sociales',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    pacienteController.obtenerObrasSociales
);

// ======================================================
// 2. BUSCAR PACIENTE POR DNI
// Solo administrador y recepcionista
// ======================================================

router.get(
    '/:dni',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    pacienteController.obtenerPacientePorDni
);

// ======================================================
// 3. ACTUALIZAR PACIENTE
// Solo administrador y recepcionista
// ======================================================

router.put(
    '/:dni',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    pacienteController.actualizarPaciente
);

module.exports = router;
