# Verificación de las modificaciones

Esta guía separa las comprobaciones aisladas realizadas durante la preparación del proyecto de las pruebas integradas que deben documentarse para la entrega.

## Comprobaciones aisladas realizadas

- Se comprobó la sintaxis de los **23 archivos JavaScript de la copia preparada**.
- Se verificaron **tres casos funcionales aislados, con dependencias simuladas**, con resultado **3/3 satisfactorio**.

| Caso aislado | Comprobación | Resultado |
| --- | --- | --- |
| Alta conflictiva del paciente | Error con estado 409; rollback; ninguna llamada de INSERT, UPDATE ni DELETE; conexión liberada. | Satisfactorio. |
| Modificación conflictiva del paciente | HTTP 409; rollback sin escrituras; consulta que excluye el identificador del propio turno; conexión liberada. | Satisfactorio. |
| Reprogramación válida de un turno confirmado | HTTP 200; commit sin rollback; respuesta con estado Reservado y parámetros del UPDATE que activan el reinicio de los datos de confirmación; conexión liberada. | Satisfactorio. |

Los casos cargaron el servicio o el controlador con una conexión simulada. No cargaron `dotenv` ni `mysql2`, no iniciaron el servidor y no utilizaron la interfaz del navegador. No acreditan por sí solos la ejecución de SQL en MySQL, el recorrido del usuario ni el cumplimiento de los permisos en una sesión real.

El asistente local `backend/scripts/crear-usuario.js` **no se ejecutó contra una base de datos real** durante estas comprobaciones; no se crearon cuentas como parte de su preparación.

También pasaron **ocho comprobaciones aisladas del asistente de cuentas**: validación antes de acceder a la base; hash bcrypt con costo 12 e inserción parametrizada; rechazo de duplicados sin modificar cuentas; tratamiento de errores de inserción y hash; tratamiento de errores al cerrar la conexión; tratamiento de errores al cargar la configuración de conexión; ocultamiento de ambas contraseñas en la consola; y cancelación cuando la confirmación no coincide. Estas comprobaciones utilizaron dependencias simuladas, sin credenciales reales ni acceso a MySQL.

Estas comprobaciones corresponden al parcial. En la rama `final-sc001`, `npm test`
ejecuta la prueba de integración de confirmaciones simultáneas; consultar
[SC-001 e instrucciones de ejecución](SC001_CONFIRMACIONES.md). Requiere MySQL y autorización
local mediante `TEST_ALLOW_DATABASE_CREATE=1`; sus resultados se registran por separado.

## Preparación de las pruebas integradas

1. Configurar una base local de prueba a partir de `database/schema.sql`.
2. Crear una cuenta de recepción mediante `node scripts/crear-usuario.js`, ejecutado desde `backend/` después de configurar `.env` e instalar las dependencias.
3. Cargar datos ficticios coherentes de pacientes, prácticas, médicos, equipos y disponibilidades. El esquema y el script de acceso inicial no crean esa agenda de prueba.
4. Iniciar el backend con `npm start` y abrir `http://localhost:3000/login.html`, adaptando el puerto si se modificó `PORT`.
5. Registrar el estado inicial de los turnos de prueba y las relaciones correspondientes, para compararlo con el resultado.

No utilizar credenciales ni información personal de pacientes reales en las evidencias publicadas.

## Casos manuales

| Caso | Acción | Resultado que debe verificarse | Evidencia pendiente |
| --- | --- | --- | --- |
| Alta válida | Reservar con datos coherentes y sin superposiciones. | HTTP 201; nuevo turno y asociación con el médico guardados. | [PENDIENTE] |
| Alta conflictiva del paciente | Reservar para un paciente que ya tenga otro turno reservado o confirmado en un intervalo superpuesto. | HTTP 409; mensaje de superposición del paciente; no se agrega un registro en `turno` ni en `registra`. | [PENDIENTE] |
| Reprogramación válida | Desde Recepción, consultar disponibilidad y guardar otra fecha u horario permitido. | HTTP 200; mismo identificador del turno y nuevos datos persistidos. | [PENDIENTE] |
| Modificación conflictiva del paciente | Reprogramar un turno sobre otro turno activo del mismo paciente. | HTTP 409; mensaje de superposición; el turno original y su relación con el médico no cambian. | [PENDIENTE] |
| Reprogramación de un turno confirmado | Cambiar la fecha u hora de un turno confirmado. | El turno vuelve a Reservado y se eliminan los datos anteriores de confirmación. | [PENDIENTE] |
| Sesión inválida | Acceder a una ruta protegida sin un JWT válido o con uno vencido. | HTTP 401; no se ejecuta la operación protegida. | [PENDIENTE] |
| Rol sin permiso | Solicitar con una cuenta autenticada una operación que no corresponde a su rol. | HTTP 403; no se ejecuta la operación. | [PENDIENTE] |
| Acceso directo a páginas | Intentar acceder por URL a los paneles de otro perfil y contrastar con las peticiones a la API. | La interfaz y las rutas protegidas respetan los permisos del perfil. Registrar el comportamiento real. | [PENDIENTE] |

Para aislar la validación del paciente, preparar los datos de modo que el conflicto no dependa únicamente de que el médico o el equipo estén ocupados. Si la interfaz no ofrece el horario conflictivo, la comprobación del servidor puede realizarse mediante Thunder Client u otro cliente de la API, con datos ficticios y los permisos correspondientes.

La consulta de horarios disponibles no sustituye la validación al guardar: hay que comprobar la respuesta de la operación de alta o modificación y contrastar el resultado con la base de datos.

## Registro del resultado real

Completar por cada prueba integrada:

- Fecha: **[COMPLETAR]**.
- Caso: **[COMPLETAR]**.
- Datos ficticios utilizados: **[COMPLETAR sin credenciales]**.
- Resultado observado y código HTTP: **[COMPLETAR]**.
- Comparación de la base antes y después: **[COMPLETAR]**.
- Captura real de la interfaz o la petición y del resultado: **[INSERTAR EVIDENCIA]**.

Reemplazar los estados pendientes únicamente después de ejecutar las pruebas. Seleccionar las capturas más claras para el PDF de la entrega y mantener el máximo de dos páginas.
