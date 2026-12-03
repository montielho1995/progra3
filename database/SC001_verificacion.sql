-- SC-001 no requiere modificar el esquema: se reutilizan tablas InnoDB.
-- Consultas de solo lectura. Seleccionar previamente la base local de pruebas.

SELECT TABLE_NAME, ENGINE
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('turno', 'registra', 'practica');

SELECT t.id_turno, r.matricula_medico, t.fecha_turno, t.hora_turno,
       t.estado_turno, t.fecha_confirmacion, t.medico_confirmacion
FROM turno t
JOIN registra r ON r.id_turno = t.id_turno
ORDER BY t.id_turno;

-- El resultado debe estar vacío en una agenda sin confirmados incompatibles.
-- Las desigualdades estrictas permiten turnos consecutivos.
SELECT a.id_turno AS turno_a, b.id_turno AS turno_b,
       ra.matricula_medico, a.fecha_turno
FROM turno a
JOIN registra ra ON ra.id_turno = a.id_turno
JOIN practica pa ON pa.id_practica = a.id_practica
JOIN turno b ON b.id_turno > a.id_turno AND b.fecha_turno = a.fecha_turno
JOIN registra rb ON rb.id_turno = b.id_turno AND rb.matricula_medico = ra.matricula_medico
JOIN practica pb ON pb.id_practica = b.id_practica
WHERE a.estado_turno = 'Confirmado' AND b.estado_turno = 'Confirmado'
  AND TIME_TO_SEC(a.hora_turno) < TIME_TO_SEC(b.hora_turno) + pb.duracion * 60
  AND TIME_TO_SEC(b.hora_turno) < TIME_TO_SEC(a.hora_turno) + pa.duracion * 60;
