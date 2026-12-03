# Consultas SQL de las solicitudes de cambio

Estas consultas resumen las operaciones implementadas en los servicios. Los `?` reciben
parámetros mediante `conexion.execute(sql, valores)`; no se concatenan datos del usuario.
Son referencias para leer junto con el código, no un script de carga de datos.

## Coordinación común

```sql
SELECT GET_LOCK(?, ?) AS obtenido;
SELECT RELEASE_LOCK(?) AS liberado;
```

Se utiliza el nombre `consultorio_reservas` y una espera de diez segundos. El helper inicia
la transacción después de obtenerlo y usa la misma conexión hasta commit/rollback y limpieza.

## SC-001: confirmar

```sql
SELECT t.id_turno
FROM turno t
JOIN registra r ON r.id_turno = t.id_turno
JOIN practica p ON p.id_practica = t.id_practica
WHERE r.matricula_medico = ? AND t.fecha_turno = ?
  AND t.estado_turno = 'Confirmado' AND t.id_turno <> ?
  AND TIME_TO_SEC(t.hora_turno) < ?
  AND TIME_TO_SEC(t.hora_turno) + p.duracion * 60 > ?
LIMIT 1;

UPDATE turno
SET estado_turno = 'Confirmado', fecha_confirmacion = NOW(), medico_confirmacion = ?
WHERE id_turno = ? AND estado_turno = 'Reservado';
```

La búsqueda recibe matrícula, fecha, ID excluido, fin solicitado e inicio solicitado en segundos.
Antes se consulta el turno con `SELECT ... FOR UPDATE` y se verifica su asignación en `registra`.
Implementación: `backend/services/confirmacionTurnoService.js`.

## SC-002: cancelar

```sql
SELECT id_turno, estado_turno FROM turno WHERE id_turno = ? FOR UPDATE;

UPDATE turno SET estado_turno = 'Cancelado'
WHERE id_turno = ? AND estado_turno IN ('Reservado', 'Confirmado');
```

Se comprueba que el turno exista, su estado permita cancelar y `affectedRows` sea uno.
Las consultas de disponibilidad cuentan solo Reservados y Confirmados; Cancelado libera
la ocupación sin borrar el turno ni `registra`. Implementación: `cancelacionTurnoService.js`.

## SC-003: bloqueo y auditoría

```sql
INSERT INTO bloqueo_agenda (matricula_medico, desde, hasta, motivo, creado_por)
VALUES (?, ?, ?, ?, ?);

INSERT INTO bloqueo_agenda_turno
    (id_bloqueo, id_turno, estado_anterior, fecha_confirmacion_anterior, medico_confirmacion_anterior)
VALUES (?, ?, ?, ?, ?);

-- Ejemplo de los marcadores generados para dos turnos afectados:
UPDATE turno SET estado_turno = 'Cancelado'
WHERE id_turno IN (?, ?) AND estado_turno IN ('Reservado', 'Confirmado');
```

Se consulta y vuelve a validar el conjunto de afectados bajo el bloqueo común. Los INSERT
y UPDATE se confirman juntos. La comprobación del período usa `desde < finTurno` y
`hasta > inicioTurno`, con fechas/horas completas. Implementación: `bloqueoAgendaService.js`.
La definición de las tablas está en `database/migrations/001_bloqueo_agenda.sql`.

## SC-004: alta de cada asignación del lote

```sql
INSERT INTO turno (
    fecha_turno, hora_turno, medio_solicitado, estado_turno,
    fecha_confirmacion, medico_confirmacion,
    dni_paciente, id_practica, id_equipo, id_disponibilidad
)
VALUES (?, ?, ?, 'Reservado', NULL, NULL, ?, ?, ?, ?);

INSERT INTO registra (matricula_medico, id_turno, id_disponibilidad)
VALUES (?, ?, ?);
```

Cada asignación reutiliza las validaciones de paciente, práctica, médico, equipo,
disponibilidad, bloqueo de agenda y superposición. `crearEnConexion()` recibe la conexión
del lote y no ejecuta su propio commit. Si falla una asignación, se revierten todas.
Implementaciones: `turnoService.js` y `asignacionMasivaService.js`.
