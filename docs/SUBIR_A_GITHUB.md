# Subir el proyecto preparado a GitHub

## Preparar los archivos

1. Descomprimir `Sistema-Gestion-Turnos-GitHub.zip`.
2. Abrir la carpeta `Sistema-Gestion-Turnos`. En su raíz deben verse `backend`, `frontend`, `database`, `docs`, `README.md` y `.gitignore`.
3. Utilizar el contenido de esa carpeta para la publicación. No subir únicamente el ZIP: el código debe poder recorrerse dentro del repositorio.

La copia preparada excluye el `.env` original, `node_modules`, los auxiliares con identidades o contraseña fija y el respaldo del controlador. Incluye `backend/.env.example` sin credenciales, la estructura SQL sin datos y un asistente de alta local sin cuentas predeterminadas.

Si se ejecutó el proyecto y se creó un `.env` después de descomprimir, excluirlo de la carga. No incluir la carpeta `.git` si se utiliza la copia local que ya está inicializada con Git; el ZIP no contiene esa carpeta.

## Crear el repositorio

1. Iniciar sesión en la cuenta de GitHub que será propietaria del proyecto.
2. Crear un repositorio nuevo. Se puede usar el nombre `Sistema-Gestion-Turnos`; es una sugerencia, no un enlace de repositorio ya creado.
3. Elegir la visibilidad de modo que el docente pueda acceder. Si es privado, comprobar que el acceso del docente esté habilitado antes de entregar.
4. No generar otro README ni otro `.gitignore`: ambos se incluyen en el proyecto preparado.
5. Completar la creación del repositorio.

Referencia: [crear un repositorio nuevo en la documentación de GitHub](https://docs.github.com/es/repositories/creating-and-managing-repositories/creating-a-new-repository).

## Cargar el proyecto

1. Desde la página del repositorio, abrir la opción para cargar archivos. En un repositorio vacío puede aparecer el enlace para cargar un archivo existente; en uno con archivos se utiliza el menú para agregar archivos.
2. Arrastrar **las carpetas y archivos que están dentro de `Sistema-Gestion-Turnos`**, de modo que `README.md`, `backend`, `frontend`, `database` y `docs` queden en la raíz del repositorio.
3. Comprobar que `.gitignore` y `backend/.env.example` estén incluidos y que no aparezcan `.env`, dependencias instaladas, respaldos ni archivos con credenciales.
4. Escribir un mensaje que describa la entrega, por ejemplo: `Preparación del Sistema de Gestión de Turnos para Programación III`.
5. Guardar los cambios siguiendo las opciones de confirmación o propuesta de cambios que presente GitHub. Si se utiliza una rama de trabajo, integrar sus cambios en la rama que se va a entregar.

Referencia: [cargar archivos a un repositorio en la documentación de GitHub](https://docs.github.com/es/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).

## Revisar el enlace para Classroom

- Abrir el repositorio y comprobar que el README se lea correctamente y que estén los últimos cambios.
- Confirmar que el docente pueda acceder a la rama entregada.
- Copiar el enlace real del repositorio en el PDF de modificaciones y en la tarea de Classroom.
- Completar los nombres y apellidos y las capturas reales del PDF; conservar el máximo de dos páginas.
- En un equipo de dos integrantes, realizar una sola entrega con los datos de ambos.

El enlace del repositorio, los integrantes y las evidencias deben completarse con los datos reales. Las pruebas de la interfaz y la base de datos figuran como pendientes en `PRUEBAS.md` hasta ejecutarlas y registrar sus resultados.
