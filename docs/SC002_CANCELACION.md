# SC-002: cancelación de turnos y recuperación de disponibilidad

Integrante: Hernan Octavio MONTIEL. Sistema de Gestión de Turnos Médicos.

## Necesidad y política

La cancelación debe cambiar el estado una sola vez, informar las solicitudes repetidas
y permitir reutilizar el horario. Se permite cancelar un turno Reservado o Confirmado.
Un turno inexistente devuelve HTTP 404; uno ya cancelado, HTTP 409.

La cancelación conserva el turno, su relación en `registra` y sus datos históricos de
confirmación. Solo cambia `estado_turno` a `Cancelado`. Las consultas existentes de
disponibilidad y superposición consideran los estados Reservado y Confirmado, por lo
que el cancelado deja de ocupar el horario sin eliminar sus registros.

Que el turno deje de ocupar el horario no garantiza que todo ese horario esté libre:
otra reserva, una confirmación o un bloqueo de agenda pueden impedir una nueva asignación.
El alta y la reprogramación vuelven a comprobar todas las reglas al asignarlo.

## Servicio y contrato

`backend/services/cancelacionTurnoService.js` exporta `cancelar(idValor)`.
Recibe un identificador entero positivo, como número seguro o cadena de dígitos.
Rechaza booleanos, decimales, valores vacíos y números fuera del rango seguro con HTTP 400.

El controlador debe esperar el resultado, devolver HTTP 200 y derivar los errores
mediante `next(error)`. La ruta reutiliza JWT y la autorización de administración/recepción.
El resultado contiene `mensaje`, `id_turno` y `estado_turno: 'Cancelado'`.

## SQL, conexión y transacción

El servicio utiliza `conTransaccionAgenda()` y todas las consultas se ejecutan con la
misma conexión que entrega ese helper. Los identificadores variables se envían mediante `?`.

1. El helper obtiene `GET_LOCK('consultorio_reservas', 10)` e inicia la transacción.
2. `SELECT id_turno, estado_turno FROM turno WHERE id_turno = ? FOR UPDATE` verifica
   existencia y bloquea la fila.
3. Se comprueba que el estado permita cancelar.
4. Se ejecuta la actualización condicional:

```sql
UPDATE turno
SET estado_turno = 'Cancelado'
WHERE id_turno = ?
  AND estado_turno IN ('Reservado', 'Confirmado');
```

5. Se exige `affectedRows === 1`. Si el estado cambió inesperadamente, se informa HTTP 409.
6. El helper realiza commit antes de devolver el resultado. Ante un error realiza rollback
   y, en `finally`, libera el bloqueo y la conexión; descarta conexiones cuya limpieza falla.

## Concurrencia

Dos solicitudes simultáneas usan el mismo bloqueo de MySQL que las demás escrituras de
agenda. La primera cambia el estado y confirma. La siguiente adquiere el bloqueo después,
lee el estado Cancelado y responde HTTP 409. Así se espera una respuesta 200 y una 409,
con un único cambio de estado y la relación `registra` conservada.

El bloqueo es global y cooperativo: protege las operaciones que usan ese mismo nombre.
No impide por sí solo escrituras SQL externas que ignoren el mecanismo.

## Casos que se deben demostrar

- Cancelar un Reservado: HTTP 200, estado Cancelado y mismo número de registros.
- Cancelar un Confirmado: HTTP 200; conservar fecha, médico de confirmación y `registra`.
- Repetir la cancelación: HTTP 409 y estado sin cambios.
- Solicitar un ID inexistente: HTTP 404 y ningún registro modificado.
- Enviar un ID inválido: HTTP 400.
- Cancelar simultáneamente el mismo turno desde dos cuentas: HTTP 200/409 y bloqueo liberado.
- Consultar disponibilidad y asignar nuevamente el horario cancelado, si las demás reglas lo permiten.
- Provocar un error SQL controlado: sin cambios parciales, bloqueo liberado y reintento válido.
- Comprobar la ruta sin JWT y con un rol sin autorización: HTTP 401/403.

## Estado de verificación

La integración real aprobó 8/8 casos de SC-002, incluidos concurrencia, reutilización de horario y rollback.

## Evidencia ejecutada

La suite integrada aprobó 8 casos de esta solicitud y 45/45 en total, con HTTP y SQL reales.
Consultar [el registro de integración](evidencias/FINAL_resultados.json) y
[las observaciones de interfaz](evidencias/FINAL_interfaz.json). Las pruebas utilizaron una base temporal eliminada al finalizar.
