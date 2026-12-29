const AppError = require('../utils/AppError');
const creditPackagesRepository = require('../db/creditPackagesRepository');
const shopItemsRepository = require('../db/shopItemsRepository');
const shopBundlesRepository = require('../db/shopBundlesRepository');
const pixChargesRepository = require('../db/pixChargesRepository');
const giftCodesRepository = require('../db/giftCodesRepository');
const itemRedemptionsRepository = require('../db/itemRedemptionsRepository');
const bundleRedemptionsRepository = require('../db/bundleRedemptionsRepository');
const vipPlansRepository = require('../db/vipPlansRepository');
const vipPurchasesRepository = require('../db/vipPurchasesRepository');
const autopickRepository = require('../db/autopickRepository');
const shopHistoryRepository = require('../db/shopHistoryRepository');
const accountsRepository = require('../db/accountsRepository');
const warehouseRepository = require('../db/warehouseRepository');
const auditLog = require('../db/auditLogRepository');
const efiClient = require('../services/efiClient');
const emailService = require('../services/emailService');
const warehouseService = require('../services/warehouseService');
const itemSlotCodec = require('../services/itemSlotCodec');
const vipAutopickCatalog = require('../services/vipAutopickCatalog');
const logger = require('../utils/logger');
const giftCode = require('../utils/giftCode');
const referralService = require('../services/referralService');
const env = require('../config/env');

const SUPER_VIP_TIER = 2;

function toCatalogEntry(kind, row) {
  if (kind === 'credit') {
    return {
      catalogId: `credit:${row.Id}`,
      kind: 'credit_package',
      name: row.Name,
      priceCents: row.PriceCents,
      creditsAmount: row.CreditsAmount,
    };
  }
  if (kind === 'bundle') {
    return {
      catalogId: `bundle:${row.Id}`,
      kind: 'item_bundle',
      name: row.Name,
      description: row.Description,
      priceCredits: row.PriceCredits,
      items: row.Items.map((component) => ({ name: component.ItemName, quantity: component.ComponentQuantity })),
    };
  }
  if (kind === 'vip') {
    return {
      catalogId: `vip:${row.Id}`,
      kind: 'vip_plan',
      name: row.Name,
      tier: row.Tier,
      priceCredits: row.PriceCredits,
      durationDays: row.DurationDays,
    };
  }
  return {
    catalogId: `item:${row.Id}`,
    kind: 'game_item',
    name: row.Name,
    description: row.Description,
    priceCredits: row.PriceCredits,
  };
}

function parseCatalogId(catalogId) {
  const [kind, idStr] = String(catalogId).split(':');
  const id = Number(idStr);
  return { kind, id };
}

function requestMeta(req) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

async function getItems(req, res, next) {
  try {
    const [packages, items, bundles, vipPlans] = await Promise.all([
      creditPackagesRepository.findActive(),
      shopItemsRepository.findActive(),
      shopBundlesRepository.findActiveWithItems(),
      vipPlansRepository.findActive(),
    ]);
    res.json({
      items: [
        ...packages.map((p) => toCatalogEntry('credit', p)),
        ...items.map((i) => toCatalogEntry('item', i)),
        ...bundles.map((b) => toCatalogEntry('bundle', b)),
        ...vipPlans.map((v) => toCatalogEntry('vip', v)),
      ],
    });
  } catch (err) {
    next(err);
  }
}

async function getItemById(req, res, next) {
  try {
    const { kind, id } = parseCatalogId(req.params.id);

    if (kind === 'credit') {
      const row = await creditPackagesRepository.findById(id);
      if (!row || !row.Active) throw new AppError(404, 'NOT_FOUND', 'Pacote de créditos não encontrado.');
      return res.json(toCatalogEntry('credit', row));
    }

    if (kind === 'bundle') {
      const row = await shopBundlesRepository.findById(id);
      if (!row || !row.Active) throw new AppError(404, 'NOT_FOUND', 'Pacote não encontrado.');
      return res.json(toCatalogEntry('bundle', row));
    }

    if (kind === 'vip') {
      const row = await vipPlansRepository.findById(id);
      if (!row || !row.Active) throw new AppError(404, 'NOT_FOUND', 'Plano VIP não encontrado.');
      return res.json(toCatalogEntry('vip', row));
    }

    const row = await shopItemsRepository.findById(id);
    if (!row || !row.Active) throw new AppError(404, 'NOT_FOUND', 'Item não encontrado.');
    return res.json(toCatalogEntry('item', row));
  } catch (err) {
    return next(err);
  }
}

