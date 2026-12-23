// Precisa ser setado ANTES de qualquer require que carregue src/config/env.js
// (o módulo lê process.env uma única vez, na primeira importação).
process.env.RATE_LIMIT_LOGIN_MAX = '1000';
process.env.RATE_LIMIT_PURCHASE_MAX = '1000';
const WEBHOOK_SECRET = 'test-webhook-secret';
process.env.EFI_WEBHOOK_SECRET = WEBHOOK_SECRET;

const request = require('supertest');

jest.mock('../src/db/creditPackagesRepository');
jest.mock('../src/db/shopItemsRepository');
jest.mock('../src/db/shopBundlesRepository');
jest.mock('../src/db/pixChargesRepository');
jest.mock('../src/db/itemRedemptionsRepository');
jest.mock('../src/db/bundleRedemptionsRepository');
jest.mock('../src/db/vipPlansRepository');
jest.mock('../src/db/vipPurchasesRepository');
jest.mock('../src/db/autopickRepository');
jest.mock('../src/db/shopHistoryRepository');
jest.mock('../src/db/accountsRepository');
jest.mock('../src/db/warehouseRepository');
jest.mock('../src/db/auditLogRepository');
jest.mock('../src/services/efiClient');
jest.mock('../src/db/giftCodesRepository');
jest.mock('../src/services/emailService');

const app = require('../src/app');
const creditPackagesRepository = require('../src/db/creditPackagesRepository');
const shopItemsRepository = require('../src/db/shopItemsRepository');
const shopBundlesRepository = require('../src/db/shopBundlesRepository');
const pixChargesRepository = require('../src/db/pixChargesRepository');
const itemRedemptionsRepository = require('../src/db/itemRedemptionsRepository');
const bundleRedemptionsRepository = require('../src/db/bundleRedemptionsRepository');
const vipPlansRepository = require('../src/db/vipPlansRepository');
const vipPurchasesRepository = require('../src/db/vipPurchasesRepository');
const autopickRepository = require('../src/db/autopickRepository');
const shopHistoryRepository = require('../src/db/shopHistoryRepository');
const accountsRepository = require('../src/db/accountsRepository');
const warehouseRepository = require('../src/db/warehouseRepository');
const efiClient = require('../src/services/efiClient');
const giftCodesRepository = require('../src/db/giftCodesRepository');
const emailService = require('../src/services/emailService');
const auditLog = require('../src/db/auditLogRepository');
const tokenService = require('../src/services/tokenService');
const warehouseService = require('../src/services/warehouseService');

const EMPTY_WAREHOUSE = warehouseService.emptyItemsBuffer();
const FULL_WAREHOUSE = Buffer.alloc(1920, 0x00);

const EMPTY_SLOT_BYTES = (() => {
  const buf = Buffer.alloc(16, 0x00);
  buf[0] = 0xff;
  buf[7] = 0x80;
  buf[9] = 0xf0;
  return buf;
})();

function warehouseWithFreeSlots(freeSlotIndexes) {
  const buf = Buffer.from(FULL_WAREHOUSE);
  for (const idx of freeSlotIndexes) {
    EMPTY_SLOT_BYTES.copy(buf, idx * 16);
  }
  return buf;
}

function makeBundleFixture() {
  return {
    Id: 5,
    Name: 'Pacote PK',
    PriceCredits: 900,
    Active: true,
    Items: [
      { ItemId: 2, ItemName: 'Jewel Pack', ItemGroup: 14, ItemIndex: 5, ItemLevel: 1, ItemQuantity: 1, ComponentQuantity: 2 },
      { ItemId: 3, ItemName: 'Kundun Box', ItemGroup: 14, ItemIndex: 13, ItemLevel: 0, ItemQuantity: 1, ComponentQuantity: 3 },
    ],
  };
}

