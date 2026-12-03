
document.addEventListener('DOMContentLoaded', async () => {

    // =====================================================
    // 1. ELEMENTOS DEL PANEL
    // =====================================================

    const bienvenida = document.getElementById('bienvenida');
    const mensaje = document.getElementById('mensajeRecepcion');
    const btnCerrarSesion = document.getElementById('btnCerrarSesion');
    const tablaTurnos = document.getElementById('tablaTurnos');
    const buscarDni = document.getElementById('buscarDni');
    const filtrarEstado = document.getElementById('filtrarEstado');

    // =====================================================
    // 2. ELEMENTOS DEL FORMULARIO DE MODIFICACIÓN
    // =====================================================

    const seccionModificarTurno =
        document.getElementById('seccionModificarTurno');

    const formModificarTurno =
        document.getElementById('formModificarTurno');

    const modificarIdTurno =
        document.getElementById('modificarIdTurno');

    const numeroTurnoModificar =
        document.getElementById('numeroTurnoModificar');

    const dniTurnoModificar =
        document.getElementById('dniTurnoModificar');

    const fechaActualTurno =
        document.getElementById('fechaActualTurno');

    const horaActualTurno =
        document.getElementById('horaActualTurno');

    const nuevaFechaTurno =
        document.getElementById('nuevaFechaTurno');

    const btnConsultarDisponibilidadModificar =
        document.getElementById(
            'btnConsultarDisponibilidadModificar'
        );

    const nuevoHorarioTurno =
        document.getElementById('nuevoHorarioTurno');

    const btnGuardarModificacion =
        document.getElementById('btnGuardarModificacion');

    const btnCancelarModificacion =
        document.getElementById('btnCancelarModificacion');

    const mensajeModificarTurno =
        document.getElementById('mensajeModificarTurno');

    // =====================================================
    // 3. VARIABLES
    // =====================================================

    const token = sessionStorage.getItem('token');

    let turnos = [];
    let operacionEnCurso = false;
    let turnoEnEdicion = null;
    let consultaDisponibilidadEnCurso = false;
    let guardadoEnCurso = false;
    let versionConsulta = 0;

    // =====================================================
    // 4. SESIÓN
    // =====================================================

    function cerrarSesion() {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');
        window.location.replace('/login.html');
    }

    btnCerrarSesion.addEventListener('click', cerrarSesion);

    if (!token) {
        cerrarSesion();
        return;
    }

    // =====================================================
    // 5. FUNCIONES AUXILIARES
    // =====================================================

    function obtenerFecha(valor) {
        if (!valor) return '';

        if (valor instanceof Date) {
            return valor.toISOString().slice(0, 10);
        }

        return String(valor).slice(0, 10);
    }

    function formatearFecha(valor) {
        const fecha = obtenerFecha(valor);
        const partes = fecha.split('-');

        if (partes.length !== 3) return fecha;

        const [anio, mes, dia] = partes;

        return `${dia}/${mes}/${anio}`;
    }

    function obtenerFechaHoyArgentina() {
        const partes = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Argentina/Buenos_Aires',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(new Date());

        const obtener = tipo =>
            partes.find(parte => parte.type === tipo).value;

        return (
            obtener('year') + '-' +
            obtener('month') + '-' +
            obtener('day')
        );
    }

    function crearOpcion(valor, texto) {
        const opcion = document.createElement('option');
        opcion.value = valor;
        opcion.textContent = texto;
        return opcion;
    }

    function obtenerHorarioSeleccionado() {
        if (nuevoHorarioTurno.disabled) return null;

        const opcion = nuevoHorarioTurno.selectedOptions[0];

        if (!opcion || !opcion.value) return null;

        const idDisponibilidad = Number(
            opcion.dataset.idDisponibilidad
        );

        if (
            !Number.isSafeInteger(idDisponibilidad) ||
            idDisponibilidad <= 0
        ) {
            return null;
        }

        return {
            hora_inicio: opcion.value,
            id_disponibilidad: idDisponibilidad
        };
    }

    function actualizarBotonGuardar() {
        const horario = obtenerHorarioSeleccionado();

        btnGuardarModificacion.disabled = (
            !turnoEnEdicion ||
            !horario ||
            !nuevaFechaTurno.value ||
            consultaDisponibilidadEnCurso ||
            guardadoEnCurso
        );
    }

    // =====================================================
    // 6. RESPUESTAS DE LA API
    // =====================================================

    async function leerRespuesta(respuesta) {
        let datos;

        try {
            datos = await respuesta.json();
        } catch {
            throw new Error(
                `El servidor devolvió una respuesta no válida ` +
                `(HTTP ${respuesta.status})`
            );
        }

        if (respuesta.status === 401) {
            cerrarSesion();
            throw new Error('La sesión ha vencido');
        }

        if (!respuesta.ok) {
            const error = new Error(
                datos.error ||
                datos.mensaje ||
                'No se pudo completar la operación'
            );
            error.estadoHttp = respuesta.status;
            throw error;
        }

        return datos;
    }

    // =====================================================
    // 7. LISTADO Y FILTROS
    // =====================================================

    function obtenerTurnosFiltrados() {
        const dniBuscado = buscarDni.value.trim();
        const estadoSeleccionado = filtrarEstado.value;

        return turnos.filter(turno => {
            const coincideDni = String(
                turno.dni_paciente
            ).startsWith(dniBuscado);

            const coincideEstado =
                estadoSeleccionado === 'Todos' ||
                turno.estado_turno === estadoSeleccionado;

            return coincideDni && coincideEstado;
        });
    }

    function mostrarTurnos(turnosFiltrados) {
        tablaTurnos.innerHTML = '';

        if (turnosFiltrados.length === 0) {
            const fila = tablaTurnos.insertRow();
            const celda = fila.insertCell();

            celda.colSpan = 6;
            celda.textContent = 'No se encontraron turnos';
            return;
        }

        turnosFiltrados.forEach(turno => {
            const fila = tablaTurnos.insertRow();

            const valores = [
                turno.id_turno,
                formatearFecha(turno.fecha_turno),
                turno.hora_turno,
                turno.dni_paciente,
                turno.estado_turno
            ];

            valores.forEach(valor => {
                const celda = fila.insertCell();
                celda.textContent = valor ?? '';
            });

            const celdaAcciones = fila.insertCell();

            if (turno.estado_turno === 'Reservado') {
                const btnConfirmar =
                    document.createElement('button');

                btnConfirmar.type = 'button';
                btnConfirmar.textContent = 'Confirmar';
                btnConfirmar.disabled = operacionEnCurso;

                btnConfirmar.addEventListener('click', () => {
                    confirmarTurno(turno);
                });

                celdaAcciones.appendChild(btnConfirmar);
            }

            if (
                turno.estado_turno === 'Reservado' ||
                turno.estado_turno === 'Confirmado'
            ) {
                const btnModificar =
                    document.createElement('button');

                btnModificar.type = 'button';
                btnModificar.textContent = 'Modificar';
                btnModificar.disabled = operacionEnCurso;
                btnModificar.style.marginLeft = '8px';

                btnModificar.addEventListener('click', () => {
                    abrirFormularioModificar(turno);
                });

                celdaAcciones.appendChild(btnModificar);

                const btnCancelar =
                    document.createElement('button');

                btnCancelar.type = 'button';
                btnCancelar.textContent = 'Cancelar';
                btnCancelar.disabled = operacionEnCurso;
                btnCancelar.style.marginLeft = '8px';

                btnCancelar.addEventListener('click', () => {
                    cancelarTurno(turno);
                });

                celdaAcciones.appendChild(btnCancelar);

            } else {
                celdaAcciones.textContent = '—';
            }
        });
    }

    function aplicarFiltros() {
        const filtrados = obtenerTurnosFiltrados();

        mostrarTurnos(filtrados);

        mensaje.textContent =
            `Se encontraron ${filtrados.length} turnos.`;
    }

    function actualizarTabla() {
        mostrarTurnos(obtenerTurnosFiltrados());
    }

    async function cargarTurnos() {
        const respuesta = await fetch('/api/turnos', {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        turnos = await leerRespuesta(respuesta);

        turnos.sort((a, b) => {
            const fechaA =
                `${obtenerFecha(a.fecha_turno)} ${a.hora_turno}`;

            const fechaB =
                `${obtenerFecha(b.fecha_turno)} ${b.hora_turno}`;

            return fechaA.localeCompare(fechaB);
        });

        aplicarFiltros();
    }

    // =====================================================
    // 8. CONFIRMAR TURNO
    // =====================================================

    async function confirmarTurno(turno) {
        if (operacionEnCurso) return;

        const aceptado = window.confirm(
            `¿Deseás confirmar el turno N.º ${turno.id_turno} ` +
            `del paciente con DNI ${turno.dni_paciente}?`
        );

        if (!aceptado) return;

        operacionEnCurso = true;
        actualizarTabla();

        mensaje.textContent = 'Confirmando turno...';

        try {
            const respuestaDetalle = await fetch(
                `/api/turnos/${turno.id_turno}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const detalle =
                await leerRespuesta(respuestaDetalle);

            if (detalle.estado_turno !== 'Reservado') {
                const error = new Error(
                    'El turno ya no está en estado Reservado'
                );
                error.estadoHttp = 409;
                throw error;
            }

            const matricula =
                Number(detalle.matricula_medico);

            if (
                !Number.isSafeInteger(matricula) ||
                matricula <= 0
            ) {
                throw new Error(
                    'El turno no tiene un médico asignado válido'
                );
            }

            const respuesta = await fetch(
                `/api/turnos/${turno.id_turno}/confirmar`,
                {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        matricula_medico: matricula
                    })
                }
            );

            await leerRespuesta(respuesta);
            await cargarTurnos();

            mensaje.textContent =
                `Turno N.º ${turno.id_turno} confirmado correctamente.`;

        } catch (error) {
            console.error('Error al confirmar turno:', error);
            // Otro operador pudo confirmar primero. El backend decide y esta
            // pestaña vuelve a leer el estado real, conservando el motivo del rechazo.
            if (error.estadoHttp === 409) {
                try { await cargarTurnos(); }
                catch { /* Se conserva el mensaje original; el usuario puede recargar. */ }
            }
            mensaje.textContent = error.message;

        } finally {
            operacionEnCurso = false;
            actualizarTabla();
        }
    }

    // =====================================================
    // 9. CANCELAR TURNO
    // =====================================================

    async function cancelarTurno(turno) {
        if (operacionEnCurso) return;

        if (
            turno.estado_turno !== 'Reservado' &&
            turno.estado_turno !== 'Confirmado'
        ) {
            mensaje.textContent =
                'Este turno no se puede cancelar desde el panel.';
            return;
        }

        const aceptado = window.confirm(
            `¿Estás seguro de cancelar el turno N.º ${turno.id_turno} ` +
            `del paciente con DNI ${turno.dni_paciente}?\n\n` +
            'Esta operación cambiará el estado del turno en MySQL.'
        );

        if (!aceptado) return;

        operacionEnCurso = true;
        actualizarTabla();

        mensaje.textContent = 'Cancelando turno...';

        try {
            const respuesta = await fetch(
                `/api/turnos/${turno.id_turno}/cancelar`,
                {
                    method: 'PATCH',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            await leerRespuesta(respuesta);

            if (
                modificarIdTurno.value ===
                String(turno.id_turno)
            ) {
                cerrarFormularioModificar();
            }

            await cargarTurnos();

            mensaje.textContent =
                `Turno N.º ${turno.id_turno} cancelado correctamente.`;

        } catch (error) {
            console.error('Error al cancelar turno:', error);
            if (error.estadoHttp === 409) {
                try { await cargarTurnos(); }
                catch { /* Se conserva el motivo del rechazo. */ }
            }
            mensaje.textContent = error.message;

        } finally {
            operacionEnCurso = false;
            actualizarTabla();
        }
    }

    // =====================================================
    // 10. REINICIAR HORARIOS
    // =====================================================

    function reiniciarHorarios(
        texto = 'Primero consultá la disponibilidad'
    ) {
        nuevoHorarioTurno.innerHTML = '';

        nuevoHorarioTurno.appendChild(
            crearOpcion('', texto)
        );

        nuevoHorarioTurno.disabled = true;
        btnGuardarModificacion.disabled = true;
    }

    // =====================================================
    // 11. ABRIR FORMULARIO DE MODIFICACIÓN
    // =====================================================

    async function abrirFormularioModificar(turno) {
        if (operacionEnCurso || guardadoEnCurso) return;

        operacionEnCurso = true;
        actualizarTabla();

        mensaje.textContent = 'Cargando datos del turno...';

        try {
            const respuesta = await fetch(
                `/api/turnos/${turno.id_turno}`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const detalle = await leerRespuesta(respuesta);

            if (
                detalle.estado_turno !== 'Reservado' &&
                detalle.estado_turno !== 'Confirmado'
            ) {
                throw new Error(
                    'Este turno no se puede modificar.'
                );
            }

            versionConsulta++;
            turnoEnEdicion = detalle;

            modificarIdTurno.value = detalle.id_turno;

            numeroTurnoModificar.textContent =
                detalle.id_turno;

            dniTurnoModificar.textContent =
                detalle.dni_paciente;

            fechaActualTurno.textContent =
                formatearFecha(detalle.fecha_turno);

            horaActualTurno.textContent =
                detalle.hora_turno;

            nuevaFechaTurno.min =
                obtenerFechaHoyArgentina();

            nuevaFechaTurno.value =
                obtenerFecha(detalle.fecha_turno);

            reiniciarHorarios();

            mensajeModificarTurno.textContent =
                'Seleccioná una fecha y consultá los horarios disponibles.';

            seccionModificarTurno.hidden = false;

            seccionModificarTurno.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

            mensaje.textContent =
                `Editando turno N.º ${detalle.id_turno}.`;

        } catch (error) {
            console.error(
                'Error al abrir el formulario:',
                error
            );

            mensaje.textContent = error.message;

        } finally {
            operacionEnCurso = false;
            actualizarTabla();
        }
    }

    // =====================================================
    // 12. CONSULTAR DISPONIBILIDAD PARA MODIFICAR
    // =====================================================

    async function consultarHorariosModificacion() {
        if (!turnoEnEdicion || consultaDisponibilidadEnCurso) {
            return;
        }

        const fecha = nuevaFechaTurno.value;
        const idTurno = Number(modificarIdTurno.value);

        reiniciarHorarios();

        if (!fecha) {
            mensajeModificarTurno.textContent =
                'Seleccioná una fecha.';
            return;
        }

        if (fecha < obtenerFechaHoyArgentina()) {
            mensajeModificarTurno.textContent =
                'No se pueden consultar fechas anteriores.';
            return;
        }

        if (
            !Number.isSafeInteger(idTurno) ||
            idTurno <= 0
        ) {
            mensajeModificarTurno.textContent =
                'El turno seleccionado no es válido.';
            return;
        }

        const consultaActual = ++versionConsulta;

        consultaDisponibilidadEnCurso = true;
        btnConsultarDisponibilidadModificar.disabled = true;

        mensajeModificarTurno.textContent =
            'Consultando horarios disponibles...';

        try {
            const url =
                `/api/turnos/${idTurno}/disponibles-modificacion` +
                `?fecha=${encodeURIComponent(fecha)}`;

            const respuesta = await fetch(url, {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            const datos = await leerRespuesta(respuesta);

            if (
                consultaActual !== versionConsulta ||
                seccionModificarTurno.hidden ||
                modificarIdTurno.value !== String(idTurno) ||
                nuevaFechaTurno.value !== fecha
            ) {
                return;
            }

            const horarios = datos.horarios_disponibles;

            if (!Array.isArray(horarios)) {
                throw new Error(
                    'La API no devolvió horarios válidos.'
                );
            }

            if (horarios.length === 0) {
                reiniciarHorarios(
                    'No hay horarios disponibles'
                );

                mensajeModificarTurno.textContent =
                    'No hay horarios disponibles para esa fecha.';

                return;
            }

            nuevoHorarioTurno.innerHTML = '';

            nuevoHorarioTurno.appendChild(
                crearOpcion('', 'Seleccioná un horario')
            );

            horarios.forEach(horario => {
                const opcion = crearOpcion(
                    horario.hora_inicio,
                    `${horario.hora_inicio} a ${horario.hora_fin}`
                );

                opcion.dataset.idDisponibilidad =
                    String(horario.id_disponibilidad);

                nuevoHorarioTurno.appendChild(opcion);
            });

            nuevoHorarioTurno.disabled = false;

            mensajeModificarTurno.textContent =
                `Se encontraron ${horarios.length} horarios disponibles. ` +
                'Seleccioná uno y luego presioná Guardar cambios.';

            actualizarBotonGuardar();

        } catch (error) {
            if (consultaActual !== versionConsulta) return;

            console.error(
                'Error al consultar disponibilidad:',
                error
            );

            reiniciarHorarios();

            mensajeModificarTurno.textContent =
                error.message;

        } finally {
            consultaDisponibilidadEnCurso = false;
            btnConsultarDisponibilidadModificar.disabled = false;
            actualizarBotonGuardar();
        }
    }

    // =====================================================
    // 13. GUARDAR MODIFICACIÓN DEL TURNO
    // NUEVA FUNCIONALIDAD
    // =====================================================

    async function guardarModificacion(event) {
        event.preventDefault();

        if (
            !turnoEnEdicion ||
            guardadoEnCurso ||
            consultaDisponibilidadEnCurso
        ) {
            return;
        }

        const idTurno = Number(modificarIdTurno.value);
        const fecha = nuevaFechaTurno.value;
        const horario = obtenerHorarioSeleccionado();

        if (
            !Number.isSafeInteger(idTurno) ||
            idTurno <= 0
        ) {
            mensajeModificarTurno.textContent =
                'El turno seleccionado no es válido.';
            return;
        }

        if (!fecha || fecha < obtenerFechaHoyArgentina()) {
            mensajeModificarTurno.textContent =
                'Seleccioná una fecha válida.';
            return;
        }

        if (!horario) {
            mensajeModificarTurno.textContent =
                'Seleccioná un horario disponible.';
            return;
        }

        const matricula = Number(
            turnoEnEdicion.matricula_medico
        );

        const idPractica = Number(
            turnoEnEdicion.id_practica
        );

        const idEquipo = Number(
            turnoEnEdicion.id_equipo
        );

        const dniPaciente = Number(
            turnoEnEdicion.dni_paciente
        );

        const medioSolicitado =
            turnoEnEdicion.medio_solicitado;

        if (
            !Number.isSafeInteger(matricula) ||
            matricula <= 0 ||
            !Number.isSafeInteger(idPractica) ||
            idPractica <= 0 ||
            !Number.isSafeInteger(idEquipo) ||
            idEquipo <= 0 ||
            !Number.isSafeInteger(dniPaciente) ||
            dniPaciente <= 0 ||
            !medioSolicitado
        ) {
            mensajeModificarTurno.textContent =
                'Faltan datos del turno original. ' +
                'Cancelá la edición y volvé a intentarlo.';

            return;
        }

        const aceptado = window.confirm(
            `¿Confirmás la modificación del turno N.º ${idTurno}?\n\n` +
            `Nueva fecha: ${formatearFecha(fecha)}\n` +
            `Nuevo horario: ${horario.hora_inicio}\n\n` +
            'Los cambios se guardarán en MySQL.'
        );

        if (!aceptado) return;

        // Conservar los campos originales que no se editan
        const datosModificacion = {
            fecha_turno: fecha,
            hora_turno: horario.hora_inicio,
            medio_solicitado: medioSolicitado,
            dni_paciente: dniPaciente,
            id_practica: idPractica,
            id_equipo: idEquipo,
            matricula_medico: matricula,
            id_disponibilidad: horario.id_disponibilidad
        };

        guardadoEnCurso = true;
        operacionEnCurso = true;

        btnGuardarModificacion.disabled = true;
        btnConsultarDisponibilidadModificar.disabled = true;
        btnCancelarModificacion.disabled = true;

        nuevaFechaTurno.disabled = true;
        nuevoHorarioTurno.disabled = true;

        actualizarTabla();

        mensajeModificarTurno.textContent =
            'Guardando modificación del turno...';

        try {
            const respuesta = await fetch(
                `/api/turnos/${idTurno}`,
                {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify(datosModificacion)
                }
            );

            await leerRespuesta(respuesta);

            // Cerrar el formulario y consultar la tabla
            // nuevamente para mostrar los datos reales.
            cerrarFormularioModificar();

            try {
                await cargarTurnos();

                mensaje.textContent =
                    `Turno N.º ${idTurno} modificado correctamente. ` +
                    `Nueva fecha: ${formatearFecha(fecha)}. ` +
                    `Nuevo horario: ${horario.hora_inicio}.`;

            } catch (errorRecarga) {
                console.error(
                    'El turno se modificó, pero falló la recarga:',
                    errorRecarga
                );

                mensaje.textContent =
                    `Turno N.º ${idTurno} modificado correctamente, ` +
                    'pero no se pudo actualizar la tabla. ' +
                    'Recargá la página.';
            }

        } catch (error) {
            console.error(
                'Error al guardar modificación:',
                error
            );

            mensajeModificarTurno.textContent =
                error.message;

        } finally {
            guardadoEnCurso = false;
            operacionEnCurso = false;

            btnConsultarDisponibilidadModificar.disabled = false;
            btnCancelarModificacion.disabled = false;

            nuevaFechaTurno.disabled = false;
            nuevoHorarioTurno.disabled =
                nuevoHorarioTurno.options.length <= 1;

            actualizarBotonGuardar();
            actualizarTabla();
        }
    }

    // =====================================================
    // 14. CERRAR FORMULARIO SIN GUARDAR
    // =====================================================

    function cerrarFormularioModificar() {
        versionConsulta++;

        turnoEnEdicion = null;

        seccionModificarTurno.hidden = true;

        formModificarTurno.reset();

        modificarIdTurno.value = '';

        reiniciarHorarios();

        mensajeModificarTurno.textContent = '';
    }

    // =====================================================
    // 15. EVENTOS DEL FORMULARIO
    // =====================================================

    btnConsultarDisponibilidadModificar.addEventListener(
        'click',
        consultarHorariosModificacion
    );

    nuevaFechaTurno.addEventListener('change', () => {
        versionConsulta++;

        reiniciarHorarios();

        mensajeModificarTurno.textContent =
            'La fecha cambió. Consultá nuevamente los horarios disponibles.';
    });

    nuevoHorarioTurno.addEventListener('change', () => {
        actualizarBotonGuardar();

        const horario = obtenerHorarioSeleccionado();

        if (!horario) {
            mensajeModificarTurno.textContent =
                'Seleccioná un horario válido.';
            return;
        }

        mensajeModificarTurno.textContent =
            `Horario seleccionado: ${horario.hora_inicio}. ` +
            'Ya podés guardar los cambios.';
    });

    btnCancelarModificacion.addEventListener('click', () => {
        if (guardadoEnCurso) return;

        cerrarFormularioModificar();

        mensaje.textContent =
            'Edición cancelada. No se realizaron cambios.';
    });

    formModificarTurno.addEventListener(
        'submit',
        guardarModificacion
    );

    // =====================================================
    // 16. VERIFICAR SESIÓN Y CARGAR TURNOS
    // =====================================================

    try {
        const respuestaPerfil = await fetch(
            '/api/auth/perfil',
            {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${token}`
                }
            }
        );

        const datosPerfil =
            await leerRespuesta(respuestaPerfil);

        if (!['recepcionista', 'administrador'].includes(datosPerfil.usuario.rol)) {
            mensaje.textContent =
                'No tenés autorización para acceder al panel de recepción.';
            return;
        }

        const usuarioGuardado = JSON.parse(
            sessionStorage.getItem('usuario') || '{}'
        );

        bienvenida.textContent =
            `Bienvenido/a, ${usuarioGuardado.nombre || 'Recepción'}.`;

        buscarDni.addEventListener('input', aplicarFiltros);
        filtrarEstado.addEventListener('change', aplicarFiltros);

        await cargarTurnos();

    } catch (error) {
        console.error('Error en recepción:', error);
        mensaje.textContent = error.message;
    }

});
