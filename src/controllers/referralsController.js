const AppError = require('../utils/AppError');
const auditLog = require('../db/auditLogRepository');
const accountsRepository = require('../db/accountsRepository');
const referralsRepository = require('../db/referralsRepository');
const payoutsRepository = require('../db/commissionPayoutsRepository');
const requestsRepository = require('../db/influencerRequestsRepository');
const referralService = require('../services/referralService');

/** Sistema de indicação — docs/SECTION_16_REFERRALS.md. */

function audit(req, eventType, details) {
  return auditLog.record({
    accountId: req.user.username,
    username: req.user.username,
    eventType,
    success: true,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
    details,
  });
}

function assertCreated(outcome) {
  if (outcome === 'taken') throw new AppError(409, 'COUPON_TAKEN', 'Este código já está em uso. Escolha outro.');
  if (outcome === 'owner_has_coupon') {
    throw new AppError(409, 'COUPON_ALREADY_CREATED', 'Esta conta já tem um cupom.');
  }
}

// ---- Público -------------------------------------------------------------

/** Valores para os textos do site. */
async function getConfig(req, res, next) {
  try {
    const { enabled, signupBonusCredits, purchaseBonusPercent, defaultCommissionPercent, minPayoutCents } =
      await referralService.getSettings();
    res.json({
      enabled,
      signupBonusCredits,
      purchaseBonusPercent,
      commissionPercent: defaultCommissionPercent,
      minPayoutCents,
    });
  } catch (err) {
    next(err);
  }
}

/** Conferência do cupom no cadastro. Nunca diz quem é o dono. */
async function checkCoupon(req, res, next) {
  try {
    const { enabled } = await referralService.getSettings();
    const coupon = enabled ? await referralsRepository.findCoupon(req.params.code) : null;
    res.json({ code: req.params.code, valid: referralService.isUsable(coupon) });
  } catch (err) {
    next(err);
  }
}

// ---- Loja ----------------------------------------------------------------

async function checkShopCoupon(req, res, next) {
  try {
    const { coupon, settings } = await referralService.requireCoupon(req.params.code, req.user.username);
    res.json({ code: coupon.code, bonusPercent: settings.purchaseBonusPercent });
  } catch (err) {
    next(err);
  }
}

// ---- Dono do cupom -------------------------------------------------------

// Depois de uma recusa, dá para pedir de novo passados estes dias.
const REQUEST_RETRY_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Situação do pedido no painel. `retryAt` só vem quando a recusa ainda está no prazo. */
function influencerRequestView(request, now = Date.now()) {
  if (!request) return null;
  const { status, reason, createdAt } = request;
  const retryAt = status === 'rejected' ? new Date(request.reviewedAt.getTime() + REQUEST_RETRY_DAYS * DAY_MS) : null;
  return { status, reason, createdAt, retryAt: retryAt && retryAt.getTime() > now ? retryAt : null };
}

async function requestInfluencer(req, res, next) {
  try {
    const { channelName, channelUrl, message } = req.body;
    const { username } = req.user;
    const [{ enabled }, coupon] = await Promise.all([
      referralService.getSettings(),
      referralsRepository.findCouponByOwner(username),
    ]);
    if (!enabled) throw new AppError(403, 'REFERRALS_DISABLED', 'O sistema de indicação ainda não está disponível.');
    if (!coupon) throw new AppError(400, 'COUPON_REQUIRED', 'Crie o seu cupom antes de pedir para ser influenciador.');
    if (!coupon.active) throw new AppError(403, 'COUPON_INACTIVE', 'Seu cupom está desativado. Fale com o suporte.');
    if (coupon.kind === 'influencer') throw new AppError(409, 'ALREADY_INFLUENCER', 'Você já é influenciador.');
    const created = await requestsRepository.create({
      accountId: username,
      channelName,
      channelUrl,
      message: message || null,
      retryAfter: new Date(Date.now() - REQUEST_RETRY_DAYS * DAY_MS),
    });
    if (!created) throw new AppError(409, 'REQUEST_EXISTS', 'Você já fez um pedido. Aguarde a resposta ou o prazo para pedir de novo.');
    await audit(req, 'referral.influencer_requested', { channelUrl });
    res.status(201).json({ status: 'pending' });
  } catch (err) {
    next(err);
  }
}

