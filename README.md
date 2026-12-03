# Sistema de Gestión de Turnos

Proyecto académico de Programación III para gestionar turnos de un consultorio. Integra un backend con Node.js, Express y MySQL, y un frontend con HTML, CSS y JavaScript servido por la misma aplicación.

Permite reservar, consultar, confirmar, cancelar y reprogramar turnos. Las operaciones protegidas utilizan autenticación JWT y autorización por roles.

## Final SC-001 a SC-004

Implementación individual de Hernan Octavio MONTIEL. Rama de trabajo `final-sc001-sc004`.

| Solicitud | Resultado |
| --- | --- |
| SC-001 | Confirmación protegida ante solicitudes simultáneas; rechazo de superposiciones con HTTP 409. |
| SC-002 | Cancelación consistente, rechazo de repetidas y recuperación del horario. |
| SC-003 | Bloqueo de agenda con vista previa, cancelación atómica de afectados y auditoría del motivo. |
| SC-004 | Asignación de 1 a 50 turnos con política todo o nada y resumen de resultados. |

Consultar el [informe técnico y las instrucciones de ejecución](docs/FINAL_SC001_SC004.md).
Las pruebas reales aprobaron **45/45 casos**: [resultados HTTP y SQL](docs/evidencias/FINAL_resultados.json)
y [verificación de las pantallas](docs/evidencias/FINAL_interfaz.json).
La migración de SC-003 se aplica con `npm run migrar` antes de iniciar esta versión.
La [lista de entregables del final](docs/ENTREGA_FINAL.md) reúne el informe, el SQL, las evidencias y las instrucciones.
También se incluyen las [capturas reales de las pruebas manuales](docs/evidencias/manuales/README.md).

## Funcionalidades anteriores del sistema

### Validación al crear un turno

Antes de insertar un turno se verifica que el paciente no tenga otro turno **Reservado** o **Confirmado** que se superponga en la misma fecha. La comprobación considera el intervalo de atención y la duración de la práctica. También se controlan conflictos del médico y del equipo.

Cuando hay superposición, la API responde **HTTP 409**. Para un conflicto del paciente, el mensaje es `El paciente ya tiene un turno superpuesto`. La operación no inserta el turno ni su asociación con el médico.

Archivo principal: `backend/services/turnoService.js`.

### Validación al modificar un turno

Se vuelve a comprobar la superposición con los nuevos datos, excluyendo de la búsqueda el propio turno que se está editando. Si el paciente tiene otro turno activo en un intervalo incompatible, se responde **HTTP 409** y se conserva el registro original.

El alta y la modificación utilizan transacciones y un bloqueo de reservas. Si la operación no se confirma, se revierte la transacción y se libera la conexión. El rechazo de una modificación conflictiva sucede antes de actualizar el turno y su relación con el médico.

Archivo principal: `backend/controllers/turnoController.js`.

### Reprogramación de turnos

Desde el panel de **Recepción**, una cuenta con rol `recepcionista` puede seleccionar un turno, consultar disponibilidad para otra fecha, elegir un horario y guardar el cambio. La API mantiene el identificador del turno y valida los datos antes de persistirlos.

Si un turno confirmado cambia de fecha u horario, vuelve a estado **Reservado** y se limpian los datos de confirmación anteriores. La interfaz muestra los errores enviados por el servidor.

Archivos relacionados: `backend/routes/turnoRoutes.js`, `backend/controllers/turnoController.js` y `frontend/js/recepcion.js`.

### Autenticación y roles

El inicio de sesión verifica una cuenta activa y compara la contraseña con un hash bcrypt. El servidor emite un token JWT; las rutas protegidas verifican su firma, su vencimiento y el rol permitido.

Los roles previstos por la aplicación son `administrador`, `recepcionista`, `medico` y `paciente`. El listado general y la gestión de turnos admiten administrador o recepcionista en la API. El panel de Recepción del frontend admite los roles `administrador` y `recepcionista`.

La consulta pública de disponibilidad y el alta pública de turnos se conservan en las rutas actuales. No todas las rutas requieren autenticación.

## Estructura

```text
backend/
  config/          Conexión a MySQL mediante variables de entorno
  controllers/     Respuestas HTTP y coordinación de operaciones
  middlewares/     Validaciones, JWT, roles y manejo de errores
  routes/          Rutas de autenticación, turnos y pacientes
  services/        Reglas de turnos, bloqueos, lotes y autenticación
  utils/           Errores y transacción compartida de agenda
  tests/           Integración real con base temporal
  package.json
  package-lock.json
  scripts/
    crear-usuario.js
  server.js
frontend/
  css/
  js/
  login.html
  recepcion.html
  dashboard.html
  medico.html
  paciente.html
docs/
  ENTREGA_CLASSROOM.md
  PRUEBAS.md
  SUBIR_A_GITHUB.md
database/
  schema.sql       Estructura base de 14 tablas, sin registros ni cuentas
  migrations/      Tablas de bloqueos y auditoría de SC-003
```

## Formato en Visual Studio Code

El proyecto utiliza sangría de cuatro espacios. `.vscode/settings.json` selecciona los
formateadores incluidos en VS Code y activa el formato al guardar; no requiere extensiones
adicionales. Las dependencias instaladas se ocultan en el explorador, pero permanecen en disco.
`.editorconfig` documenta las reglas de edición y codificación UTF-8.

## Requisitos

- Node.js **18 o superior**, de acuerdo con los requisitos declarados por las dependencias del archivo `backend/package-lock.json`.
- npm.
- MySQL o MariaDB compatible con el esquema de la base del proyecto.
- Un navegador web.

## Configuración local

### 1. Preparar la base de datos

Crear una base **vacía** en el servidor local. El nombre elegido debe coincidir con `DB_NAME`.

