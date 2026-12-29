const { getPool, sql } = require('./pool');

/**
 * Sistema de indicação por cupom — docs/SECTION_16_REFERRALS.md, migration
 * 0023. O cupom é uma linha de WebCampaigns (o mesmo código do link
 * /bonus/<codigo>). A comissão em si é gravada junto com o pagamento, em
 * pixChargesRepository.markPaidAndCredit.
 */

const UNIQUE_VIOLATION = new Set([2627, 2601]);

const COUPON_COLUMNS = `
  Code AS code, Name AS name, OwnerAccount AS ownerAccount, Kind AS kind,
  CommissionPercent AS commissionPercent, Active AS active, CreatedAt AS createdAt
`;

async function getSettings() {
  const result = await getPool().request().query(`
    SELECT Enabled AS enabled, SignupBonusCredits AS signupBonusCredits,
           PurchaseBonusPercent AS purchaseBonusPercent,
           DefaultCommissionPercent AS defaultCommissionPercent,
           MinPayoutCents AS minPayoutCents
    FROM WebReferralSettings WHERE Id = 1
  `);
  return result.recordset[0] || null;
}

const SETTINGS_COLUMNS = {
  enabled: ['Enabled', () => sql.Bit],
  signupBonusCredits: ['SignupBonusCredits', () => sql.Int],
  purchaseBonusPercent: ['PurchaseBonusPercent', () => sql.TinyInt],
  defaultCommissionPercent: ['DefaultCommissionPercent', () => sql.TinyInt],
  minPayoutCents: ['MinPayoutCents', () => sql.Int],
};

/** Só as chaves conhecidas de `columns` viram SET (nomes de coluna fixos). */
function buildSets(request, columns, changes) {
  return Object.entries(changes)
    .filter(([key]) => Object.hasOwn(columns, key))
    .map(([key, value]) => {
      const [column, type] = columns[key];
      request.input(key, type(), value);
      return `${column} = @${key}`;
    });
}

async function updateSettings(changes) {
  const request = getPool().request();
  const sets = buildSets(request, SETTINGS_COLUMNS, changes);
  await request.query(`
    UPDATE WebReferralSettings SET ${[...sets, 'UpdatedAt = SYSUTCDATETIME()'].join(', ')} WHERE Id = 1
  `);
}

async function findCoupon(code) {
  const result = await getPool()
    .request()
    .input('code', sql.VarChar(30), code)
    .query(`SELECT ${COUPON_COLUMNS} FROM WebCampaigns WHERE Code = @code`);
  return result.recordset[0] || null;
}

async function findCouponByOwner(accountId) {
  const result = await getPool()
    .request()
    .input('accountId', sql.VarChar(10), accountId)
    .query(`SELECT ${COUPON_COLUMNS} FROM WebCampaigns WHERE OwnerAccount = @accountId`);
  return result.recordset[0] || null;
}

/**
 * Cria o cupom. Código já usado algum dia (mesmo removido) conta como
 * ocupado: visitas e cadastros antigos se misturariam com os novos.
 * Retorna 'created', 'taken' ou 'owner_has_coupon'.
 */
async function createCoupon({ code, name, ownerAccount = null, kind, commissionPercent = null }) {
  try {
    const result = await getPool()
      .request()
      .input('code', sql.VarChar(30), code)
      .input('name', sql.NVarChar(100), name)
      .input('owner', sql.VarChar(10), ownerAccount)
      .input('kind', sql.VarChar(10), kind)
      .input('percent', sql.TinyInt, commissionPercent)
      .query(`
        IF @owner IS NOT NULL AND EXISTS (SELECT 1 FROM WebCampaigns WHERE OwnerAccount = @owner)
          SELECT 'owner_has_coupon' AS outcome;
        ELSE IF EXISTS (SELECT 1 FROM WebCampaigns WHERE Code = @code)
          OR EXISTS (SELECT 1 FROM WebCampaignVisits WHERE CampaignCode = @code)
          OR EXISTS (SELECT 1 FROM WebAccountReferrals WHERE CampaignCode = @code)
          SELECT 'taken' AS outcome;
        ELSE
        BEGIN
          INSERT INTO WebCampaigns (Code, Name, OwnerAccount, Kind, CommissionPercent)
          VALUES (@code, @name, @owner, @kind, @percent);
          SELECT 'created' AS outcome;
        END
      `);
    return result.recordset[0].outcome;
  } catch (err) {
    // Corrida entre dois pedidos: PK do código ou índice único do dono.
    if (!UNIQUE_VIOLATION.has(err.number)) throw err;
    return ownerAccount && (await findCouponByOwner(ownerAccount)) ? 'owner_has_coupon' : 'taken';
  }
}

const COUPON_UPDATE_COLUMNS = {
  name: ['Name', () => sql.NVarChar(100)],
  ownerAccount: ['OwnerAccount', () => sql.VarChar(10)],
  kind: ['Kind', () => sql.VarChar(10)],
  commissionPercent: ['CommissionPercent', () => sql.TinyInt],
  active: ['Active', () => sql.Bit],
};

