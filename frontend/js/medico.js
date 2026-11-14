
document.addEventListener('DOMContentLoaded', async () => {

    const bienvenida = document.getElementById('bienvenida');
    const mensaje = document.getElementById('mensaje');
    const btnConsultar = document.getElementById('btnConsultar');
    const btnCerrarSesion = document.getElementById('btnCerrarSesion');
    const tablaTurnos = document.getElementById('tablaTurnos');

    // 1. Recuperar la sesión
    const token = sessionStorage.getItem('token');
    let usuario;

    try {
        usuario = JSON.parse(sessionStorage.getItem('usuario'));
    } catch {
        usuario = null;
    }

    // 2. Comprobar que exista una sesión de médico
    if (!token || !usuario || usuario.rol !== 'medico') {
        window.location.replace('/login.html');
        return;
    }

    // 3. Verificar el JWT contra el backend
    try {
        const respuesta = await fetch('/api/auth/perfil', {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!respuesta.ok) {
            throw new Error('Sesión inválida o vencida');
        }

        const datos = await respuesta.json();

        if (
            !datos.usuario ||
            datos.usuario.rol !== 'medico' ||
            datos.usuario.id_usuario !== usuario.id_usuario
        ) {
            throw new Error('Acceso no autorizado');
        }

    } catch (error) {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');
        window.location.replace('/login.html');
        return;
    }

    // 4. Mostrar bienvenida
    bienvenida.textContent = `Bienvenido, ${usuario.nombre}`;

    
    // 5. Consultar los turnos del médico autenticado
    btnConsultar.addEventListener('click', async () => {

        btnConsultar.disabled = true;
        mensaje.textContent = 'Consultando turnos...';
        tablaTurnos.replaceChildren();

        try {
            const respuesta = await fetch(
                '/api/turnos/mis-turnos-medico',
                {
                    method: 'GET',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (respuesta.status === 401) {
                sessionStorage.removeItem('token');
                sessionStorage.removeItem('usuario');
                window.location.replace('/login.html');
                return;
            }

            if (respuesta.status === 403) {
                throw new Error(
                    'No tenés permisos para consultar estos turnos'
                );
            }

            if (!respuesta.ok) {
                throw new Error(
                    'No se pudieron consultar los turnos'
                );
            }

            const turnos = await respuesta.json();

            if (!Array.isArray(turnos)) {
                throw new Error(
                    'El servidor devolvió un formato inesperado'
                );
            }

            if (turnos.length === 0) {
                mensaje.textContent =
                    'No tenés turnos asignados.';
                return;
            }

            // Mostrar fechas sin desplazamientos de zona horaria
            function formatearFecha(fechaISO) {
                const partes = fechaISO.slice(0, 10).split('-');

                return `${partes[2]}/${partes[1]}/${partes[0]}`;
            }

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


    // 6. Cerrar sesión
    btnCerrarSesion.addEventListener('click', () => {
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('usuario');

        window.location.replace('/login.html');
    });

});
