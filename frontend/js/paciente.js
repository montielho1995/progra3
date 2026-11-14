
document.addEventListener('DOMContentLoaded', async () => {

    const bienvenida = document.getElementById('bienvenida');
    const btnConsultar = document.getElementById('btnConsultar');
    const btnCerrarSesion = document.getElementById('btnCerrarSesion');
    const mensaje = document.getElementById('mensaje');
    const tablaTurnos = document.getElementById('tablaTurnos');

    // 1. Recuperar los datos de sesión
    const token = sessionStorage.getItem('token');
    let usuario;

    try {
        usuario = JSON.parse(sessionStorage.getItem('usuario'));
    } catch {
        usuario = null;
    }

    // 2. Función para cerrar sesión
    function cerrarSesion() {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');
        window.location.replace('/login.html');
    }

    btnCerrarSesion.addEventListener('click', cerrarSesion);

    // 3. Verificar que exista una sesión de paciente
    if (!token || !usuario || usuario.rol !== 'paciente') {
        cerrarSesion();
        return;
    }

    // 4. Validar el token y el rol contra el backend
    try {
        const respuesta = await fetch('/api/auth/perfil', {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!respuesta.ok) {
            cerrarSesion();
            return;
        }

        const datos = await respuesta.json();

        if (
            !datos.usuario ||
            datos.usuario.rol !== 'paciente' ||
            datos.usuario.id_usuario !== usuario.id_usuario
        ) {
            cerrarSesion();
            return;
        }

        bienvenida.textContent = `Bienvenido, ${usuario.nombre}`;

    } catch (error) {
        mensaje.textContent = 'No se pudo validar la sesión.';
        btnConsultar.disabled = true;
        return;
    }

    // 5. Consultar los turnos del paciente
    btnConsultar.addEventListener('click', async () => {

        btnConsultar.disabled = true;
        tablaTurnos.replaceChildren();
        mensaje.textContent = 'Consultando turnos...';

        try {
            const respuesta = await fetch(
                '/api/turnos/mis-turnos-paciente',
                {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (respuesta.status === 401) {
                cerrarSesion();
                return;
            }

            if (respuesta.status === 403) {
                throw new Error(
                    'No tenés permisos para consultar estos turnos.'
                );
            }

            if (!respuesta.ok) {
                throw new Error(
                    'No se pudieron consultar los turnos.'
                );
            }

            const turnos = await respuesta.json();

            if (!Array.isArray(turnos)) {
                throw new Error(
                    'El servidor devolvió un formato inesperado.'
                );
            }

            if (turnos.length === 0) {
                mensaje.textContent = 'No tenés turnos registrados.';
                return;
            }

            // Convertir YYYY-MM-DD a DD/MM/YYYY
            function formatearFecha(fechaISO) {
                const partes = fechaISO.slice(0, 10).split('-');
                return `${partes[2]}/${partes[1]}/${partes[0]}`;
            }

            // 6. Mostrar los turnos en la tabla
            turnos.forEach(turno => {

                const fila = document.createElement('tr');

                const valores = [
                    turno.id_turno,
                    formatearFecha(turno.fecha_turno),
                    turno.hora_turno,
                    turno.estado_turno
                ];

                valores.forEach(valor => {
                    const celda = document.createElement('td');
                    celda.textContent = valor;
                    fila.appendChild(celda);
                });

                tablaTurnos.appendChild(fila);
            });

            mensaje.textContent =
                `Se encontraron ${turnos.length} turnos.`;

        } catch (error) {
            mensaje.textContent = error.message;

        } finally {
            btnConsultar.disabled = false;
        }
    });
});
