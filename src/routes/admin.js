const { Router } = require('express');

const requireAuth = require('../middlewares/auth');
const requireRole = require('../middlewares/requireRole');
const validate = require('../middlewares/validate');
const schemas = require('../validators/adminValidators');
const controller = require('../controllers/adminController');
const emailCampaignsController = require('../controllers/emailCampaignsController');
const referralSchemas = require('../validators/referralValidators');
const referralsController = require('../controllers/referralsController');

const router = Router();

// Autorização reforçada: só admin, nenhuma rota /admin aceita staff.
router.use('/admin', requireAuth, requireRole('admin'));

router.get('/admin/accounts', validate(schemas.accountsListQuery, 'query'), controller.listAccounts);
router.post('/admin/accounts/:id/ban', validate(schemas.accountIdParam, 'params'), controller.banAccount);
router.post('/admin/accounts/:id/unban', validate(schemas.accountIdParam, 'params'), controller.unbanAccount);
router.post(
  '/admin/accounts/:id/vip',
  validate(schemas.accountIdParam, 'params'),
  validate(schemas.setAccountVip),
  controller.setAccountVip,
);

router.get('/admin/logs', validate(schemas.logsListQuery, 'query'), controller.listLogs);

router.get('/admin/shop/items', controller.listShopItems);
router.post('/admin/shop/items', validate(schemas.createShopItem), controller.createShopItem);
router.patch(
  '/admin/shop/items/:id',
  validate(schemas.shopItemIdParam, 'params'),
  validate(schemas.updateShopItem),
  controller.updateShopItem,
);
router.delete('/admin/shop/items/:id', validate(schemas.shopItemIdParam, 'params'), controller.deactivateShopItem);

// Pacotes (bundles) — combinam vários itens de /admin/shop/items num
// produto vendido por um preço único. Ver docs/SECTION_5_SHOP.md.
router.get('/admin/shop/bundles', controller.listShopBundles);
router.post('/admin/shop/bundles', validate(schemas.createShopBundle), controller.createShopBundle);
router.patch(
  '/admin/shop/bundles/:id',
  validate(schemas.bundleIdParam, 'params'),
  validate(schemas.updateShopBundle),
  controller.updateShopBundle,
);
router.delete('/admin/shop/bundles/:id', validate(schemas.bundleIdParam, 'params'), controller.deactivateShopBundle);

// Extensão além do brief literal (só citava "shop/items") — necessária pra
// gerenciar os pacotes de crédito sem SQL manual. Ver docs/SECTION_7_ADMIN.md.
router.get('/admin/shop/credit-packages', controller.listCreditPackages);
router.post('/admin/shop/credit-packages', validate(schemas.createCreditPackage), controller.createCreditPackage);
router.patch(
  '/admin/shop/credit-packages/:id',
  validate(schemas.creditPackageIdParam, 'params'),
  validate(schemas.updateCreditPackage),
  controller.updateCreditPackage,
);
router.delete(
  '/admin/shop/credit-packages/:id',
  validate(schemas.creditPackageIdParam, 'params'),
  controller.deactivateCreditPackage,
);

// Chaves de gold de presente — ver docs/SECTION_10_GIFT_CODES.md.
router.get('/admin/gift-codes', validate(schemas.giftCodesListQuery, 'query'), controller.listGiftCodes);
router.post('/admin/gift-codes/:id/cancel', validate(schemas.giftCodeIdParam, 'params'), controller.cancelGiftCode);

// Catálogo VIP é fixo (3 tiers, semeadas pela migration 0006) — só
// permite editar preço/active de uma linha existente, não cria/remove.
// Ver docs/SECTION_9_VIP.md.
router.get('/admin/shop/vip-plans', controller.listVipPlans);
router.patch(
  '/admin/shop/vip-plans/:id',
  validate(schemas.vipPlanIdParam, 'params'),
  validate(schemas.updateVipPlan),
  controller.updateVipPlan,
);

// Campanhas de e-mail de divulgação — ver docs/SECTION_12_EMAIL_CAMPAIGNS.md.
const campaignKey = validate(schemas.emailCampaignKeyParam, 'params');
router.get('/admin/email-campaigns', emailCampaignsController.listCampaigns);
router.get('/admin/email-campaigns/:key', campaignKey, emailCampaignsController.getCampaign);
router.post(
  '/admin/email-campaigns/:key/test',
  campaignKey,
  validate(schemas.sendEmailCampaignTest),
  emailCampaignsController.sendTest,
);
router.post('/admin/email-campaigns/:key/send', campaignKey, emailCampaignsController.startCampaign);
router.post('/admin/email-campaigns/:key/cancel', campaignKey, emailCampaignsController.cancelCampaign);

// Sistema de indicação — ver docs/SECTION_16_REFERRALS.md.
router.get('/admin/referrals/settings', referralsController.adminGetSettings);
router.patch('/admin/referrals/settings', validate(referralSchemas.updateSettings), referralsController.adminUpdateSettings);
router.get('/admin/referrals/coupons', validate(referralSchemas.adminCouponsQuery, 'query'), referralsController.adminListCoupons);
router.post('/admin/referrals/coupons', validate(referralSchemas.adminCreateCoupon), referralsController.adminCreateCoupon);
router.patch(
  '/admin/referrals/coupons/:code',
  validate(referralSchemas.codeParam, 'params'),
  validate(referralSchemas.adminUpdateCoupon),
  referralsController.adminUpdateCoupon,
);
router.get('/admin/referrals/alerts', referralsController.adminGetAlerts);
router.get('/admin/referrals/payouts/pending', referralsController.adminGetPending);
router.get('/admin/referrals/payouts', validate(referralSchemas.payoutsQuery, 'query'), referralsController.adminListPayouts);
router.post('/admin/referrals/payouts', validate(referralSchemas.createPayout), referralsController.adminCreatePayout);
router.get(
  '/admin/referrals/commissions',
  validate(referralSchemas.adminCommissionsQuery, 'query'),
  referralsController.adminListCommissions,
);
router.post(
  '/admin/referrals/commissions/:id/cancel',
  validate(referralSchemas.idParam, 'params'),
  validate(referralSchemas.cancelCommission),
  referralsController.adminCancelCommission,
);
router.get('/admin/referrals/requests', validate(referralSchemas.requestsQuery, 'query'), referralsController.adminListRequests);
router.post(
  '/admin/referrals/requests/:id/approve',
  validate(referralSchemas.idParam, 'params'),
  validate(referralSchemas.approveRequest),
  referralsController.adminApproveRequest,
);
router.post(
  '/admin/referrals/requests/:id/reject',
  validate(referralSchemas.idParam, 'params'),
  validate(referralSchemas.rejectRequest),
  referralsController.adminRejectRequest,
);

module.exports = router;
