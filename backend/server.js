
const express = require('express');
const path = require('path');
const errorHandler = require('./middlewares/errorHandler');

// Cargar variables de entorno
require('dotenv').config({
    path: path.join(__dirname, '.env')
});

// Importar las rutas
const authRoutes = require('./routes/authRoutes');
const turnoRoutes = require('./routes/turnoRoutes');
const pacienteRoutes = require('./routes/pacienteRoutes');

// Crear la aplicación Express
const app = express();

// Permitir recibir datos JSON
app.use(express.json());

// Publicar los archivos del frontend
app.use(express.static(
    path.join(__dirname, '../frontend')
));

// ======================================================
// REGISTRAR LAS RUTAS DE LA API
// ======================================================

// Rutas de turnos
app.use('/api/turnos', turnoRoutes);

// Rutas de autenticación
app.use('/api/auth', authRoutes);

// NUEVO: rutas de pacientes
app.use('/api/pacientes', pacienteRoutes);

// ======================================================
// MANEJO CENTRALIZADO DE ERRORES
// ======================================================

app.use(errorHandler);

// ======================================================
// INICIAR EL SERVIDOR
// ======================================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(
        `Servidor funcionando en http://localhost:${PORT}`
    );
});
