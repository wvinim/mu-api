const { Router } = require('express');
const healthRoutes = require('./health');
const authRoutes = require('./auth');
const accountRoutes = require('./account');
const charactersRoutes = require('./characters');
const shopRoutes = require('./shop');
const supportRoutes = require('./support');
const adminRoutes = require('./admin');
const serverRoutes = require('./server');
const emailRoutes = require('./email');
const campaignsRoutes = require('./campaigns');
const marketRoutes = require('./market');
const instagramRoutes = require('./instagram');
const pvpRoutes = require('./pvp');
const referralsRoutes = require('./referrals');

const router = Router();

router.use(healthRoutes);
router.use(authRoutes);
router.use(accountRoutes);
router.use(charactersRoutes);
router.use(shopRoutes);
router.use(supportRoutes);
router.use(adminRoutes);
router.use(serverRoutes);
router.use(emailRoutes);
router.use(campaignsRoutes);
router.use(marketRoutes);
router.use(instagramRoutes);
router.use(pvpRoutes);
router.use(referralsRoutes);

module.exports = router;