/**
 * `gift: true` = presente: a cobrança gera uma chave (aguardando pagamento)
 * em vez de creditar o comprador. A chave NÃO volta nesta resposta — só
 * depois que o webhook confirma o Pix (GET /shop/charges/:txid,
 * GET /shop/gift-codes e e-mail). Ver docs/SECTION_10_GIFT_CODES.md.
 */
async function purchaseCreditPackage(req, res, id, username, meta, gift, coupon) {
  const pkg = await creditPackagesRepository.findById(id);
  if (!pkg || !pkg.Active) throw new AppError(404, 'NOT_FOUND', 'Pacote de créditos não encontrado.');

  // Antes de gerar o Pix: ninguém paga esperando um bônus que não vem.
  const quote = coupon
    ? await referralService.quotePurchase({
        code: coupon,
        username,
        creditsAmount: pkg.CreditsAmount,
        amountCents: pkg.PriceCents,
      })
    : null;

  const charge = await efiClient.createImmediateCharge({
    amountCents: pkg.PriceCents,
    description: `Créditos ${pkg.Name}${gift ? ' - presente' : ''} - conta ${username}`,
  });

  const code = gift ? giftCode.generate() : null;
  await pixChargesRepository.create({
    accountId: username,
    packageId: pkg.Id,
    txid: charge.txid,
    amountCents: pkg.PriceCents,
    creditsAmount: pkg.CreditsAmount,
    giftCode: code,
    ...(quote && { ...quote, buyerIp: req.ip }),
  });

  await auditLog.record({
    accountId: username,
    username,
    eventType: 'shop.pix_charge_created',
    success: true,
    ...meta,
    details: {
      txid: charge.txid,
      packageId: pkg.Id,
      amountCents: pkg.PriceCents,
      ...(gift && { gift: true, codeHint: giftCode.hint(code) }),
      ...(quote && { coupon: quote.couponCode, bonusCredits: quote.bonusCredits }),
    },
  });

  res.status(201).json({
    type: 'pix_charge',
    txid: charge.txid,
    pixCopiaECola: charge.pixCopiaECola,
    qrCodeImage: charge.qrCodeImage,
    amountCents: pkg.PriceCents,
    creditsAmount: pkg.CreditsAmount,
    bonusCredits: quote ? quote.bonusCredits : 0,
    gift,
  });
}

/** Lança (e quem chamou estorna o Cash) se o baú mudou desde a leitura. */
async function saveWarehouse(username, vaultId, newItems, readItems) {
  const saved = await warehouseRepository.updateItems(username, vaultId, newItems, readItems);
  if (!saved) {
    throw new AppError(
      409,
      'WAREHOUSE_CHANGED',
      'Seu baú mudou durante a compra ou você entrou no jogo. Nada foi cobrado — saia do jogo e tente de novo.',
    );
  }
}

