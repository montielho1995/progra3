-- Consultas de lectura: seleccionar previamente la base local del proyecto.
SELECT TABLE_NAME, ENGINE
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('turno', 'registra', 'bloqueo_agenda', 'bloqueo_agenda_turno');

SELECT id_turno, fecha_turno, hora_turno, estado_turno,
       fecha_confirmacion, medico_confirmacion
FROM turno ORDER BY id_turno;

SELECT b.id_bloqueo, b.matricula_medico, b.desde, b.hasta, b.motivo,
       b.creado_por, COUNT(bt.id_turno) AS turnos_afectados
FROM bloqueo_agenda b
LEFT JOIN bloqueo_agenda_turno bt ON bt.id_bloqueo = b.id_bloqueo
GROUP BY b.id_bloqueo, b.matricula_medico, b.desde, b.hasta, b.motivo, b.creado_por;

SELECT bt.id_bloqueo, bt.id_turno, bt.estado_anterior, t.estado_turno,
       bt.fecha_confirmacion_anterior, bt.medico_confirmacion_anterior
FROM bloqueo_agenda_turno bt
JOIN turno t ON t.id_turno = bt.id_turno
ORDER BY bt.id_bloqueo, bt.id_turno;

-- Debe devolver cero filas: turnos activos incompatibles con un bloqueo.
SELECT DISTINCT t.id_turno, b.id_bloqueo, b.matricula_medico
FROM turno t
JOIN practica p ON p.id_practica = t.id_practica
JOIN registra r ON r.id_turno = t.id_turno
JOIN bloqueo_agenda b ON b.matricula_medico = r.matricula_medico
WHERE t.estado_turno IN ('Reservado', 'Confirmado')
  AND TIMESTAMP(t.fecha_turno, t.hora_turno) < b.hasta
  AND DATE_ADD(TIMESTAMP(t.fecha_turno, t.hora_turno), INTERVAL p.duracion MINUTE) > b.desde;

-- Para confirmados incompatibles entre sí, ejecutar también SC001_verificacion.sql.
