const { getPool, sql } = require('./pool');

/**
 * Pagamento das comissões em reais — docs/SECTION_16_REFERRALS.md, migration
 * 0024. O Pix é feito fora do sistema; aqui só fica o registro.
 * `closedBefore` (Date) é o início do mês seguinte ao último mês pagável.
 */

/** Pendências por dono: `dueCents` até o fechamento, `openCents` depois dele. */
async function findPending(closedBefore) {
  const result = await getPool()
    .request()
    .input('closedBefore', sql.DateTime2, closedBefore)
    .query(`
      WITH Pending AS (
        SELECT OwnerAccount,
          SUM(CASE WHEN CreatedAt < @closedBefore THEN Amount ELSE 0 END) AS dueCents,
          COUNT(CASE WHEN CreatedAt < @closedBefore THEN Id END) AS duePurchases,
          SUM(CASE WHEN CreatedAt >= @closedBefore THEN Amount ELSE 0 END) AS openCents
        FROM WebCommissions WHERE Kind = 'pix' AND Status = 'pending'
        GROUP BY OwnerAccount
      )
      SELECT p.OwnerAccount AS ownerAccount, c.Code AS code, c.Name AS name,
             p.dueCents, p.duePurchases, p.openCents
      FROM Pending p LEFT JOIN WebCampaigns c ON c.OwnerAccount = p.OwnerAccount
      ORDER BY p.dueCents DESC, p.openCents DESC, p.OwnerAccount;
    `);
  return result.recordset;
}

/**
 * Marca como pagas as comissões pendentes do dono até o fechamento. Só grava
 * se a soma ainda for `amountCents`, o valor que o admin viu e pagou: segundo
 * clique ou comissão cancelada no meio do caminho retornam null.
 */
async function pay({ ownerAccount, amountCents, month, closedBefore, note = null, paidBy }) {
  const result = await getPool()
    .request()
    .input('owner', sql.VarChar(10), ownerAccount)
    .input('amountCents', sql.Int, amountCents)
    .input('month', sql.Char(7), month)
    .input('closedBefore', sql.DateTime2, closedBefore)
    .input('note', sql.NVarChar(200), note)
    .input('paidBy', sql.VarChar(10), paidBy)
    .query(`
      SET XACT_ABORT ON;
      BEGIN TRANSACTION;

      DECLARE @due TABLE (Id BIGINT NOT NULL PRIMARY KEY, Amount INT NOT NULL);
      DECLARE @total INT, @purchases INT, @payoutId BIGINT;

      -- UPDLOCK: um segundo clique espera este terminar e não acha mais nada pendente.
      INSERT INTO @due (Id, Amount)
      SELECT Id, Amount FROM WebCommissions WITH (UPDLOCK)
      WHERE OwnerAccount = @owner AND Kind = 'pix' AND Status = 'pending' AND CreatedAt < @closedBefore;

      SELECT @total = ISNULL(SUM(Amount), 0), @purchases = COUNT(Id) FROM @due;

      IF @purchases = 0 OR @total <> @amountCents
      BEGIN
        ROLLBACK TRANSACTION;
        SELECT NULL AS id, 0 AS purchases;
        RETURN;
      END

      INSERT INTO WebCommissionPayouts (OwnerAccount, AmountCents, Purchases, PeriodMonth, Note, PaidBy)
      VALUES (@owner, @total, @purchases, @month, @note, @paidBy);
      SET @payoutId = SCOPE_IDENTITY();

      UPDATE c SET c.Status = 'paid', c.PayoutId = @payoutId
      FROM WebCommissions c INNER JOIN @due d ON d.Id = c.Id;

      COMMIT TRANSACTION;
      SELECT @payoutId AS id, @purchases AS purchases;
    `);
  const { id, purchases } = result.recordset[0];
  return id === null ? null : { id: Number(id), purchases };
}

async function findPayouts({ page = 1, limit = 10 } = {}) {
  const result = await getPool()
    .request()
    .input('firstRow', sql.Int, (page - 1) * limit + 1)
    .input('lastRow', sql.Int, page * limit)
    .query(`
      WITH Ranked AS (
        SELECT Id, OwnerAccount, AmountCents, Purchases, PeriodMonth, Note, PaidBy, PaidAt,
               ROW_NUMBER() OVER (ORDER BY Id DESC) AS rank
        FROM WebCommissionPayouts
      )
      SELECT Id AS id, OwnerAccount AS ownerAccount, AmountCents AS amountCents, Purchases AS purchases,
             PeriodMonth AS month, Note AS note, PaidBy AS paidBy, PaidAt AS paidAt
      FROM Ranked WHERE rank BETWEEN @firstRow AND @lastRow ORDER BY rank;
      SELECT COUNT(Id) AS total FROM WebCommissionPayouts;
    `);
  return {
    items: result.recordsets[0].map((row) => ({ ...row, id: Number(row.id) })),
    total: result.recordsets[1][0].total,
  };
}

/** Comissões em reais de um dono, com o comprador. Só para o admin. */
async function findCommissions(ownerAccount, { page = 1, limit = 10 } = {}) {
  const result = await getPool()
    .request()
    .input('owner', sql.VarChar(10), ownerAccount)
    .input('firstRow', sql.Int, (page - 1) * limit + 1)
    .input('lastRow', sql.Int, page * limit)
    .query(`
      WITH Ranked AS (
        SELECT Id, PixChargeId, Amount, Status, CancelReason, CreatedAt, ROW_NUMBER() OVER (ORDER BY Id DESC) AS rank
        FROM WebCommissions WHERE OwnerAccount = @owner AND Kind = 'pix'
      )
      SELECT r.Id AS id, r.Amount AS amount, r.Status AS status, r.CancelReason AS cancelReason,
             r.CreatedAt AS createdAt, p.AccountId AS buyerAccount, p.AmountCents AS purchaseCents
      FROM Ranked r INNER JOIN WebPixCharges p ON p.Id = r.PixChargeId
      WHERE r.rank BETWEEN @firstRow AND @lastRow ORDER BY r.rank;
      SELECT COUNT(Id) AS total FROM WebCommissions WHERE OwnerAccount = @owner AND Kind = 'pix';
    `);
  return {
    items: result.recordsets[0].map((row) => ({ ...row, id: Number(row.id) })),
    total: result.recordsets[1][0].total,
  };
}

/** Só comissão em reais ainda não paga. Retorna true se cancelou. */
async function cancelCommission(id, reason) {
  const result = await getPool()
    .request()
    .input('id', sql.BigInt, id)
    .input('reason', sql.NVarChar(200), reason)
    .query(`
      UPDATE WebCommissions SET Status = 'cancelled', CancelReason = @reason
      WHERE Id = @id AND Kind = 'pix' AND Status = 'pending'
    `);
  return result.rowsAffected[0] === 1;
}

module.exports = { findPending, pay, findPayouts, findCommissions, cancelCommission };