async function getMine(req, res, next) {
  try {
    const { username } = req.user;
    const [settings, coupon] = await Promise.all([
      referralService.getSettings(),
      referralsRepository.findCouponByOwner(username),
    ]);
    if (!coupon) return res.json({ enabled: settings.enabled, coupon: null, stats: null });
    const [stats, request] = await Promise.all([
      referralsRepository.findOwnerStats(username, coupon.code),
      coupon.kind === 'player' ? requestsRepository.findLatest(username) : null,
    ]);
    return res.json({
      enabled: settings.enabled,
      coupon: {
        code: coupon.code,
        kind: coupon.kind,
        commissionPercent: coupon.commissionPercent ?? settings.defaultCommissionPercent,
        active: coupon.active,
        createdAt: coupon.createdAt,
      },
      stats,
      influencerRequest: influencerRequestView(request),
    });
  } catch (err) {
    return next(err);
  }
}

async function createMine(req, res, next) {
  try {
    const { code } = req.body;
    const { username } = req.user;
    const { enabled } = await referralService.getSettings();
    if (!enabled) throw new AppError(403, 'REFERRALS_DISABLED', 'O sistema de indicação ainda não está disponível.');
    if (referralService.isReservedCode(code)) {
      throw new AppError(400, 'COUPON_RESERVED', 'Este código não pode ser usado. Escolha outro.');
    }
    if (referralService.isOwnLogin(code, username)) {
      throw new AppError(400, 'COUPON_IS_LOGIN', 'Não use o seu login como cupom: todos veriam. Escolha outro código.');
    }
    assertCreated(await referralsRepository.createCoupon({ code, name: username, ownerAccount: username, kind: 'player' }));
    await audit(req, 'referral.coupon_created', { code });
    res.status(201).json({ code });
  } catch (err) {
    next(err);
  }
}

/** "2026-12" -> início e fim do mês no horário de Brasília (UTC-3, sem horário de verão). */
function monthRange(month) {
  const [year, number] = month.split('-').map(Number);
  return { from: new Date(Date.UTC(year, number - 1, 1, 3)), to: new Date(Date.UTC(year, number, 1, 3)) };
}

async function getMyCommissions(req, res, next) {
  try {
    const { page, limit, month } = req.query;
    const { items, total, totals } = await referralsRepository.findOwnerCommissions(req.user.username, {
      page,
      limit,
      ...(month && monthRange(month)),
    });
    res.json({ page, limit, total, totals, items });
  } catch (err) {
    next(err);
  }
}

// ---- Admin ---------------------------------------------------------------

async function adminGetSettings(req, res, next) {
  try {
    res.json(await requireSettings());
  } catch (err) {
    next(err);
  }
}

async function adminUpdateSettings(req, res, next) {
  try {
    await referralsRepository.updateSettings(req.body);
    referralService.clearSettingsCache();
    await audit(req, 'admin.referral_settings_updated', req.body);
    res.json(await referralsRepository.getSettings());
  } catch (err) {
    next(err);
  }
}

async function adminListCoupons(req, res, next) {
  try {
    const { page, limit, search, kind } = req.query;
    const { items, total } = await referralsRepository.findCouponsAdmin({ page, limit, search, kind });
    res.json({ page, limit, total, items });
  } catch (err) {
    next(err);
  }
}

/** Login como está gravado em MEMB_INFO; vazio vira null (sem dono). */
async function resolveOwner(ownerAccount) {
  if (!ownerAccount) return null;
  const account = await accountsRepository.findByUsername(ownerAccount);
  if (!account) throw new AppError(404, 'OWNER_NOT_FOUND', 'Conta do dono não encontrada.');
  return account.username;
}

async function adminCreateCoupon(req, res, next) {
  try {
    const coupon = { ...req.body, ownerAccount: await resolveOwner(req.body.ownerAccount) };
    assertCreated(await referralsRepository.createCoupon(coupon));
    await audit(req, 'admin.referral_coupon_created', coupon);
    res.status(201).json({ code: coupon.code });
  } catch (err) {
    next(err);
  }
}

async function adminUpdateCoupon(req, res, next) {
  try {
    const { code } = req.params;
    const changes = { ...req.body };
    if ('ownerAccount' in changes) changes.ownerAccount = await resolveOwner(changes.ownerAccount);
    const outcome = await referralsRepository.updateCoupon(code, changes);
    if (outcome === 'not_found') throw new AppError(404, 'NOT_FOUND', 'Cupom não encontrado.');
    assertCreated(outcome);
    await audit(req, 'admin.referral_coupon_updated', { code, ...changes });
    res.json({ message: 'Cupom atualizado.' });
  } catch (err) {
    next(err);
  }
}

async function adminGetAlerts(req, res, next) {
  try {
    res.json(await referralsRepository.findAlerts());
  } catch (err) {
    next(err);
  }
}

// ---- Admin: pagamento das comissões em reais ------------------------------

