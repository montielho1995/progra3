
function autorizarRol(...rolesPermitidos) {

    return (req, res, next) => {

        // Comprobar que el usuario esté autenticado
        if (!req.usuario) {
            return res.status(401).json({
                error: 'Usuario no autenticado'
            });
        }

        // Obtener el rol del token verificado
        const rolUsuario = req.usuario.rol;

        // Comprobar si tiene permiso
        if (!rolesPermitidos.includes(rolUsuario)) {
            return res.status(403).json({
                error: 'No tiene permisos para acceder a esta ruta'
            });
        }

        // Permitir continuar
        next();
    };
}

module.exports = autorizarRol;
