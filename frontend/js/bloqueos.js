document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('formBloqueo');
    const medico = document.getElementById('medicoBloqueo');
    const desde = document.getElementById('desdeBloqueo');
    const hasta = document.getElementById('hastaBloqueo');
    const motivo = document.getElementById('motivoBloqueo');
    const mensaje = document.getElementById('mensajeBloqueos');
    const btnPrevia = document.getElementById('previsualizarBloqueo');
    const btnConfirmar = document.getElementById('confirmarBloqueo');
    const seccionAfectados = document.getElementById('seccionAfectados');
    const tituloAfectados = document.getElementById('tituloAfectados');
    const resumenAfectados = document.getElementById('resumenAfectados');
    const tablaAfectados = document.getElementById('tablaAfectados');
    const tablaBloqueos = document.getElementById('tablaBloqueos');
    const btnMedico = document.getElementById('listarBloqueosMedico');
    const btnTodos = document.getElementById('listarTodosBloqueos');
    const token = sessionStorage.getItem('token');
    let previa = null;
    let ocupado = false;

    function cerrarSesion() {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');
        window.location.replace('/login.html');
    }
    document.getElementById('cerrarSesionBloqueos').addEventListener('click', cerrarSesion);
    if (!token) { cerrarSesion(); return; }

    function mostrarMensaje(texto, tipo = '') {
        mensaje.textContent = texto;
        mensaje.className = 'mensaje' + (tipo ? ' ' + tipo : '');
    }

    function firmaFormulario() {
        return JSON.stringify([medico.value, desde.value, hasta.value]);
    }

    function cambiarOcupado(valor) {
        ocupado = valor;
        btnPrevia.disabled = valor;
        btnConfirmar.disabled = valor || !previa;
        btnMedico.disabled = valor;
        btnTodos.disabled = valor;
        for (const campo of [medico, desde, hasta, motivo]) campo.disabled = valor;
    }

    function invalidarPrevia() {
        previa = null;
        btnConfirmar.disabled = true;
        seccionAfectados.hidden = true;
    }
    for (const campo of [medico, desde, hasta]) campo.addEventListener('input', invalidarPrevia);

    async function pedir(url, opciones = {}) {
        const respuesta = await fetch(url, {
            ...opciones,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
                ...(opciones.headers || {})
            }
        });
        let datos;
        try { datos = await respuesta.json(); }
        catch { throw new Error('El servidor devolvió una respuesta no válida'); }
        if (respuesta.status === 401) {
            cerrarSesion();
            throw new Error('La sesión ha vencido. Iniciá sesión nuevamente');
        }
        if (!respuesta.ok) {
            const error = new Error(datos.error || datos.mensaje || 'No se pudo completar la operación');
            error.estado = respuesta.status;
            throw error;
        }
        return datos;
    }

    function celda(fila, valor) {
        const td = document.createElement('td');
        td.textContent = valor === null || valor === undefined ? '' : String(valor);
        fila.appendChild(td);
        return td;
    }

    function mostrarAfectados(datos, esPrevia) {
        tablaAfectados.replaceChildren();
        tituloAfectados.textContent = esPrevia ? 'Vista previa de turnos afectados' : 'Turnos afectados por el bloqueo';
        const lista = datos.turnos_afectados || [];
        resumenAfectados.textContent = `${datos.desde} hasta ${datos.hasta}. ${lista.length} turno(s) ${esPrevia ? 'se cancelarán al confirmar' : 'vinculados al bloqueo'}.`;
        for (const turno of lista) {
            const tr = document.createElement('tr');
            celda(tr, turno.id_turno);
            celda(tr, turno.dni_paciente);
            celda(tr, turno.fecha_turno);
            celda(tr, turno.hora_turno);
            celda(tr, turno.estado_anterior || turno.estado_turno);
            celda(tr, esPrevia ? 'Sin cambios: vista previa' : turno.estado_turno);
            tablaAfectados.appendChild(tr);
        }
        if (!lista.length) {
            const tr = document.createElement('tr');
            const td = celda(tr, esPrevia ? 'No hay turnos activos afectados. El bloqueo impedirá nuevas asignaciones en ese período.' : 'Este bloqueo no necesitó cancelar turnos.');
            td.colSpan = 6;
            tablaAfectados.appendChild(tr);
        }
        seccionAfectados.hidden = false;
    }

    async function cargarBloqueos(matricula = '') {
        const parametros = new URLSearchParams();
        if (matricula) parametros.set('matricula_medico', matricula);
        const datos = await pedir('/api/bloqueos' + (parametros.size ? '?' + parametros : ''));
        tablaBloqueos.replaceChildren();
        for (const bloqueo of datos.bloqueos || []) {
            const tr = document.createElement('tr');
            celda(tr, bloqueo.id_bloqueo);
            celda(tr, `${bloqueo.apellido_medico}, ${bloqueo.nombre_medico} (${bloqueo.matricula_medico})`);
            celda(tr, bloqueo.desde);
            celda(tr, bloqueo.hasta);
            celda(tr, bloqueo.motivo);
            celda(tr, bloqueo.total_afectados);
            const boton = document.createElement('button');
            boton.type = 'button';
            boton.textContent = 'Ver turnos';
            boton.addEventListener('click', async () => {
                if (ocupado) return;
                invalidarPrevia();
                cambiarOcupado(true);
                try {
                    const detalle = await pedir('/api/bloqueos/' + encodeURIComponent(bloqueo.id_bloqueo));
                    mostrarAfectados(detalle, false);
                    mostrarMensaje(`Bloqueo N.º ${detalle.id_bloqueo}. Motivo: ${detalle.motivo}`);
                } catch (error) { mostrarMensaje(error.message, 'error'); }
                finally { cambiarOcupado(false); }
            });
            const acciones = document.createElement('td');
            acciones.appendChild(boton);
            tr.appendChild(acciones);
            tablaBloqueos.appendChild(tr);
        }
        if (!tablaBloqueos.children.length) {
            const tr = document.createElement('tr');
            const td = celda(tr, 'No hay bloqueos registrados para esta consulta.');
            td.colSpan = 7;
            tablaBloqueos.appendChild(tr);
        }
    }

    btnPrevia.addEventListener('click', async () => {
        if (ocupado || !form.reportValidity()) return;
        invalidarPrevia();
        const firma = firmaFormulario();
        const datosFormulario = { matricula_medico: Number(medico.value), desde: desde.value, hasta: hasta.value };
        cambiarOcupado(true);
        mostrarMensaje('Consultando turnos afectados…');
        try {
            const consulta = new URLSearchParams(datosFormulario);
            const resultado = await pedir('/api/bloqueos/afectados?' + consulta);
            if (firma !== firmaFormulario()) throw new Error('Los datos cambiaron. Consultá nuevamente la vista previa');
            previa = { firma, datos: datosFormulario, ids: resultado.turnos_afectados.map(turno => turno.id_turno) };
            mostrarAfectados(resultado, true);
            mostrarMensaje('Revisá los turnos y confirmá el bloqueo para aplicar las cancelaciones.', 'aviso');
        } catch (error) { mostrarMensaje(error.message, 'error'); }
        finally { cambiarOcupado(false); }
    });

    form.addEventListener('submit', async evento => {
        evento.preventDefault();
        if (ocupado || !form.reportValidity()) return;
        if (!previa || previa.firma !== firmaFormulario()) {
            invalidarPrevia();
            mostrarMensaje('Consultá primero la vista previa del médico y período seleccionados.', 'error');
            return;
        }
        if (!window.confirm(`Se bloqueará la agenda y se cancelarán ${previa.ids.length} turno(s). ¿Confirmás la operación?`)) return;
        const cuerpo = { ...previa.datos, motivo: motivo.value.trim(), turnos_esperados: previa.ids };
        cambiarOcupado(true);
        mostrarMensaje('Registrando bloqueo y cancelaciones…');
        try {
            const resultado = await pedir('/api/bloqueos', { method: 'POST', body: JSON.stringify(cuerpo) });
            previa = null;
            mostrarAfectados(resultado, false);
            mostrarMensaje(`${resultado.mensaje}. Bloqueo N.º ${resultado.id_bloqueo}: ${resultado.total_afectados} turno(s) cancelados.`, 'exito');
            try { await cargarBloqueos(medico.value); }
            catch { mostrarMensaje(`El bloqueo N.º ${resultado.id_bloqueo} se guardó, pero no se pudo actualizar el listado. Consultalo nuevamente.`, 'aviso'); }
        } catch (error) {
            if (error.estado === 409) invalidarPrevia();
            mostrarMensaje(error.message, 'error');
        } finally { cambiarOcupado(false); }
    });

    async function consultarListado(soloMedico) {
        if (ocupado) return;
        if (soloMedico && !medico.value) {
            mostrarMensaje('Seleccioná un médico o utilizá la consulta de todos los bloqueos.', 'error');
            return;
        }
        cambiarOcupado(true);
        try {
            await cargarBloqueos(soloMedico ? medico.value : '');
            mostrarMensaje('Consulta de bloqueos actualizada.');
        } catch (error) { mostrarMensaje(error.message, 'error'); }
        finally { cambiarOcupado(false); }
    }
    btnMedico.addEventListener('click', () => consultarListado(true));
    btnTodos.addEventListener('click', () => consultarListado(false));

    try {
        const perfil = await pedir('/api/auth/perfil');
        if (!['administrador', 'recepcionista'].includes(perfil.usuario.rol)) {
            mostrarMensaje('Tu perfil no tiene permiso para gestionar bloqueos de agenda.', 'error');
            return;
        }
        document.getElementById('volverPanelBloqueos').href =
            perfil.usuario.rol === 'recepcionista' ? 'recepcion.html' : 'dashboard.html';
        const datos = await pedir('/api/bloqueos/medicos');
        for (const profesional of datos.medicos || []) {
            const opcion = document.createElement('option');
            opcion.value = String(profesional.matricula_medico);
            opcion.textContent = `${profesional.apellido_medico}, ${profesional.nombre_medico} (${profesional.matricula_medico}) - ${profesional.nombre_servicio}`;
            medico.appendChild(opcion);
        }
        document.getElementById('operacionBloqueos').hidden = false;
        await cargarBloqueos();
        mostrarMensaje('Seleccioná el médico y el período; después consultá los turnos afectados.');
    } catch (error) { mostrarMensaje(error.message, 'error'); }
});
