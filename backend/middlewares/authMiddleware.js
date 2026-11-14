
const jwt = require('jsonwebtoken');

function verificarToken(req, res, next) {

    // Obtener el encabezado Authorization
    const authorization = req.headers.authorization;

    if (!authorization) {
        return res.status(401).json({
            error: 'Token de autenticación requerido'
        });
    }

    // Formato esperado: Bearer TOKEN
    const partes = authorization.split(' ');

    if (
        partes.length !== 2 ||
        partes[0] !== 'Bearer' ||
        !partes[1]
    ) {
        return res.status(401).json({
            error: 'Formato de token inválido'
        });
    }

    const token = partes[1];

    try {
        if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET no configurado');
        }

        // Verificar firma y vencimiento
        const usuario = jwt.verify(
            token,
            process.env.JWT_SECRET,
            {
                algorithms: ['HS256']
            }
        );

        // Guardar los datos del usuario autenticado
        req.usuario = usuario;

        next();

    } catch (error) {
        if (
            error.name === 'TokenExpiredError' ||
            error.name === 'JsonWebTokenError' ||
            error.name === 'NotBeforeError'
        ) {
            return res.status(401).json({
                error: 'Token inválido o vencido'
            });
        }

        next(error);
    }
}

module.exports = verificarToken;
