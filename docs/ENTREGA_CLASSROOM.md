# Preparación de la entrega en Google Classroom

Proyecto: **Sistema de Gestión de Turnos**. Materia: **Programación III**.

Fecha límite indicada en la consigna de entrega: **viernes 13 de noviembre de 2026**.

Esta lista reúne los requisitos del **punto 6, Entrega en Google Classroom**, del enunciado **2.º Parcial de Programación III de 2026**.

Modalidad individual o en equipo de **máximo dos integrantes**. Si el trabajo es grupal, se realiza **una única entrega por grupo**, incluyendo el enlace del repositorio y el PDF con los datos de ambos integrantes.

## Datos por completar

- Integrantes: **[COMPLETAR nombre y apellido de cada integrante]**.
- Repositorio de GitHub: **[COMPLETAR URL real del repositorio]**.
- Documento PDF: **[COMPLETAR nombre o ubicación del PDF definitivo]**.

## Repositorio de GitHub

- [ ] Publicar o actualizar el repositorio correspondiente al Sistema de Gestión de Turnos.
- [ ] Comprobar que el docente pueda acceder al enlace entregado.
- [ ] Comprobar que la rama entregada contenga los últimos cambios.
- [ ] Conservar una estructura clara de `backend/`, `frontend/` y documentación.
- [ ] Incluir `package.json` y `package-lock.json` para instalar las dependencias.
- [ ] Incluir instrucciones de configuración, base de datos e inicio en el README.
- [ ] Comprobar que `database/schema.sql` contiene solamente la estructura y permite preparar una base vacía.
- [ ] Comprobar la configuración local y el acceso con una cuenta creada mediante `backend/scripts/crear-usuario.js`.
- [ ] Excluir `.env`, `node_modules/`, copias de respaldo y scripts auxiliares con valores de acceso.
- [ ] Revisar que el contenido a subir no incluya contraseñas, credenciales, tokens, claves privadas, hashes de cuentas reales ni datos personales de la base.
- [ ] Comprobar que cualquier `.env.example` contenga solo valores de ejemplo sin secretos reales.

La presencia de un archivo en `.gitignore` no elimina versiones que ya hayan sido publicadas. Si el repositorio existente contiene secretos en su historial, hay que corregir esa exposición antes de compartirlo.

## Documento de modificaciones

Preparar un **PDF de máximo dos páginas** que incluya:

- [ ] Nombre y apellido de cada integrante, sin marcadores pendientes.
- [ ] Enlace real al repositorio de GitHub.
- [ ] Descripción de la validación de superposición al crear un turno del paciente.
- [ ] Descripción de la validación de superposición al modificar un turno del paciente.
- [ ] Explicación del rechazo **HTTP 409** y de la conservación de los datos cuando se rechaza la operación.
- [ ] Descripción de la mejora funcional de reprogramación de turnos.
- [ ] Breve explicación de los archivos que efectivamente se modificaron.
- [ ] Capturas reales que permitan observar las modificaciones.
- [ ] Confirmación del límite de dos páginas después de insertar las capturas.

La autenticación JWT y los roles pueden describirse como contexto de seguridad. No atribuirles una modificación nueva si no forma parte de los cambios realizados para esta entrega.

## Archivos relevantes para describir

Contrastar esta lista con los cambios reales antes de llamarlos archivos modificados:

| Archivo | Responsabilidad |
| --- | --- |
| `backend/services/turnoService.js` | Validaciones y alta transaccional, incluida la superposición del paciente. |
| `backend/controllers/turnoController.js` | Respuestas HTTP, disponibilidad y modificación transaccional; rechazo de conflictos antes de actualizar. |
| `backend/routes/turnoRoutes.js` | Rutas de turnos y autorización de las operaciones protegidas. |
| `frontend/js/recepcion.js` | Flujo de reprogramación y presentación de los mensajes del servidor. Ya existía manejo de errores en la interfaz. |
| `backend/routes/authRoutes.js`, `backend/controllers/authController.js`, `backend/services/authService.js` y middlewares de seguridad | Inicio de sesión, emisión y verificación JWT y control de roles. |

## Capturas reales por preparar

| Evidencia | Qué debe observarse | Estado |
| --- | --- | --- |
| Alta rechazada por superposición | Conflicto del mismo paciente, HTTP 409 y ausencia de un nuevo turno. | [PENDIENTE] |
| Reprogramación válida | Turno antes y después del cambio, con confirmación del guardado. | [PENDIENTE] |
| Modificación rechazada | Mensaje de superposición, HTTP 409 y turno original sin cambios. | [PENDIENTE] |

Realizar estas verificaciones con datos ficticios. Las capturas no deben mostrar contraseñas, archivos `.env`, encabezados con tokens ni datos personales de pacientes reales.

## Carga final en Classroom

- [ ] Si el trabajo es en equipo, realizar una sola entrega con los datos de los dos integrantes.
- [ ] Entregar el enlace al repositorio correcto.
- [ ] Adjuntar el PDF definitivo.
- [ ] Abrir ambos elementos desde la entrega para comprobar que funcionan.
- [ ] Verificar que no queden nombres, enlaces ni capturas de ejemplo o pendientes.

No marcar una prueba como realizada hasta contar con su resultado y su evidencia real.
