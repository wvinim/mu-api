const { Router } = require('express');

const requireAuth = require('../middlewares/auth');
const validate = require('../middlewares/validate');
const { couponCheckLimiter } = require('../middlewares/rateLimiters');
const schemas = require('../validators/referralValidators');
const controller = require('../controllers/referralsController');

/** Sistema de indicação — docs/SECTION_16_REFERRALS.md. Admin em routes/admin.js. */
const router = Router();

const codeParam = validate(schemas.codeParam, 'params');

router.get('/referrals/config', controller.getConfig);
router.get('/coupons/:code', couponCheckLimiter, codeParam, controller.checkCoupon);

router.get('/shop/coupon/:code', requireAuth, couponCheckLimiter, codeParam, controller.checkShopCoupon);

router.get('/referrals/me', requireAuth, controller.getMine);
router.post('/referrals/me/coupon', requireAuth, couponCheckLimiter, validate(schemas.createMyCoupon), controller.createMine);
router.post('/referrals/me/influencer', requireAuth, validate(schemas.requestInfluencer), controller.requestInfluencer);
router.get('/referrals/me/commissions', requireAuth, validate(schemas.commissionsQuery, 'query'), controller.getMyCommissions);

module.exports = router;
