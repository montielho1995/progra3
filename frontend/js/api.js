
const API_URL = "http://localhost:3000/api/turnos";

// Consultar horarios disponibles
async function consultarHorariosDisponibles(
    fecha,
    idPractica,
    matriculaMedico,
    idEquipo
) {
    const parametros = new URLSearchParams({
        fecha: fecha,
        id_practica: idPractica,
        matricula_medico: matriculaMedico,
        id_equipo: idEquipo
    });

    const respuesta = await fetch(
        `${API_URL}/disponibles?${parametros}`
    );

    const datos = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(
            datos.error || "Error al consultar horarios"
        );
    }

    return datos;
}


// Crear una nueva reserva
async function crearReserva(datosTurno) {

    const respuesta = await fetch(API_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(datosTurno)
    });

    const datos = await respuesta.json();

    if (!respuesta.ok) {
        throw new Error(
            datos.error || "No se pudo reservar el turno"
        );
    }

    return datos;
}

