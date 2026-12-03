# SC-001 Control de confirmaciones simultáneas

Integrante: Hernan Octavio MONTIEL. Proyecto: Sistema de Gestión de Turnos.
Examen y defensa individual: 4 de diciembre de 2026.
Rama de integración actual: `final-sc001-sc004`.

## Necesidad y solución

Dos operadores pueden solicitar la confirmación de reservas incompatibles del mismo médico.
La versión anterior tenía un bloqueo de agenda, pero solo validaba el estado del turno solicitado
y su médico asignado. Al no buscar otro turno confirmado, podía aceptar ambos, incluso en secuencia.

La confirmación ahora adquiere el bloqueo de MySQL antes de iniciar la transacción,
consulta el estado actual y busca otros turnos Confirmados del médico en la misma fecha.
Si se superponen sus intervalos, responde HTTP 409 sin actualizar el turno.
Si puede confirmarse, actualiza el estado y los datos de confirmación y ejecuta commit.
La respuesta de éxito se envía después del commit y de la limpieza de la conexión.

## Reglas de negocio

- El turno y la matrícula recibidos deben ser identificadores enteros positivos.
- El turno debe existir y estar Reservado.
- El médico debe estar asignado a ese turno.
- La práctica debe tener una duración positiva.
- Otro turno Confirmado del mismo médico y fecha no puede superponerse.
- El propio ID del turno queda excluido de la búsqueda.
- Se consideran intervalos completos; 09:00-09:30 y 09:15-09:45 se superponen.
- 09:00-09:30 y 09:30-10:00 son consecutivos y están permitidos.
- Una reserva todavía no confirmada no bloquea por sí sola la primera confirmación:
  frente a dos reservas incompatibles, una puede confirmarse y la otra será rechazada.

## Capas y archivos

| Archivo | Responsabilidad |
| --- | --- |
| `backend/routes/turnoRoutes.js` | Reutiliza PATCH `/:id/confirmar`, JWT y roles administrador/recepcionista. |
| `backend/controllers/turnoController.js` | Recibe la petición, llama al servicio, devuelve JSON y deriva errores. |
| `backend/services/confirmacionTurnoService.js` | Verifica el turno, su médico y los conflictos; ejecuta el UPDATE. |
| `backend/utils/transaccionAgenda.js` | Administra una conexión, bloqueo, transacción, commit, rollback y liberación. |
| `backend/utils/errores.js` | Crea errores de negocio con su estado HTTP. |
| `backend/middlewares/errorHandler.js` | Reutiliza la respuesta de errores de negocio y el error 500 genérico. |
| `frontend/js/recepcion.js` | Presenta el resultado; ante HTTP 409 refresca el listado y conserva el motivo del rechazo. |
| `backend/app.js` y `backend/server.js` | Separan la aplicación del puerto para probar las mismas rutas por HTTP. |
| `backend/tests/sc001.integration.js` | Pruebas reales, incluida concurrencia y error de SQL, en una base temporal. |

## Consultas y transacción

Todos los valores variables se envían como parámetros. El mismo objeto `conexion`
ejecuta el bloqueo, las lecturas, la actualización y el commit o rollback.

1. `SELECT GET_LOCK(?, ?)`: espera hasta 10 segundos por `consultorio_reservas`.
2. `beginTransaction()`: inicia la transacción después de obtener el bloqueo.
3. `SELECT ... FROM turno ... WHERE id_turno = ? FOR UPDATE`: lee y bloquea el turno.
4. `SELECT ... FROM registra WHERE id_turno = ? AND matricula_medico = ?`: verifica asignación.
5. Consulta de otros Confirmados con el mismo médico y fecha, excluyendo el ID actual.
6. `UPDATE turno ... WHERE id_turno = ? AND estado_turno = 'Reservado'`.
7. `commit()` si todas las comprobaciones y la actualización finalizan correctamente.
8. Ante un error, `rollback()` antes de devolverlo al controlador.
9. En `finally`, `RELEASE_LOCK(?)` y liberación de la conexión. Si falla la limpieza,
   se descarta la conexión para que no vuelva al pool con una transacción o bloqueo pendientes.

La condición de superposición es:

```text
inicioExistente < finSolicitado
y finExistente > inicioSolicitado
```

El fin se calcula usando la duración de la práctica. La comparación SQL usa
`TIME_TO_SEC(t.hora_turno)` y `p.duracion * 60`.

SC-001 por sí sola no necesitó cambios de esquema ni una nueva restricción automática
de MySQL. La entrega conjunta SC-001 a SC-004 incorpora las dos tablas de bloqueos
de agenda de SC-003, que deben crearse con la migración antes de ejecutar esta rama.
`database/SC001_verificacion.sql` contiene consultas de lectura para revisar el resultado.
La garantía cubre las operaciones de la aplicación que respetan el mismo bloqueo.

