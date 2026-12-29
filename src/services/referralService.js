const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const referralsRepository = require('../db/referralsRepository');

/** Regras do sistema de indicação — docs/SECTION_16_REFERRALS.md. */

const SETTINGS_TTL_MS = 30 * 1000;
const DISABLED = Object.freeze({
  enabled: false,
  signupBonusCredits: 0,
  purchaseBonusPercent: 0,
  defaultCommissionPercent: 0,
  minPayoutCents: 0,
});

let cached = null;

function clearSettingsCache() {
  cached = null;
}

/**
 * Configurações, com cache curto. Falha de banco (ex.: migration 0023 não
 * aplicada) vira "desligado": cadastro e loja seguem funcionando sem cupom.
 */
async function getSettings() {
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  try {
    const value = (await referralsRepository.getSettings()) || DISABLED;
    cached = { value, expiresAt: Date.now() + SETTINGS_TTL_MS };
    return value;
  } catch (err) {
    logger.error({ err }, 'Falha ao ler as configurações de indicação; cupons tratados como desligados');
    return DISABLED;
  }
}

function percentOf(amount, percent) {
  return Math.floor((amount * percent) / 100);
}

function sameAccount(a, b) {
  return Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
}

function isUsable(coupon) {
  return Boolean(coupon && coupon.active);
}

/** Cupom utilizável por `username`, ou lança COUPON_INVALID / COUPON_OWN. */
async function requireCoupon(code, username) {
  const settings = await getSettings();
  const coupon = settings.enabled ? await referralsRepository.findCoupon(code) : null;
  if (!isUsable(coupon)) {
    throw new AppError(400, 'COUPON_INVALID', 'Cupom inválido. Confira o código ou continue sem cupom.');
  }
  if (sameAccount(coupon.ownerAccount, username)) {
    throw new AppError(400, 'COUPON_OWN', 'Você não pode usar o seu próprio cupom.');
  }
  return { coupon, settings };
}

/**
 * Bônus e comissão de uma compra, congelados na cobrança: mudar o cupom ou
 * as configurações depois não altera um Pix já gerado. Tudo é calculado
 * sobre o pacote (sem somar o bônus) e arredondado para baixo.
 */
async function quotePurchase({ code, username, creditsAmount, amountCents }) {
  const { coupon, settings } = await requireCoupon(code, username);
  const quote = {
    couponCode: coupon.code,
    bonusCredits: percentOf(creditsAmount, settings.purchaseBonusPercent),
    commissionOwner: null,
    commissionKind: null,
    commissionAmount: null,
  };
  if (!coupon.ownerAccount) return quote; // campanha sem dono: só o bônus

  const percent = coupon.commissionPercent ?? settings.defaultCommissionPercent;
  const kind = coupon.kind === 'influencer' ? 'pix' : 'gold';
  const amount = percentOf(kind === 'pix' ? amountCents : creditsAmount, percent);
  if (amount <= 0) return quote;
  return { ...quote, commissionOwner: coupon.ownerAccount, commissionKind: kind, commissionAmount: amount };
}

// Nomes que fariam o cupom parecer da equipe. Comparados sem "_" e "-".
const RESERVED_PARTS = ['admin', 'mupro', 'suporte', 'support', 'oficial', 'official', 'moderador'];
const RESERVED_WORDS = new Set(['adm', 'gm', 'staff', 'equipe', 'mod', 'bonus', 'cupom', 'teste', 'null', 'undefined']);

const plainCode = (text) => text.toLowerCase().replace(/[_-]/g, '');

// O cupom é público: igual ao login, entregaria metade do acesso à conta.
function isOwnLogin(code, username) {
  return plainCode(code) === plainCode(username);
}

function isReservedCode(code) {
  const plain = plainCode(code);
  return RESERVED_WORDS.has(plain) || RESERVED_PARTS.some((part) => plain.includes(part));
}

module.exports = {
  getSettings,
  clearSettingsCache,
  requireCoupon,
  quotePurchase,
  isUsable,
  isReservedCode,
  isOwnLogin,
};