/** Retorna 'updated', 'not_found' ou 'owner_has_coupon'. */
async function updateCoupon(code, changes) {
  const request = getPool().request().input('code', sql.VarChar(30), code);
  const sets = buildSets(request, COUPON_UPDATE_COLUMNS, changes);
  try {
    const result = await request.query(`UPDATE WebCampaigns SET ${sets.join(', ')} WHERE Code = @code`);
    return result.rowsAffected[0] === 1 ? 'updated' : 'not_found';
  } catch (err) {
    if (UNIQUE_VIOLATION.has(err.number)) return 'owner_has_coupon';
    throw err;
  }
}

/** Números do dono. `signups` só conta e-mail confirmado. */
async function findOwnerStats(accountId, code) {
  const result = await getPool()
    .request()
    .input('accountId', sql.VarChar(10), accountId)
    .input('code', sql.VarChar(30), code)
    .query(`
      SELECT COUNT(ConfirmedAt) AS signups FROM WebAccountReferrals WHERE CampaignCode = @code;
      SELECT
        COUNT(CASE WHEN Status <> 'cancelled' THEN Id END) AS purchases,
        ISNULL(SUM(CASE WHEN Kind = 'gold' AND Status = 'credited' THEN Amount END), 0) AS goldEarned,
        ISNULL(SUM(CASE WHEN Kind = 'pix' AND Status = 'pending' THEN Amount END), 0) AS pendingCents,
        ISNULL(SUM(CASE WHEN Kind = 'pix' AND Status = 'paid' THEN Amount END), 0) AS paidCents
      FROM WebCommissions WHERE OwnerAccount = @accountId;
    `);
  return { ...result.recordsets[0][0], ...result.recordsets[1][0] };
}

/**
 * Comissões do dono, sem dizer quem comprou. `from`/`to` (Date) limitam o
 * período, com `to` fora dele. Os totais são do período e ignoram as canceladas.
 */
async function findOwnerCommissions(accountId, { page = 1, limit = 10, from, to } = {}) {
  const request = getPool()
    .request()
    .input('accountId', sql.VarChar(10), accountId)
    .input('firstRow', sql.Int, (page - 1) * limit + 1)
    .input('lastRow', sql.Int, page * limit);
  let where = 'c.OwnerAccount = @accountId';
  if (from && to) {
    request.input('from', sql.DateTime2, from).input('to', sql.DateTime2, to);
    where += ' AND c.CreatedAt >= @from AND c.CreatedAt < @to';
  }
  const result = await request.query(`
      WITH Ranked AS (
        SELECT c.Id, c.PixChargeId, c.Kind, c.Amount, c.Status, c.CreatedAt, ROW_NUMBER() OVER (ORDER BY c.Id DESC) AS rank
        FROM WebCommissions c WHERE ${where}
      )
      SELECT r.Id AS id, r.Kind AS kind, r.Amount AS amount, r.Status AS status, r.CreatedAt AS createdAt,
        p.AmountCents AS purchaseCents
      FROM Ranked r INNER JOIN WebPixCharges p ON p.Id = r.PixChargeId
      WHERE r.rank BETWEEN @firstRow AND @lastRow ORDER BY r.rank;
      SELECT
        COUNT(c.Id) AS total,
        COUNT(CASE WHEN c.Status <> 'cancelled' THEN c.Id END) AS purchases,
        ISNULL(SUM(CASE WHEN c.Kind = 'gold' AND c.Status <> 'cancelled' THEN c.Amount END), 0) AS gold,
        ISNULL(SUM(CASE WHEN c.Kind = 'pix' AND c.Status <> 'cancelled' THEN c.Amount END), 0) AS cents
      FROM WebCommissions c WHERE ${where};
    `);
  const { total, purchases, gold, cents } = result.recordsets[1][0];
  return {
    items: result.recordsets[0].map((row) => ({ ...row, id: Number(row.id) })),
    total,
    totals: { purchases, gold, cents },
  };
}

