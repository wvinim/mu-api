const Joi = require('joi');
const { CAMPAIGN_CODE_PATTERN } = require('./campaignValidators');

const existingCode = Joi.string().trim().lowercase().pattern(CAMPAIGN_CODE_PATTERN);

const newCode = Joi.string()
  .trim()
  .lowercase()
  .pattern(/^[a-z0-9_-]{3,20}$/)
  .messages({ 'string.pattern.base': 'Use de 3 a 20 caracteres: letras sem acento, números, "_" ou "-".' });

const page = Joi.number().integer().min(1).default(1);
const percent = Joi.number().integer().min(0).max(50);
const ownerAccount = Joi.string().trim().max(10);
const kind = Joi.string().valid('player', 'influencer');
const month = Joi.string().pattern(/^20\d{2}-(0[1-9]|1[0-2])$/);

module.exports = {
  codeParam: Joi.object({ code: existingCode.required() }),
  createMyCoupon: Joi.object({ code: newCode.required() }),
  commissionsQuery: Joi.object({
    page,
    limit: Joi.number().integer().min(1).max(50).default(10),
    month,
  }),

  updateSettings: Joi.object({
    enabled: Joi.boolean(),
    signupBonusCredits: Joi.number().integer().min(0).max(1000),
    purchaseBonusPercent: Joi.number().integer().min(0).max(100),
    defaultCommissionPercent: percent,
    minPayoutCents: Joi.number().integer().min(0).max(100000000),
  }).min(1),
  adminCouponsQuery: Joi.object({
    page,
    limit: Joi.number().integer().min(1).max(100).default(20),
    search: Joi.string().trim().max(50).allow(''),
    kind,
  }),
  adminCreateCoupon: Joi.object({
    code: newCode.required(),
    name: Joi.string().trim().min(1).max(100).required(),
    ownerAccount: ownerAccount.allow(null, '').default(null),
    kind: kind.default('influencer'),
    commissionPercent: percent.allow(null).default(null),
  }),
  adminUpdateCoupon: Joi.object({
    name: Joi.string().trim().min(1).max(100),
    ownerAccount: ownerAccount.allow(null, ''),
    kind,
    commissionPercent: percent.allow(null),
    active: Joi.boolean(),
  }).min(1),

  payoutsQuery: Joi.object({ page, limit: Joi.number().integer().min(1).max(50).default(10) }),
  createPayout: Joi.object({
    ownerAccount: ownerAccount.required(),
    amountCents: Joi.number().integer().min(1).max(2147483647).required(),
    month: month.required(),
    note: Joi.string().trim().max(200).allow('', null),
  }),
  adminCommissionsQuery: Joi.object({
    page,
    limit: Joi.number().integer().min(1).max(50).default(10),
    owner: ownerAccount.required(),
  }),
  commissionIdParam: Joi.object({ id: Joi.number().integer().min(1).required() }),
  cancelCommission: Joi.object({ reason: Joi.string().trim().min(3).max(200).required() }),
};
