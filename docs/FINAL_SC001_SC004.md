# Informe técnico: SC-001 a SC-004

Integrante: Hernan Octavio MONTIEL. Proyecto: Sistema de Gestión de Turnos Médicos.
Defensa individual: 4 de diciembre de 2026. Rama de trabajo: `final-sc001-sc004`.
Repositorio: https://github.com/montielho1995/progra3.

## Necesidad y solución

| Solicitud | Necesidad | Solución implementada |
| --- | --- | --- |
| SC-001 | Dos operadores pueden confirmar reservas incompatibles. | Bloqueo de agenda en MySQL, lectura del turno y búsqueda del conflicto dentro de la transacción. Solo una confirmación incompatible se completa. |
| SC-002 | Cancelaciones repetidas o simultáneas pueden procesarse incorrectamente. | Lectura bloqueante y actualización condicional de Reservado/Confirmado a Cancelado. Las consultas de disponibilidad excluyen los Cancelados. |
| SC-003 | Un médico puede ausentarse con turnos asignados. | Selección de período, vista previa y cancelación de los afectados junto con el bloqueo y la auditoría en una sola transacción. |
| SC-004 | La carga individual repite tareas y controles. | Lote de 1 a 50 asignaciones. Todas usan las reglas de alta y una única transacción; si una falla, se revierte el lote completo. |

## Políticas de negocio

- Los intervalos se superponen cuando `inicioA < finB` y `finA > inicioB`. Se considera la duración de la práctica y se permiten turnos consecutivos.
- Confirmar exige estado Reservado y un médico realmente asignado en `registra`. Las reservas heredadas sin asignación se rechazan; no se les inventa un médico.
- Cancelar admite Reservado o Confirmado; una segunda cancelación devuelve 409. Se conservan el registro, su relación con el médico y los datos históricos de confirmación.
- Bloquear cancela los turnos activos que se superponen, incluso parcialmente, y registra el motivo, el operador y los estados anteriores. El extremo final del período es exclusivo.
- La vista previa incluye los IDs esperados. Si cambia el conjunto de turnos afectados antes de confirmar el bloqueo, se devuelve 409 y se exige consultar nuevamente.
- Un horario cancelado queda libre según las reglas existentes; si pertenece a un período bloqueado, ese médico continúa indisponible.
- Los lotes usan la política **todo o nada**. La respuesta identifica la asignación que falló y no informa altas parciales.

## Capas y archivos

| Capa | Archivos principales y responsabilidad |
| --- | --- |
| Rutas y seguridad | `turnoRoutes.js`, `bloqueoAgendaRoutes.js`, `asignacionMasivaRoutes.js`, `catalogoRoutes.js`; reutilizan JWT y roles. |
| Controladores | `turnoController.js`, `bloqueoAgendaController.js`, `asignacionMasivaController.js`; interpretan la petición y construyen respuestas HTTP. |
| Servicios | `confirmacionTurnoService.js`, `cancelacionTurnoService.js`, `bloqueoAgendaService.js`, `asignacionMasivaService.js`, `turnoService.js`; aplican reglas y SQL. |
| Transacciones | `utils/transaccionAgenda.js` administra la conexión, bloqueo, commit, rollback y limpieza. |
| Alta reutilizada | `turnoService.crearEnConexion()` valida e inserta sin abrir otra transacción; lo usan el alta individual y el lote. |
| Interfaz | `recepcion.js`, `bloqueos.html`/`bloqueos.js`, `asignacion-masiva.html`/su JS; muestran confirmaciones, conflictos y resultados. |
| Ejecución | `app.js` separa Express del puerto; `server.js` inicia el servidor; `scripts/migrar.js` aplica el SQL adicional. |
| Pruebas | `tests/final.integration.js` utiliza HTTP, autenticación y MySQL reales en una base temporal. |

## SQL, transacciones y concurrencia

Las [consultas SQL utilizadas](CONSULTAS_SQL_FINAL.md) se presentan con sus parámetros y su función en cada solicitud.

Todos los valores de entrada se pasan como parámetros. La misma conexión ejecuta la sección crítica:

