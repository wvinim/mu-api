const { Router } = require('express');

const validate = require('../middlewares/validate');
const schemas = require('../validators/pvpValidators');
const controller = require('../controllers/pvpController');

const router = Router();

// Pública (sem login), como o ranking de resets. Nunca expõe a conta.
router.get('/pvp/ranking', validate(schemas.pvpRankingQuery, 'query'), controller.getRanking);

module.exports = router;
