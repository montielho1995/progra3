# Entrega final — Programación III

**Estudiante:** Hernan Octavio MONTIEL. **Sistema:** Gestión de Turnos Médicos.
**Alcance:** SC-001, SC-002, SC-003 y SC-004. Defensa: 4 de diciembre de 2026.

| Entregable solicitado | Ubicación |
| --- | --- |
| Proyecto actualizado | Carpetas `backend`, `frontend` y README en la raíz del repositorio. |
| Script SQL de modificaciones | [Migración de bloqueos y auditoría](../database/migrations/001_bloqueo_agenda.sql). |
| Informe técnico breve | [Necesidad, solución, archivos, SQL, transacciones y concurrencia](FINAL_SC001_SC004.md). |
| Evidencias de pruebas | [45 casos reales de integración](evidencias/FINAL_resultados.json), [verificación de interfaz](evidencias/FINAL_interfaz.json) y [capturas manuales](evidencias/manuales/README.md). |
| Instrucciones de ejecución | [Instalación y configuración](../README.md) y [ejecución de las pruebas](FINAL_SC001_SC004.md). |

La estructura original de la base está en [schema.sql](../database/schema.sql), para instalaciones nuevas en una base vacía.
En una instalación existente se conserva la estructura original y se aplica la migración adicional.
Las consultas de [verificación general](../database/FINAL_verificacion.sql) y de
[confirmaciones incompatibles](../database/SC001_verificacion.sql) son de lectura.

Las capturas manuales corresponden a una base separada con pacientes y turnos ficticios.
Los registros automatizados incluyen conflictos, errores SQL y solicitudes concurrentes; las bases temporales de esos ensayos se eliminaron al finalizar.

El repositorio no incluye cuentas de acceso, contraseñas, tokens, archivos `.env`, claves privadas ni dependencias instaladas.
`backend/.env.example` documenta las variables que cada instalación debe configurar de forma privada.

Los documentos del parcial anterior se conservan como antecedentes; la entrega del final se identifica por este índice y el informe SC-001 a SC-004.
