/**
 * Ferramenta de diagnóstico (só leitura): mostra quais domínios de e-mail
 * as contas de MEMB_INFO usam, separando os principais provedores do resto,
 * e lista as caixas de e-mail usadas por mais de uma conta via alias
 * (joao+1@gmail.com, j.o.a.o@gmail.com).
 *
 * Serve para medir o impacto de aceitar só os principais provedores no
 * registro. Não altera nada no banco.
 *
 * Uso: node scripts/dumpEmailDomains.js
 */
const { ALLOWED_EMAIL_DOMAINS: MAIN_PROVIDERS, resolveMailbox } = require('../src/utils/emailProviders');

function splitEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.lastIndexOf('@');
  if (at < 1 || at === clean.length - 1) return null;
  return { local: clean.slice(0, at), domain: clean.slice(at + 1) };
}

function analyze(rows) {
  const domains = new Map();
  const mailboxes = new Map();
  let invalid = 0;

  for (const row of rows) {
    const parts = splitEmail(row.email);
    if (!parts) {
      invalid += 1;
      continue;
    }
    const entry = domains.get(parts.domain) || { dominio: parts.domain, contas: 0, confirmadas: 0, ultimaConta: null };
    entry.contas += 1;
    if (String(row.confirmedFlag).trim() === '1') entry.confirmadas += 1;
    if (row.createdAt && (!entry.ultimaConta || row.createdAt > entry.ultimaConta)) entry.ultimaConta = row.createdAt;
    domains.set(parts.domain, entry);

    const mailbox = resolveMailbox(row.email).address;
    const accounts = mailboxes.get(mailbox) || [];
    accounts.push({ username: row.username, email: `${parts.local}@${parts.domain}` });
    mailboxes.set(mailbox, accounts);
  }

  const sorted = [...domains.values()].sort((a, b) => b.contas - a.contas || a.dominio.localeCompare(b.dominio));
  const aliases = [...mailboxes.entries()]
    // Só grafias diferentes; e-mail idêntico já é coberto pelo dump-duplicate-emails.
    .filter(([, accounts]) => new Set(accounts.map((a) => a.email)).size > 1)
    .map(([caixa, accounts]) => ({ caixa, contas: accounts.length, usernames: accounts.map((a) => a.username).join(', ') }))
    .sort((a, b) => b.contas - a.contas);

  return {
    total: rows.length,
    invalid,
    main: sorted.filter((d) => MAIN_PROVIDERS.has(d.dominio)),
    others: sorted.filter((d) => !MAIN_PROVIDERS.has(d.dominio)),
    aliases,
  };
}

function printDomains(title, domains, total) {
  const count = domains.reduce((sum, d) => sum + d.contas, 0);
  const percent = total ? ((count / total) * 100).toFixed(1) : '0.0';
  console.log(`\n${title}: ${count} conta(s) (${percent}%) em ${domains.length} domínio(s)`);
  // console.log por linha, não console.table: não corta nem polui listas longas.
  for (const d of domains) {
    const last = d.ultimaConta ? d.ultimaConta.toISOString().slice(0, 10) : '-';
    console.log(`  ${d.dominio.padEnd(35)} contas: ${String(d.contas).padStart(5)}  confirmadas: ${String(d.confirmadas).padStart(5)}  última: ${last}`);
  }
}

async function main() {
  require('dotenv').config();
  const { connectDB, getPool, closeDB } = require('../src/db/pool');
  try {
    await connectDB();
    const { recordset } = await getPool().request().query(`
      SELECT memb___id AS username, mail_addr AS email, mail_chek AS confirmedFlag, appl_days AS createdAt
      FROM MEMB_INFO
    `);
    const report = analyze(recordset);

    console.log(`Total de contas: ${report.total} (${report.invalid} sem e-mail ou com e-mail inválido)`);
    printDomains('PRINCIPAIS PROVEDORES', report.main, report.total);
    printDomains('OUTROS DOMÍNIOS (seriam recusados)', report.others, report.total);

    const aliasAccounts = report.aliases.reduce((sum, a) => sum + a.contas, 0);
    console.log(`\nALIASES: ${report.aliases.length} caixa(s) de e-mail usadas por ${aliasAccounts} contas`);
    for (const a of report.aliases) console.log(`  ${a.caixa}  (${a.contas}): ${a.usernames}`);
  } finally {
    await closeDB();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = { analyze };
