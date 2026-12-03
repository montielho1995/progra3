const router = require('express').Router();
const verificarToken = require('../middlewares/authMiddleware');
const autorizarRol = require('../middlewares/rolMiddleware');
const controller = require('../controllers/catalogoController');

router.get('/', verificarToken, autorizarRol('administrador', 'recepcionista'), controller.obtener);
module.exports = router;
