# SC-001: guía para la defensa individual

Integrante: Hernan Octavio MONTIEL. Sistema de Gestión de Turnos Médicos.
Preparación para la defensa del 4 de diciembre de 2026: 15 minutos.

## 1. Explicación inicial — 2 minutos

“El problema aparece cuando dos operadores confirman reservas del mismo médico
en horarios incompatibles. Una comprobación previa puede decirles a ambos que
el horario está libre. Incorporé la búsqueda del conflicto dentro de una operación
protegida por un bloqueo de MySQL y una transacción. Una solicitud confirma;
la siguiente encuentra ese confirmado y recibe HTTP 409 sin modificar su turno.”

La versión anterior ya tenía un bloqueo, pero no consultaba otros Confirmados:
serializar dos operaciones no alcanza si ambas decisiones siguen siendo incorrectas.
Se conservan las tecnologías, la arquitectura y la autenticación del proyecto.

## 2. Recorrido del código — 4 minutos

1. **Pantalla, `frontend/js/recepcion.js`:** `confirmarTurno(turno)` pide aceptación,
   consulta el detalle y envía `PATCH /api/turnos/:id/confirmar` con la matrícula.
   El control `operacionEnCurso` evita clics repetidos en esa pestaña.
   `leerRespuesta()` interpreta el JSON y conserva el estado HTTP del error.
   `cargarTurnos()` actualiza la tabla tras el éxito o un conflicto 409.
2. **Ruta, `backend/routes/turnoRoutes.js`:** enlaza la URL con el controlador.
   `verificarToken` valida la firma y el vencimiento del JWT; `autorizarRol`
   permite administrador o recepcionista. Autenticar identifica; autorizar da permiso.
3. **Controlador, `backend/controllers/turnoController.js`:** `confirmarTurno()`
   toma el ID y la matrícula, llama al servicio y devuelve HTTP 200 con JSON.
   Si falla, usa `next(error)` para delegar la respuesta al manejador de errores.
4. **Servicio, `backend/services/confirmacionTurnoService.js`:** `idPositivo()`
   valida los identificadores. `confirmar()` comprueba existencia, estado Reservado,
   médico asignado, duración válida y ausencia de otro Confirmado incompatible.
   Ejecuta el UPDATE condicionado a que el turno continúe Reservado.
5. **Base de datos, `backend/utils/transaccionAgenda.js`:** `conTransaccionAgenda()`
   obtiene una conexión y administra bloqueo, transacción y limpieza.
   Todas las consultas de esa confirmación usan el mismo objeto `conexion`.
6. **Respuesta:** `crearError()` agrega el estado HTTP al error de negocio.
   `errorHandler.js` conserva esos mensajes y oculta el detalle interno en un 500.
   El frontend muestra el resultado y vuelve a consultar el estado real.

## 3. SQL, transacción y concurrencia — 4 minutos

Recorrer esta secuencia en el helper y el servicio:

```text
GET_LOCK('consultorio_reservas', 10) → beginTransaction()
SELECT turno ... FOR UPDATE → comprobar médico → buscar conflictos
UPDATE estado y datos de confirmación → commit()
Si ocurre un error: rollback(). Finalmente: RELEASE_LOCK y liberar conexión.
```

Los valores variables se envían mediante parámetros `?`, separados del SQL.
`FOR UPDATE` protege la fila del turno; dos turnos diferentes son filas diferentes,
por eso ese bloqueo de fila, por sí solo, no protege todo el horario del médico.
El bloqueo nombrado coordina las operaciones que utilizan el mismo nombre en MySQL.
Es global: simplifica la consistencia, aunque también hace esperar a otros médicos.

**Comprobación previa:** informa lo que estaba disponible al consultar; puede quedar vieja.
**Transacción:** agrupa las operaciones para confirmar o revertir sus modificaciones.
**Bloqueo:** impide que las solicitudes que respetan este mecanismo se intercalen.
La transacción sola no reemplaza la coordinación entre solicitudes concurrentes.

Se adquiere GET_LOCK antes de `beginTransaction()` para no mantener una transacción
abierta mientras se espera. La lectura decisiva ocurre después del commit del ganador.
El commit no libera el bloqueo nombrado: se libera explícitamente en `finally`.
Si falla la limpieza, se descarta la conexión para que no vuelva al pool en mal estado.
La garantía requiere que las escrituras de agenda respeten ese mismo bloqueo;
no hay una restricción nueva que impida por sí sola escrituras SQL externas.

Para los intervalos se usa: `inicioExistente < finNuevo && finExistente > inicioNuevo`.
El fin es inicio más duración de la práctica; SQL convierte la hora con `TIME_TO_SEC`.
09:00–09:30 se superpone con 09:15–09:45; termina justo antes de 09:30–10:00.
La consulta filtra mismo médico, misma fecha, estado Confirmado y otro ID.

## 4. Demostración y resultados HTTP — 3 minutos

- **200:** reserva válida confirmada; comprobar estado, fecha y médico de confirmación.
- **400:** identificadores inválidos o médico no asignado. **404:** turno inexistente.
- **409:** estado distinto de Reservado o superposición con otro Confirmado.
- **401/403:** falta de autenticación o rol sin permiso. **503:** bloqueo no obtenido.
- **500:** fallo interno; respuesta genérica y datos sin cambios parciales.

Ejecutar `npm run test:sc001` siguiendo `SC001_CONFIRMACIONES.md` con MySQL iniciado.
El arnés crea una base temporal con datos ficticios y usa las rutas HTTP reales.
Mostrar dos solicitudes concurrentes, respuestas 200/409 y exactamente un Confirmado.
Mostrar rechazo por superposición parcial y aceptación de turnos consecutivos.
Mostrar el error SQL controlado, estado sin cambios, bloqueo liberado y reintento válido.
El JSON conserva los estados de la base observados durante cada caso; la base temporal
se elimina al terminar. Para una consulta manual, usar el SQL de verificación en una
instalación de pruebas. Una captura de un clic no demuestra concurrencia.
La integración de las cuatro solicitudes aprobó 45/45 casos, incluidos 17 de SC-001. El
[registro real](evidencias/FINAL_resultados.json) incluye ambas pruebas simultáneas
con HTTP 200/409 y el error SQL con recuperación correcta. Esta evidencia corresponde
a HTTP y base de datos; la [verificación de pantalla](evidencias/FINAL_interfaz.json) se registra por separado.

## 5. Posible cambio solicitado por la docente — 2 minutos

Si pide agregar 10 minutos entre turnos, explicar la política y extender el fin de ambos
intervalos en la comparación del servicio, convirtiendo el margen a segundos. Probar
el límite permitido y un minuto antes. Mantener la consulta dentro del bloqueo y la
transacción; coordinar también la regla de disponibilidad para que la pantalla coincida.
Si pide otro rol autorizado, revisar `autorizarRol` en la ruta y justificar el permiso.

Frase de cierre: “Puedo señalar dónde entra la petición, dónde se decide el conflicto,
qué conexión modifica los datos y qué evidencia muestra que solo un operador confirma.”