function authHeader(username = 'player1') {
  return `Bearer ${tokenService.issueAccessToken({ username })}`;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GET /api/v1/shop/items', () => {
  beforeEach(() => {
    shopBundlesRepository.findActiveWithItems.mockResolvedValue([]);
    vipPlansRepository.findActive.mockResolvedValue([]);
  });

  it('combina pacotes de crédito e itens em um catálogo único', async () => {
    creditPackagesRepository.findActive.mockResolvedValue([{ Id: 1, Name: '1000 Créditos', PriceCents: 1000, CreditsAmount: 1000 }]);
    shopItemsRepository.findActive.mockResolvedValue([{ Id: 2, Name: 'Bundle of Jewel', Description: 'x', PriceCredits: 500 }]);

    const res = await request(app).get('/api/v1/shop/items');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      { catalogId: 'credit:1', kind: 'credit_package', name: '1000 Créditos', priceCents: 1000, creditsAmount: 1000 },
      { catalogId: 'item:2', kind: 'game_item', name: 'Bundle of Jewel', description: 'x', priceCredits: 500 },
    ]);
  });

  it('inclui pacotes de itens (bundles) no catálogo, com o conteúdo resumido', async () => {
    creditPackagesRepository.findActive.mockResolvedValue([]);
    shopItemsRepository.findActive.mockResolvedValue([]);
    shopBundlesRepository.findActiveWithItems.mockResolvedValue([
      {
        Id: 5,
        Name: 'Pacote PK',
        Description: 'Joias + Kundun',
        PriceCredits: 900,
        Items: [
          { ItemId: 2, ItemName: 'Jewel Pack', ComponentQuantity: 10 },
          { ItemId: 3, ItemName: 'Kundun Box', ComponentQuantity: 10 },
        ],
      },
    ]);

    const res = await request(app).get('/api/v1/shop/items');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      {
        catalogId: 'bundle:5',
        kind: 'item_bundle',
        name: 'Pacote PK',
        description: 'Joias + Kundun',
        priceCredits: 900,
        items: [
          { name: 'Jewel Pack', quantity: 10 },
          { name: 'Kundun Box', quantity: 10 },
        ],
      },
    ]);
  });

  it('inclui planos VIP no catálogo', async () => {
    creditPackagesRepository.findActive.mockResolvedValue([]);
    shopItemsRepository.findActive.mockResolvedValue([]);
    vipPlansRepository.findActive.mockResolvedValue([
      { Id: 1, Tier: 1, Name: 'Vip', PriceCredits: 60, DurationDays: 30 },
      { Id: 2, Tier: 2, Name: 'Super Vip', PriceCredits: 120, DurationDays: 30 },
    ]);

    const res = await request(app).get('/api/v1/shop/items');

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([
      { catalogId: 'vip:1', kind: 'vip_plan', name: 'Vip', tier: 1, priceCredits: 60, durationDays: 30 },
      { catalogId: 'vip:2', kind: 'vip_plan', name: 'Super Vip', tier: 2, priceCredits: 120, durationDays: 30 },
    ]);
  });
});

