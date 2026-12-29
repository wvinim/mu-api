const bcrypt = require('bcrypt');

const env = require('../config/env');
const AppError = require('../utils/AppError');
const accountsRepository = require('../db/accountsRepository');
const campaignsRepository = require('../db/campaignsRepository');
const { CAMPAIGN_CODE_PATTERN } = require('../validators/campaignValidators');
const auditLog = require('../db/auditLogRepository');
const tokenService = require('../services/tokenService');
const emailService = require('../services/emailService');
const { WELCOME_BONUS } = require('../services/welcomeBonus');
const referralService = require('../services/referralService');
const logger = require('../utils/logger');
const { getEmailDomain, isAllowedEmailDomain, hasPlusAlias } = require('../utils/emailProviders');

const BCRYPT_ROUNDS = 12;

function requestMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Código de campanha normalizado, ou null se ausente/fora do padrão. */
function normalizeRef(ref) {
  if (typeof ref !== 'string') return null;
  const code = ref.trim().toLowerCase();
  return CAMPAIGN_CODE_PATTERN.test(code) ? code : null;
}

function normalizeVisitorId(visitorId) {
  if (typeof visitorId !== 'string') return null;
  const id = visitorId.trim().toLowerCase();
  return UUID_PATTERN.test(id) ? id : null;
}

/**
 * Atribui a conta recém-criada à campanha do link /bonus/. Roda depois do
 * commit da conta e nunca derruba o registro: se falhar, só loga (a conta
 * já existe, perde-se apenas a atribuição).
 */
async function recordReferral({ username, ref, visitorId, ip }) {
  const code = normalizeRef(ref);
  if (!code) return null;
  try {
    const settings = await referralService.getSettings();
    const recorded = await campaignsRepository.recordReferral({
      username,
      code,
      visitorId: normalizeVisitorId(visitorId),
      ip,
      bonusCredits: settings.enabled ? settings.signupBonusCredits : 0,
    });
    return recorded ? code : null;
  } catch (err) {
    logger.error({ err, username, ref: code }, 'Falha ao gravar a campanha de origem da conta');
    return null;
  }
}

/**
 * Gold do link/cupom usado no cadastro. Falha aqui não impede a confirmação
 * do e-mail (o token já foi consumido): só loga, para o suporte creditar.
 */
async function findSignupBonus(accountId) {
  try {
    return (await campaignsRepository.findSignupBonus(accountId)) || 0;
  } catch (err) {
    logger.error({ err, accountId }, 'Falha ao ler o bônus de indicação; conta confirmada sem o gold');
    return 0;
  }
}