/** Lista do admin com o funil de cada cupom, os de maior receita primeiro. */
async function findCouponsAdmin({ page = 1, limit = 20, search, kind } = {}) {
  const request = getPool()
    .request()
    .input('firstRow', sql.Int, (page - 1) * limit + 1)
    .input('lastRow', sql.Int, page * limit);
  const filters = [];
  if (search) {
    // Escapa os curingas do LIKE: "_" é comum em código e login.
    request.input('search', sql.NVarChar(110), `%${search.replace(/[[%_]/g, '[$&]')}%`);
    filters.push('(c.Code LIKE @search OR c.Name LIKE @search OR c.OwnerAccount LIKE @search)');
  }
  if (kind) {
    request.input('kind', sql.VarChar(10), kind);
    // Campanha sem dono não é de jogador nem de influenciador.
    filters.push('c.Kind = @kind AND c.OwnerAccount IS NOT NULL');
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

  const result = await request.query(`
    WITH Sales AS (
      SELECT CouponCode, COUNT(Id) AS purchases, SUM(AmountCents) AS revenueCents, SUM(BonusCredits) AS bonusCredits
      FROM WebPixCharges WHERE CouponCode IS NOT NULL AND Status = 'paid' GROUP BY CouponCode
    ),
    Ranked AS (
      SELECT c.Code, c.Name, c.OwnerAccount, c.Kind, c.CommissionPercent, c.Active, c.CreatedAt,
             ISNULL(s.purchases, 0) AS purchases, ISNULL(s.revenueCents, 0) AS revenueCents,
             ISNULL(s.bonusCredits, 0) AS bonusCredits,
             ROW_NUMBER() OVER (ORDER BY ISNULL(s.revenueCents, 0) DESC, c.CreatedAt DESC, c.Code) AS rank
      FROM WebCampaigns c LEFT JOIN Sales s ON s.CouponCode = c.Code
      ${where}
    )
    SELECT r.Code AS code, r.Name AS name, r.OwnerAccount AS ownerAccount, r.Kind AS kind,
           r.CommissionPercent AS commissionPercent, r.Active AS active, r.CreatedAt AS createdAt,
           r.purchases, r.revenueCents, r.bonusCredits,
           (SELECT COUNT(v.Id) FROM WebCampaignVisits v WHERE v.CampaignCode = r.Code) AS visits,
           (SELECT COUNT(a.Username) FROM WebAccountReferrals a WHERE a.CampaignCode = r.Code) AS signups,
           (SELECT COUNT(a.ConfirmedAt) FROM WebAccountReferrals a WHERE a.CampaignCode = r.Code) AS confirmed,
           (SELECT ISNULL(SUM(m.Amount), 0) FROM WebCommissions m
            WHERE m.CouponCode = r.Code AND m.Kind = 'gold' AND m.Status = 'credited') AS commissionGold,
           (SELECT ISNULL(SUM(m.Amount), 0) FROM WebCommissions m
            WHERE m.CouponCode = r.Code AND m.Kind = 'pix' AND m.Status IN ('pending', 'paid')) AS commissionCents
    FROM Ranked r WHERE r.rank BETWEEN @firstRow AND @lastRow ORDER BY r.rank;

    SELECT COUNT(c.Code) AS total FROM WebCampaigns c ${where};
  `);
  return { items: result.recordsets[0], total: result.recordsets[1][0].total };
}

const ALERT_MIN_ACCOUNTS = 3;

/**
 * Alertas (não bloqueiam nada: celular e lan house dividem IP).
 * - signupIps: IPs com 3+ contas que ganharam o bônus de cadastro em 30 dias.
 * - sharedIps: compras em 90 dias com o mesmo IP de algum acesso do dono do cupom.
 */
async function findAlerts() {
  const result = await getPool()
    .request()
    .input('minAccounts', sql.Int, ALERT_MIN_ACCOUNTS)
    .query(`
      SELECT TOP 500 r.Ip AS ip, r.Username AS username, r.CampaignCode AS code,
             r.CreatedAt AS createdAt, r.ConfirmedAt AS confirmedAt
      FROM WebAccountReferrals r
      WHERE r.BonusCredits > 0 AND r.CreatedAt >= DATEADD(day, -30, SYSUTCDATETIME())
        AND r.Ip IN (
          SELECT x.Ip FROM WebAccountReferrals x
          WHERE x.BonusCredits > 0 AND x.Ip IS NOT NULL AND x.CreatedAt >= DATEADD(day, -30, SYSUTCDATETIME())
          GROUP BY x.Ip HAVING COUNT(x.Username) >= @minAccounts
        )
      ORDER BY r.Ip, r.CreatedAt DESC;

      SELECT TOP 100 p.CouponCode AS code, p.CommissionOwner AS ownerAccount, p.AccountId AS buyerAccount,
             p.BuyerIp AS ip, COUNT(p.Id) AS purchases, SUM(p.AmountCents) AS amountCents, MAX(p.PaidAt) AS lastPaidAt
      FROM WebPixCharges p
      WHERE p.Status = 'paid' AND p.CommissionOwner IS NOT NULL AND p.BuyerIp IS NOT NULL
        AND p.PaidAt >= DATEADD(day, -90, SYSUTCDATETIME())
        AND EXISTS (
          SELECT 1 FROM WebAuditLog a
          WHERE a.AccountId = p.CommissionOwner COLLATE DATABASE_DEFAULT AND a.IpAddress = p.BuyerIp
        )
      GROUP BY p.CouponCode, p.CommissionOwner, p.AccountId, p.BuyerIp
      ORDER BY MAX(p.PaidAt) DESC;
    `);

  const byIp = new Map();
  for (const { ip, ...account } of result.recordsets[0]) {
    if (!byIp.has(ip)) byIp.set(ip, []);
    byIp.get(ip).push(account);
  }
  return {
    signupIps: [...byIp].map(([ip, accounts]) => ({ ip, accounts })).sort((a, b) => b.accounts.length - a.accounts.length),
    sharedIps: result.recordsets[1],
  };
}

module.exports = {
  getSettings,
  updateSettings,
  findCoupon,
  findCouponByOwner,
  createCoupon,
  updateCoupon,
  findOwnerStats,
  findOwnerCommissions,
  findCouponsAdmin,
  findAlerts,
};