describe('POST /api/v1/shop/purchase — plano VIP', () => {
  it('retorna 404 para plano inexistente ou inativo', async () => {
    vipPlansRepository.findById.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'vip:1' });

    expect(res.status).toBe(404);
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
  });

  it('rejeita quando não há créditos suficientes', async () => {
    vipPlansRepository.findById.mockResolvedValue({ Id: 1, Tier: 1, Name: 'Vip', PriceCredits: 60, DurationDays: 30, Active: true });
    accountsRepository.debitCash.mockResolvedValue(false);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'vip:1' });

    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(accountsRepository.renewVip).not.toHaveBeenCalled();
  });

  it('debita o Cash, renova o VIP e grava o histórico (sem characterName)', async () => {
    vipPlansRepository.findById.mockResolvedValue({ Id: 1, Tier: 1, Name: 'Vip', PriceCredits: 60, DurationDays: 30, Active: true });
    accountsRepository.debitCash.mockResolvedValue(true);
    accountsRepository.renewVip.mockResolvedValue({ vip: 1, vipStartDate: '2026-09-16', vipEndDate: '2026-10-16' });
    vipPurchasesRepository.create.mockResolvedValue();

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'vip:1' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ type: 'vip_purchased', tier: 1, vipStartDate: '2026-09-16', vipEndDate: '2026-10-16' });
    expect(accountsRepository.debitCash).toHaveBeenCalledWith('player1', 60);
    expect(accountsRepository.renewVip).toHaveBeenCalledWith('player1', { tier: 1, days: 30 });
    expect(vipPurchasesRepository.create).toHaveBeenCalledWith({
      accountId: 'player1',
      planId: 1,
      tier: 1,
      priceCredits: 60,
      durationDays: 30,
    });
    expect(autopickRepository.ensureItemsExist).not.toHaveBeenCalled();
  });

  it('comprar Super Vip (tier 2) grava os 2 itens fixos de autopick', async () => {
    vipPlansRepository.findById.mockResolvedValue({ Id: 2, Tier: 2, Name: 'Super Vip', PriceCredits: 120, DurationDays: 30, Active: true });
    accountsRepository.debitCash.mockResolvedValue(true);
    accountsRepository.renewVip.mockResolvedValue({ vip: 2, vipStartDate: '2026-09-16', vipEndDate: '2026-10-16' });
    vipPurchasesRepository.create.mockResolvedValue();
    autopickRepository.ensureItemsExist.mockResolvedValue();

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'vip:2' });

    expect(res.status).toBe(201);
    expect(autopickRepository.ensureItemsExist).toHaveBeenCalledWith('player1', [
      { itemGroup: 14, itemIndex: 14, itemLevel: 0 }, // Jewel of Soul
      { itemGroup: 14, itemIndex: 13, itemLevel: 0 }, // Jewel of Bless
    ]);
  });

  it('estorna os créditos se a renovação do VIP falhar', async () => {
    vipPlansRepository.findById.mockResolvedValue({ Id: 1, Tier: 1, Name: 'Vip', PriceCredits: 60, DurationDays: 30, Active: true });
    accountsRepository.debitCash.mockResolvedValue(true);
    accountsRepository.renewVip.mockRejectedValue(new Error('falha de banco'));

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'vip:1' });

    expect(res.status).toBe(500);
    expect(accountsRepository.creditCash).toHaveBeenCalledWith('player1', 60);
  });
});

describe('POST /api/v1/shop/purchase — pacote de créditos', () => {
  it('cria uma cobrança Pix e retorna o QR code', async () => {
    creditPackagesRepository.findById.mockResolvedValue({ Id: 1, Name: '1000 Créditos', PriceCents: 1000, CreditsAmount: 1000, Active: true });
    efiClient.createImmediateCharge.mockResolvedValue({ txid: 'abc123', pixCopiaECola: '00020126...', qrCodeImage: 'data:image/png;base64,...' });
    pixChargesRepository.create.mockResolvedValue();

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'credit:1' });

    expect(res.status).toBe(201);
    expect(res.body.type).toBe('pix_charge');
    expect(res.body.txid).toBe('abc123');
    expect(pixChargesRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'player1', packageId: 1, txid: 'abc123', creditsAmount: 1000 }),
    );
  });

  it('retorna 404 para pacote inexistente', async () => {
    creditPackagesRepository.findById.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'credit:999' });

    expect(res.status).toBe(404);
  });
});