/** Último mês já encerrado no horário de Brasília: "2026-12" durante todo janeiro. */
function lastClosedMonth(now = new Date()) {
  const brasilia = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

async function requireSettings() {
  const settings = await referralsRepository.getSettings();
  if (!settings) throw new AppError(500, 'REFERRAL_SETTINGS_MISSING', 'Configuração não encontrada. Aplique a migration 0023.');
  return settings;
}

async function adminGetPending(req, res, next) {
  try {
    const month = lastClosedMonth();
    const [{ minPayoutCents }, owners] = await Promise.all([
      requireSettings(),
      payoutsRepository.findPending(monthRange(month).to),
    ]);
    res.json({ month, minPayoutCents, owners });
  } catch (err) {
    next(err);
  }
}

async function adminListPayouts(req, res, next) {
  try {
    const { page, limit } = req.query;
    res.json({ page, limit, ...(await payoutsRepository.findPayouts({ page, limit })) });
  } catch (err) {
    next(err);
  }
}

async function adminCreatePayout(req, res, next) {
  try {
    const { ownerAccount, amountCents, month, note } = req.body;
    if (month > lastClosedMonth()) throw new AppError(400, 'MONTH_NOT_CLOSED', 'Este mês ainda não fechou.');
    const { minPayoutCents } = await requireSettings();
    if (amountCents < minPayoutCents) {
      throw new AppError(400, 'PAYOUT_BELOW_MIN', 'Valor abaixo do mínimo para pagamento. Ele acumula para o próximo mês.');
    }
    const payout = await payoutsRepository.pay({
      ownerAccount,
      amountCents,
      month,
      closedBefore: monthRange(month).to,
      note: note || null,
      paidBy: req.user.username,
    });
    if (!payout) {
      throw new AppError(409, 'PAYOUT_CHANGED', 'O valor a pagar mudou ou já foi marcado como pago. Atualize a página e confira.');
    }
    await audit(req, 'admin.referral_payout_created', { payoutId: payout.id, ownerAccount, amountCents, month });
    res.status(201).json(payout);
  } catch (err) {
    next(err);
  }
}

async function adminListCommissions(req, res, next) {
  try {
    const { page, limit, owner } = req.query;
    res.json({ page, limit, ...(await payoutsRepository.findCommissions(owner, { page, limit })) });
  } catch (err) {
    next(err);
  }
}

async function adminCancelCommission(req, res, next) {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    if (!(await payoutsRepository.cancelCommission(id, reason))) {
      throw new AppError(409, 'COMMISSION_NOT_PENDING', 'Só dá para cancelar uma comissão que ainda não foi paga nem cancelada.');
    }
    await audit(req, 'admin.referral_commission_cancelled', { commissionId: id, reason });
    res.json({ message: 'Comissão cancelada.' });
  } catch (err) {
    next(err);
  }
}

// ---- Admin: pedidos para ser influenciador --------------------------------

function assertPending(ok) {
  if (!ok) throw new AppError(409, 'REQUEST_NOT_PENDING', 'Este pedido já foi respondido. Atualize a página.');
}

async function adminListRequests(req, res, next) {
  try {
    const { page, limit, status } = req.query;
    res.json({ page, limit, ...(await requestsRepository.findAll({ status, page, limit })) });
  } catch (err) {
    next(err);
  }
}

async function adminApproveRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { commissionPercent } = req.body;
    const outcome = await requestsRepository.approve(id, { commissionPercent, reviewedBy: req.user.username });
    if (outcome === 'no_coupon') throw new AppError(409, 'COUPON_REQUIRED', 'Esta conta não tem mais um cupom. Crie um na aba Cupons.');
    assertPending(outcome === 'approved');
    await audit(req, 'admin.influencer_approved', { requestId: id, commissionPercent });
    res.json({ message: 'Influenciador aprovado.' });
  } catch (err) {
    next(err);
  }
}

async function adminRejectRequest(req, res, next) {
  try {
    const { id } = req.params;
    const reason = req.body.reason || null;
    assertPending(await requestsRepository.reject(id, { reason, reviewedBy: req.user.username }));
    await audit(req, 'admin.influencer_rejected', { requestId: id, reason });
    res.json({ message: 'Pedido recusado.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getConfig,
  checkCoupon,
  checkShopCoupon,
  getMine,
  createMine,
  requestInfluencer,
  getMyCommissions,
  adminGetSettings,
  adminUpdateSettings,
  adminListCoupons,
  adminCreateCoupon,
  adminUpdateCoupon,
  adminGetAlerts,
  lastClosedMonth,
  adminGetPending,
  adminListPayouts,
  adminCreatePayout,
  adminListCommissions,
  adminCancelCommission,
  adminListRequests,
  adminApproveRequest,
  adminRejectRequest,
};
