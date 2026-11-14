
const db = require('../config/database');
const bcrypt = require('bcryptjs');

// Buscar un usuario por su correo electrónico
async function buscarPorEmail(email) {

    const [usuarios] = await db.execute(
        `SELECT
            id_usuario,
            nombre,
            email,
            password,
            rol,
            activo
         FROM usuario
         WHERE email = ?
         LIMIT 1`,
        [email]
    );

    return usuarios[0] || null;
}


async function verificarCredenciales(email, password) {

    // Buscar al usuario en MySQL
    const usuario = await buscarPorEmail(email);

    // No revelar si el correo existe o no
    if (!usuario) {
        return null;
    }

    // Verificar que la cuenta esté activa
    if (!usuario.activo) {
        return null;
    }

    // Comparar la contraseña ingresada con su hash
    const passwordCorrecta = await bcrypt.compare(
        password,
        usuario.password
    );

    if (!passwordCorrecta) {
        return null;
    }

    // Devolver únicamente los datos públicos del usuario
    return {
        id_usuario: usuario.id_usuario,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol
    };
}


module.exports = {
    buscarPorEmail,
    verificarCredenciales
};