describe('POST /api/v1/shop/purchase — resgate de item (vai pro baú da conta, sem characterName)', () => {
  it('retorna 404 para item inexistente ou inativo', async () => {
    shopItemsRepository.findById.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'item:2' });

    expect(res.status).toBe(404);
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
  });

  it('rejeita quando não há créditos suficientes', async () => {
    shopItemsRepository.findById.mockResolvedValue({ Id: 2, Name: 'Item', PriceCredits: 100, ItemGroup: 14, ItemIndex: 0, ItemLevel: 0, Quantity: 1, Active: true });
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: Buffer.from(EMPTY_WAREHOUSE), vaultId: 0 });
    accountsRepository.debitCash.mockResolvedValue(false);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'item:2' });

    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(warehouseRepository.updateItems).not.toHaveBeenCalled();
  });

  it('rejeita resgate se a conta estiver online no jogo', async () => {
    shopItemsRepository.findById.mockResolvedValue({ Id: 2, Name: 'Item', PriceCredits: 100, ItemGroup: 14, ItemIndex: 0, ItemLevel: 0, Quantity: 1, Active: true });
    accountsRepository.isAccountOnline.mockResolvedValue(true);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'item:2' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CHARACTER_ONLINE');
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
    expect(warehouseRepository.ensureRowAndGetItems).not.toHaveBeenCalled();
  });

  it('insere o item no baú (slot 0-119) sem pedir characterName, gravando no VaultID real da linha existente', async () => {
    shopItemsRepository.findById.mockResolvedValue({ Id: 2, Name: 'Bundle', PriceCredits: 100, ItemGroup: 14, ItemIndex: 5, ItemLevel: 1, Quantity: 10, Active: true });
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    accountsRepository.debitCash.mockResolvedValue(true);
    // VaultID não-zero de propósito — regressão do bug em que o código
    // assumia VaultID=0 e gravava no lugar errado (ou duplicava a linha).
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: Buffer.from(EMPTY_WAREHOUSE), vaultId: 7 });
    warehouseRepository.updateItems.mockResolvedValue(true);
    itemRedemptionsRepository.create.mockResolvedValue();

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'item:2' });

    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('characterName');
    expect(res.body.slot).toBeGreaterThanOrEqual(0);
    expect(res.body.slot).toBeLessThan(120);

    const [savedAccountId, savedVaultId, savedBuffer] = warehouseRepository.updateItems.mock.calls[0];
    expect(savedAccountId).toBe('player1');
    expect(savedVaultId).toBe(7); // usa o VaultID real da linha, não um fixo
    const slotOffset = res.body.slot * 16;
    expect(savedBuffer[slotOffset]).not.toBe(0xff); // slot deixou de estar vazio
    expect(itemRedemptionsRepository.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ characterName: expect.anything() }),
    );
  });

  it.each([
    ['item:2', () => shopItemsRepository.findById.mockResolvedValue({ Id: 2, Name: 'Item', PriceCredits: 100, ItemGroup: 14, ItemIndex: 5, ItemLevel: 1, Quantity: 1, Active: true })],
    ['bundle:2', () => shopBundlesRepository.findById.mockResolvedValue({
      Id: 2, Name: 'Pacote', PriceCredits: 100, Active: true,
      Items: [{ ItemId: 1, ItemName: 'Item', ComponentQuantity: 2, ItemGroup: 14, ItemIndex: 5, ItemLevel: 1, ItemQuantity: 1 }],
    })],
  ])('%s: baú mudou entre a leitura e a escrita → 409 e estorna o Cash', async (catalogId, mockProduct) => {
    mockProduct();
    const readItems = Buffer.from(EMPTY_WAREHOUSE);
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    accountsRepository.debitCash.mockResolvedValue(true);
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: readItems, vaultId: 0 });
    warehouseRepository.updateItems.mockResolvedValue(false);

    const res = await request(app).post('/api/v1/shop/purchase').set('Authorization', authHeader()).send({ catalogId });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('WAREHOUSE_CHANGED');
    expect(warehouseRepository.updateItems.mock.calls[0][3]).toBe(readItems);
    expect(accountsRepository.creditCash).toHaveBeenCalledWith('player1', 100);
    expect(itemRedemptionsRepository.create).not.toHaveBeenCalled();
  });

  it('rejeita com baú cheio SEM debitar créditos (checagem é antes do débito)', async () => {
    shopItemsRepository.findById.mockResolvedValue({ Id: 2, Name: 'Item', PriceCredits: 100, ItemGroup: 14, ItemIndex: 0, ItemLevel: 0, Quantity: 1, Active: true });
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: Buffer.from(FULL_WAREHOUSE), vaultId: 0 });

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'item:2' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('WAREHOUSE_FULL');
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
    expect(accountsRepository.creditCash).not.toHaveBeenCalled();
    expect(itemRedemptionsRepository.create).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/shop/purchase — resgate de pacote (bundle, vai pro baú da conta, sem characterName)', () => {
  it('retorna 404 para pacote inexistente ou inativo', async () => {
    shopBundlesRepository.findById.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'bundle:5' });

    expect(res.status).toBe(404);
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
  });

  it('rejeita quando não há créditos suficientes', async () => {
    shopBundlesRepository.findById.mockResolvedValue(makeBundleFixture());
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: Buffer.from(EMPTY_WAREHOUSE), vaultId: 0 });
    accountsRepository.debitCash.mockResolvedValue(false);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'bundle:5' });

    expect(res.status).toBe(402);
    expect(res.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(warehouseRepository.updateItems).not.toHaveBeenCalled();
  });

  it('rejeita resgate de pacote se a conta estiver online no jogo', async () => {
    shopBundlesRepository.findById.mockResolvedValue(makeBundleFixture());
    accountsRepository.isAccountOnline.mockResolvedValue(true);

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'bundle:5' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CHARACTER_ONLINE');
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
  });

  it('insere todos os itens do pacote (2 Jewel Pack + 3 Kundun Box) em slots distintos do baú', async () => {
    shopBundlesRepository.findById.mockResolvedValue(makeBundleFixture());
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    accountsRepository.debitCash.mockResolvedValue(true);
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: Buffer.from(EMPTY_WAREHOUSE), vaultId: 0 });
    warehouseRepository.updateItems.mockResolvedValue(true);
    bundleRedemptionsRepository.create.mockResolvedValue();

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'bundle:5' });

    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('characterName');
    expect(res.body.slots).toHaveLength(5); // 2 + 3
    expect(new Set(res.body.slots).size).toBe(5); // slots distintos
    for (const slot of res.body.slots) {
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(slot).toBeLessThan(120);
    }

    // Debita o preço do PACOTE (900), não a soma de itens individuais.
    expect(accountsRepository.debitCash).toHaveBeenCalledWith('player1', 900);
    // Uma única linha de resgate para a compra inteira do pacote.
    expect(bundleRedemptionsRepository.create).toHaveBeenCalledTimes(1);
    expect(bundleRedemptionsRepository.create).toHaveBeenCalledWith({
      accountId: 'player1',
      bundleId: 5,
      priceCredits: 900,
    });
  });

  it('rejeita sem debitar créditos se faltar espaço para TODOS os itens do pacote', async () => {
    shopBundlesRepository.findById.mockResolvedValue(makeBundleFixture());
    accountsRepository.isAccountOnline.mockResolvedValue(false);
    // Só 3 slots livres no baú, mas o pacote precisa de 5 (2 + 3).
    warehouseRepository.ensureRowAndGetItems.mockResolvedValue({ items: warehouseWithFreeSlots([0, 1, 2]), vaultId: 0 });

    const res = await request(app)
      .post('/api/v1/shop/purchase')
      .set('Authorization', authHeader())
      .send({ catalogId: 'bundle:5' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('WAREHOUSE_FULL');
    expect(accountsRepository.debitCash).not.toHaveBeenCalled();
    expect(accountsRepository.creditCash).not.toHaveBeenCalled();
    expect(warehouseRepository.updateItems).not.toHaveBeenCalled();
    expect(bundleRedemptionsRepository.create).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/shop/credits e /shop/history', () => {
  it('retorna o saldo de Cash da conta', async () => {
    accountsRepository.findByUsername.mockResolvedValue({ cash: 4200 });
    const res = await request(app).get('/api/v1/shop/credits').set('Authorization', authHeader());
    expect(res.status).toBe(200);
    expect(res.body.cash).toBe(4200);
  });

  it('retorna o histórico paginado', async () => {
    shopHistoryRepository.findByAccount.mockResolvedValue({ items: [], total: 0 });
    const res = await request(app).get('/api/v1/shop/history').set('Authorization', authHeader());
    expect(res.status).toBe(200);
    expect(shopHistoryRepository.findByAccount).toHaveBeenCalledWith('player1', { page: 1, limit: 20 });
  });
});

describe('POST /api/v1/shop/payment/webhook/:secret', () => {
  it('rejeita segredo incorreto com 404', async () => {
    const res = await request(app).post('/api/v1/shop/payment/webhook/segredo-errado').send({ pix: [] });
    expect(res.status).toBe(404);
  });

  it('credita Cash quando a cobrança é confirmada como CONCLUIDA e ainda não processada', async () => {
    efiClient.getChargeStatus.mockResolvedValue({ status: 'CONCLUIDA' });
    pixChargesRepository.findByTxId.mockResolvedValue({ AccountId: 'player1', CreditsAmount: 1000 });
    pixChargesRepository.markPaidAndCredit.mockResolvedValue({ credited: true, accountId: 'player1', creditsAmount: 1000 });

    const res = await request(app)
      .post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`)
      .send({ pix: [{ txid: 'abc123' }] });

    expect(res.status).toBe(200);
    expect(pixChargesRepository.markPaidAndCredit).toHaveBeenCalledWith('abc123');
  });

  it('não credita de novo se o txid já foi processado (idempotência)', async () => {
    efiClient.getChargeStatus.mockResolvedValue({ status: 'CONCLUIDA' });
    pixChargesRepository.findByTxId.mockResolvedValue({ AccountId: 'player1', CreditsAmount: 1000 });
    pixChargesRepository.markPaidAndCredit.mockResolvedValue({ credited: false }); // já estava pago

    const res = await request(app)
      .post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`)
      .send({ pix: [{ txid: 'abc123' }] });

    expect(res.status).toBe(200);
    expect(auditLog.record).not.toHaveBeenCalledWith(expect.objectContaining({ eventType: 'shop.pix_payment_confirmed' }));
  });

  it('não credita se a reconsulta na Efí não confirma pagamento', async () => {
    efiClient.getChargeStatus.mockResolvedValue({ status: 'ATIVA' });

    const res = await request(app)
      .post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`)
      .send({ pix: [{ txid: 'abc123' }] });

    expect(res.status).toBe(200);
    expect(pixChargesRepository.markPaidAndCredit).not.toHaveBeenCalled();
  });

  it('aceita o sufixo /pix que a Efí acrescenta à URL cadastrada', async () => {
    efiClient.getChargeStatus.mockResolvedValue({ status: 'CONCLUIDA' });
    pixChargesRepository.findByTxId.mockResolvedValue({ AccountId: 'player1', CreditsAmount: 1000 });
    pixChargesRepository.markPaidAndCredit.mockResolvedValue({ credited: true, accountId: 'player1', creditsAmount: 1000 });

    const res = await request(app)
      .post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}/pix`)
      .send({ pix: [{ txid: 'abc123' }] });

    expect(res.status).toBe(200);
    expect(pixChargesRepository.markPaidAndCredit).toHaveBeenCalledWith('abc123');
  });

  it('/pix com segredo incorreto também responde 404', async () => {
    const res = await request(app).post('/api/v1/shop/payment/webhook/segredo-errado/pix').send({ pix: [] });
    expect(res.status).toBe(404);
  });

  it('responde 200 à notificação de teste do cadastro do webhook (sem pix)', async () => {
    const res = await request(app).post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`).send({ evento: 'teste_webhook' });
    expect(res.status).toBe(200);
    expect(efiClient.getChargeStatus).not.toHaveBeenCalled();
  });
});

describe('gold de presente', () => {
  const GIFT_CODE = 'MUPRO-ABCD-EFGH-JKMN-PQRS';

  describe('POST /api/v1/shop/purchase com gift', () => {
    it('cria cobrança de presente com chave, sem devolver a chave', async () => {
      creditPackagesRepository.findById.mockResolvedValue({ Id: 1, Name: '1000', PriceCents: 1000, CreditsAmount: 1000, Active: true });
      efiClient.createImmediateCharge.mockResolvedValue({ txid: 'abc123', pixCopiaECola: '000201', qrCodeImage: 'data:x' });
      pixChargesRepository.create.mockResolvedValue();

      const res = await request(app)
        .post('/api/v1/shop/purchase')
        .set('Authorization', authHeader())
        .send({ catalogId: 'credit:1', gift: true });

      expect(res.status).toBe(201);
      expect(res.body).toEqual(expect.objectContaining({ type: 'pix_charge', txid: 'abc123', gift: true }));
      const created = pixChargesRepository.create.mock.calls[0][0];
      expect(created.giftCode).toMatch(/^MUPRO(-[2-9A-HJKMNP-Z]{4}){4}$/);
      expect(JSON.stringify(res.body)).not.toContain(created.giftCode);
      // Auditoria só com o final da chave.
      const audit = auditLog.record.mock.calls.find(([e]) => e.eventType === 'shop.pix_charge_created')[0];
      expect(audit.details).toEqual(expect.objectContaining({ gift: true, codeHint: created.giftCode.slice(-4) }));
      expect(JSON.stringify(audit)).not.toContain(created.giftCode);
    });

    it('compra para si continua sem chave (gift=false)', async () => {
      creditPackagesRepository.findById.mockResolvedValue({ Id: 1, Name: '1000', PriceCents: 1000, CreditsAmount: 1000, Active: true });
      efiClient.createImmediateCharge.mockResolvedValue({ txid: 'abc123', pixCopiaECola: '000201', qrCodeImage: 'data:x' });

      const res = await request(app).post('/api/v1/shop/purchase').set('Authorization', authHeader()).send({ catalogId: 'credit:1' });

      expect(res.status).toBe(201);
      expect(res.body.gift).toBe(false);
      expect(pixChargesRepository.create.mock.calls[0][0].giftCode).toBeNull();
    });

    it('recusa presente fora de pacote de gold', async () => {
      const res = await request(app)
        .post('/api/v1/shop/purchase')
        .set('Authorization', authHeader())
        .send({ catalogId: 'vip:1', gift: true });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('GIFT_NOT_SUPPORTED');
      expect(vipPlansRepository.findById).not.toHaveBeenCalled();
    });
  });

  describe('webhook de cobrança de presente', () => {
    beforeEach(() => {
      efiClient.getChargeStatus.mockResolvedValue({ status: 'CONCLUIDA' });
      pixChargesRepository.findByTxId.mockResolvedValue({ Id: 9, AccountId: 'player1', CreditsAmount: 1000, IsGift: true });
      pixChargesRepository.markPaidAndCredit.mockResolvedValue({ credited: true, accountId: 'player1', creditsAmount: 1000, isGift: true });
      giftCodesRepository.findByPixChargeId.mockResolvedValue({ Id: 3, Code: GIFT_CODE, CreditsAmount: 1000, Status: 'available' });
      accountsRepository.findByUsername.mockResolvedValue({ username: 'player1', email: 'p1@example.com' });
      emailService.sendGiftCodeEmail.mockResolvedValue();
    });

    it('libera a chave e manda o e-mail para o comprador', async () => {
      const res = await request(app)
        .post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`)
        .send({ pix: [{ txid: 'abc123' }] });

      expect(res.status).toBe(200);
      expect(emailService.sendGiftCodeEmail).toHaveBeenCalledWith('p1@example.com', { code: GIFT_CODE, creditsAmount: 1000 });
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'shop.gift_code_paid', details: expect.objectContaining({ codeHint: 'PQRS' }) }),
      );
      expect(auditLog.record).not.toHaveBeenCalledWith(expect.objectContaining({ eventType: 'shop.pix_payment_confirmed' }));
    });

    it('falha de SMTP não derruba o webhook (chave já liberada)', async () => {
      emailService.sendGiftCodeEmail.mockRejectedValue(new Error('smtp down'));

      const res = await request(app)
        .post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`)
        .send({ pix: [{ txid: 'abc123' }] });

      expect(res.status).toBe(200);
    });

    it('webhook repetido não reenvia e-mail', async () => {
      pixChargesRepository.markPaidAndCredit.mockResolvedValue({ credited: false });

      await request(app).post(`/api/v1/shop/payment/webhook/${WEBHOOK_SECRET}`).send({ pix: [{ txid: 'abc123' }] });

      expect(emailService.sendGiftCodeEmail).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/shop/charges/:txid', () => {
    const TXID = 'a'.repeat(30);

    it('presente pago devolve a chave ao dono', async () => {
      pixChargesRepository.findByTxId.mockResolvedValue({
        Id: 9, TxId: TXID, AccountId: 'player1', Status: 'paid', IsGift: true, AmountCents: 1000, CreditsAmount: 1000,
      });
      giftCodesRepository.findByPixChargeId.mockResolvedValue({ Code: GIFT_CODE, Status: 'available' });

      const res = await request(app).get(`/api/v1/shop/charges/${TXID}`).set('Authorization', authHeader());

      expect(res.status).toBe(200);
      expect(res.body).toEqual(expect.objectContaining({ status: 'paid', gift: true, giftCode: { code: GIFT_CODE, status: 'available' } }));
    });

    it('presente pendente não devolve chave', async () => {
      pixChargesRepository.findByTxId.mockResolvedValue({ Id: 9, TxId: TXID, AccountId: 'player1', Status: 'pending', IsGift: true });

      const res = await request(app).get(`/api/v1/shop/charges/${TXID}`).set('Authorization', authHeader());

      expect(res.status).toBe(200);
      expect(res.body.giftCode).toBeNull();
      expect(giftCodesRepository.findByPixChargeId).not.toHaveBeenCalled();
    });

    it('cobrança de outra conta responde 404', async () => {
      pixChargesRepository.findByTxId.mockResolvedValue({ Id: 9, TxId: TXID, AccountId: 'outro', Status: 'paid', IsGift: true });

      const res = await request(app).get(`/api/v1/shop/charges/${TXID}`).set('Authorization', authHeader());

      expect(res.status).toBe(404);
      expect(giftCodesRepository.findByPixChargeId).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/shop/gift-codes', () => {
    it('lista as chaves do comprador com a janela de expiração da cobrança', async () => {
      giftCodesRepository.findByBuyer.mockResolvedValue({ items: [{ id: 1, code: GIFT_CODE, status: 'available' }], total: 1 });

      const res = await request(app).get('/api/v1/shop/gift-codes').set('Authorization', authHeader());

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ page: 1, limit: 20, total: 1, items: [{ id: 1, code: GIFT_CODE, status: 'available' }] });
      expect(giftCodesRepository.findByBuyer).toHaveBeenCalledWith(
        'player1',
        expect.objectContaining({ awaitingWindowSeconds: expect.any(Number) }),
      );
    });
  });

  describe('POST /api/v1/shop/gift-codes/redeem', () => {
    it('resgata normalizando o que foi digitado', async () => {
      giftCodesRepository.redeem.mockResolvedValue({ redeemed: true, id: 3, creditsAmount: 1000 });

      const res = await request(app)
        .post('/api/v1/shop/gift-codes/redeem')
        .set('Authorization', authHeader('player2'))
        .send({ code: ' abcd-efgh-jkmn-pqrs ' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ type: 'gift_code_redeemed', creditsAmount: 1000 });
      expect(giftCodesRepository.redeem).toHaveBeenCalledWith(GIFT_CODE, 'player2');
    });

    it('chave já resgatada → 409', async () => {
      giftCodesRepository.redeem.mockResolvedValue({ redeemed: false });
      giftCodesRepository.findStatusByCode.mockResolvedValue('redeemed');

      const res = await request(app)
        .post('/api/v1/shop/gift-codes/redeem')
        .set('Authorization', authHeader('player2'))
        .send({ code: GIFT_CODE });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('GIFT_CODE_ALREADY_REDEEMED');
    });

    it.each(['awaiting_payment', 'cancelled', null])('chave %s → 404 GIFT_CODE_INVALID', async (status) => {
      giftCodesRepository.redeem.mockResolvedValue({ redeemed: false });
      giftCodesRepository.findStatusByCode.mockResolvedValue(status);

      const res = await request(app)
        .post('/api/v1/shop/gift-codes/redeem')
        .set('Authorization', authHeader('player2'))
        .send({ code: GIFT_CODE });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('GIFT_CODE_INVALID');
      expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'shop.gift_code_redeemed', success: false }));
    });

    it('texto que nem parece chave não consulta o banco', async () => {
      const res = await request(app)
        .post('/api/v1/shop/gift-codes/redeem')
        .set('Authorization', authHeader('player2'))
        .send({ code: 'qualquer coisa' });

      expect(res.status).toBe(404);
      expect(giftCodesRepository.redeem).not.toHaveBeenCalled();
    });

    it('exige login', async () => {
      const res = await request(app).post('/api/v1/shop/gift-codes/redeem').send({ code: GIFT_CODE });
      expect(res.status).toBe(401);
    });
  });
});
