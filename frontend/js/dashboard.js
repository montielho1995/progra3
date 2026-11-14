
document.addEventListener('DOMContentLoaded', async () => {

    const bienvenida = document.getElementById('bienvenida');
    const mensaje = document.getElementById('mensajeDashboard');
    const btnCerrarSesion = document.getElementById('btnCerrarSesion');
    const tablaTurnos = document.getElementById('tablaTurnos');
    const buscarDni = document.getElementById('buscarDni');
    const filtrarEstado = document.getElementById('filtrarEstado');

    const token = sessionStorage.getItem('token');

    // Cerrar sesión
    btnCerrarSesion.addEventListener('click', () => {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');
        window.location.replace('/login.html');
    });

    // Verificar si existe una sesión
    if (!token) {
        window.location.replace('/login.html');
        return;
    }

    // Mostrar turnos en la tabla
    function mostrarTurnos(turnos) {

        tablaTurnos.innerHTML = '';

        if (turnos.length === 0) {
            const fila = tablaTurnos.insertRow();
            const celda = fila.insertCell();

            celda.colSpan = 5;
            celda.textContent = 'No se encontraron turnos';
            return;
        }

        turnos.forEach(turno => {

            const fila = tablaTurnos.insertRow();

            const fecha = turno.fecha_turno.slice(0, 10);
            const [anio, mes, dia] = fecha.split('-');

            const valores = [
                turno.id_turno,
                `${dia}/${mes}/${anio}`,
                turno.hora_turno,
                turno.dni_paciente,
                turno.estado_turno
            ];

            valores.forEach(valor => {
                const celda = fila.insertCell();
                celda.textContent = valor ?? '';
            });
        });
    }

    try {

        // 1. Verificar autorización del administrador
        const respuesta = await fetch('/api/auth/admin', {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!respuesta.ok) {
            sessionStorage.removeItem('token');
            sessionStorage.removeItem('usuario');
            window.location.replace('/login.html');
            return;
        }

        const datos = await respuesta.json();

        bienvenida.textContent =
            `Bienvenido, administrador. Tu ID es ${datos.usuario.id_usuario}.`;

        
        // 2. Cargar turnos desde la API protegida
        // Enviar el token JWT del administrador
        const respuestaTurnos = await fetch('/api/turnos', {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const turnos = await respuestaTurnos.json();

        // Ordenar por fecha y hora
        turnos.sort((a, b) => {

            const fechaA = `${a.fecha_turno} ${a.hora_turno}`;
            const fechaB = `${b.fecha_turno} ${b.hora_turno}`;

            return fechaA.localeCompare(fechaB);
        });

        // 3. Aplicar los dos filtros simultáneamente
        function aplicarFiltros() {

            const dniBuscado = buscarDni.value.trim();
            const estadoSeleccionado = filtrarEstado.value;

            const turnosFiltrados = turnos.filter(turno => {

                // Filtro por DNI
                const coincideDni = String(
                    turno.dni_paciente
                ).startsWith(dniBuscado);

                // Filtro por estado
                const coincideEstado =
                    estadoSeleccionado === 'Todos' ||
                    turno.estado_turno === estadoSeleccionado;

                // Deben cumplirse ambos filtros
                return coincideDni && coincideEstado;
            });

            mostrarTurnos(turnosFiltrados);

            mensaje.textContent =
                `Se encontraron ${turnosFiltrados.length} turnos.`;
        }

        // 4. Escuchar cambios en los filtros
        buscarDni.addEventListener('input', aplicarFiltros);

        filtrarEstado.addEventListener('change', aplicarFiltros);

        // 5. Mostrar todos los turnos inicialmente
        aplicarFiltros();

    } catch (error) {

        console.error('Error en el dashboard:', error);

        mensaje.textContent = error.message;
    }
});
