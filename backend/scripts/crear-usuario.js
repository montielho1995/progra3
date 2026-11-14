const path = require('node:path');
const readline = require('node:readline/promises');
const { Writable } = require('node:stream');

// Este asistente es local: no agrega una ruta de registro a la API.
const ROLES_INICIALES = ['administrador', 'recepcionista'];

async function crearUsuario({ nombre, email, password, rol }) {
    if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 100) {
        throw new Error('Ingresá un nombre de hasta 100 caracteres.');
    }
    if (typeof email !== 'string' || email.trim().length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        throw new Error('Ingresá un correo válido de hasta 150 caracteres.');
    }
    if (!ROLES_INICIALES.includes(rol)) {
        throw new Error('El rol debe ser administrador o recepcionista.');
    }
    if (typeof password !== 'string' || !password ||
        Buffer.byteLength(password, 'utf8') > 72) {
        throw new Error('La contraseña es obligatoria y no debe superar 72 bytes.');
    }

    let db;
    let creada = false;
    let fallo;
    try {
        const bcrypt = require('bcryptjs');
        db = require('../config/database');
        const hash = await bcrypt.hash(password, 12);
        await db.execute(
            `INSERT INTO usuario (nombre, email, password, rol, activo)
             VALUES (?, ?, ?, ?, 1)`,
            [nombre.trim(), email.trim(), hash, rol]
        );
        creada = true;
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            fallo = new Error('La cuenta ya existe. No se modificó la cuenta existente.');
        } else {
            // Evitar imprimir consultas, parámetros o mensajes del driver con datos privados.
            fallo = new Error('No se pudo crear la cuenta. Revisá la base de datos y la configuración local.');
        }
    } finally {
        if (db) {
            try {
                await db.end();
            } catch {
                if (!fallo) {
                    fallo = new Error(creada
                        ? 'La cuenta fue creada, pero no se pudo cerrar la conexión. No repitas el alta; revisá la conexión local.'
                        : 'No se pudo cerrar la conexión. Revisá la configuración local.');
                }
            }
        }
    }
    if (fallo) throw fallo;
}

async function main() {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new Error('Ejecutá este asistente en una terminal interactiva.');
    }
    require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
    if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_NAME ||
        process.env.DB_USER === 'COMPLETAR_USUARIO_LOCAL') {
        throw new Error('Completá backend/.env antes de crear la cuenta.');
    }

    let ocultar = false;
    const salida = new Writable({
        write(chunk, encoding, done) {
            if (!ocultar) process.stdout.write(chunk, encoding);
            done();
        }
    });
    const entrada = readline.createInterface({ input: process.stdin, output: salida, terminal: true });
    const preguntarSecreto = async (pregunta) => {
        process.stdout.write(pregunta);
        ocultar = true;
        try {
            return await entrada.question('');
        } finally {
            ocultar = false;
            process.stdout.write('\n');
        }
    };

    try {
        console.log('Alta local de una cuenta nueva. No modifica cuentas existentes.');
        console.log('Usá una base local y una identidad que puedas utilizar para las pruebas.');
        const nombre = await entrada.question('Nombre: ');
        const email = await entrada.question('Correo: ');
        const rol = (await entrada.question('Rol (administrador o recepcionista): ')).trim().toLowerCase();
        const password = await preguntarSecreto('Contraseña (no se muestra): ');
        const repetida = await preguntarSecreto('Repetir contraseña (no se muestra): ');
        if (password !== repetida) {
            throw new Error('Las contraseñas no coinciden. No se creó la cuenta.');
        }
        await crearUsuario({ nombre, email, password, rol });
        console.log('Cuenta creada. Ya podés iniciar sesión con los datos ingresados.');
    } finally {
        entrada.close();
        salida.end();
    }
}

if (require.main === module) {
    main().catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { crearUsuario };