```text
GET_LOCK(?, 10) → beginTransaction()
SELECT ... FOR UPDATE → validaciones y consultas de conflictos
UPDATE / INSERT relacionados → commit()
Ante error: rollback(). En finally: RELEASE_LOCK(?) y liberación de conexión.
```

El nombre compartido es `consultorio_reservas`. Se adquiere antes de iniciar la transacción.
La segunda solicitud espera y, al entrar, consulta los cambios ya confirmados por la primera.
El commit no libera este bloqueo de sesión: se retira expresamente en `finally`.
Una conexión cuya limpieza falla se descarta para que no vuelva al pool con estado pendiente.

`FOR UPDATE` protege las filas leídas. El bloqueo nombrado también coordina reservas de IDs diferentes
que compiten por un horario; una comprobación previa sin esa coordinación no sería suficiente.
El bloqueo es global y cooperativo: serializa también médicos distintos y requiere que todas las
escrituras de agenda utilicen el mismo mecanismo. No protege escrituras SQL externas que lo ignoren.

Las consultas principales son la búsqueda parametrizada de superposición, las actualizaciones
condicionales de estado y los INSERT de `turno`/`registra`. El bloqueo agrega INSERT en
`bloqueo_agenda` y `bloqueo_agenda_turno` y UPDATE de sus turnos afectados. El lote reutiliza las
consultas de alta en la misma conexión y ve las inserciones previas de su propia transacción.

Si se pierde la conexión durante COMMIT, no se afirma que se guardaron cero registros: se informa
resultado indeterminado y se solicita consultar el estado antes de repetir. Los fallos SQL ensayados
durante las operaciones sí demuestran rollback y liberación del bloqueo.

## Base de datos

`database/schema.sql` contiene las 14 tablas originales sin datos privados. La migración
`database/migrations/001_bloqueo_agenda.sql` agrega dos tablas InnoDB con claves foráneas:
el período/motivo/operador del bloqueo y su relación auditada con los turnos afectados.
La migración utiliza CREATE TABLE IF NOT EXISTS; las transacciones de negocio se administran
desde el backend. El DDL de instalación no se presenta como parte de una transacción de turnos.
`database/FINAL_verificacion.sql` permite consultar estados, auditoría y posibles conflictos.

## Instalar y ejecutar

1. En una instalación nueva, importar `database/schema.sql` en una base vacía. En una existente, conservar sus tablas y datos.
2. Configurar `backend/.env` local a partir del ejemplo. No publicar credenciales ni ese archivo.
3. Desde `backend`, ejecutar:

```powershell
npm ci
npm run migrar
npm start
```

Abrir `http://localhost:3000/login.html`. Recepción y administración pueden gestionar los turnos,
bloqueos y lotes. Las cuentas locales se preparan con `node scripts/crear-usuario.js`.

## Evidencias y reproducción

Desde `backend`, con MySQL disponible y permisos locales CREATE/DROP DATABASE y TRIGGER:

```powershell
$env:TEST_ALLOW_DATABASE_CREATE = '1'
npm run test:final
```

El script crea una base aleatoria distinta de la habitual, carga datos ficticios, verifica también
que el pool apunte a esa base y la elimina al finalizar. `TEST_ENV_FILE` permite leer configuración
privada externa; `TEST_REPORT_PATH` selecciona el destino del JSON. Por defecto el reporte queda
en `backend/test-results/final.json`, excluido de Git.

Resultado real: **45/45 casos satisfactorios**: SC-001 17, SC-002 8, SC-003 11 y SC-004 9.
Las carreras usan dos solicitudes HTTP recibidas antes de liberar una barrera MySQL, con resultados
200/409 o 201/409 y comprobación del estado final. Cuatro escenarios provocan errores SQL reales
mediante triggers para verificar rollback de modificaciones previas, limpieza y reintento.

Consultar [los registros HTTP y SQL](evidencias/FINAL_resultados.json) y
[las ocho observaciones de interfaz](evidencias/FINAL_interfaz.json).
Las pantallas se verificaron con cuentas y turnos ficticios en una base temporal eliminada al terminar.
Las [capturas manuales](evidencias/manuales/README.md) complementan estos registros.
Los documentos específicos de cada SC amplían las reglas y el recorrido del código.
