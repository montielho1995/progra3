const express = require('express');
const verificarToken = require('../middlewares/authMiddleware');
const autorizarRol = require('../middlewares/rolMiddleware');
const { crearAsignacionesMasivas } = require('../controllers/asignacionMasivaController');

const router = express.Router();

router.post(
    '/',
    verificarToken,
    autorizarRol('administrador', 'recepcionista'),
    crearAsignacionesMasivas
);

module.exports = router;
