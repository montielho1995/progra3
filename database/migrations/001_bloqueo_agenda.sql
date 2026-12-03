-- SC-003: bloqueos de agenda y registro de los turnos cancelados por cada bloqueo.
-- Ejecutar sobre la base del proyecto. No contiene registros ni credenciales.
CREATE TABLE IF NOT EXISTS bloqueo_agenda (
    id_bloqueo INT NOT NULL AUTO_INCREMENT,
    matricula_medico INT NOT NULL,
    desde DATETIME NOT NULL,
    hasta DATETIME NOT NULL,
    motivo VARCHAR(255) NOT NULL,
    creado_por INT NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_bloqueo),
    KEY idx_bloqueo_medico_periodo (matricula_medico, desde, hasta),
    CONSTRAINT fk_bloqueo_medico FOREIGN KEY (matricula_medico) REFERENCES medico (matricula_medico),
    CONSTRAINT fk_bloqueo_usuario FOREIGN KEY (creado_por) REFERENCES usuario (id_usuario),
    CONSTRAINT chk_bloqueo_periodo CHECK (desde < hasta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bloqueo_agenda_turno (
    id_bloqueo INT NOT NULL,
    id_turno INT NOT NULL,
    estado_anterior VARCHAR(30) NOT NULL,
    fecha_confirmacion_anterior DATETIME DEFAULT NULL,
    medico_confirmacion_anterior INT DEFAULT NULL,
    registrado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_bloqueo, id_turno),
    KEY idx_bloqueo_turno (id_turno),
    CONSTRAINT fk_bloqueo_turno_bloqueo FOREIGN KEY (id_bloqueo) REFERENCES bloqueo_agenda (id_bloqueo),
    CONSTRAINT fk_bloqueo_turno_turno FOREIGN KEY (id_turno) REFERENCES turno (id_turno)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
