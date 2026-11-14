-- Sistema de Gestion de Turnos
-- Estructura exportada de la base existente. No contiene registros ni cuentas.
-- Importar en una base local VACIA seleccionada por quien instala.
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE `disponibilidad` (
  `id_disponibilidad` int(11) NOT NULL AUTO_INCREMENT,
  `dia` varchar(15) COLLATE utf8mb4_unicode_ci NOT NULL,
  `hora_desde` time NOT NULL,
  `hora_hasta` time NOT NULL,
  PRIMARY KEY (`id_disponibilidad`),
  CONSTRAINT `chk_horario` CHECK (`hora_desde` < `hora_hasta`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `equipo` (
  `id_equipo` int(11) NOT NULL AUTO_INCREMENT,
  `nombre_equipo` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_servicio` int(11) NOT NULL,
  PRIMARY KEY (`id_equipo`),
  KEY `fk_equipo_servicio` (`id_servicio`),
  CONSTRAINT `fk_equipo_servicio` FOREIGN KEY (`id_servicio`) REFERENCES `servicio` (`id_servicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `medico` (
  `matricula_medico` int(11) NOT NULL,
  `apellido_medico` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nombre_medico` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `tel_medico` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `matricula_supervisor` int(11) DEFAULT NULL,
  `id_servicio` int(11) NOT NULL,
  `id_usuario` int(11) DEFAULT NULL,
  PRIMARY KEY (`matricula_medico`),
  UNIQUE KEY `uq_medico_matricula_servicio` (`matricula_medico`,`id_servicio`),
  UNIQUE KEY `uq_medico_usuario` (`id_usuario`),
  KEY `fk_medico_supervisor` (`matricula_supervisor`),
  KEY `fk_medico_servicio` (`id_servicio`),
  KEY `idx_medico_supervisor_servicio` (`matricula_supervisor`,`id_servicio`),
  CONSTRAINT `fk_medico_servicio` FOREIGN KEY (`id_servicio`) REFERENCES `servicio` (`id_servicio`),
  CONSTRAINT `fk_medico_supervisor` FOREIGN KEY (`matricula_supervisor`) REFERENCES `medico` (`matricula_medico`),
  CONSTRAINT `fk_medico_supervisor_mismo_servicio` FOREIGN KEY (`matricula_supervisor`, `id_servicio`) REFERENCES `medico` (`matricula_medico`, `id_servicio`),
  CONSTRAINT `fk_medico_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`),
  CONSTRAINT `chk_medico_no_autosupervision` CHECK (`matricula_supervisor` is null or `matricula_supervisor` <> `matricula_medico`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `medico_disponibilidad` (
  `matricula_medico` int(11) NOT NULL,
  `id_disponibilidad` int(11) NOT NULL,
  PRIMARY KEY (`matricula_medico`,`id_disponibilidad`),
  KEY `fk_md_disponibilidad` (`id_disponibilidad`),
  CONSTRAINT `fk_md_disponibilidad` FOREIGN KEY (`id_disponibilidad`) REFERENCES `disponibilidad` (`id_disponibilidad`),
  CONSTRAINT `fk_md_medico` FOREIGN KEY (`matricula_medico`) REFERENCES `medico` (`matricula_medico`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `obra_social` (
  `id_os` int(11) NOT NULL AUTO_INCREMENT,
  `nombre_os` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id_os`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `os_practica` (
  `id_os` int(11) NOT NULL,
  `id_practica` int(11) NOT NULL,
  PRIMARY KEY (`id_os`,`id_practica`),
  KEY `fk_op_practica` (`id_practica`),
  CONSTRAINT `fk_op_obra_social` FOREIGN KEY (`id_os`) REFERENCES `obra_social` (`id_os`),
  CONSTRAINT `fk_op_practica` FOREIGN KEY (`id_practica`) REFERENCES `practica` (`id_practica`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `paciente` (
  `dni_paciente` int(11) NOT NULL,
  `nombre_paciente` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `apellido_paciente` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `fec_nac_paciente` date NOT NULL,
  `email_paciente` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `nro_afiliado_paciente` int(11) DEFAULT NULL,
  `id_os` int(11) DEFAULT NULL,
  `tel_paciente` varchar(15) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `id_usuario` int(11) DEFAULT NULL,
  PRIMARY KEY (`dni_paciente`),
  UNIQUE KEY `email_paciente` (`email_paciente`),
  UNIQUE KEY `nro_afiliado_paciente` (`nro_afiliado_paciente`),
  UNIQUE KEY `uq_paciente_usuario` (`id_usuario`),
  KEY `fk_paciente_obra_social` (`id_os`),
  CONSTRAINT `fk_paciente_obra_social` FOREIGN KEY (`id_os`) REFERENCES `obra_social` (`id_os`) ON UPDATE CASCADE,
  CONSTRAINT `fk_paciente_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `practica` (
  `id_practica` int(11) NOT NULL AUTO_INCREMENT,
  `nombre_practica` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_servicio` int(11) NOT NULL,
  `duracion` int(11) NOT NULL,
  PRIMARY KEY (`id_practica`),
  KEY `fk_practica_servicio` (`id_servicio`),
  CONSTRAINT `fk_practica_servicio` FOREIGN KEY (`id_servicio`) REFERENCES `servicio` (`id_servicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `practica_equipo` (
  `id_practica` int(11) NOT NULL,
  `id_equipo` int(11) NOT NULL,
  PRIMARY KEY (`id_practica`,`id_equipo`),
  KEY `fk_pe_equipo` (`id_equipo`),
  CONSTRAINT `fk_pe_equipo` FOREIGN KEY (`id_equipo`) REFERENCES `equipo` (`id_equipo`),
  CONSTRAINT `fk_pe_practica` FOREIGN KEY (`id_practica`) REFERENCES `practica` (`id_practica`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `practica_medico` (
  `matricula_medico` int(11) NOT NULL,
  `id_practica` int(11) NOT NULL,
  PRIMARY KEY (`matricula_medico`,`id_practica`),
  KEY `fk_pm_practica` (`id_practica`),
  CONSTRAINT `fk_pm_medico` FOREIGN KEY (`matricula_medico`) REFERENCES `medico` (`matricula_medico`),
  CONSTRAINT `fk_pm_practica` FOREIGN KEY (`id_practica`) REFERENCES `practica` (`id_practica`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `registra` (
  `matricula_medico` int(11) NOT NULL,
  `id_turno` int(11) NOT NULL,
  `id_disponibilidad` int(11) NOT NULL,
  PRIMARY KEY (`matricula_medico`,`id_turno`,`id_disponibilidad`),
  KEY `id_turno` (`id_turno`),
  KEY `id_disponibilidad` (`id_disponibilidad`),
  CONSTRAINT `registra_ibfk_1` FOREIGN KEY (`matricula_medico`) REFERENCES `medico` (`matricula_medico`),
  CONSTRAINT `registra_ibfk_2` FOREIGN KEY (`id_turno`) REFERENCES `turno` (`id_turno`),
  CONSTRAINT `registra_ibfk_3` FOREIGN KEY (`id_disponibilidad`) REFERENCES `disponibilidad` (`id_disponibilidad`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `servicio` (
  `id_servicio` int(11) NOT NULL AUTO_INCREMENT,
  `nombre_servicio` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id_servicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `turno` (
  `id_turno` int(11) NOT NULL AUTO_INCREMENT,
  `fecha_turno` date NOT NULL,
  `hora_turno` time NOT NULL,
  `medio_solicitado` enum('Teléfono','Correo electrónico','Web') COLLATE utf8mb4_unicode_ci NOT NULL,
  `estado_turno` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fecha_confirmacion` datetime DEFAULT NULL,
  `medico_confirmacion` int(11) DEFAULT NULL,
  `dni_paciente` int(11) NOT NULL,
  `id_practica` int(11) NOT NULL,
  `id_equipo` int(11) DEFAULT NULL,
  `id_disponibilidad` int(11) DEFAULT NULL,
  PRIMARY KEY (`id_turno`),
  KEY `fk_turno_paciente` (`dni_paciente`),
  KEY `fk_turno_practica` (`id_practica`),
  KEY `fk_turno_equipo` (`id_equipo`),
  KEY `fk_turno_disponibilidad` (`id_disponibilidad`),
  CONSTRAINT `fk_turno_disponibilidad` FOREIGN KEY (`id_disponibilidad`) REFERENCES `disponibilidad` (`id_disponibilidad`),
  CONSTRAINT `fk_turno_equipo` FOREIGN KEY (`id_equipo`) REFERENCES `equipo` (`id_equipo`),
  CONSTRAINT `fk_turno_paciente` FOREIGN KEY (`dni_paciente`) REFERENCES `paciente` (`dni_paciente`),
  CONSTRAINT `fk_turno_practica` FOREIGN KEY (`id_practica`) REFERENCES `practica` (`id_practica`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `usuario` (
  `id_usuario` int(11) NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password` varchar(255) NOT NULL,
  `rol` enum('administrador','recepcionista','medico','paciente') NOT NULL DEFAULT 'recepcionista',
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `fecha_creacion` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;
