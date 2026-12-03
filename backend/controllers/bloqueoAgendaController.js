const service = require('../services/bloqueoAgendaService');

async function crear(req, res, next) {
    try {
        const resultado = await service.crear(req.body || {}, req.usuario.id_usuario);
        return res.status(201).json(resultado);
    } catch (error) { next(error); }
}

async function previsualizar(req, res, next) {
    try { return res.status(200).json(await service.previsualizar(req.query)); }
    catch (error) { next(error); }
}

async function listar(req, res, next) {
    try { return res.status(200).json({ bloqueos: await service.listar(req.query) }); }
    catch (error) { next(error); }
}

async function obtenerPorId(req, res, next) {
    try { return res.status(200).json(await service.obtenerPorId(req.params.id)); }
    catch (error) { next(error); }
}

async function listarMedicos(req, res, next) {
    try { return res.status(200).json({ medicos: await service.listarMedicos() }); }
    catch (error) { next(error); }
}

module.exports = { crear, previsualizar, listar, obtenerPorId, listarMedicos };