async function purchaseItem(req, res, id, username, meta) {
  const item = await shopItemsRepository.findById(id);
  if (!item || !item.Active) throw new AppError(404, 'NOT_FOUND', 'Item não encontrado.');
  itemSlotCodec.assertRedeemableAsSimpleItem(item.ItemGroup, item.ItemIndex);

  const online = await accountsRepository.isAccountOnline(username);
  if (online) {
    throw new AppError(409, 'CHARACTER_ONLINE', 'Saia do jogo antes de resgatar itens da loja.');
  }

  const { items: itemsBuffer, vaultId } = await warehouseRepository.ensureRowAndGetItems(username);
  if (warehouseService.findEmptyWarehouseSlot(itemsBuffer) === -1) {
    throw new AppError(409, 'WAREHOUSE_FULL', 'Baú cheio. Libere espaço antes de resgatar este item.');
  }

  const debited = await accountsRepository.debitCash(username, item.PriceCredits);
  if (!debited) {
    throw new AppError(402, 'INSUFFICIENT_CREDITS', 'Créditos insuficientes.');
  }

  let insertResult;
  try {
    insertResult = warehouseService.insertItemIntoWarehouse(itemsBuffer, {
      itemGroup: item.ItemGroup,
      itemIndex: item.ItemIndex,
      itemLevel: item.ItemLevel,
      quantity: item.Quantity,
    });
    await saveWarehouse(username, vaultId, insertResult.buffer, itemsBuffer);
  } catch (err) {
    // Falhou depois de já ter debitado — devolve os créditos.
    await accountsRepository.creditCash(username, item.PriceCredits);
    await auditLog.record({
      accountId: username,
      username,
      eventType: 'shop.item_redeemed',
      success: false,
      ...meta,
      details: { itemId: item.Id, reason: err.code || err.message },
    });
    throw err;
  }

  await itemRedemptionsRepository.create({
    accountId: username,
    shopItemId: item.Id,
    priceCredits: item.PriceCredits,
    slot: insertResult.slot,
  });

  await auditLog.record({
    accountId: username,
    username,
    eventType: 'shop.item_redeemed',
    success: true,
    ...meta,
    details: { itemId: item.Id, slot: insertResult.slot, priceCredits: item.PriceCredits },
  });

  res.status(201).json({ type: 'item_redeemed', item: item.Name, slot: insertResult.slot });
}

/**
 * Cada componente do pacote vira N itemSpecs (um por instância/slot) —
 * "10x Jewel Pack" ocupa 10 slots, um pra cada unidade, exatamente como
 * comprar o mesmo item avulso 10 vezes.
 */
function expandBundleComponents(bundle) {
  return bundle.Items.flatMap((component) =>
    Array.from({ length: component.ComponentQuantity }, () => ({
      itemGroup: component.ItemGroup,
      itemIndex: component.ItemIndex,
      itemLevel: component.ItemLevel,
      quantity: component.ItemQuantity,
    })),
  );
}

async function purchaseBundle(req, res, id, username, meta) {
  const bundle = await shopBundlesRepository.findById(id);
  if (!bundle || !bundle.Active) throw new AppError(404, 'NOT_FOUND', 'Pacote não encontrado.');
  for (const component of bundle.Items) {
    itemSlotCodec.assertRedeemableAsSimpleItem(component.ItemGroup, component.ItemIndex);
  }

  const online = await accountsRepository.isAccountOnline(username);
  if (online) {
    throw new AppError(409, 'CHARACTER_ONLINE', 'Saia do jogo antes de resgatar itens da loja.');
  }

  const componentSpecs = expandBundleComponents(bundle);
  const { items: itemsBuffer, vaultId } = await warehouseRepository.ensureRowAndGetItems(username);
  if (warehouseService.countEmptyWarehouseSlots(itemsBuffer) < componentSpecs.length) {
    throw new AppError(
      409,
      'WAREHOUSE_FULL',
      'Baú cheio. Espaço insuficiente para todos os itens do pacote — nada foi alterado.',
    );
  }

  const debited = await accountsRepository.debitCash(username, bundle.PriceCredits);
  if (!debited) {
    throw new AppError(402, 'INSUFFICIENT_CREDITS', 'Créditos insuficientes.');
  }

  let insertResult;
  try {
    insertResult = warehouseService.insertItemsIntoWarehouse(itemsBuffer, componentSpecs);
    await saveWarehouse(username, vaultId, insertResult.buffer, itemsBuffer);
  } catch (err) {
    // Tudo ou nada: se faltou espaço pra qualquer item do pacote, nada foi
    // gravado no baú — só precisa estornar o débito.
    await accountsRepository.creditCash(username, bundle.PriceCredits);
    await auditLog.record({
      accountId: username,
      username,
      eventType: 'shop.bundle_redeemed',
      success: false,
      ...meta,
      details: { bundleId: bundle.Id, reason: err.code || err.message },
    });
    throw err;
  }

  await bundleRedemptionsRepository.create({
    accountId: username,
    bundleId: bundle.Id,
    priceCredits: bundle.PriceCredits,
  });

  await auditLog.record({
    accountId: username,
    username,
    eventType: 'shop.bundle_redeemed',
    success: true,
    ...meta,
    details: {
      bundleId: bundle.Id,
      priceCredits: bundle.PriceCredits,
      slots: insertResult.slots,
      items: bundle.Items.map((c) => ({ shopItemId: c.ItemId, name: c.ItemName, quantity: c.ComponentQuantity })),
    },
  });

  res.status(201).json({ type: 'bundle_redeemed', bundle: bundle.Name, slots: insertResult.slots });
}

