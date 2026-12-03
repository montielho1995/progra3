# SC-004: asignación masiva de turnos

Integrante: Hernan Octavio MONTIEL. Sistema de Gestión de Turnos Médicos.

## Necesidad y política elegida

Administración necesita registrar varias asignaciones en una misma operación. La solución
procesa entre 1 y 50 turnos y aplica la política **todo o nada**: si una asignación es
inválida o incompatible, se rechaza el lote completo. El resultado identifica la fila
que originó el rechazo y confirma que no se guardaron las anteriores, cuando la
reversión pudo completarse correctamente.

## Uso desde la pantalla

Abrir `asignacion-masiva.html` con una cuenta de administrador o recepcionista.
Los pacientes deben estar registrados previamente.

1. Completar fecha, hora, medio de solicitud, DNI y práctica de la primera asignación.
2. Seleccionar un médico habilitado, un equipo compatible y una disponibilidad del médico.
3. Usar **Agregar asignación** para incorporar filas; **Quitar asignación** elimina una fila.
4. Revisar el lote y presionar **Guardar lote completo**. Confirmar la cantidad y la política.
5. Observar el resumen: cantidades solicitadas y creadas, ID y estado de cada turno.

Ante un rechazo, se conservan las filas para corregirlas y se marca la asignación que
causó el error. El backend vuelve a comprobar toda la operación. Los catálogos y la
validación de la pantalla ayudan a ingresar datos; la integridad se controla en el servidor.

## Capas y archivos

| Archivo | Responsabilidad |
| --- | --- |
| `frontend/asignacion-masiva.html` | Formulario de varias asignaciones y resumen de resultados. |
| `frontend/js/asignacion-masiva.js` | Carga catálogos, filtra compatibilidades, agrega/quita filas, envía el lote y muestra errores. |
| `backend/routes/asignacionMasivaRoutes.js` | POST protegido por JWT y roles administrador/recepcionista. |
| `backend/controllers/asignacionMasivaController.js` | Traduce el resultado y los errores a HTTP con un resumen del lote. |
| `backend/services/asignacionMasivaService.js` | Valida la estructura y el límite; recorre las filas dentro de una transacción común. |
| `backend/services/turnoService.js` | `crearEnConexion()` reutiliza las reglas y las inserciones del alta individual. |
| `backend/utils/transaccionAgenda.js` | Administra conexión, bloqueo, transacción, commit, rollback y limpieza. |

La aplicación monta el router en `/api/asignaciones-masivas`. La pantalla consulta
`GET /api/catalogos`, con los mismos controles de autenticación y autorización.

## API y respuestas

`POST /api/asignaciones-masivas` recibe un objeto con la propiedad `turnos`, un arreglo
de objetos con los campos del alta: `fecha_turno`, `hora_turno`, `medio_solicitado`,
`dni_paciente`, `id_practica`, `id_equipo`, `matricula_medico` e `id_disponibilidad`.

- **201:** todos los turnos fueron guardados; devuelve política, cantidades y IDs.
- **400:** estructura o datos inválidos, paciente inexistente o incompatibilidades de catálogo.
- **401/403:** falta de autenticación o rol sin permiso.
- **409:** conflicto de paciente, médico, equipo o bloqueo de agenda.
- **503:** no se consiguió el bloqueo de agenda dentro del tiempo previsto.
- **500:** error interno; se responde con un mensaje genérico.

Los índices de asignación empiezan en **1**, como las filas de la pantalla. Ante un
rechazo controlado se informa `total_creados: 0`. Si una caída de conexión impide
determinar el resultado del commit o de la limpieza, se informa resultado indeterminado
y `total_creados: null`: el operador debe consultar el listado antes de reenviar.

## SQL, atomicidad y concurrencia

SC-004 no requiere nuevas tablas. Reutiliza las consultas parametrizadas del alta
para verificar paciente, práctica, duración, médico habilitado, equipo, disponibilidad,
bloqueos y superposiciones. Cada asignación realiza estas dos escrituras relacionadas:

```sql
INSERT INTO turno (
    fecha_turno, hora_turno, medio_solicitado, estado_turno,
    fecha_confirmacion, medico_confirmacion, dni_paciente,
    id_practica, id_equipo, id_disponibilidad
) VALUES (?, ?, ?, 'Reservado', NULL, NULL, ?, ?, ?, ?);

INSERT INTO registra (
    matricula_medico, id_turno, id_disponibilidad
) VALUES (?, ?, ?);
```

El servicio utiliza `conTransaccionAgenda()` una sola vez para todo el arreglo.
Obtiene `GET_LOCK('consultorio_reservas', 10)` antes de iniciar la transacción.
Todas las llamadas a `crearEnConexion(conexion, datos)` reciben el mismo objeto
`conexion`; esa función no abre otra transacción ni confirma individualmente.

Las consultas ven las inserciones anteriores del propio lote. Por eso un duplicado
o una superposición entre dos filas también genera un conflicto. Al fallar una fila,
el error interrumpe el recorrido y el helper revierte las inserciones de `turno` y
`registra` de todas las filas anteriores. Solo se devuelve 201 después del commit.

El bloqueo compartido coordina lotes y demás operaciones de agenda que usan ese
mismo mecanismo, incluso desde operadores distintos. Una segunda operación espera
y consulta el resultado ya confirmado de la primera. No es un control limitado al botón.

## Pruebas para verificar

- Lote de varias asignaciones válidas: 201, cantidades correctas y relaciones creadas.
- Arreglo vacío, más de 50 filas o una fila mal formada: 400 y ningún registro nuevo.
- Paciente inexistente o práctica/médico/equipo inválidos: error con índice de la fila.
- Duplicados y superposición parcial dentro del lote: 409 y rollback de la primera fila.
- Conflicto con un turno existente o un período bloqueado: 409 sin altas parciales.
- Dos lotes simultáneos incompatibles: solo uno se guarda; el otro devuelve 409.
- Error SQL durante una asignación posterior: 500 y ausencia de cambios parciales.
- Acceso sin JWT y con un rol sin permiso: 401/403 sin escrituras.

Estas son las comprobaciones previstas. Su ejecución y los resultados reales se
documentan en el registro de integración del final; esta lista no acredita pruebas aprobadas.

## Evidencia ejecutada

La suite integrada aprobó 9 casos de esta solicitud y 45/45 en total, con HTTP y SQL reales.
Consultar [el registro de integración](evidencias/FINAL_resultados.json) y
[las observaciones de interfaz](evidencias/FINAL_interfaz.json). Las pruebas utilizaron una base temporal eliminada al finalizar.
