/**
 * Provedores de e-mail aceitos no registro. Só os principais: barra e-mail
 * temporário/descartável sem depender de lista de bloqueio ou serviço
 * externo. Vale apenas para contas novas — login, reenvio de confirmação e
 * reset de senha de contas existentes não passam por aqui.
 */
const ALLOWED_EMAIL_DOMAINS = new Set([
  // Google
  'gmail.com', 'googlemail.com',
  // Microsoft
  'outlook.com', 'outlook.com.br', 'hotmail.com', 'hotmail.com.br', 'live.com', 'msn.com',
  // Yahoo
  'yahoo.com', 'yahoo.com.br', 'ymail.com',
  // Apple
  'icloud.com', 'me.com', 'mac.com',
  // Proton
  'proton.me', 'protonmail.com', 'pm.me',
  // Brasil
  'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br', 'globo.com', 'globomail.com', 'r7.com',
]);

/**
 * Provedores em que endereços diferentes caem na mesma caixa: os domínios
 * são equivalentes e os caracteres de `ignored` não contam no nome.
 */
const MAILBOX_FAMILIES = [
  { domains: ['gmail.com', 'googlemail.com'], ignored: ['.'] },
  { domains: ['proton.me', 'protonmail.com', 'pm.me'], ignored: ['.', '-', '_'] },
];

function getEmailDomain(email) {
  const clean = String(email || '').trim().toLowerCase();
  return clean.slice(clean.lastIndexOf('@') + 1);
}

function isAllowedEmailDomain(email) {
  return ALLOWED_EMAIL_DOMAINS.has(getEmailDomain(email));
}

function getEmailLocal(email) {
  const clean = String(email || '').trim().toLowerCase();
  return clean.slice(0, Math.max(0, clean.lastIndexOf('@')));
}

/** "nome+qualquercoisa@" entrega na caixa de "nome@" em quase todo provedor. */
function hasPlusAlias(email) {
  return getEmailLocal(email).includes('+');
}

/**
 * Caixa real por trás do endereço. `family` é null quando o provedor não
 * tem endereços equivalentes (aí a comparação é pelo e-mail inteiro).
 */
function resolveMailbox(email) {
  const domain = getEmailDomain(email);
  const family = MAILBOX_FAMILIES.find((f) => f.domains.includes(domain)) || null;
  let local = getEmailLocal(email).split('+')[0];
  for (const char of family ? family.ignored : []) local = local.split(char).join('');
  return { local, family, address: `${local}@${family ? family.domains[0] : domain}` };
}

module.exports = { ALLOWED_EMAIL_DOMAINS, getEmailDomain, isAllowedEmailDomain, hasPlusAlias, resolveMailbox };
