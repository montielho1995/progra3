
const formLogin = document.getElementById('formLogin');
const mensajeLogin = document.getElementById('mensajeLogin');
const btnLogin = document.getElementById('btnLogin');

formLogin.addEventListener('submit', async (event) => {
    event.preventDefault();

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    mensajeLogin.textContent = '';
    btnLogin.disabled = true;
    btnLogin.textContent = 'Ingresando...';

    try {
        // 1. Enviar las credenciales al backend
        const respuesta = await fetch('/api/auth/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                email,
                password
            })
        });

        const datos = await respuesta.json();

        // 2. Comprobar si el inicio de sesión fue correcto
        if (!respuesta.ok) {
            throw new Error(
                datos.error || 'No se pudo iniciar sesión'
            );
        }

        // 3. Validar la respuesta del servidor
        if (!datos.token || !datos.usuario) {
            throw new Error(
                'El servidor no devolvió los datos de autenticación'
            );
        }

        // 4. Identificar el rol del usuario
        const rol = datos.usuario.rol;

        // 5. Determinar la página correspondiente
        let paginaDestino;

        if (rol === 'administrador') {
            paginaDestino = '/dashboard.html';

        } else if (rol === 'recepcionista') {
            paginaDestino = '/recepcion.html';

        } else if (rol === 'medico') {
            paginaDestino = '/medico.html';

        } else if (rol === 'paciente') {
            paginaDestino = '/paciente.html';

        } else {
            throw new Error('Rol no habilitado');
        }

        // 6. Guardar los datos de la sesión
        sessionStorage.setItem('token', datos.token);

        sessionStorage.setItem(
            'usuario',
            JSON.stringify(datos.usuario)
        );

        // 7. Mostrar mensaje de bienvenida
        mensajeLogin.textContent =
            'Inicio de sesión correcto. Bienvenido, ' +
            datos.usuario.nombre;

        // 8. Redirigir al panel correspondiente
        window.location.replace(paginaDestino);

    } catch (error) {
        mensajeLogin.textContent = error.message;

    } finally {
        btnLogin.disabled = false;
        btnLogin.textContent = 'Ingresar';
    }
});
