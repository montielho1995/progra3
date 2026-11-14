
const conexion = require('../config/database');

// Validar DNI
function dniValido(dni) {
    return /^\d{7,8}$/.test(String(dni));
}

// Convertir campos opcionales vacíos a NULL
function opcional(valor) {
    if (valor === undefined || valor === null || String(valor).trim() === '') {
        return null;
    }

    return String(valor).trim();
}

// GET /api/pacientes/:dni
async function obtenerPacientePorDni(req, res, next) {
    try {
        const { dni } = req.params;

        if (!dniValido(dni)) {
            return res.status(400).json({
                error: 'El DNI debe tener 7 u 8 dígitos'
            });
        }

        const [pacientes] = await conexion.execute(
            `SELECT
                dni_paciente,
                nombre_paciente,
                apellido_paciente,
                DATE_FORMAT(fec_nac_paciente, '%Y-%m-%d') AS fec_nac_paciente,
                email_paciente,
                tel_paciente,
                id_os,
                nro_afiliado_paciente
             FROM paciente
             WHERE dni_paciente = ?`,
            [dni]
        );

        if (pacientes.length === 0) {
            return res.status(404).json({
                error: 'Paciente no encontrado'
            });
        }

        return res.json(pacientes[0]);

    } catch (error) {
        next(error);
    }
}

// PUT /api/pacientes/:dni
async function actualizarPaciente(req, res, next) {
    try {
        const { dni } = req.params;

        if (!dniValido(dni)) {
            return res.status(400).json({
                error: 'El DNI debe tener 7 u 8 dígitos'
            });
        }

        const {
            nombre_paciente,
            apellido_paciente,
            fec_nac_paciente,
            email_paciente,
            tel_paciente,
            id_os,
            nro_afiliado_paciente
        } = req.body;

        const nombre = String(nombre_paciente ?? '').trim();
        const apellido = String(apellido_paciente ?? '').trim();
        const fecha = String(fec_nac_paciente ?? '').trim();
        const email = opcional(email_paciente);
        const telefono = opcional(tel_paciente);

        if (!nombre || !apellido || !fecha) {
            return res.status(400).json({
                error: 'Nombre, apellido y fecha de nacimiento son obligatorios'
            });
        }

        if (nombre.length > 50 || apellido.length > 50) {
            return res.status(400).json({
                error: 'Nombre y apellido deben tener como máximo 50 caracteres'
            });
        }

        if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
            return res.status(400).json({
                error: 'La fecha debe tener formato YYYY-MM-DD'
            });
        }

        const fechaNacimiento = new Date(fecha + 'T00:00:00Z');

        if (
            Number.isNaN(fechaNacimiento.getTime()) ||
            fechaNacimiento.toISOString().slice(0, 10) !== fecha ||
            fechaNacimiento > new Date()
        ) {
            return res.status(400).json({
                error: 'Fecha de nacimiento inválida'
            });
        }

        if (email && (email.length > 50 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
            return res.status(400).json({
                error: 'Correo electrónico inválido'
            });
        }

        if (telefono && telefono.length > 15) {
            return res.status(400).json({
                error: 'El teléfono no puede superar 15 caracteres'
            });
        }

        const obraSocial = opcional(id_os);
        const numeroAfiliado = opcional(nro_afiliado_paciente);

        if (obraSocial !== null &&
            (!/^\d+$/.test(obraSocial) || Number(obraSocial) <= 0)) {
            return res.status(400).json({
                error: 'Identificador de obra social inválido'
            });
        }

        if (numeroAfiliado !== null &&
            (!/^\d+$/.test(numeroAfiliado) || Number(numeroAfiliado) <= 0)) {
            return res.status(400).json({
                error: 'Número de afiliado inválido'
            });
        }

        if ((obraSocial === null) !== (numeroAfiliado === null)) {
            return res.status(400).json({
                error: 'La obra social y el número de afiliado deben informarse juntos'
            });
        }

        const [resultado] = await conexion.execute(
            `UPDATE paciente
             SET nombre_paciente = ?,
                 apellido_paciente = ?,
                 fec_nac_paciente = ?,
                 email_paciente = ?,
                 tel_paciente = ?,
                 id_os = ?,
                 nro_afiliado_paciente = ?
             WHERE dni_paciente = ?`,
            [
                nombre,
                apellido,
                fecha,
                email,
                telefono,
                obraSocial === null ? null : Number(obraSocial),
                numeroAfiliado === null ? null : Number(numeroAfiliado),
                dni
            ]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                error: 'Paciente no encontrado'
            });
        }

        return res.json({
            mensaje: 'Datos del paciente actualizados correctamente'
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                error: 'El correo electrónico o número de afiliado ya está registrado'
            });
        }

        if (error.code === 'ER_NO_REFERENCED_ROW_2') {
            return res.status(400).json({
                error: 'La obra social seleccionada no existe'
            });
        }

        next(error);
    }
}


// ======================================================
// OBTENER OBRAS SOCIALES
// GET /api/pacientes/obras-sociales
// ======================================================

async function obtenerObrasSociales(req, res, next) {
    try {
        const [obrasSociales] = await conexion.execute(
            `SELECT id_os, nombre_os
             FROM obra_social
             ORDER BY nombre_os ASC`
        );

        return res.json(obrasSociales);

    } catch (error) {
        next(error);
    }
}


module.exports = {
    obtenerPacientePorDni,
    actualizarPaciente,
    obtenerObrasSociales
};
