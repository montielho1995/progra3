
const path = require('path');

// Cargar variables de entorno
require('dotenv').config({
    path: path.join(__dirname, '.env')
});

// Las variables se cargan antes de importar la conexión y las rutas.
const app = require('./app');

// ======================================================
// INICIAR EL SERVIDOR
// ======================================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(
        `Servidor funcionando en http://localhost:${PORT}`
    );
});
