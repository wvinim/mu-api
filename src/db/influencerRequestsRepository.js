const { getPool, sql } = require('./pool');

/** Pedidos para ser influenciador — docs/SECTION_16_REFERRALS.md, migration 0025. */

async function findLatest(accountId) {
  const result = await getPool()
    .request()
    .input('accountId', sql.VarChar(10), accountId)
    .query(`
      SELECT TOP 1 Status AS status, Reason AS reason, CreatedAt AS createdAt, ReviewedAt AS reviewedAt
      FROM WebInfluencerRequests WHERE AccountId = @accountId ORDER BY Id DESC
    `);
  return result.recordset[0] || null;
}

/** Retorna false se já há um pedido em análise ou recusado depois de `retryAfter`. */
async function create({ accountId, channelName, channelUrl, message, retryAfter }) {
  const result = await getPool()
    .request()
    .input('accountId', sql.VarChar(10), accountId)
    .input('channelName', sql.NVarChar(60), channelName)
    .input('channelUrl', sql.NVarChar(200), channelUrl)
    .input('message', sql.NVarChar(500), message)
    .input('retryAfter', sql.DateTime2, retryAfter)
    .query(`
      INSERT INTO WebInfluencerRequests (AccountId, ChannelName, ChannelUrl, Message)
      SELECT @accountId, @channelName, @channelUrl, @message
      WHERE NOT EXISTS (
        SELECT 1 FROM WebInfluencerRequests WITH (UPDLOCK, HOLDLOCK)
        WHERE AccountId = @accountId
          AND (Status = 'pending' OR (Status = 'rejected' AND ReviewedAt > @retryAfter))
      )
    `);
  return result.rowsAffected[0] === 1;
}

/** Lista do admin: em análise do mais antigo ao mais novo; os demais, do último ao primeiro. */
async function findAll({ status, page = 1, limit = 10 }) {
  const result = await getPool()
    .request()
    .input('status', sql.VarChar(10), status)
    .input('firstRow', sql.Int, (page - 1) * limit + 1)
    .input('lastRow', sql.Int, page * limit)
    .query(`
      WITH Ranked AS (
        SELECT Id, AccountId, ChannelName, ChannelUrl, Message, Status, Reason, CreatedAt, ReviewedAt, ReviewedBy,
               ROW_NUMBER() OVER (ORDER BY CASE WHEN Status = 'pending' THEN Id ELSE -Id END) AS rank
        FROM WebInfluencerRequests WHERE Status = @status
      )
      SELECT r.Id AS id, r.AccountId AS accountId, r.ChannelName AS channelName, r.ChannelUrl AS channelUrl,
             r.Message AS message, r.Status AS status, r.Reason AS reason, r.CreatedAt AS createdAt,
             r.ReviewedAt AS reviewedAt, r.ReviewedBy AS reviewedBy, m.mail_addr AS email, c.Code AS code,
             (SELECT COUNT(a.ConfirmedAt) FROM WebAccountReferrals a WHERE a.CampaignCode = c.Code) AS signups,
             (SELECT COUNT(p.Id) FROM WebPixCharges p WHERE p.CouponCode = c.Code AND p.Status = 'paid') AS purchases
      FROM Ranked r
      LEFT JOIN MEMB_INFO m ON m.memb___id = r.AccountId
      LEFT JOIN WebCampaigns c ON c.OwnerAccount = r.AccountId
      WHERE r.rank BETWEEN @firstRow AND @lastRow ORDER BY r.rank;
      SELECT COUNT(Id) AS total FROM WebInfluencerRequests WHERE Status = @status;
    `);
  return { items: result.recordsets[0], total: result.recordsets[1][0].total };
}

/**
 * Aprova e troca o cupom do jogador para influenciador, tudo ou nada.
 * Retorna 'approved', 'not_pending' ou 'no_coupon'.
 */
async function approve(id, { commissionPercent, reviewedBy }) {
  const result = await getPool()
    .request()
    .input('id', sql.Int, id)
    .input('percent', sql.TinyInt, commissionPercent)
    .input('reviewedBy', sql.VarChar(10), reviewedBy)
    .query(`
      SET XACT_ABORT ON;
      BEGIN TRANSACTION;
      DECLARE @accountId VARCHAR(10);

      UPDATE WebInfluencerRequests
      SET Status = 'approved', ReviewedAt = SYSUTCDATETIME(), ReviewedBy = @reviewedBy, @accountId = AccountId
      WHERE Id = @id AND Status = 'pending';
      IF @@ROWCOUNT = 0
      BEGIN
        ROLLBACK TRANSACTION;
        SELECT 'not_pending' AS outcome;
        RETURN;
      END

      UPDATE WebCampaigns SET Kind = 'influencer', CommissionPercent = @percent WHERE OwnerAccount = @accountId;
      IF @@ROWCOUNT = 0
      BEGIN
        ROLLBACK TRANSACTION;
        SELECT 'no_coupon' AS outcome;
        RETURN;
      END

      COMMIT TRANSACTION;
      SELECT 'approved' AS outcome;
    `);
  return result.recordset[0].outcome;
}

async function reject(id, { reason, reviewedBy }) {
  const result = await getPool()
    .request()
    .input('id', sql.Int, id)
    .input('reason', sql.NVarChar(200), reason)
    .input('reviewedBy', sql.VarChar(10), reviewedBy)
    .query(`
      UPDATE WebInfluencerRequests
      SET Status = 'rejected', Reason = @reason, ReviewedAt = SYSUTCDATETIME(), ReviewedBy = @reviewedBy
      WHERE Id = @id AND Status = 'pending'
    `);
  return result.rowsAffected[0] === 1;
}

module.exports = { findLatest, create, findAll, approve, reject };
