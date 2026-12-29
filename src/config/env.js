const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function required(name) {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return value;
}

function optional(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

function bool(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() === 'true';
}

function int(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`Variável de ambiente ${name} precisa ser um inteiro válido`);
  }
  return parsed;
}

const nodeEnv = optional('NODE_ENV', 'development');
const isProduction = nodeEnv === 'production';

const env = {
  nodeEnv,
  isProduction,
  port: int('PORT', 3000),
  // Interface de escuta. Produção atrás do nginx: 127.0.0.1 (a porta do
  // Node não fica acessível de fora, nem se o firewall falhar).
  host: optional('HOST', '0.0.0.0'),
  // Nº de proxies reversos confiáveis na frente da API (nginx = 1). Sem isso,
  // atrás do nginx req.ip é sempre 127.0.0.1: rate limits por IP viram
  // globais e a auditoria perde o IP real. Deixe 0 se a API for acessada
  // direto — confiar em X-Forwarded-For sem proxy permite forjar o IP.
  trustProxy: int('TRUST_PROXY', 0),

  db: {
    host: isProduction ? required('DB_HOST') : optional('DB_HOST', 'localhost'),
    port: int('DB_PORT', 1433),
    database: isProduction ? required('DB_NAME') : optional('DB_NAME', 'MuOnline'),
    user: isProduction ? required('DB_USER') : optional('DB_USER', ''),
    password: isProduction ? required('DB_PASSWORD') : optional('DB_PASSWORD', ''),
    encrypt: bool('DB_ENCRYPT', true),
    trustServerCertificate: bool('DB_TRUST_SERVER_CERTIFICATE', true),
  },

  jwt: {
    accessSecret: isProduction ? required('JWT_ACCESS_SECRET') : optional('JWT_ACCESS_SECRET', 'dev-access-secret'),
    accessExpiresIn: optional('JWT_ACCESS_EXPIRES_IN', '15m'),
    refreshSecret: isProduction ? required('JWT_REFRESH_SECRET') : optional('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
    refreshExpiresIn: optional('JWT_REFRESH_EXPIRES_IN', '7d'),
  },

  smtp: {
    host: optional('SMTP_HOST', ''),
    port: int('SMTP_PORT', 587),
    secure: bool('SMTP_SECURE', false),
    user: optional('SMTP_USER', ''),
    password: optional('SMTP_PASSWORD', ''),
    from: optional('SMTP_FROM', ''),
    // Assinatura DKIM feita pela própria API (o SMTP da Umbler não assina).
    // Só é aplicada com as três variáveis preenchidas — ver docs/EMAIL_DKIM.md.
    dkim: {
      domainName: optional('DKIM_DOMAIN', ''),
      keySelector: optional('DKIM_SELECTOR', ''),
      privateKeyPath: optional('DKIM_PRIVATE_KEY_PATH', ''),
    },
  },

  efi: {
    clientId: optional('EFI_CLIENT_ID', ''),
    clientSecret: optional('EFI_CLIENT_SECRET', ''),
    sandbox: bool('EFI_SANDBOX', true),
    certificatePath: optional('EFI_CERTIFICATE_PATH', ''),
    webhookSecret: optional('EFI_WEBHOOK_SECRET', ''),
    // Chave Pix cadastrada na conta Efí que vai receber os pagamentos.
    pixKey: optional('EFI_PIX_KEY', ''),
    chargeExpirationSeconds: int('EFI_CHARGE_EXPIRATION_SECONDS', 3600),
  },

  cors: {
    // TODO: perguntar ao usuário o domínio de produção antes de travar o CORS final.
    // Em dev, liberamos localhost livremente (ver src/app.js).
    allowedOrigins: optional('CORS_ALLOWED_ORIGINS', 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },

  rateLimit: {
    loginMax: int('RATE_LIMIT_LOGIN_MAX', 5),
    loginWindowMinutes: int('RATE_LIMIT_LOGIN_WINDOW_MINUTES', 15),
    registerMax: int('RATE_LIMIT_REGISTER_MAX', 10),
    registerWindowMinutes: int('RATE_LIMIT_REGISTER_WINDOW_MINUTES', 60),
    emailRequestIpMax: int('RATE_LIMIT_EMAIL_REQUEST_IP_MAX', 20),
    emailRequestIpWindowMinutes: int('RATE_LIMIT_EMAIL_REQUEST_IP_WINDOW_MINUTES', 60),
    forgotPasswordMax: int('RATE_LIMIT_FORGOT_PASSWORD_MAX', 3),
    forgotPasswordWindowMinutes: int('RATE_LIMIT_FORGOT_PASSWORD_WINDOW_MINUTES', 60),
    resendConfirmationMax: int('RATE_LIMIT_RESEND_CONFIRMATION_MAX', 3),
    resendConfirmationWindowMinutes: int('RATE_LIMIT_RESEND_CONFIRMATION_WINDOW_MINUTES', 60),
    purchaseMax: int('RATE_LIMIT_PURCHASE_MAX', 1),
    purchaseWindowSeconds: int('RATE_LIMIT_PURCHASE_WINDOW_SECONDS', 3),
    ticketCreateMax: int('RATE_LIMIT_TICKET_CREATE_MAX', 5),
    ticketCreateWindowMinutes: int('RATE_LIMIT_TICKET_CREATE_WINDOW_MINUTES', 60),
    // Só tentativas que FALHAM contam (chave inválida/já usada) — trava
    // força bruta de chaves de presente sem atrapalhar quem resgata várias.
    giftRedeemMax: int('RATE_LIMIT_GIFT_REDEEM_MAX', 10),
    giftRedeemWindowMinutes: int('RATE_LIMIT_GIFT_REDEEM_WINDOW_MINUTES', 60),
    // POST /campaigns/visit (links mupro.vip/bonus/<codigo>), por IP.
    campaignVisitMax: int('RATE_LIMIT_CAMPAIGN_VISIT_MAX', 10),
    couponCheckMax: int('RATE_LIMIT_COUPON_CHECK_MAX', 30),
    couponCheckWindowMinutes: int('RATE_LIMIT_COUPON_CHECK_WINDOW_MINUTES', 5),
    campaignVisitWindowMinutes: int('RATE_LIMIT_CAMPAIGN_VISIT_WINDOW_MINUTES', 1),
    // Ações do mercado que mexem em baú/gold (anunciar, comprar, retirar,
    // renovar), por conta: um clique duplicado não vira duas chamadas.
    marketWriteMax: int('RATE_LIMIT_MARKET_WRITE_MAX', 1),
    marketWriteWindowSeconds: int('RATE_LIMIT_MARKET_WRITE_WINDOW_SECONDS', 3),
  },

  // Mercado entre jogadores (docs/SECTION_14_MARKET.md). Desligado por
  // padrão: com MARKET_ENABLED=false, só as contas de MARKET_TESTERS usam
  // as rotas (teste em produção com contas de teste — não há staging).
  market: {
    enabled: bool('MARKET_ENABLED', false),
    testers: optional('MARKET_TESTERS', '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    // Resets (total histórico) que um personagem da conta precisa ter para
    // anunciar, renovar e comprar. 0 = sem trava. docs/SECTION_16_REFERRALS.md.
    minResets: int('MARKET_MIN_RESETS', 0),
  },

  // Campanha de story no Instagram (docs/SECTION_15_INSTAGRAM.md). Fase
  // atual: só teste do webhook (registra no log, não credita nada).
  instagram: {
    // Chave secreta do app da Meta (Configurações > Básico): valida o X-Hub-Signature-256 do webhook.
    appSecret: optional('INSTAGRAM_APP_SECRET', ''),
    // Texto livre, igual ao "Verify token" cadastrado no painel da Meta.
    verifyToken: optional('INSTAGRAM_VERIFY_TOKEN', ''),
    // Token de usuário do Instagram (login do perfil do servidor), usado
    // para consultar @ e seguidores de quem mandou mensagem/menção.
    accessToken: optional('INSTAGRAM_ACCESS_TOKEN', ''),
    // Unified Login (app novo, token de usuário do sistema): graph.facebook.com.
    // Instagram Login (token IGAA...): graph.instagram.com.
    graphHost: optional('INSTAGRAM_GRAPH_HOST', 'graph.facebook.com'),
    graphVersion: optional('INSTAGRAM_GRAPH_VERSION', 'v27.0'),
    // @ do perfil do servidor (sem @), mostrado ao jogador nas instruções.
    handle: optional('INSTAGRAM_HANDLE', 'muproserver'),
    // Desligado: menções são gravadas como 'disabled' e as rotas da conta
    // respondem 403, exceto para as contas de INSTAGRAM_TESTERS (teste em
    // produção, como o mercado — não há staging).
    campaignEnabled: bool('INSTAGRAM_CAMPAIGN_ENABLED', false),
    testers: optional('INSTAGRAM_TESTERS', '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    rewardCash: int('INSTAGRAM_REWARD_CASH', 40),
    minFollowers: int('INSTAGRAM_MIN_FOLLOWERS', 50),
    linkCodeTtlMinutes: int('INSTAGRAM_LINK_CODE_TTL_MINUTES', 30),
    // Story postado antes do vínculo é premiado se tiver até N dias.
    retroactiveDays: int('INSTAGRAM_RETROACTIVE_DAYS', 7),
  },

  // Bloqueio de scanners por IP (src/middlewares/scannerGuard.js).
  scannerGuard: {
    enabled: bool('SCANNER_GUARD_ENABLED', true),
    maxStrikes: int('SCANNER_GUARD_MAX_STRIKES', 10),
    windowMinutes: int('SCANNER_GUARD_WINDOW_MINUTES', 10),
    banMinutes: int('SCANNER_GUARD_BAN_MINUTES', 60),
    allowlist: optional('SCANNER_GUARD_ALLOWLIST', '')
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean),
  },

  // App/site URL usada para montar os links de confirm-email e reset-password
  // nos e-mails enviados (ex: https://seudominio.com/confirmar-email?token=...).
  appUrl: optional('APP_URL', 'http://localhost:5173'),

  // URL pública da própria API (ex: https://api.mupro.vip), usada no link de
  // descadastro dos e-mails de divulgação. Sem ela, campanhas não disparam.
  apiPublicUrl: optional('API_PUBLIC_URL', ''),

  // Campanhas de e-mail de divulgação (services/emailCampaignService.js).
  // Pausa entre um e-mail e outro para não estourar o limite de envio do SMTP
  // (Umbler); o envio para sozinho após N falhas seguidas (SMTP bloqueou).
  emailCampaign: {
    delayMs: int('EMAIL_CAMPAIGN_DELAY_MS', 2000),
    maxConsecutiveFailures: int('EMAIL_CAMPAIGN_MAX_CONSECUTIVE_FAILURES', 5),
  },

  emailTokenTtlHours: int('EMAIL_CONFIRM_TOKEN_TTL_HOURS', 24),
  passwordResetTokenTtlHours: int('PASSWORD_RESET_TOKEN_TTL_HOURS', 1),

  // Cache em memória do ranking de personagens — aceitável para instância
  // única (mesma lógica do rate limit). TTL curto porque o dado muda
  // pouco, mas ranking em tempo real não é um requisito.
  rankingCacheTtlSeconds: int('RANKING_CACHE_TTL_SECONDS', 180),
  // Período anterior (ontem, semana/mês passado) não muda: cache de 1h.
  rankingPreviousCacheTtlSeconds: int('RANKING_PREVIOUS_CACHE_TTL_SECONDS', 3600),

  // Status do servidor (Seção 8) — cache curto porque o dado muda pouco
  // e a query roda a cada request sem cache. Metadados de /server/info
  // são estáticos (não vêm do banco) — preencha à vontade, todos opcionais.
  server: {
    statusCacheTtlSeconds: int('SERVER_STATUS_CACHE_TTL_SECONDS', 15),
    name: optional('SERVER_NAME', ''),
    season: optional('SERVER_SEASON', 'Season 2.5'),
    expRate: optional('SERVER_EXP_RATE', ''),
    dropRate: optional('SERVER_DROP_RATE', ''),
    maxResets: optional('SERVER_MAX_RESETS', ''),
    // Acréscimo ao playersOnline exibido em /server/status: sobe
    // perMinute a cada minuto desde `start` até `max`, e é somado à
    // contagem real. max=0 desliga. `start` vazio = subida do processo
    // (um pm2 restart recomeça a rampa do zero — fixe uma data ISO para
    // evitar isso, ex.: 2026-11-29T20:00:00-03:00).
    onlineBoost: {
      max: int('SERVER_ONLINE_BOOST_MAX', 0),
      perMinute: int('SERVER_ONLINE_BOOST_PER_MINUTE', 5),
      start: optional('SERVER_ONLINE_BOOST_START', ''),
    },
  },

  // Papel (role) via lista fixa no .env — decisão tomada com o usuário
  // porque ctl1_code não é usado para isso neste core (fica sempre 0).
  roles: {
    adminUsernames: optional('ADMIN_USERNAMES', '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    staffUsernames: optional('STAFF_USERNAMES', '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
  },
};

module.exports = env;
