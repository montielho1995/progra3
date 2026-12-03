
document.addEventListener('DOMContentLoaded', () => {

    // ==========================================
    // ELEMENTOS DEL FORMULARIO
    // ==========================================

    const formBuscar = document.getElementById('formBuscarPaciente');
    const formEditar = document.getElementById('formEditarPaciente');

    const dniBuscar = document.getElementById('dniBuscarPaciente');
    const mensaje = document.getElementById('mensajePaciente');

    const dni = document.getElementById('pacienteDni');
    const nombre = document.getElementById('pacienteNombre');
    const apellido = document.getElementById('pacienteApellido');
    const fechaNacimiento =
        document.getElementById('pacienteFechaNacimiento');
    const email = document.getElementById('pacienteEmail');
    const telefono = document.getElementById('pacienteTelefono');
    const obraSocial = document.getElementById('pacienteObraSocial');
    const numeroAfiliado =
        document.getElementById('pacienteNumeroAfiliado');

    const btnBuscar = document.getElementById('btnBuscarPaciente');
    const btnGuardar = document.getElementById('btnGuardarPaciente');
    const btnCancelar =
        document.getElementById('btnCancelarEdicionPaciente');

    let operacionEnCurso = false;

    // ==========================================
    // FUNCIONES AUXILIARES
    // ==========================================

    function obtenerToken() {
        return sessionStorage.getItem('token');
    }

    function mostrarMensaje(texto) {
        mensaje.textContent = texto;
    }

    function limpiarFormulario() {
        formEditar.reset();
        formEditar.hidden = true;
        dni.value = '';
    }

    function cambiarEstadoBotones(enCurso) {
        operacionEnCurso = enCurso;
        btnBuscar.disabled = enCurso;
        btnGuardar.disabled = enCurso;
        btnCancelar.disabled = enCurso;
    }

    async function leerRespuesta(respuesta) {
        let datos;

        try {
            datos = await respuesta.json();
        } catch {
            throw new Error(
                `Respuesta inválida del servidor (HTTP ${respuesta.status})`
            );
        }

        if (respuesta.status === 401) {
            throw new Error(
                'Tu sesión venció. Cerrá sesión e ingresá nuevamente.'
            );
        }

        if (!respuesta.ok) {
            throw new Error(
                datos.error ||
                datos.mensaje ||
                'No se pudo completar la operación'
            );
        }

        return datos;
    }


    // ==========================================
    // CARGAR OBRAS SOCIALES DESDE MYSQL
    // ==========================================

    async function cargarObrasSociales() {
        const token = obtenerToken();

        obraSocial.disabled = true;
        obraSocial.innerHTML = '';

        const opcionInicial = document.createElement('option');
        opcionInicial.value = '';
        opcionInicial.textContent = 'Cargando obras sociales...';
        obraSocial.appendChild(opcionInicial);

        try {
            if (!token) {
                throw new Error('No hay una sesión activa.');
            }

            const respuesta = await fetch(
                '/api/pacientes/obras-sociales',
                {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const obrasSociales = await leerRespuesta(respuesta);

            if (!Array.isArray(obrasSociales)) {
                throw new Error(
                    'La API no devolvió una lista válida de obras sociales.'
                );
            }

            obraSocial.innerHTML = '';

            const sinObraSocial = document.createElement('option');
            sinObraSocial.value = '';
            sinObraSocial.textContent = 'Sin obra social';
            obraSocial.appendChild(sinObraSocial);

            obrasSociales.forEach(obra => {
                const opcion = document.createElement('option');

                opcion.value = String(obra.id_os);
                opcion.textContent = obra.nombre_os;

                obraSocial.appendChild(opcion);
            });

            obraSocial.disabled = false;

        } catch (error) {
            console.error('Error al cargar obras sociales:', error);

            obraSocial.innerHTML = '';

            const opcionError = document.createElement('option');
            opcionError.value = '';
            opcionError.textContent = 'No se pudieron cargar las obras sociales';

            obraSocial.appendChild(opcionError);

            mostrarMensaje(error.message);
        }
    }


    // ==========================================
    // BUSCAR PACIENTE POR DNI
    // ==========================================

    formBuscar.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (operacionEnCurso) return;

        limpiarFormulario();

        const dniIngresado = dniBuscar.value.trim();

        if (!/^\d{7,8}$/.test(dniIngresado)) {
            mostrarMensaje('Ingresá un DNI válido de 7 u 8 dígitos.');
            return;
        }

        const token = obtenerToken();

        if (!token) {
            mostrarMensaje('No hay una sesión activa.');
            return;
        }

        cambiarEstadoBotones(true);
        mostrarMensaje('Buscando paciente...');

        try {
            const respuesta = await fetch(
                `/api/pacientes/${encodeURIComponent(dniIngresado)}`,
                {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const paciente = await leerRespuesta(respuesta);

            dni.value = paciente.dni_paciente;
            nombre.value = paciente.nombre_paciente ?? '';
            apellido.value = paciente.apellido_paciente ?? '';
            fechaNacimiento.value = paciente.fec_nac_paciente ?? '';
            email.value = paciente.email_paciente ?? '';
            telefono.value = paciente.tel_paciente ?? '';
            obraSocial.value = paciente.id_os ?? '';
            numeroAfiliado.value =
                paciente.nro_afiliado_paciente ?? '';

            formEditar.hidden = false;

            mostrarMensaje(
                `Paciente encontrado: ${paciente.nombre_paciente} ` +
                `${paciente.apellido_paciente}.`
            );

        } catch (error) {
            console.error('Error al buscar paciente:', error);
            mostrarMensaje(error.message);

        } finally {
            cambiarEstadoBotones(false);
        }
    });

    // ==========================================
    // ACTUALIZAR DATOS DEL PACIENTE
    // ==========================================

    formEditar.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (operacionEnCurso || formEditar.hidden) return;

        const token = obtenerToken();

        if (!token) {
            mostrarMensaje('No hay una sesión activa.');
            return;
        }

        const idObraSocial = obraSocial.value.trim();
        const afiliado = numeroAfiliado.value.trim();

        if (Boolean(idObraSocial) !== Boolean(afiliado)) {
            mostrarMensaje(
                'Debés completar tanto la obra social como ' +
                'el número de afiliado, o dejar ambos vacíos.'
            );
            return;
        }

        const datos = {
            nombre_paciente: nombre.value.trim(),
            apellido_paciente: apellido.value.trim(),
            fec_nac_paciente: fechaNacimiento.value,
            email_paciente: email.value.trim() || null,
            tel_paciente: telefono.value.trim() || null,
            id_os: idObraSocial ? Number(idObraSocial) : null,
            nro_afiliado_paciente: afiliado ? Number(afiliado) : null
        };

        const confirmado = window.confirm(
            `¿Deseás guardar los cambios del paciente ` +
            `con DNI ${dni.value}?`
        );

        if (!confirmado) return;

        cambiarEstadoBotones(true);
        mostrarMensaje('Guardando datos del paciente...');

        try {
            const respuesta = await fetch(
                `/api/pacientes/${encodeURIComponent(dni.value)}`,
                {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify(datos)
                }
            );

            const resultado = await leerRespuesta(respuesta);

            mostrarMensaje(
                resultado.mensaje ||
                'Datos del paciente actualizados correctamente.'
            );

        } catch (error) {
            console.error('Error al actualizar paciente:', error);
            mostrarMensaje(error.message);

        } finally {
            cambiarEstadoBotones(false);
        }
    });

    // ==========================================
    // CANCELAR EDICIÓN
    // ==========================================

    btnCancelar.addEventListener('click', () => {
        if (operacionEnCurso) return;

        limpiarFormulario();
        mostrarMensaje('Edición cancelada. No se guardaron cambios.');


    });

    // Cargar las obras sociales al abrir el panel
    cargarObrasSociales();



});