Seleccionar esa base en el cliente de base de datos o en phpMyAdmin e importar `database/schema.sql`. El archivo conserva la estructura real de las 14 tablas, sus claves, relaciones y tipos, sin registros ni cuentas. No importarlo sobre una base que ya contiene las tablas del proyecto.

Para probar las reservas hacen falta datos ficticios coherentes de pacientes, prácticas, servicios, médicos, equipos y disponibilidades, con sus relaciones. El esquema no proporciona estos datos de demostración. Cargarlos únicamente en la instalación local; no publicar una exportación con información personal.

### 2. Configurar las variables de entorno

Copiar `backend/.env.example` como `backend/.env` y completar los valores privados de cada instalación. El archivo de ejemplo se incluye sin contraseñas ni secreto JWT.

| Variable | Uso |
| --- | --- |
| `DB_HOST` | Dirección del servidor de base de datos. |
| `DB_PORT` | Puerto de la base; el código utiliza `3306` si no se configura. |
| `DB_USER` | Usuario local con acceso a la base. |
| `DB_PASSWORD` | Contraseña privada de ese usuario. |
| `DB_NAME` | Nombre de la base preparada para el proyecto. |
| `PORT` | Puerto HTTP de la aplicación; por defecto, `3000`. |
| `JWT_SECRET` | Secreto privado para firmar y verificar los tokens. Es obligatorio para autenticar. |
| `JWT_EXPIRES_IN` | Duración del JWT. El controlador de autenticación utiliza `1h` si no se configura. |

Elegir un `JWT_SECRET` propio para la instalación. No subir el archivo `.env` ni copiar sus valores al README, a capturas o a mensajes de error publicados. Un archivo `.env.example` debe contener únicamente nombres de variables y valores de ejemplo sin credenciales reales.

### 3. Instalar y ejecutar

Desde la carpeta raíz del proyecto:

```text
cd backend
npm ci
npm run migrar
npm start
```

Abrir [http://localhost:3000/login.html](http://localhost:3000/login.html). Si se cambió `PORT`, utilizar ese puerto. El backend sirve los archivos de `frontend/`; no es necesario ejecutar un segundo servidor para la interfaz.

### 4. Preparar el primer acceso

El esquema no crea cuentas y las rutas de autenticación no ofrecen un registro público. Después de importar la estructura, completar `backend/.env` e instalar las dependencias, ejecutar desde `backend/`:

```text
node scripts/crear-usuario.js
```

Ejecutarlo en una terminal interactiva. El script solicita los datos de una cuenta local y una contraseña que no se muestra al escribir; no incluye valores de acceso fijos ni modifica cuentas que ya existen. Para el acceso inicial se pueden crear cuentas con rol `administrador` o `recepcionista`. Utilizar una contraseña propia; el sistema autentica contra un **hash bcrypt**, no contra una contraseña guardada en texto plano.

Las cuentas de médico y paciente necesitan además su vínculo con el perfil correspondiente en las tablas de la aplicación. El script de acceso inicial no crea esos perfiles ni completa una agenda de prueba.

Los scripts auxiliares que incluían valores de acceso no forman parte de la entrega pública. No publicar las credenciales introducidas durante la inicialización.

## Rutas principales

| Método y ruta | Función | Acceso |
| --- | --- | --- |
| `POST /api/auth/login` | Iniciar sesión. | Público. |
| `GET /api/auth/perfil` | Comprobar sesión. | JWT válido. |
| `GET /api/turnos/disponibles` | Consultar disponibilidad. | Público. |
| `POST /api/turnos` | Reservar un turno. | Público, con validación de datos. |
| `GET /api/turnos` | Listar turnos. | Administrador o recepcionista. |
| `GET /api/turnos/:id/disponibles-modificacion` | Consultar horarios para editar. | Administrador o recepcionista. |
| `PUT /api/turnos/:id` | Modificar o reprogramar un turno. | Administrador o recepcionista. |
| `PATCH /api/turnos/:id/confirmar` | Confirmar un turno. | Administrador o recepcionista. |
| `PATCH /api/turnos/:id/cancelar` | Cancelar un turno. | Administrador o recepcionista. |

Las peticiones protegidas utilizan el encabezado `Authorization: Bearer <token>`. El token se obtiene al iniciar sesión y no debe publicarse.

## Pruebas y evidencias

Consultar [las comprobaciones realizadas y el procedimiento manual](docs/PRUEBAS.md). Los resultados aislados con dependencias simuladas no sustituyen las pruebas integradas de interfaz, API y base de datos ni las capturas reales de la entrega.

`npm test` y `npm run test:final` ejecutan la integración de las cuatro solicitudes (45 casos).
`npm run test:sc001` conserva la suite específica de confirmaciones.
Requieren MySQL configurado y `TEST_ALLOW_DATABASE_CREATE=1`: crean y eliminan exclusivamente
una base temporal de pruebas. Los resultados del parcial se documentan por separado en `docs/PRUEBAS.md`.

## Antecedente de entrega del parcial

Para publicar el código preparado, seguir [los pasos para subirlo a GitHub](docs/SUBIR_A_GITHUB.md).

Revisar [la lista de preparación de la entrega](docs/ENTREGA_CLASSROOM.md). Se deben completar los datos reales de integrantes, el enlace del repositorio y las capturas del funcionamiento. El documento de modificaciones se entrega en PDF y debe ocupar como máximo dos páginas.

**Fecha límite indicada en la consigna:** viernes 13 de noviembre de 2026.

Modalidad individual o en equipo de **máximo dos integrantes**. Si se trabaja en equipo, corresponde **una única entrega por grupo**, con el enlace del repositorio y el PDF con los datos de ambos integrantes.