/**
 * VIP é da CONTA, não do personagem — não recebe characterName. Renova/
 * estende Vip/VipStartDate/VipEndDate em MEMB_INFO (ver
 * accountsRepository.renewVip para a regra de soma de dias) e, se for
 * Super Vip, garante os 2 itens fixos de autopick (Jewel of Soul + Jewel
 * of Bless) em MEMB_AUTOPICK_ITEMS sem apagar uma seleção de Mega Vip que
 * já existisse. Ver docs/SECTION_9_VIP.md.
 */
async function purchaseVipPlan(req, res, id, username, meta) {
  const plan = await vipPlansRepository.findById(id);
  if (!plan || !plan.Active) throw new AppError(404, 'NOT_FOUND', 'Plano VIP não encontrado.');

  const debited = await accountsRepository.debitCash(username, plan.PriceCredits);
  if (!debited) {
    throw new AppError(402, 'INSUFFICIENT_CREDITS', 'Créditos insuficientes.');
  }

  let updated;
  try {
    updated = await accountsRepository.renewVip(username, { tier: plan.Tier, days: plan.DurationDays });
    await vipPurchasesRepository.create({
      accountId: username,
      planId: plan.Id,
      tier: plan.Tier,
      priceCredits: plan.PriceCredits,
      durationDays: plan.DurationDays,
    });
    if (plan.Tier === SUPER_VIP_TIER) {
      await autopickRepository.ensureItemsExist(username, vipAutopickCatalog.getSuperVipFixedItems());
    }
  } catch (err) {
    // Falhou depois de já ter debitado — devolve os créditos.
    await accountsRepository.creditCash(username, plan.PriceCredits);
    await auditLog.record({
      accountId: username,
      username,
      eventType: 'shop.vip_purchased',
      success: false,
      ...meta,
      details: { planId: plan.Id, tier: plan.Tier, reason: err.code || err.message },
    });
    throw err;
  }

  await auditLog.record({
    accountId: username,
    username,
    eventType: 'shop.vip_purchased',
    success: true,
    ...meta,
    details: { planId: plan.Id, tier: plan.Tier, priceCredits: plan.PriceCredits, durationDays: plan.DurationDays, vipEndDate: updated.vipEndDate },
  });

  res.status(201).json({ type: 'vip_purchased', tier: updated.vip, vipStartDate: updated.vipStartDate, vipEndDate: updated.vipEndDate });
}

async function purchase(req, res, next) {
  try {
    const { catalogId, gift, coupon } = req.body;
    const { kind, id } = parseCatalogId(catalogId);
    const username = req.user.username;
    const meta = requestMeta(req);

    if (gift && kind !== 'credit') {
      throw new AppError(400, 'GIFT_NOT_SUPPORTED', 'Só pacotes de gold podem ser comprados como presente.');
    }

    if (coupon && (gift || kind !== 'credit')) {
      throw new AppError(400, 'COUPON_NOT_SUPPORTED', 'O cupom só vale na compra de gold para a sua própria conta.');
    }

    if (kind === 'credit') {
      await purchaseCreditPackage(req, res, id, username, meta, Boolean(gift), coupon || null);
    } else if (kind === 'bundle') {
      await purchaseBundle(req, res, id, username, meta);
    } else if (kind === 'vip') {
      await purchaseVipPlan(req, res, id, username, meta);
    } else {
      await purchaseItem(req, res, id, username, meta);
    }
  } catch (err) {
    next(err);
  }
}

