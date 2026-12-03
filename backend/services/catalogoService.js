const db = require('../config/database');

async function obtener() {
    const consultas = [
        ['medicos', 'SELECT matricula_medico, nombre_medico, apellido_medico, id_servicio FROM medico ORDER BY apellido_medico, nombre_medico'],
        ['practicas', 'SELECT id_practica, nombre_practica, id_servicio, duracion FROM practica ORDER BY nombre_practica'],
        ['equipos', 'SELECT id_equipo, nombre_equipo, id_servicio FROM equipo ORDER BY nombre_equipo'],
        ['disponibilidades', 'SELECT d.id_disponibilidad, d.dia, d.hora_desde, d.hora_hasta, md.matricula_medico FROM disponibilidad d INNER JOIN medico_disponibilidad md ON md.id_disponibilidad = d.id_disponibilidad ORDER BY md.matricula_medico, d.id_disponibilidad'],
        ['habilitaciones_medico', 'SELECT matricula_medico, id_practica FROM practica_medico'],
        ['habilitaciones_equipo', 'SELECT id_equipo, id_practica FROM practica_equipo']
    ];
    const resultado = {};
    for (const [nombre, sql] of consultas) {
        const [filas] = await db.execute(sql);
        resultado[nombre] = filas;
    }
    return resultado;
}

module.exports = { obtener };
