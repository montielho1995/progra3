
document.addEventListener("DOMContentLoaded", () => {

    // Evitar inicializar la aplicación dos veces
    if (window.gestionTurnosInicializada) {
        return;
    }

    window.gestionTurnosInicializada = true;


    // ========================================
    // 1. OBTENER ELEMENTOS DEL HTML
    // ========================================

    const formulario = document.getElementById("formTurno");

    const dni = document.getElementById("dni");
    const practica = document.getElementById("practica");
    const medico = document.getElementById("medico");
    const equipo = document.getElementById("equipo");
    const fecha = document.getElementById("fecha");

    const btnConsultar = document.getElementById("btnConsultar");
    const btnReservar = document.getElementById("btnReservar");

    const contenedorHorarios = document.getElementById("horariosDisponibles");
    const mensaje = document.getElementById("mensaje");

    // ========================================
    // 2. VARIABLES DE CONTROL
    // ========================================

    let horarioSeleccionado = null;
    let consultaEnCurso = false;
    let reservaEnCurso = false;

    // ========================================
    // 3. DATOS DE PRUEBA
    // ========================================

    practica.innerHTML = `
        <option value="1">Práctica 1</option>
    `;

    medico.innerHTML = `
        <option value="1001">Médico 1001</option>
    `;

    equipo.innerHTML = `
        <option value="15">Equipo 15</option>
    `;

    fecha.value = "2026-10-12";

    btnReservar.disabled = true;

    // ========================================
    // 4. MOSTRAR MENSAJES
    // ========================================

    function mostrarMensaje(texto, tipo = "") {

        mensaje.textContent = texto;

        mensaje.className = "";

        if (tipo === "exito") {
            mensaje.className = "mensaje-exito";
        }

        if (tipo === "error") {
            mensaje.className = "mensaje-error";
        }
    }

    // ========================================
    // 5. LIMPIAR HORARIO SELECCIONADO
    // ========================================

    function limpiarSeleccion() {

        horarioSeleccionado = null;

        btnReservar.disabled = true;
    }

    // ========================================
    // 6. CONSULTAR HORARIOS DISPONIBLES
    // ========================================

    async function cargarHorarios() {

        if (consultaEnCurso || reservaEnCurso) {
            return false;
        }

        consultaEnCurso = true;
        btnConsultar.disabled = true;

        limpiarSeleccion();

        contenedorHorarios.textContent =
            "Consultando horarios disponibles...";

        try {

            const datos = await consultarHorariosDisponibles(
                fecha.value,
                practica.value,
                medico.value,
                equipo.value
            );

            const horarios = datos.horarios_disponibles;

            contenedorHorarios.innerHTML = "";

            if (horarios.length === 0) {

                contenedorHorarios.textContent =
                    "No hay horarios disponibles para esta fecha.";

                return true;
            }

            const titulo = document.createElement("p");

            titulo.textContent = "Seleccioná un horario:";

            contenedorHorarios.appendChild(titulo);

            // Crear un botón por cada horario disponible
            horarios.forEach(horario => {

                const boton = document.createElement("button");

                boton.type = "button";
                boton.className = "horario";
                boton.textContent = horario.hora_inicio;

                boton.addEventListener("click", () => {

                    // Quitar la selección anterior
                    document.querySelectorAll(".horario")
                        .forEach(botonAnterior => {
                            botonAnterior.classList.remove(
                                "seleccionado"
                            );
                        });

                    // Marcar el nuevo horario
                    boton.classList.add("seleccionado");

                    // Guardar todos los datos del horario
                    horarioSeleccionado = horario;

                    // Habilitar reserva
                    btnReservar.disabled = false;

                    mostrarMensaje(
                        `Horario seleccionado: ${horario.hora_inicio}`
                    );

                });

                contenedorHorarios.appendChild(boton);

            });

            return true;

        } catch (error) {

            contenedorHorarios.textContent =
                "No se pudieron cargar los horarios.";

            mostrarMensaje(error.message, "error");

            return false;

        } finally {

            consultaEnCurso = false;
            btnConsultar.disabled = false;
        }
    }

    // ========================================
    // 7. BOTÓN CONSULTAR HORARIOS
    // ========================================

    btnConsultar.addEventListener("click", async () => {

        mostrarMensaje("");

        await cargarHorarios();

    });

    // ========================================
    // 8. INVALIDAR SELECCIÓN SI CAMBIAN DATOS
    // ========================================

    [practica, medico, equipo, fecha].forEach(campo => {

        campo.addEventListener("change", () => {

            limpiarSeleccion();

            contenedorHorarios.textContent =
                "Consultá nuevamente los horarios disponibles.";

            mostrarMensaje("");

        });

    });

    // ========================================
    // 9. RESERVAR EL TURNO SELECCIONADO
    // ========================================

    formulario.addEventListener("submit", async (evento) => {

        // Evitar que la página se recargue
        evento.preventDefault();

        if (reservaEnCurso || consultaEnCurso) {
            return;
        }

        const dniPaciente = dni.value.trim();

        // Validar DNI
        if (!/^\d{7,8}$/.test(dniPaciente)) {

            mostrarMensaje(
                "Ingresá un DNI válido de 7 u 8 dígitos.",
                "error"
            );

            return;
        }

        // Comprobar que haya un horario seleccionado
        if (!horarioSeleccionado) {

            mostrarMensaje(
                "Primero seleccioná un horario disponible.",
                "error"
            );

            return;
        }

        // Preparar datos para el backend
        const horaInicio = horarioSeleccionado.hora_inicio;

        const horaFormateada =
            /^\d{2}:\d{2}$/.test(horaInicio)
                ? `${horaInicio}:00`
                : horaInicio;

        const datosTurno = {

            fecha_turno: fecha.value,

            hora_turno: horaFormateada,

            medio_solicitado: "Web",

            dni_paciente: Number(dniPaciente),

            id_practica: Number(practica.value),

            matricula_medico: Number(medico.value),

            id_equipo: Number(equipo.value),

            id_disponibilidad: Number(
                horarioSeleccionado.id_disponibilidad
            )

        };

        reservaEnCurso = true;
        btnReservar.disabled = true;
        btnConsultar.disabled = true;

        mostrarMensaje("Procesando reserva...");

        try {

            // Enviar la reserva a nuestra API
            const resultado = await crearReserva(datosTurno);

            console.log("Reserva creada:", resultado);

            limpiarSeleccion();

            mostrarMensaje(
                "¡Turno reservado correctamente!",
                "exito"
            );

        } catch (error) {

            mostrarMensaje(error.message, "error");

            // Permitir reintentar si todavía hay horario
            btnReservar.disabled = !horarioSeleccionado;

        } finally {

            reservaEnCurso = false;
            btnConsultar.disabled = false;
        }

        // Si se reservó correctamente, refrescar horarios
        if (!horarioSeleccionado) {

            const mensajeConfirmacion = mensaje.textContent;

            const consultaCorrecta = await cargarHorarios();

            if (consultaCorrecta) {
                mostrarMensaje(mensajeConfirmacion, "exito");
            }
        }

    });

});


