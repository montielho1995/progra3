# SC-003: bloqueo temporal de agenda médica

Integrante: Hernan Octavio MONTIEL. Sistema de Gestión de Turnos Médicos.

## Necesidad y política aplicada

Una ausencia o licencia puede abarcar horarios que ya tienen turnos asignados.
El operador selecciona un médico, un inicio, un fin y un motivo. Consulta primero
los turnos afectados y luego confirma una única operación que registra el bloqueo,
guarda la relación de turnos afectados y cancela los Reservados o Confirmados que
se superponen con ese período. Se conserva `registra` y la información de confirmación.

El período usa fecha y hora locales del consultorio, sin convertirlas a UTC.
El inicio debe ser anterior al fin y las fechas deben existir en el calendario.
Los intervalos son `[inicio, fin)`: un turno que termina justo al comenzar el bloqueo
no se cancela; tampoco uno que comienza justo al finalizarlo. Sí se incluyen los
turnos que se superponen parcialmente o que empezaron antes del período.

Se rechaza con HTTP 409 un bloqueo que se superponga con otro del mismo médico.
Las altas, modificaciones, confirmaciones y asignaciones masivas deben utilizar
la comprobación de agenda bloqueada dentro del bloqueo de concurrencia compartido.
La consulta de horarios disponibles también excluye los períodos bloqueados.

## Archivos y responsabilidades

| Archivo | Responsabilidad |
| --- | --- |
| `database/migrations/001_bloqueo_agenda.sql` | Crea `bloqueo_agenda` y `bloqueo_agenda_turno`, con InnoDB, claves foráneas e índices. |
| `backend/services/bloqueoAgendaService.js` | Valida el período, consulta afectados, crea el bloqueo y cancela los turnos dentro de una transacción. |
| `backend/controllers/bloqueoAgendaController.js` | Traduce peticiones y respuestas HTTP y deriva errores. |
| `backend/routes/bloqueoAgendaRoutes.js` | Aplica JWT y autorización para administrador/recepcionista. |
| `frontend/bloqueos.html` y `frontend/js/bloqueos.js` | Selección del médico y período, vista previa, confirmación, mensajes y consulta del resultado. |
| `backend/services/catalogoService.js`, su controlador y sus rutas | Proveen catálogos y relaciones para las pantallas de agenda y asignación masiva. |

## API

Las rutas `/api/bloqueos` requieren autenticación JWT y rol administrador o recepcionista.

- `GET /api/bloqueos/medicos`: médicos disponibles para seleccionar.
- `GET /api/bloqueos/afectados`: vista previa; recibe `matricula_medico`, `desde` y `hasta`.
- `POST /api/bloqueos`: registra el bloqueo y aplica las cancelaciones.
- `GET /api/bloqueos`: consulta bloqueos; acepta filtros opcionales de médico y período.
- `GET /api/bloqueos/:id`: consulta el motivo y los turnos vinculados a un bloqueo.
- `GET /api/catalogos`: consulta catálogos y habilitaciones, con los mismos roles.

Para crear un bloqueo se envían `matricula_medico`, `desde`, `hasta`, `motivo`
y `turnos_esperados`. Esta última es la lista de IDs que devuelve la vista previa,
incluso cuando está vacía. Si aparecen o desaparecen turnos afectados antes de
confirmar, la operación responde 409 y exige consultar de nuevo.

## SQL y transacción

Los valores recibidos se envían mediante parámetros `?`. El `IN` del UPDATE
genera únicamente la cantidad de marcadores correspondiente a los IDs verificados;
sus valores también se pasan como parámetros.

La búsqueda de turnos usa la regla:

```text
inicioDelTurno < finDelBloqueo
y finDelTurno > inicioDelBloqueo
```

El fin se obtiene con `DATE_ADD(TIMESTAMP(fecha_turno, hora_turno), INTERVAL duracion MINUTE)`.
`EXISTS` sobre `registra` evita duplicar turnos que tengan varias relaciones.

En una misma conexión se ejecuta:

1. `GET_LOCK('consultorio_reservas', 10)` y luego `beginTransaction()`.
2. Verificación del médico, de la cuenta activa y de otros bloqueos incompatibles.
3. Lectura de los turnos afectados con `FOR UPDATE`.
4. Comparación de los IDs actuales con la vista previa enviada por el operador.
5. INSERT del bloqueo y de su relación de auditoría con cada turno.
6. UPDATE de los turnos activos a Cancelado; se comprueba `affectedRows`.
7. `commit()` si termina correctamente; `rollback()` ante un error.
8. Liberación del bloqueo y de la conexión en `finally`.

Así no puede persistir un bloqueo sin sus cancelaciones o sin los registros de
auditoría cuando falla alguna de las modificaciones relacionadas. El helper común
descarta la conexión si falla su limpieza.

El bloqueo nombrado coordina también las altas y reprogramaciones que utilizan
ese mismo nombre. Una asignación que obtuvo primero el bloqueo queda incluida
en la nueva comprobación; si el bloqueo de agenda se registra primero, la asignación
posterior encuentra el período bloqueado y se rechaza. La vista previa es informativa;
la comprobación decisiva se repite dentro de la transacción.

## Integración con la disponibilidad

`verificarSinBloqueo(conexion, matricula, fecha, inicioMin, finMin)` recibe el intervalo
calculado por los servicios existentes y rechaza su intersección con un bloqueo.
`verificarHorarioNoBloqueado` ofrece la variante con hora y duración.
`listarBloqueosDelDia` permite filtrar los candidatos que muestra la consulta de horarios.
Estas funciones utilizan la conexión que les entrega la operación que las invoca.

El horario de un turno cancelado se considera libre para las reglas habituales,
pero permanece indisponible para ese médico mientras se superponga con un bloqueo.

## Ejecución y demostración

1. Importar primero `database/schema.sql` en una instalación nueva y luego la migración
   `database/migrations/001_bloqueo_agenda.sql`. En una instalación existente se aplica la migración.
2. Configurar el entorno privado local, instalar las dependencias y ejecutar `npm start`.
3. Ingresar con una cuenta autorizada y abrir `bloqueos.html`.
4. Seleccionar médico, período y motivo; consultar y revisar la lista de afectados.
5. Confirmar y consultar el detalle del bloqueo registrado.
6. Intentar una nueva asignación dentro del período y comprobar el rechazo 409.

Casos que deben verificarse con HTTP y MySQL reales: bloqueo sin turnos, con Reservados
y Confirmados, superposición parcial, límites exactos, período inválido, bloqueo duplicado,
vista previa obsoleta, concurrencia con una asignación y fallo SQL durante las cancelaciones.
En el fallo deben conservarse los estados anteriores y no persistir el bloqueo ni su auditoría.

La ejecución integrada y su evidencia se registran por separado; este documento describe
la implementación y los casos esperados y no acredita por sí solo pruebas aprobadas.

## Evidencia ejecutada

La suite integrada aprobó 11 casos de esta solicitud y 45/45 en total, con HTTP y SQL reales.
Consultar [el registro de integración](evidencias/FINAL_resultados.json) y
[las observaciones de interfaz](evidencias/FINAL_interfaz.json). Las pruebas utilizaron una base temporal eliminada al finalizar.