async function getCredits(req, res, next) {
  try {
    const account = await accountsRepository.findByUsername(req.user.username);
    res.json({ cash: account?.cash ?? 0 });
  } catch (err) {
    next(err);
  }
}

async function getHistory(req, res, next) {
  try {
    const { page, limit } = req.query;
    const { items, total } = await shopHistoryRepository.findByAccount(req.user.username, { page, limit });
    res.json({ page, limit, total, items });
  } catch (err) {
    next(err);
  }
}

/**
 * A comissão entra na mesma transação do pagamento, mas nunca pode segurar o
 * gold de quem pagou: se falhar duas vezes (a primeira pode ser um deadlock),
 * credita só o comprador e deixa o erro no log para acerto manual.
 */
async function markPaidAndCreditSafely(txid, charge) {
  if (!charge.CommissionOwner) return pixChargesRepository.markPaidAndCredit(txid);
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await pixChargesRepository.markPaidAndCredit(txid);
    } catch (err) {
      logger.warn({ err, txid, attempt }, 'Falha ao creditar cobrança com comissão');
    }
  }
  const result = await pixChargesRepository.markPaidAndCredit(txid, { skipCommission: true });
  if (result.credited) {
    logger.error(
      { txid, owner: charge.CommissionOwner, kind: charge.CommissionKind, amount: charge.CommissionAmount },
      'Cobrança creditada SEM a comissão do cupom — acertar manualmente',
    );
  }
  return result;
}

async function auditCommission(charge, status) {
  const details = { txid: charge.TxId, coupon: charge.CouponCode, kind: charge.CommissionKind, amount: charge.CommissionAmount, status };
  if (status === 'cancelled') logger.error({ ...details, owner: charge.CommissionOwner }, 'Comissão cancelada: conta do dono não existe');
  await auditLog.record({
    accountId: charge.CommissionOwner,
    username: charge.CommissionOwner,
    eventType: 'referral.commission',
    success: status !== 'cancelled',
    details,
  });
}

/**
 * Nunca credita com base no payload do webhook sozinho — sempre reconsulta
 * a cobrança direto na API da Efí (autenticado com nosso certificado)
 * antes de creditar qualquer coisa. Idempotente via WebPixCharges.Status.
 */
async function processPixNotification(txid) {
  if (!txid) return;

  const charge = await efiClient.getChargeStatus(txid);
  if (charge.status !== 'CONCLUIDA') {
    logger.info({ txid, status: charge.status }, 'Webhook Pix recebido, cobrança ainda não confirmada como paga');
    return;
  }

  const localCharge = await pixChargesRepository.findByTxId(txid);
  if (!localCharge) {
    logger.warn({ txid }, 'Webhook Pix recebido para txid desconhecido nesta API');
    return;
  }

  // Marca paga + credita Cash numa transação só (ver pixChargesRepository).
  const { credited, commissionStatus } = await markPaidAndCreditSafely(txid, localCharge);
  if (!credited) {
    return; // já processado antes (idempotência)
  }

  if (!localCharge.IsGift) {
    await auditLog.record({
      accountId: localCharge.AccountId,
      username: localCharge.AccountId,
      eventType: 'shop.pix_payment_confirmed',
      success: true,
      details: {
        txid,
        creditsAmount: localCharge.CreditsAmount,
        ...(localCharge.CouponCode && { coupon: localCharge.CouponCode, bonusCredits: localCharge.BonusCredits }),
      },
    });
    if (commissionStatus) await auditCommission(localCharge, commissionStatus);
    return;
  }

  const gift = await giftCodesRepository.findByPixChargeId(localCharge.Id);
  await auditLog.record({
    accountId: localCharge.AccountId,
    username: localCharge.AccountId,
    eventType: 'shop.gift_code_paid',
    success: true,
    details: { txid, creditsAmount: localCharge.CreditsAmount, codeHint: gift ? giftCode.hint(gift.Code) : null },
  });
  await sendGiftCodeEmailSafely(localCharge.AccountId, gift);
}

/**
 * O presente já foi liberado (transação commitada) — falha de SMTP não pode
 * virar erro do webhook (a Efí reenviaria, mas a cobrança já não está
 * pending e o e-mail nunca sairia). Só loga; a chave continua em "Meus
 * presentes".
 */
