const { Router } = require('express');

const requireAuth = require('../middlewares/auth');
const validate = require('../middlewares/validate');
const schemas = require('../validators/accountValidators');
const controller = require('../controllers/accountController');

const router = Router();

router.use('/account', requireAuth);

router.get('/account/me', controller.getMe);
router.patch('/account/me', validate(schemas.updateProfile), controller.updateMe);
router.get('/account/characters', controller.getCharacters);
router.get('/account/security-log', validate(schemas.securityLogQuery, 'query'), controller.getSecurityLog);

// Seleção de itens do autopick VIP (docs/SECTION_9_VIP.md). Desde 2026-12-21
// a seleção é feita dentro do jogo (GameServer AutoPickConfig.cpp, /pick set):
// o GET segue só para leitura e o PUT responde 410 AUTOPICK_IN_GAME.
router.get('/account/autopick', controller.getAutopick);
router.put('/account/autopick', controller.updateAutopick);

module.exports = router;
