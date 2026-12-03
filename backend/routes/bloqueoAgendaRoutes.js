const express = require('express');
const controller = require('../controllers/bloqueoAgendaController');
const verificarToken = require('../middlewares/authMiddleware');
const autorizarRol = require('../middlewares/rolMiddleware');

const router = express.Router();
router.use(verificarToken, autorizarRol('administrador', 'recepcionista'));
router.get('/medicos', controller.listarMedicos);
router.get('/afectados', controller.previsualizar);
router.get('/', controller.listar);
router.get('/:id', controller.obtenerPorId);
router.post('/', controller.crear);

module.exports = router;