async function sendGiftCodeEmailSafely(accountId, gift) {
  if (!gift) return;
  try {
    const account = await accountsRepository.findByUsername(accountId);
    if (!account?.email) return;
    await emailService.sendGiftCodeEmail(account.email, { code: gift.Code, creditsAmount: gift.CreditsAmount });
  } catch (err) {
    logger.error({ err, accountId, giftCodeId: gift.Id }, 'Falha ao enviar e-mail da chave de presente');
  }
}

/**
 * Status de uma cobrança do próprio usuário — o front faz polling aqui
 * enquanto mostra o QR. Cobrança de outra conta responde 404 (não revela
 * que o txid existe). Presente pago devolve a chave.
 */
async function getCharge(req, res, next) {
  try {
    const charge = await pixChargesRepository.findByTxId(req.params.txid);
    if (!charge || charge.AccountId !== req.user.username) {
      throw new AppError(404, 'NOT_FOUND', 'Cobrança não encontrada.');
    }

    const body = {
      txid: charge.TxId,
      status: charge.Status,
      gift: Boolean(charge.IsGift),
      amountCents: charge.AmountCents,
      creditsAmount: charge.CreditsAmount,
      bonusCredits: charge.BonusCredits ?? 0,
      createdAt: charge.CreatedAt,
      paidAt: charge.PaidAt,
      giftCode: null,
    };
    if (charge.IsGift && charge.Status === 'paid') {
      const gift = await giftCodesRepository.findByPixChargeId(charge.Id);
      if (gift) body.giftCode = { code: gift.Code, status: gift.Status };
    }
    res.json(body);
  } catch (err) {
    next(err);
  }
}

async function getGiftCodes(req, res, next) {
  try {
    const { page, limit } = req.query;
    const { items, total } = await giftCodesRepository.findByBuyer(req.user.username, {
      page,
      limit,
      awaitingWindowSeconds: env.efi.chargeExpirationSeconds,
    });
    res.json({ page, limit, total, items });
  } catch (err) {
    next(err);
  }
}

/**
 * Resgate de chave: qualquer conta logada, inclusive a do próprio
 * comprador. Credita o Cash na mesma transação que marca a chave como
 * resgatada (ver giftCodesRepository.redeem).
 */
async function redeemGiftCode(req, res, next) {
  const username = req.user.username;
  const meta = requestMeta(req);
  try {
    const code = giftCode.normalize(req.body.code);
    const result = code ? await giftCodesRepository.redeem(code, username) : { redeemed: false };

    if (!result.redeemed) {
      const status = code ? await giftCodesRepository.findStatusByCode(code) : null;
      await auditLog.record({
        accountId: username,
        username,
        eventType: 'shop.gift_code_redeemed',
        success: false,
        ...meta,
        details: { codeHint: code ? giftCode.hint(code) : null, status },
      });
      if (status === 'redeemed') {
        throw new AppError(409, 'GIFT_CODE_ALREADY_REDEEMED', 'Esta chave já foi resgatada.');
      }
      // awaiting_payment / cancelled / inexistente: mesma resposta — não dá
      // pista do estado de uma chave que a pessoa não deveria ter.
      throw new AppError(404, 'GIFT_CODE_INVALID', 'Chave inválida.');
    }

    await auditLog.record({
      accountId: username,
      username,
      eventType: 'shop.gift_code_redeemed',
      success: true,
      ...meta,
      details: { giftCodeId: result.id, codeHint: giftCode.hint(code), creditsAmount: result.creditsAmount },
    });

    res.json({ type: 'gift_code_redeemed', creditsAmount: result.creditsAmount });
  } catch (err) {
    next(err);
  }
}

async function paymentWebhook(req, res, next) {
  try {
    const notifications = req.body?.pix || [];
    for (const notification of notifications) {
      // eslint-disable-next-line no-await-in-loop
      await processPixNotification(notification.txid);
    }
    res.status(200).json({ received: true });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getItems,
  getItemById,
  purchase,
  getCredits,
  getHistory,
  getCharge,
  getGiftCodes,
  redeemGiftCode,
  paymentWebhook,
};
