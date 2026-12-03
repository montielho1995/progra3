document.addEventListener('DOMContentLoaded', async () => {
    const MAX_ASIGNACIONES = 50;
    const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const token = sessionStorage.getItem('token');
    const formulario = document.getElementById('formAsignaciones');
    const grupo = document.getElementById('grupoAsignaciones');
    const contenedor = document.getElementById('asignaciones');
    const mensaje = document.getElementById('mensajeLote');
    const agregar = document.getElementById('agregarAsignacion');
    const guardar = document.getElementById('guardarAsignaciones');
    const cantidad = document.getElementById('cantidadAsignaciones');
    const resultado = document.getElementById('resultadoLote');
    const resumen = document.getElementById('resumenLote');
    const filasResultado = document.getElementById('filasResultado');
    let catalogos;
    let siguienteId = 0;
    let listo = false;
    let enProceso = false;
    let loteConfirmado = false;
    let resultadoIndeterminado = false;

    function cerrarSesion() {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');
        window.location.replace('/login.html');
    }

    document.getElementById('cerrarSesionMasiva').addEventListener('click', cerrarSesion);
    if (!token) {
        cerrarSesion();
        return;
    }

    function anunciar(texto, tipo = 'info') {
        mensaje.textContent = texto;
        mensaje.dataset.tipo = tipo;
    }

    async function leerRespuesta(respuesta) {
        let datos;
        try {
            datos = await respuesta.json();
        } catch {
            throw new Error(`No se pudo interpretar la respuesta del servidor (HTTP ${respuesta.status}). Consultá los turnos antes de repetir la operación.`);
        }
        if (respuesta.status === 401) {
            cerrarSesion();
        }
        if (!respuesta.ok) {
            const error = new Error(typeof datos?.error === 'string' ? datos.error : `No se pudo completar la operación (HTTP ${respuesta.status}).`);
            error.datos = datos;
            error.estado = respuesta.status;
            throw error;
        }
        return datos;
    }

    function filas() {
        return Array.from(contenedor.querySelectorAll('.asignacion'));
    }

    function campo(fila, nombre) {
        return fila.querySelector(`[data-campo="${nombre}"]`);
    }

    function hoyArgentina() {
        const partes = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
        }).formatToParts(new Date());
        const valor = tipo => partes.find(parte => parte.type === tipo).value;
        return `${valor('year')}-${valor('month')}-${valor('day')}`;
    }

    function opcion(valor, etiqueta) {
        const item = document.createElement('option');
        item.value = String(valor);
        item.textContent = etiqueta;
        return item;
    }

    function llenarSelect(select, items, identificar, describir, vacio) {
        const anterior = select.value;
        const opciones = document.createDocumentFragment();
        opciones.appendChild(opcion('', items.length ? 'Seleccioná una opción' : vacio));
        for (const item of items) opciones.appendChild(opcion(identificar(item), describir(item)));
        select.replaceChildren(opciones);
        if (items.some(item => String(identificar(item)) === anterior)) select.value = anterior;
        select.disabled = items.length === 0;
    }

    function actualizarDisponibilidades(fila) {
        const matricula = Number(campo(fila, 'matricula_medico').value);
        const fecha = campo(fila, 'fecha_turno').value;
        const dia = fecha ? DIAS[new Date(fecha + 'T00:00:00Z').getUTCDay()] : null;
        const disponibles = catalogos.disponibilidades.filter(item =>
            Number(item.matricula_medico) === matricula && (!dia || item.dia === dia)
        );
        const unicas = Array.from(new Map(disponibles.map(item => [String(item.id_disponibilidad), item])).values());
        llenarSelect(campo(fila, 'id_disponibilidad'), unicas,
            item => item.id_disponibilidad,
            item => `${item.dia} ${String(item.hora_desde).slice(0, 5)} - ${String(item.hora_hasta).slice(0, 5)} (#${item.id_disponibilidad})`,
            'Sin disponibilidad para el médico y la fecha'
        );
    }

    function actualizarCompatibilidades(fila) {
        const practicaId = Number(campo(fila, 'id_practica').value);
        const practica = catalogos.practicas.find(item => Number(item.id_practica) === practicaId);
        const medicos = practica ? catalogos.medicos.filter(item =>
            Number(item.id_servicio) === Number(practica.id_servicio) &&
            catalogos.habilitaciones_medico.some(vinculo => Number(vinculo.matricula_medico) === Number(item.matricula_medico) && Number(vinculo.id_practica) === practicaId)
        ) : [];
        const equipos = practica ? catalogos.equipos.filter(item =>
            Number(item.id_servicio) === Number(practica.id_servicio) &&
            catalogos.habilitaciones_equipo.some(vinculo => Number(vinculo.id_equipo) === Number(item.id_equipo) && Number(vinculo.id_practica) === practicaId)
        ) : [];
        llenarSelect(campo(fila, 'matricula_medico'), medicos, item => item.matricula_medico,
            item => `${item.apellido_medico}, ${item.nombre_medico} (#${item.matricula_medico})`, 'Seleccioná una práctica con médicos habilitados');
        llenarSelect(campo(fila, 'id_equipo'), equipos, item => item.id_equipo,
            item => `${item.nombre_equipo} (#${item.id_equipo})`, 'Seleccioná una práctica con equipos habilitados');
        actualizarDisponibilidades(fila);
    }

    function actualizarControles() {
        const actuales = filas();
        grupo.disabled = !listo || enProceso;
        agregar.disabled = enProceso || actuales.length >= MAX_ASIGNACIONES;
        guardar.disabled = enProceso || actuales.length === 0 || loteConfirmado || resultadoIndeterminado;
        cantidad.textContent = `${actuales.length} de ${MAX_ASIGNACIONES} asignaciones`;
        actuales.forEach((fila, indice) => {
            fila.querySelector('legend').textContent = `Asignación ${indice + 1}`;
            fila.querySelector('[data-quitar]').disabled = enProceso || actuales.length === 1;
        });
    }

    function limpiarResultado() {
        resultado.hidden = true;
        resumen.textContent = '';
        filasResultado.replaceChildren();
        for (const fila of filas()) {
            fila.classList.remove('fila-invalida');
            fila.querySelector('[data-error]').textContent = '';
        }
    }

    function registrarCambio() {
        if (enProceso) return;
        loteConfirmado = false;
        resultadoIndeterminado = false;
        limpiarResultado();
        anunciar('Lote sin enviar. Si una asignación falla, no se guardará ninguna.');
        actualizarControles();
    }

    function crearCampo(fila, nombre, etiqueta, tipo) {
        const wrapper = document.createElement('div');
        wrapper.className = 'campo-asignacion';
        const label = document.createElement('label');
        const control = document.createElement(tipo === 'select' ? 'select' : 'input');
        control.id = `asignacion-${fila.dataset.identificador}-${nombre}`;
        control.dataset.campo = nombre;
        control.required = true;
        if (tipo !== 'select') control.type = tipo;
        label.htmlFor = control.id;
        label.textContent = etiqueta;
        wrapper.append(label, control);
        fila.querySelector('.campos-asignacion').appendChild(wrapper);
        return control;
    }

    function agregarFila() {
        if (!listo || enProceso || filas().length >= MAX_ASIGNACIONES) return;
        const fila = document.createElement('fieldset');
        fila.className = 'asignacion';
        fila.dataset.identificador = String(++siguienteId);
        const legend = document.createElement('legend');
        const campos = document.createElement('div');
        campos.className = 'campos-asignacion';
        fila.append(legend, campos);
        const fecha = crearCampo(fila, 'fecha_turno', 'Fecha', 'date');
        fecha.min = hoyArgentina();
        const hora = crearCampo(fila, 'hora_turno', 'Hora', 'time');
        hora.step = '60';
        const medio = crearCampo(fila, 'medio_solicitado', 'Medio de solicitud', 'select');
        for (const nombre of ['Web', 'Teléfono', 'Correo electrónico']) medio.appendChild(opcion(nombre, nombre));
        const dni = crearCampo(fila, 'dni_paciente', 'DNI del paciente registrado', 'number');
        dni.min = '1';
        dni.step = '1';
        const practica = crearCampo(fila, 'id_practica', 'Práctica', 'select');
        crearCampo(fila, 'matricula_medico', 'Médico habilitado', 'select');
        crearCampo(fila, 'id_equipo', 'Equipo compatible', 'select');
        crearCampo(fila, 'id_disponibilidad', 'Disponibilidad del médico', 'select');
        llenarSelect(practica, catalogos.practicas, item => item.id_practica,
            item => `${item.nombre_practica} (${item.duracion} min, #${item.id_practica})`, 'No hay prácticas cargadas');
        practica.addEventListener('change', () => actualizarCompatibilidades(fila));
        campo(fila, 'matricula_medico').addEventListener('change', () => actualizarDisponibilidades(fila));
        fecha.addEventListener('change', () => actualizarDisponibilidades(fila));
        const error = document.createElement('p');
        error.className = 'error-asignacion';
        error.dataset.error = '';
        error.setAttribute('role', 'alert');
        const quitar = document.createElement('button');
        quitar.type = 'button';
        quitar.className = 'boton-quitar';
        quitar.dataset.quitar = '';
        quitar.textContent = 'Quitar asignación';
        quitar.addEventListener('click', () => {
            if (enProceso || filas().length === 1) return;
            fila.remove();
            registrarCambio();
        });
        fila.append(error, quitar);
        contenedor.appendChild(fila);
        actualizarCompatibilidades(fila);
        registrarCambio();
    }

    function extraerTurno(fila) {
        const hora = campo(fila, 'hora_turno').value;
        return {
            fecha_turno: campo(fila, 'fecha_turno').value,
            hora_turno: /^\d{2}:\d{2}$/.test(hora) ? hora + ':00' : hora,
            medio_solicitado: campo(fila, 'medio_solicitado').value,
            dni_paciente: Number(campo(fila, 'dni_paciente').value),
            id_practica: Number(campo(fila, 'id_practica').value),
            id_equipo: Number(campo(fila, 'id_equipo').value),
            matricula_medico: Number(campo(fila, 'matricula_medico').value),
            id_disponibilidad: Number(campo(fila, 'id_disponibilidad').value),
        };
    }

    function agregarResultado(indice, turno, descripcion) {
        const fila = document.createElement('tr');
        for (const valor of [indice, turno.dni_paciente, `${turno.fecha_turno} ${turno.hora_turno}`, descripcion]) {
            const celda = document.createElement('td');
            celda.textContent = String(valor);
            fila.appendChild(celda);
        }
        filasResultado.appendChild(fila);
    }

    formulario.addEventListener('submit', async event => {
        event.preventDefault();
        if (!listo || enProceso || loteConfirmado || resultadoIndeterminado || !formulario.reportValidity()) return;
        const turnos = filas().map(extraerTurno);
        if (!turnos.length || turnos.length > MAX_ASIGNACIONES) return;
        limpiarResultado();
        const identificadores = ['dni_paciente', 'id_practica', 'id_equipo', 'matricula_medico', 'id_disponibilidad'];
        const incompleta = turnos.findIndex(turno => identificadores.some(nombre => !Number.isSafeInteger(turno[nombre]) || turno[nombre] <= 0));
        if (incompleta !== -1) {
            const fila = filas()[incompleta];
            const texto = 'Completá el DNI y seleccioná una práctica, un médico, un equipo y una disponibilidad válidos.';
            fila.classList.add('fila-invalida');
            fila.querySelector('[data-error]').textContent = texto;
            anunciar(`La asignación ${incompleta + 1} está incompleta. El lote no se envió al servidor.`, 'error');
            fila.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
        }
        if (!window.confirm(
            `Vas a registrar ${turnos.length} turno(s).\n` +
            'Si una asignación falla, no se guardará ninguna.\n\n' +
            '¿Deseás guardar el lote completo?'
        )) return;
        enProceso = true;
        actualizarControles();
        anunciar('Procesando el lote completo. Esperá el resultado antes de volver a enviarlo.');
        try {
            const respuesta = await fetch('/api/asignaciones-masivas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ turnos }),
            });
            const datos = await leerRespuesta(respuesta);
            if (respuesta.status !== 201 || !Array.isArray(datos.turnos) || datos.turnos.length !== turnos.length || datos.total_creados !== turnos.length) {
                throw new Error('El servidor respondió sin un resumen completo. Consultá los turnos antes de repetir el lote.');
            }
            loteConfirmado = true;
            resultado.hidden = false;
            resumen.textContent = `Política: todo o nada. Solicitadas: ${datos.total_solicitados}. Creadas: ${datos.total_creados}.`;
            datos.turnos.forEach((creado, indice) => agregarResultado(indice + 1, turnos[indice], `Creada: turno N.º ${creado.id_turno}, ${creado.estado_turno || 'Reservado'}.`));
            anunciar(datos.mensaje || 'Se guardó el lote completo.', 'exito');
        } catch (error) {
            if (error.datos && error.datos.total_creados === 0) {
                resultado.hidden = false;
                resumen.textContent = `Política: todo o nada. Solicitadas: ${error.datos.total_solicitados}. Creadas: 0. Se rechazó la operación completa.`;
                const indiceError = error.datos.indice_asignacion;
                turnos.forEach((turno, indice) => {
                    const causa = indice + 1 === indiceError;
                    agregarResultado(indice + 1, turno, causa ? `Rechazada: ${error.message}` : 'No guardada: operación rechazada.');
                    if (causa) {
                        const fila = filas()[indice];
                        fila.classList.add('fila-invalida');
                        fila.querySelector('[data-error]').textContent = error.message;
                        fila.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    }
                });
                anunciar(error.message + ' No se guardó ningún turno del lote.', 'error');
            } else {
                resultadoIndeterminado = true;
                anunciar('No se pudo confirmar el resultado. Consultá el listado de turnos antes de volver a enviar. ' + error.message, 'error');
            }
        } finally {
            enProceso = false;
            actualizarControles();
        }
    });

    agregar.addEventListener('click', agregarFila);
    contenedor.addEventListener('input', registrarCambio);
    contenedor.addEventListener('change', registrarCambio);
    document.getElementById('nuevoLote').addEventListener('click', () => {
        if (enProceso) return;
        contenedor.replaceChildren();
        loteConfirmado = false;
        resultadoIndeterminado = false;
        agregarFila();
    });

    try {
        const perfil = await leerRespuesta(await fetch('/api/auth/perfil', { headers: { Authorization: `Bearer ${token}` } }));
        const rol = perfil.usuario?.rol;
        if (!['administrador', 'recepcionista'].includes(rol)) {
            anunciar('Tu perfil no tiene permiso para asignar turnos en forma masiva.', 'error');
            return;
        }
        document.getElementById('volverPanel').href = rol === 'recepcionista' ? 'recepcion.html' : 'dashboard.html';
        document.getElementById('bienvenidaMasiva').textContent = `Sesión autorizada: ${rol}.`;
        catalogos = await leerRespuesta(await fetch('/api/catalogos', { headers: { Authorization: `Bearer ${token}` } }));
        const requeridos = ['medicos', 'practicas', 'equipos', 'disponibilidades', 'habilitaciones_medico', 'habilitaciones_equipo'];
        if (requeridos.some(nombre => !Array.isArray(catalogos[nombre]))) {
            throw new Error('El servidor no devolvió los catálogos necesarios.');
        }
        if (!catalogos.practicas.length || !catalogos.medicos.length || !catalogos.equipos.length || !catalogos.disponibilidades.length) {
            throw new Error('Faltan prácticas, médicos, equipos o disponibilidades en la base de datos. Completá esos datos y recargá la página.');
        }
        listo = true;
        agregarFila();
    } catch (error) {
        anunciar(error.message, 'error');
        grupo.disabled = true;
    }
});