## Por qué resiste solicitudes simultáneas

El bloqueo es de MySQL y pertenece a la conexión, por lo que funciona entre operadores
y peticiones distintas. El primer operador obtiene el bloqueo y confirma. El segundo espera,
lo obtiene después del primer commit, inicia su transacción y ya encuentra el turno Confirmado.
Su petición termina en HTTP 409.

Bloquear únicamente el botón de la pantalla o hacer una consulta antes de la transacción
no resuelve la competencia entre dos operadores. Aquí la decisión y la escritura se realizan
dentro de la sección protegida. El bloqueo global prioriza sencillez y consistencia;
también serializa operaciones de agenda de médicos distintos.

## Instalación y ejecución

Desde la raíz del proyecto:

```powershell
cd backend
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Completar el `.env` local con la configuración de MySQL y un secreto JWT privado.
Para una instalación nueva, importar `database/schema.sql` en una base vacía y crear
las cuentas locales con `node scripts/crear-usuario.js`. En una instalación existente,
conservar su esquema base y aplicar la migración adicional. No publicar el `.env` ni las cuentas.

La rama conjunta `final-sc001-sc004` requiere las tablas de SC-003 también para confirmar,
porque la confirmación ahora comprueba los períodos bloqueados. Desde `backend`:

```powershell
npm run migrar
npm start
```

Abrir `http://localhost:3000/login.html`. Consultar la instalación completa y las pruebas
del final en [FINAL_SC001_SC004.md](FINAL_SC001_SC004.md).

## Prueba real reproducible

Requiere MySQL iniciado y una cuenta local que pueda crear y eliminar una base de pruebas
y crear triggers en ella. El script nunca utiliza la base habitual para las peticiones:
crea una base `sc001_test_` aleatoria, carga datos ficticios y la elimina al finalizar.

En PowerShell, desde `backend`:

```powershell
$env:TEST_ALLOW_DATABASE_CREATE = '1'
npm run test:sc001
```

Opcionalmente `TEST_ENV_FILE` permite indicar un archivo de configuración privado externo.
`TEST_REPORT_PATH` permite elegir dónde guardar el JSON de resultados.
Por defecto se guarda en `backend/test-results/sc001.json`, excluido de Git.

Se comprueban éxito, repetición, turno inexistente, datos inválidos, médico incorrecto,
estado cancelado, superposición total y parcial, turnos consecutivos, distinto médico o fecha,
autenticación, rol sin permiso y un fallo de SQL real.

La prueba concurrente envía dos peticiones HTTP con dos cuentas de recepción.
Una conexión auxiliar mantiene el bloqueo hasta que ambas peticiones entran al servidor;
luego se libera la barrera y se verifican un HTTP 200, un HTTP 409 y exactamente un Confirmado.
También se prueba la confirmación doble del mismo ID.

Un trigger temporal produce un error de SQL durante el UPDATE. Se verifica que el turno
conserve su estado y datos previos, que se libere el bloqueo y que un reintento válido funcione
después de retirar el trigger. No se agrega una ruta de fallo de pruebas a la aplicación.

Las reservas incompatibles del fixture se preparan directamente en la base temporal,
porque el alta normal del sistema ya impide registrarlas.

## Demostración de la interfaz

1. Entrar con una cuenta de Recepción en la instalación de pruebas.
2. Confirmar una reserva disponible y observar el mensaje y el listado actualizado.
3. Frente a una reserva incompatible con un Confirmado, observar el rechazo y su motivo.
4. Para concurrencia, usar el script reproducible: las capturas de un solo clic no prueban simultaneidad.

## Estado de verificación

La suite integrada actual aprobó **45/45 casos**, de los cuales **17 corresponden a SC-001**.
Incluye la comprobación de una reserva heredada sin médico asignado: se rechaza sin modificarla.
Las confirmaciones concurrentes devolvieron un HTTP 200 y un HTTP 409, con un solo Confirmado.
El fallo SQL controlado revirtió la operación, liberó el bloqueo y permitió un reintento válido.
La limpieza eliminó la base temporal. Consultar [el registro actual](evidencias/FINAL_resultados.json).

También se verificaron la confirmación y el rechazo en la pantalla:
[observaciones de interfaz](evidencias/FINAL_interfaz.json). El registro SC001_resultados.json
se conserva como antecedente de los primeros 16 casos, anterior a la integración de las cuatro solicitudes.

## Referencia técnica

El bloqueo nombrado pertenece a la conexión y debe liberarse explícitamente: el commit
no lo libera. Se mantiene hasta terminar la transacción y se retira en `finally`.
Consultar [GET_LOCK en MariaDB](https://mariadb.com/docs/server/reference/sql-functions/secondary-functions/miscellaneous-functions/get_lock)
y [funciones de bloqueo en MySQL](https://dev.mysql.com/doc/refman/8.4/en/locking-functions.html).
