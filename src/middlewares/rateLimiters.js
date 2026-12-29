const rateLimit = require('express-rate-limit');
const env = require('../config/env');

/**
 * Rate limit em memória — aceitável para instância única (decisão do
 * CLAUDE.md). Se confirmarmos múltiplas instâncias atrás de um load
 * balancer, precisamos migrar para um store compartilhado (ex: Redis)
 * antes disso virar um problema de bypass entre instâncias.
 */
function buildLimiter({ windowMinutes, max, keyGenerator, code, message, skipSuccessfulRequests = false, skipFailedRequests = false }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    skipSuccessfulRequests,
    skipFailedRequests,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    handler: (req, res) => {
      res.status(429).json({ error: { code, message } });
    },
  });
}

/**
 * Chave por e-mail equivalente ao que o banco considera igual (mail_addr
 * ignora maiúsculas e acentos) — senão "Joao@", "JOAO@" e "joão@" teriam
 * cada um o seu limite para a mesma conta.
 */
function emailKey(req) {
  const email = String(req.body?.email || 'unknown').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return `email:${email.trim().toLowerCase()}`;
}

// Só contas criadas contam: erro de digitação ou username em uso não gasta
// o limite de quem divide o IP (lan house, internet móvel).
const registerLimiter = buildLimiter({
  windowMinutes: env.rateLimit.registerWindowMinutes,
  max: env.rateLimit.registerMax,
  keyGenerator: (req) => req.ip,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitas contas criadas a partir desta conexão. Tente novamente mais tarde.',
  skipFailedRequests: true,
});

// Reenvio de confirmação + esqueci a senha, somados, por IP: impede disparar
// e-mails para muitos endereços diferentes.
const emailRequestIpLimiter = buildLimiter({
  windowMinutes: env.rateLimit.emailRequestIpWindowMinutes,
  max: env.rateLimit.emailRequestIpMax,
  keyGenerator: (req) => req.ip,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitos pedidos de e-mail. Tente novamente mais tarde.',
});

const loginIpLimiter = buildLimiter({
  windowMinutes: env.rateLimit.loginWindowMinutes,
  max: env.rateLimit.loginMax,
  keyGenerator: (req) => req.ip,
  code: 'TOO_MANY_LOGIN_ATTEMPTS',
  message: 'Muitas tentativas de login. Tente novamente mais tarde.',
});

const loginUsernameLimiter = buildLimiter({
  windowMinutes: env.rateLimit.loginWindowMinutes,
  max: env.rateLimit.loginMax,
  keyGenerator: (req) => `username:${req.body?.username || 'unknown'}`,
  code: 'TOO_MANY_LOGIN_ATTEMPTS',
  message: 'Muitas tentativas de login para este usuário. Tente novamente mais tarde.',
});

const resendConfirmationLimiter = buildLimiter({
  windowMinutes: env.rateLimit.resendConfirmationWindowMinutes,
  max: env.rateLimit.resendConfirmationMax,
  keyGenerator: emailKey,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitos pedidos de reenvio de confirmação. Tente novamente mais tarde.',
});

const forgotPasswordLimiter = buildLimiter({
  windowMinutes: env.rateLimit.forgotPasswordWindowMinutes,
  max: env.rateLimit.forgotPasswordMax,
  keyGenerator: emailKey,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitos pedidos de redefinição de senha. Tente novamente mais tarde.',
});

// Evita clique duplicado na compra/resgate.
const purchaseLimiter = buildLimiter({
  windowMinutes: env.rateLimit.purchaseWindowSeconds / 60,
  max: env.rateLimit.purchaseMax,
  keyGenerator: (req) => `purchase:${req.user?.username || req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Aguarde alguns segundos antes de tentar novamente.',
});

// Mercado: anunciar, comprar, retirar e renovar (mexem em baú/gold).
const marketWriteLimiter = buildLimiter({
  windowMinutes: env.rateLimit.marketWriteWindowSeconds / 60,
  max: env.rateLimit.marketWriteMax,
  keyGenerator: (req) => `market:${req.user?.username || req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Aguarde alguns segundos antes de tentar novamente.',
});

// Código de vínculo do Instagram (campanha de story), por conta.
const instagramLinkCodeLimiter = buildLimiter({
  windowMinutes: 10,
  max: 5,
  keyGenerator: (req) => `instagram-code:${req.user?.username || req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitos códigos gerados. Aguarde alguns minutos.',
});

const ticketCreateLimiter = buildLimiter({
  windowMinutes: env.rateLimit.ticketCreateWindowMinutes,
  max: env.rateLimit.ticketCreateMax,
  keyGenerator: (req) => `ticket:${req.user?.username || req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitos tickets criados. Tente novamente mais tarde.',
});

// Força bruta de chave de presente: limita por conta E por IP (várias contas
// do mesmo IP não somam tentativas extras). Resgates bem-sucedidos não contam.
const giftRedeemAccountLimiter = buildLimiter({
  windowMinutes: env.rateLimit.giftRedeemWindowMinutes,
  max: env.rateLimit.giftRedeemMax,
  keyGenerator: (req) => `gift-redeem:${req.user?.username || req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitas tentativas de resgate. Tente novamente mais tarde.',
  skipSuccessfulRequests: true,
});

const giftRedeemIpLimiter = buildLimiter({
  windowMinutes: env.rateLimit.giftRedeemWindowMinutes,
  max: env.rateLimit.giftRedeemMax,
  keyGenerator: (req) => `gift-redeem-ip:${req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitas tentativas de resgate. Tente novamente mais tarde.',
  skipSuccessfulRequests: true,
});

// Visitas de link de campanha: impede que um IP encha WebCampaignVisits
// gerando VisitorIds novos.
const campaignVisitLimiter = buildLimiter({
  windowMinutes: env.rateLimit.campaignVisitWindowMinutes,
  max: env.rateLimit.campaignVisitMax,
  keyGenerator: (req) => `campaign-visit:${req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitas requisições. Tente novamente mais tarde.',
});

// Conferir e criar cupom: impede varrer códigos por tentativa.
const couponCheckLimiter = buildLimiter({
  windowMinutes: env.rateLimit.couponCheckWindowMinutes,
  max: env.rateLimit.couponCheckMax,
  keyGenerator: (req) => `coupon-check:${req.user?.username || req.ip}`,
  code: 'TOO_MANY_REQUESTS',
  message: 'Muitas tentativas de cupom. Tente novamente em alguns minutos.',
});

module.exports = {
  registerLimiter,
  emailRequestIpLimiter,
  loginIpLimiter,
  loginUsernameLimiter,
  resendConfirmationLimiter,
  forgotPasswordLimiter,
  purchaseLimiter,
  marketWriteLimiter,
  ticketCreateLimiter,
  instagramLinkCodeLimiter,
  giftRedeemAccountLimiter,
  giftRedeemIpLimiter,
  campaignVisitLimiter,
  couponCheckLimiter,
};