async function register(req, res, next) {
  try {
    const { username, password, email, ref, visitorId } = req.body;
    const meta = requestMeta(req);

    if (!isAllowedEmailDomain(email)) {
      await auditLog.record({
        username,
        eventType: 'auth.register',
        success: false,
        ...meta,
        details: { reason: 'email_domain_not_allowed', domain: getEmailDomain(email) },
      });
      throw new AppError(
        400,
        'EMAIL_DOMAIN_NOT_ALLOWED',
        'Use um e-mail de um provedor conhecido, como Gmail, Outlook, Hotmail, Yahoo ou iCloud.',
      );
    }

    if (hasPlusAlias(email)) {
      await auditLog.record({ username, eventType: 'auth.register', success: false, ...meta, details: { reason: 'email_alias_not_allowed' } });
      throw new AppError(400, 'EMAIL_ALIAS_NOT_ALLOWED', 'Use seu e-mail principal, sem o sinal "+".');
    }

    const existing = await accountsRepository.findByUsername(username);
    if (existing) {
      await auditLog.record({ username, eventType: 'auth.register', success: false, ...meta, details: { reason: 'username_taken' } });
      throw new AppError(409, 'USERNAME_TAKEN', 'Este username já está em uso.');
    }

    // Checagem antecipada (evita o bcrypt à toa). A garantia de verdade,
    // inclusive contra registros simultâneos, está no createAccount.
    if (await accountsRepository.isMailboxTaken(email)) {
      await auditLog.record({ username, eventType: 'auth.register', success: false, ...meta, details: { reason: 'email_taken' } });
      throw new AppError(409, 'EMAIL_TAKEN', 'Este e-mail já está vinculado a outra conta.');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    try {
      const { created } = await accountsRepository.createAccount({ username, plainPassword: password, email, passwordHash });
      if (!created) {
        await auditLog.record({ username, eventType: 'auth.register', success: false, ...meta, details: { reason: 'email_taken' } });
        throw new AppError(409, 'EMAIL_TAKEN', 'Este e-mail já está vinculado a outra conta.');
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      // Corrida entre o SELECT acima e o INSERT: PK (memb___id) já existe.
      if (err.number === 2627 || err.number === 2601) {
        throw new AppError(409, 'USERNAME_TAKEN', 'Este username já está em uso.');
      }
      throw err;
    }

    const confirmToken = await tokenService.createAccountToken(username, 'email_confirm', env.emailTokenTtlHours);
    try {
      await emailService.sendConfirmationEmail(email, confirmToken);
    } catch (err) {
      logger.error({ err, username }, 'Falha ao enviar e-mail de confirmação no registro');
    }

    const campaign = await recordReferral({ username, ref, visitorId, ip: req.ip });

    await auditLog.record({
      accountId: username,
      username,
      eventType: 'auth.register',
      success: true,
      ...meta,
      ...(campaign ? { details: { campaign } } : {}),
    });

    res.status(201).json({
      message: 'Conta criada. Verifique seu e-mail para confirmar o cadastro antes de fazer login.',
    });
  } catch (err) {
    next(err);
  }
}

/** Só para o funil do admin: nunca derruba a confirmação. */
async function markReferralConfirmed(accountId) {
  try {
    await campaignsRepository.markReferralConfirmed(accountId);
  } catch (err) {
    logger.error({ err, accountId }, 'Falha ao marcar a indicação como confirmada');
  }
}

async function confirmEmail(req, res, next) {
  try {
    const { token } = req.body;
    const meta = requestMeta(req);
    const accountId = await tokenService.consumeAccountToken(token, 'email_confirm');
    const bonus = { ...WELCOME_BONUS, cash: WELCOME_BONUS.cash + (await findSignupBonus(accountId)) };
    const result = await accountsRepository.setEmailConfirmed(accountId, bonus);
    await auditLog.record({ accountId, username: accountId, eventType: 'auth.email_confirmed', success: true, ...meta });

    // O campo da resposta continua `betaBonus` para não quebrar o frontend.
    let grantedBonus = null;
    if (result.confirmed) {
      await markReferralConfirmed(accountId);
      grantedBonus = { cash: bonus.cash, vipTier: bonus.vipTier, vipEndDate: result.vipEndDate };
      await auditLog.record({
        accountId,
        username: accountId,
        eventType: 'account.welcome_bonus',
        success: true,
        ...meta,
        details: { cash: bonus.cash, vipTier: bonus.vipTier, vipDays: bonus.vipDays },
      });
    }

    res.json({ message: 'E-mail confirmado com sucesso.', betaBonus: grantedBonus });
  } catch (err) {
    next(err);
  }
}

async function resendConfirmation(req, res, next) {
  try {
    const { email } = req.body;
    const accounts = await accountsRepository.findAllByEmail(email);

    // Nunca revela se o e-mail existe/quantas contas usam o mesmo e-mail.
    if (accounts.length === 1 && !accounts[0].emailConfirmed) {
      const token = await tokenService.createAccountToken(accounts[0].username, 'email_confirm', env.emailTokenTtlHours);
      try {
        // Sempre para o endereço salvo — ver forgotPassword.
        await emailService.sendConfirmationEmail(accounts[0].email, token);
      } catch (err) {
        logger.error({ err, email }, 'Falha ao reenviar e-mail de confirmação');
      }
    }

    res.json({ message: 'Se o e-mail existir e ainda não tiver sido confirmado, enviamos um novo link.' });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { username, password } = req.body;
    const meta = requestMeta(req);

    const account = await accountsRepository.findByUsername(username);
    if (!account || !account.webPasswordHash) {
      await auditLog.record({ username, eventType: 'auth.login', success: false, ...meta, details: { reason: 'not_found' } });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Usuário ou senha inválidos.');
    }

    if (account.banned) {
      await auditLog.record({ accountId: username, username, eventType: 'auth.login', success: false, ...meta, details: { reason: 'banned' } });
      throw new AppError(403, 'ACCOUNT_BANNED', 'Esta conta está banida.');
    }

    const passwordMatches = await bcrypt.compare(password, account.webPasswordHash);
    if (!passwordMatches) {
      await auditLog.record({ accountId: username, username, eventType: 'auth.login', success: false, ...meta, details: { reason: 'wrong_password' } });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Usuário ou senha inválidos.');
    }

    if (!account.emailConfirmed) {
      await auditLog.record({ accountId: username, username, eventType: 'auth.login', success: false, ...meta, details: { reason: 'email_not_confirmed' } });
      throw new AppError(403, 'EMAIL_NOT_CONFIRMED', 'Confirme seu e-mail antes de fazer login.');
    }

    const accessToken = tokenService.issueAccessToken(account);
    const refreshToken = await tokenService.issueRefreshToken(account, meta.ipAddress ? { ip: meta.ipAddress, userAgent: meta.userAgent } : {});

    await auditLog.record({ accountId: username, username, eventType: 'auth.login', success: true, ...meta });

    res.json({ accessToken, refreshToken, expiresIn: env.jwt.accessExpiresIn });
  } catch (err) {
    next(err);
  }
}

async function refreshTokenHandler(req, res, next) {
  try {
    const { refreshToken } = req.body;
    const meta = requestMeta(req);
    const result = await tokenService.rotateRefreshToken(refreshToken, { ip: meta.ipAddress, userAgent: meta.userAgent });
    res.json({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: env.jwt.accessExpiresIn,
    });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    const { refreshToken } = req.body;
    await tokenService.revokeRefreshToken(refreshToken);
    res.json({ message: 'Sessão encerrada.' });
  } catch (err) {
    next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    const accounts = await accountsRepository.findAllByEmail(email);

    if (accounts.length === 1) {
      const token = await tokenService.createAccountToken(accounts[0].username, 'password_reset', env.passwordResetTokenTtlHours);
      try {
        // Sempre para o endereço SALVO, nunca para o digitado: a collation de
        // mail_addr ignora acentos, então "x@gmáil.com" encontra a conta de
        // "x@gmail.com" — e o token iria para um domínio de terceiros.
        await emailService.sendPasswordResetEmail(accounts[0].email, token);
      } catch (err) {
        logger.error({ err, email }, 'Falha ao enviar e-mail de redefinição de senha');
      }
    } else if (accounts.length > 1) {
      // Mais de uma conta com o mesmo e-mail: não há como saber qual o
      // usuário quer redefinir com segurança — não envia, só audita.
      await auditLog.record({ username: null, eventType: 'auth.forgot_password', success: false, ...requestMeta(req), details: { reason: 'ambiguous_email', email } });
    }

    // Nunca revela se o e-mail existe na resposta (mesmo texto sempre).
    res.json({ message: 'Se o e-mail existir, enviaremos instruções para redefinir a senha.' });
  } catch (err) {
    next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const { token, password } = req.body;
    const accountId = await tokenService.consumeAccountToken(token, 'password_reset');
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await accountsRepository.updatePasswordBoth(accountId, { plainPassword: password, passwordHash });
    await tokenService.revokeAllRefreshTokensForAccount(accountId);
    await auditLog.record({ accountId, username: accountId, eventType: 'auth.reset_password', success: true, ...requestMeta(req) });
    res.json({ message: 'Senha redefinida com sucesso.' });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const { username } = req.user;
    const meta = requestMeta(req);

    const account = await accountsRepository.findByUsername(username);
    const passwordMatches = account?.webPasswordHash && (await bcrypt.compare(currentPassword, account.webPasswordHash));
    if (!passwordMatches) {
      await auditLog.record({ accountId: username, username, eventType: 'auth.change_password', success: false, ...meta });
      throw new AppError(401, 'INVALID_CURRENT_PASSWORD', 'Senha atual incorreta.');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await accountsRepository.updatePasswordBoth(username, { plainPassword: newPassword, passwordHash });
    await tokenService.revokeAllRefreshTokensForAccount(username);
    await auditLog.record({ accountId: username, username, eventType: 'auth.change_password', success: true, ...meta });

    res.json({ message: 'Senha alterada com sucesso. Faça login novamente.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  confirmEmail,
  resendConfirmation,
  login,
  refreshTokenHandler,
  logout,
  forgotPassword,
  resetPassword,
  changePassword,
};
