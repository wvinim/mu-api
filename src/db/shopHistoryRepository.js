const { getPool, sql } = require('./pool');

/**
 * Histórico unificado (compras de crédito/presente + resgates de item,
 * pacote, VIP e chave de presente) com
 * paginação real sobre o conjunto combinado — não é "página de cada
 * tabela colada", é uma paginação de verdade via UNION ALL + ROW_NUMBER.
 */
async function findByAccount(accountId, { page = 1, limit = 20 } = {}) {
  const pool = getPool();
  const firstRow = (page - 1) * limit + 1;
  const lastRow = page * limit;

  const combinedCte = `
    SELECT
      CASE WHEN IsGift = 1 THEN 'gift_purchase' ELSE 'credit_purchase' END AS type,
      TxId AS reference,
      NULL AS itemName,
      AmountCents AS amountCents,
      CreditsAmount + BonusCredits AS creditsAmount, -- bônus do cupom incluído
      Status AS status,
      CreatedAt AS createdAt
    -- Só cobranças pagas: PIX gerado e não pago (pending/expired/failed) não é compra.
    FROM WebPixCharges WHERE AccountId = @accountId AND Status = 'paid'

    UNION ALL

    SELECT
      'item_redemption' AS type,
      CAST(r.ShopItemId AS VARCHAR(20)) AS reference,
      i.Name AS itemName,
      NULL AS amountCents,
      r.PriceCredits AS creditsAmount,
      'completed' AS status,
      r.CreatedAt AS createdAt
    FROM WebItemRedemptions r
    JOIN WebShopItems i ON i.Id = r.ShopItemId
    WHERE r.AccountId = @accountId

    UNION ALL

    SELECT
      'bundle_redemption' AS type,
      CAST(r.BundleId AS VARCHAR(20)) AS reference,
      b.Name AS itemName,
      NULL AS amountCents,
      r.PriceCredits AS creditsAmount,
      'completed' AS status,
      r.CreatedAt AS createdAt
    FROM WebBundleRedemptions r
    JOIN WebShopBundles b ON b.Id = r.BundleId
    WHERE r.AccountId = @accountId

    UNION ALL

    SELECT
      'vip_purchase' AS type,
      CAST(r.PlanId AS VARCHAR(20)) AS reference,
      p.Name AS itemName,
      NULL AS amountCents,
      r.PriceCredits AS creditsAmount,
      'completed' AS status,
      r.CreatedAt AS createdAt
    FROM WebVipPurchases r
    JOIN WebVipPlans p ON p.Id = r.PlanId
    WHERE r.AccountId = @accountId

    UNION ALL

    -- Resgate de chave de presente: a referência não expõe a chave inteira.
    SELECT
      'gift_redemption' AS type,
      RIGHT(Code, 4) AS reference,
      NULL AS itemName,
      NULL AS amountCents,
      CreditsAmount AS creditsAmount,
      'completed' AS status,
      RedeemedAt AS createdAt
    FROM WebGiftCodes
    WHERE RedeemedByAccountId = @accountId AND Status = 'redeemed'
  `;

  const result = await pool
    .request()
    .input('accountId', sql.VarChar(10), accountId)
    .input('firstRow', sql.Int, firstRow)
    .input('lastRow', sql.Int, lastRow)
    .query(`
      WITH Combined AS (${combinedCte}),
      Ranked AS (
        SELECT *, ROW_NUMBER() OVER (ORDER BY createdAt DESC) AS rank FROM Combined
      )
      SELECT type, reference, itemName, amountCents, creditsAmount, status, createdAt
      FROM Ranked WHERE rank BETWEEN @firstRow AND @lastRow ORDER BY rank;

      WITH Combined AS (${combinedCte})
      SELECT COUNT(*) AS total FROM Combined;
    `);

  return { items: result.recordsets[0], total: result.recordsets[1][0].total };
}

module.exports = { findByAccount };
