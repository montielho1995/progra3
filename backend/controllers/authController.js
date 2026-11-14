
const jwt = require('jsonwebtoken');
const authService = require('../services/authService');

// Iniciar sesión
async function login(req, res, next) {
    try {
        const { email, password } = req.body || {};

        // Validar datos obligatorios
        if (
            typeof email !== 'string' ||
            !email.trim() ||
            typeof password !== 'string' ||
            !password
        ) {
            return res.status(400).json({
                error: 'Email y contraseña son obligatorios'
            });
        }

        // Verificar las credenciales en el servicio
        const usuario = await authService.verificarCredenciales(
            email.trim(),
            password
        );

        if (!usuario) {
            return res.status(401).json({
                error: 'Credenciales inválidas'
            });
        }

        // Verificar configuración JWT
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET no está configurado');
        }

        // Crear el token JWT
        const token = jwt.sign(
            {
                id_usuario: usuario.id_usuario,
                rol: usuario.rol
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || '1h',
                algorithm: 'HS256'
            }
        );

        // Responder sin incluir la contraseña
        return res.status(200).json({
            mensaje: 'Inicio de sesión correcto',
            token,
            usuario
        });

    } catch (error) {
        next(error);
    }
}

module.exports = {
    login
};
