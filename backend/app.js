const express = require('express');
const path = require('path');
const app = express();

// Separar la aplicación del puerto permite probar las mismas rutas por HTTP.
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));
app.use('/api/turnos', require('./routes/turnoRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/pacientes', require('./routes/pacienteRoutes'));
app.use('/api/bloqueos', require('./routes/bloqueoAgendaRoutes'));
app.use('/api/asignaciones-masivas', require('./routes/asignacionMasivaRoutes'));
app.use('/api/catalogos', require('./routes/catalogoRoutes'));
app.use(require('./middlewares/errorHandler'));

module.exports = app;
