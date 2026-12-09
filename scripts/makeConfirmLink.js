/**
 * Suporte: gera um link de confirmação de e-mail para uma conta e o imprime
 * no terminal, para a staff mandar ao jogador à mão (ex: e-mail caiu no spam
 * ou não chegou). Não envia e-mail.
 *
 * Usa o mesmo fluxo do resend-confirmation: invalida tokens de confirmação
 * pendentes da conta e cria um novo, com TTL de EMAIL_CONFIRM_TOKEN_TTL_HOURS. Ao
 * abrir o link, o site chama POST /auth/confirm-email normalmente (inclusive
 * o bônus de confirmação). Grava auditoria em WebAuditLog.
 *
 * Escreve só em tabelas da API (tokens e auditoria); não mexe em MEMB_INFO.
 *
 * Uso: node scripts/makeConfirmLink.js <username>
 */
require('dotenv').config();
const env = require('../src/config/env');
const { connectDB, closeDB } = require('../src/db/pool');
const accountsRepository = require('../src/db/accountsRepository');
const auditLog = require('../src/db/auditLogRepository');
const tokenService = require('../src/services/tokenService');

async function main() {
  const username = process.argv[2];
  if (!username) {
    console.error('Uso: node scripts/makeConfirmLink.js <username>');
    process.exitCode = 1;
    return;
  }

  await connectDB();

  const account = await accountsRepository.findByUsername(username);
  if (!account) {
    console.error(`Conta "${username}" não encontrada.`);
    process.exitCode = 1;
    return;
  }
  if (account.emailConfirmed) {
    console.error(`Conta "${account.username}" já está com e-mail confirmado. Nada a fazer.`);
    process.exitCode = 1;
    return;
  }

  const token = await tokenService.createAccountToken(account.username, 'email_confirm', env.emailTokenTtlHours);
  const link = `${env.appUrl}/confirmar-email?token=${encodeURIComponent(token)}`;

  await auditLog.record({
    accountId: account.username,
    username: account.username,
    eventType: 'auth.confirm_link_manual',
    details: { email: account.email, via: 'scripts/makeConfirmLink.js' },
  });

  console.log(`Conta:   ${account.username}`);
  console.log(`E-mail:  ${account.email}`);
  console.log(`Validade: ${env.emailTokenTtlHours}h (links anteriores desta conta foram invalidados)`);
  console.log('');
  console.log(link);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDB());
