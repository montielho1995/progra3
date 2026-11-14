

const express = require('express');
const router = express.Router();
const autorizarRol = require('../middlewares/rolMiddleware');

const authController = require('../controllers/authController');
const verificarToken = require('../middlewares/authMiddleware');

// Ruta pública: iniciar sesión
router.post('/login', authController.login);

// Ruta protegida: comprobar autenticación
router.get('/perfil', verificarToken, (req, res) => {
    return res.status(200).json({
        mensaje: 'Acceso autorizado',
        usuario: req.usuario
    });
});

// Ruta exclusiva para administradores
router.get(
    '/admin',
    verificarToken,
    autorizarRol('administrador'),
    (req, res) => {
        return res.status(200).json({
            mensaje: 'Bienvenido al área de administración',
            usuario: req.usuario
        });
    }
);

module.exports = router;
