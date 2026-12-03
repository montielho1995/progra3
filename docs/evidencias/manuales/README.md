# Evidencias de ejecución manual

Capturas reales aportadas por Hernan Octavio MONTIEL durante las pruebas guiadas del 3 de diciembre de 2026.
Se conservaron sin modificar. La base de ensayo contiene datos clínicos ficticios y es independiente de la base habitual.
Las imágenes corresponden a distintos momentos: los turnos se reutilizaron entre casos, por lo que sus estados cambian a lo largo de la secuencia.

| Caso | Evidencia y resultado observado |
| --- | --- |
| SC-001: estado final tras confirmaciones en paralelo | [Consulta SQL](01_SC001_estado_final_SQL.png): turno 1 Reservado sin datos de confirmación; turno 2 Confirmado con médico 101. |
| SC-002: cancelaciones en paralelo | [Respuestas HTTP](02_SC002_cancelaciones_simultaneas.png): una respuesta 200 y otra 409 sobre el turno 3. |
| SC-003: vista previa | [Turnos afectados](03_SC003_vista_previa.png): turno 4 Confirmado y turno 5 Reservado, todavía sin cambios. |
| SC-003: aplicación | [Respuesta 201 y estados](04_SC003_bloqueo_HTTP201.png): ambos turnos quedan Cancelados. |
| SC-003: auditoría | [Consulta SQL](05_SC003_auditoria_SQL.png): estados anteriores conservados y vinculación con bloqueo 1. |
| SC-004: lote válido | [Respuesta HTTP 201](06_SC004_lote_HTTP201.png): envío de dos asignaciones; sus estados persistidos se observan en la consulta posterior. |
| SC-004: conflicto en segunda fila | [Respuesta HTTP 409](07_SC004_conflicto_HTTP409.png): se identifica la asignación 2 como incompatible. |
| SC-004: rollback | [Conteo SQL](08_SC004_rollback_conteo_SQL.png): 7 turnos totales y 0 registros a las 12:00, correspondientes a la primera asignación del lote rechazado. |
| SC-004: registros previos conservados | [Consulta SQL](09_SC004_reservas_previas_SQL.png): turnos 6 y 7 permanecen Reservados y relacionados con el médico 101. |

En el ensayo manual SC-001, dos peticiones PATCH iniciadas mediante `Promise.all` devolvieron:

| Turno | HTTP | Resultado informado por la API |
| --- | --- | --- |
| 1 | 409 | El médico ya tiene otro turno confirmado que se superpone con ese horario. |
| 2 | 200 | Turno confirmado correctamente. |

El [registro automatizado de integración](../FINAL_resultados.json) complementa estas capturas:
45/45 casos aprobados, dos cuentas de recepción, barrera MySQL para comprobar concurrencia,
errores SQL mediante triggers, rollback y limpieza de las bases temporales.
