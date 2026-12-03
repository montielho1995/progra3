const catalogoService = require('../services/catalogoService');

async function obtener(req, res, next) {
    try { res.json(await catalogoService.obtener()); }
    catch (error) { next(error); }
}

module.exports = { obtener };
