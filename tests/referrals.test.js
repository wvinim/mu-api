// Sistema de indicação por cupom — docs/SECTION_16_REFERRALS.md.
process.env.RATE_LIMIT_PURCHASE_MAX = '1000';
process.env.RATE_LIMIT_COUPON_CHECK_MAX = '1000';
process.env.ADMIN_USERNAMES = 'adminuser';
const SECRET = 'test-webhook-secret';
process.env.EFI_WEBHOOK_SECRET = SECRET;

const request = require('supertest');

jest.mock('../src/db/referralsRepository');
jest.mock('../src/db/commissionPayoutsRepository');
jest.mock('../src/db/influencerRequestsRepository');
jest.mock('../src/db/campaignsRepository');
jest.mock('../src/db/creditPackagesRepository');
jest.mock('../src/db/pixChargesRepository');
jest.mock('../src/db/accountsRepository');
jest.mock('../src/db/accountTokensRepository');
jest.mock('../src/db/auditLogRepository');
jest.mock('../src/services/efiClient');
jest.mock('../src/services/emailService');

const app = require('../src/app');
const referrals = require('../src/db/referralsRepository');
const requests = require('../src/db/influencerRequestsRepository');
const payouts = require('../src/db/commissionPayoutsRepository');
const { lastClosedMonth } = require('../src/controllers/referralsController');
const campaigns = require('../src/db/campaignsRepository');
const packages = require('../src/db/creditPackagesRepository');
const charges = require('../src/db/pixChargesRepository');
const accounts = require('../src/db/accountsRepository');
const accountTokens = require('../src/db/accountTokensRepository');
const auditLog = require('../src/db/auditLogRepository');
const efiClient = require('../src/services/efiClient');
const referralService = require('../src/services/referralService');
const tokenService = require('../src/services/tokenService');

const SETTINGS = {
  enabled: true, signupBonusCredits: 30, purchaseBonusPercent: 10, defaultCommissionPercent: 10, minPayoutCents: 5000,
};
const PLAYER = { code: 'joao', name: 'joao', ownerAccount: 'joao', kind: 'player', commissionPercent: null, active: true };
const INFLUENCER = { ...PLAYER, code: 'canalx', ownerAccount: 'canalx', kind: 'influencer', commissionPercent: 20 };

const auth = (username = 'player1') => `Bearer ${tokenService.issueAccessToken({ username })}`;
const api = (method, path, username) => request(app)[method](`/api/v1${path}`).set('Authorization', auth(username));

function useCoupons(...list) {
  referrals.findCoupon.mockImplementation(async (code) => list.find((c) => c.code === code) || null);
}

beforeEach(() => {
  jest.resetAllMocks();
  referralService.clearSettingsCache();
  referrals.getSettings.mockResolvedValue({ ...SETTINGS });
  useCoupons(PLAYER, INFLUENCER);
  packages.findById.mockResolvedValue({ Id: 2, Name: '15% BÔNUS', PriceCents: 3000, CreditsAmount: 210, Active: true });
  efiClient.createImmediateCharge.mockResolvedValue({ txid: 'tx1', pixCopiaECola: '000', qrCodeImage: 'data:' });
});

describe('compra de gold com cupom', () => {
  const buy = (body, username) => api('post', '/shop/purchase', username).send({ catalogId: 'credit:2', ...body });

  it.each([
    [90, 1500, 9, 150],
    [210, 3000, 21, 300],
    [340, 4500, 34, 450],
  ])('pacote de %i gold: bônus e comissão arredondados para baixo', async (credits, cents, tenPercent, tenPercentCents) => {
    const input = { username: 'player1', creditsAmount: credits, amountCents: cents };
    await expect(referralService.quotePurchase({ code: 'joao', ...input })).resolves.toEqual({
      couponCode: 'joao', bonusCredits: tenPercent, commissionOwner: 'joao', commissionKind: 'gold', commissionAmount: tenPercent,
    });
    await expect(referralService.quotePurchase({ code: 'canalx', ...input })).resolves.toEqual({
      couponCode: 'canalx', bonusCredits: tenPercent, commissionOwner: 'canalx', commissionKind: 'pix', commissionAmount: tenPercentCents * 2,
    });
  });

  it('grava bônus e comissão na cobrança; o valor do Pix não muda', async () => {
    const res = await buy({ coupon: ' JOAO ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ amountCents: 3000, creditsAmount: 210, bonusCredits: 21 });
    expect(charges.create).toHaveBeenCalledWith(
      expect.objectContaining({ creditsAmount: 210, amountCents: 3000, couponCode: 'joao', bonusCredits: 21, commissionOwner: 'joao', commissionAmount: 21 }),
    );
    expect(charges.create.mock.calls[0][0].buyerIp).toBeTruthy();
  });

  it('sem cupom: a cobrança é gravada como antes', async () => {
    const res = await buy({});
    expect(res.status).toBe(201);
    expect(res.body.bonusCredits).toBe(0);
    expect(charges.create).toHaveBeenCalledWith({
      accountId: 'player1', packageId: 2, txid: 'tx1', amountCents: 3000, creditsAmount: 210, giftCode: null,
    });
    expect(referrals.findCoupon).not.toHaveBeenCalled();
  });

  it('campanha sem dono dá o bônus e não gera comissão', async () => {
    useCoupons({ ...INFLUENCER, ownerAccount: null });
    await buy({ coupon: 'canalx' });
    expect(charges.create).toHaveBeenCalledWith(expect.objectContaining({ bonusCredits: 21, commissionOwner: null, commissionAmount: null }));
  });

  it.each([
    ['inexistente', { coupon: 'nada' }, 'player1', 'COUPON_INVALID'],
    ['próprio (sem diferenciar maiúsculas)', { coupon: 'joao' }, 'JOAO', 'COUPON_OWN'],
    ['em presente', { coupon: 'joao', gift: true }, 'player1', 'COUPON_NOT_SUPPORTED'],
    ['em plano VIP', { coupon: 'joao', catalogId: 'vip:1' }, 'player1', 'COUPON_NOT_SUPPORTED'],
    ['fora do padrão', { coupon: "x' OR 1=1" }, 'player1', 'VALIDATION_ERROR'],
  ])('cupom %s: recusa antes de gerar o Pix', async (_name, body, username, code) => {
    const res = await buy(body, username);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe(code);
    expect(efiClient.createImmediateCharge).not.toHaveBeenCalled();
    expect(charges.create).not.toHaveBeenCalled();
  });

  it.each([
    ['cupom inativo', () => useCoupons({ ...PLAYER, active: false })],
    ['sistema desligado', () => referrals.getSettings.mockResolvedValue({ ...SETTINGS, enabled: false })],
    ['configuração ilegível', () => referrals.getSettings.mockRejectedValue(new Error('Invalid object name'))],
  ])('%s: recusa antes de gerar o Pix', async (_name, arrange) => {
    arrange();
    const res = await buy({ coupon: 'joao' });
    expect(res.body.error.code).toBe('COUPON_INVALID');
    expect(efiClient.createImmediateCharge).not.toHaveBeenCalled();
  });
});

describe('confirmação do Pix com comissão', () => {
  const CHARGE = {
    Id: 1, AccountId: 'player1', TxId: 'tx1', AmountCents: 3000, CreditsAmount: 210, IsGift: false,
    CouponCode: 'joao', BonusCredits: 21, CommissionOwner: 'joao', CommissionKind: 'gold', CommissionAmount: 21,
  };
  const webhook = () => request(app).post(`/api/v1/shop/payment/webhook/${SECRET}`).send({ pix: [{ txid: 'tx1' }] });

  beforeEach(() => {
    efiClient.getChargeStatus.mockResolvedValue({ status: 'CONCLUIDA' });
    charges.findByTxId.mockResolvedValue({ ...CHARGE });
  });

  it('credita uma vez e audita comprador e dono', async () => {
    charges.markPaidAndCredit.mockResolvedValue({ credited: true, commissionStatus: 'credited' });
    await webhook();
    expect(charges.markPaidAndCredit).toHaveBeenCalledTimes(1);
    const events = auditLog.record.mock.calls.map(([e]) => [e.eventType, e.accountId]);
    expect(events).toEqual([['shop.pix_payment_confirmed', 'player1'], ['referral.commission', 'joao']]);
  });

  it('deadlock: a segunda tentativa mantém a comissão', async () => {
    charges.markPaidAndCredit.mockRejectedValueOnce(new Error('deadlock')).mockResolvedValue({ credited: true, commissionStatus: 'credited' });
    await webhook();
    expect(charges.markPaidAndCredit.mock.calls).toEqual([['tx1'], ['tx1']]);
  });

  it('comissão falhando sempre: o comprador recebe mesmo assim', async () => {
    charges.markPaidAndCredit.mockImplementation(async (_txid, options) => {
      if (!options?.skipCommission) throw new Error('WebCommissions');
      return { credited: true };
    });
    await webhook();
    expect(charges.markPaidAndCredit).toHaveBeenLastCalledWith('tx1', { skipCommission: true });
    expect(auditLog.record).toHaveBeenCalledTimes(1);
    expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'shop.pix_payment_confirmed' }));
  });

  it('cobrança sem comissão: uma tentativa só, como antes', async () => {
    charges.findByTxId.mockResolvedValue({ ...CHARGE, CouponCode: null, BonusCredits: 0, CommissionOwner: null });
    charges.markPaidAndCredit.mockRejectedValue(new Error('banco fora'));
    await webhook();
    expect(charges.markPaidAndCredit).toHaveBeenCalledTimes(1);
  });

  it('webhook repetido não audita de novo', async () => {
    charges.markPaidAndCredit.mockResolvedValue({ credited: false });
    await webhook();
    expect(auditLog.record).not.toHaveBeenCalled();
  });
});

describe('cadastro com cupom', () => {
  const register = () =>
    request(app).post('/api/v1/auth/register').send({ username: 'novo123', password: 'senha123', email: 'novo@gmail.com', ref: 'joao' });
  const confirm = () => request(app).post('/api/v1/auth/confirm-email').send({ token: 'a'.repeat(64) });

  beforeEach(() => {
    accounts.findByUsername.mockResolvedValue(null);
    accounts.isMailboxTaken.mockResolvedValue(false);
    accounts.createAccount.mockResolvedValue({ created: true });
    campaigns.recordReferral.mockResolvedValue(true);
    accountTokens.findValidByHash.mockResolvedValue({ Id: 1, AccountId: 'novo123' });
    accounts.setEmailConfirmed.mockResolvedValue({ confirmed: true, cash: 30, vip: 3, vipEndDate: new Date() });
  });

  it('promete 30 gold; com o sistema desligado, 0', async () => {
    expect((await register()).status).toBe(201);
    expect(campaigns.recordReferral).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'joao', bonusCredits: 30 }));

    referralService.clearSettingsCache();
    referrals.getSettings.mockResolvedValue({ ...SETTINGS, enabled: false });
    expect((await register()).status).toBe(201);
    expect(campaigns.recordReferral).toHaveBeenLastCalledWith(expect.objectContaining({ bonusCredits: 0 }));
  });

  it('entrega o gold junto com o Mega Vip na confirmação do e-mail', async () => {
    campaigns.findSignupBonus.mockResolvedValue(30);
    const res = await confirm();
    expect(accounts.setEmailConfirmed).toHaveBeenCalledWith('novo123', { cash: 30, vipTier: 3, vipDays: 3 });
    expect(res.body.betaBonus).toMatchObject({ cash: 30, vipTier: 3 });
    expect(campaigns.markReferralConfirmed).toHaveBeenCalledWith('novo123');
  });

  it('confirmação repetida não marca nem audita bônus', async () => {
    campaigns.findSignupBonus.mockResolvedValue(30);
    accounts.setEmailConfirmed.mockResolvedValue({ confirmed: false });
    const res = await confirm();
    expect(res.body.betaBonus).toBeNull();
    expect(campaigns.markReferralConfirmed).not.toHaveBeenCalled();
  });

  it('erro ao ler o bônus não impede a confirmação', async () => {
    campaigns.findSignupBonus.mockRejectedValue(new Error('Invalid column name'));
    const res = await confirm();
    expect(res.status).toBe(200);
    expect(accounts.setEmailConfirmed).toHaveBeenCalledWith('novo123', { cash: 0, vipTier: 3, vipDays: 3 });
  });
});

describe('consulta de cupom', () => {
  it('pública: diz só se vale, nunca o dono', async () => {
    const res = await request(app).get('/api/v1/coupons/JOAO');
    expect(res.body).toEqual({ code: 'joao', valid: true });
    expect((await request(app).get('/api/v1/coupons/nada')).body.valid).toBe(false);
  });

  it('config desligada quando a migration não foi aplicada', async () => {
    referrals.getSettings.mockRejectedValue(new Error('Invalid object name'));
    const res = await request(app).get('/api/v1/referrals/config');
    expect(res.status).toBe(200);
    expect(res.body.enabled).toBe(false);
  });
});

describe('meu cupom', () => {
  const create = (code) => api('post', '/referrals/me/coupon').send({ code });

  it('cria em minúsculo, como jogador, na conta logada', async () => {
    referrals.createCoupon.mockResolvedValue('created');
    const res = await create('MeuCanal');
    expect(res.status).toBe(201);
    expect(referrals.createCoupon).toHaveBeenCalledWith({ code: 'meucanal', name: 'player1', ownerAccount: 'player1', kind: 'player' });
  });

  it('comissões filtradas por mês, no horário de Brasília', async () => {
    const result = { items: [], total: 0, totals: { purchases: 0, gold: 0, cents: 0 } };
    referrals.findOwnerCommissions.mockResolvedValue(result);
    const res = await api('get', '/referrals/me/commissions?month=2026-12&page=2');
    expect(res.body).toEqual({ page: 2, limit: 10, ...result });
    expect(referrals.findOwnerCommissions).toHaveBeenLastCalledWith('player1', {
      page: 2,
      limit: 10,
      from: new Date('2026-12-01T03:00:00Z'),
      to: new Date('2027-01-01T03:00:00Z'),
    });

    await api('get', '/referrals/me/commissions');
    expect(referrals.findOwnerCommissions).toHaveBeenLastCalledWith('player1', { page: 1, limit: 10 });
    expect((await api('get', '/referrals/me/commissions?month=2026-13')).status).toBe(400);
  });

  it.each(['player1', 'PLAYER1', 'player_1'])('recusa o próprio login (%s)', async (code) => {
    const res = await create(code);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('COUPON_IS_LOGIN');
    expect(referrals.createCoupon).not.toHaveBeenCalled();
  });

  it('aceita um código que só contém o login', async () => {
    referrals.createCoupon.mockResolvedValue('created');
    expect((await create('player10')).status).toBe(201);
  });

  it.each(['mu-pro', 'suporte_mu', 'ADM', 'admin1', 'g_m'])('recusa o código reservado %s', async (code) => {
    const res = await create(code);
    expect(res.status).toBe(400);
    expect(referrals.createCoupon).not.toHaveBeenCalled();
  });

  it.each([['taken', 'COUPON_TAKEN'], ['owner_has_coupon', 'COUPON_ALREADY_CREATED']])('%s vira 409 %s', async (outcome, code) => {
    referrals.createCoupon.mockResolvedValue(outcome);
    const res = await create('meucanal');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe(code);
  });

  it('sistema desligado: 403', async () => {
    referrals.getSettings.mockResolvedValue({ ...SETTINGS, enabled: false });
    expect((await create('meucanal')).status).toBe(403);
  });
});

describe('admin', () => {
  it('jogador comum não acessa', async () => {
    for (const path of ['settings', 'coupons', 'alerts', 'payouts', 'payouts/pending', 'commissions?owner=canalx', 'requests']) {
      expect((await api('get', `/admin/referrals/${path}`)).status).toBe(403);
    }
    expect((await api('patch', '/admin/referrals/settings').send({ enabled: true })).status).toBe(403);
  });

  it('mudar a configuração vale na hora e fica na auditoria', async () => {
    await request(app).get('/api/v1/referrals/config');
    referrals.getSettings.mockResolvedValue({ ...SETTINGS, purchaseBonusPercent: 20 });
    const res = await api('patch', '/admin/referrals/settings', 'adminuser').send({ purchaseBonusPercent: 20 });
    expect(res.status).toBe(200);
    expect((await request(app).get('/api/v1/referrals/config')).body.purchaseBonusPercent).toBe(20);
    expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'admin.referral_settings_updated' }));
  });

  it('dono precisa existir e é gravado com o login real', async () => {
    accounts.findByUsername.mockResolvedValueOnce(null).mockResolvedValueOnce({ username: 'CanalX' });
    referrals.updateCoupon.mockResolvedValue('updated');
    const patch = () => api('patch', '/admin/referrals/coupons/canalx', 'adminuser').send({ ownerAccount: 'canalx' });
    expect((await patch()).body.error.code).toBe('OWNER_NOT_FOUND');
    expect((await patch()).status).toBe(200);
    expect(referrals.updateCoupon).toHaveBeenCalledWith('canalx', { ownerAccount: 'CanalX' });
  });

  it('comissão acima de 50% é recusada', async () => {
    expect((await api('patch', '/admin/referrals/coupons/joao', 'adminuser').send({ commissionPercent: 51 })).status).toBe(400);
  });
});

describe('admin: pagamento das comissões em reais', () => {
  const month = lastClosedMonth();
  const pay = (body) =>
    api('post', '/admin/referrals/payouts', 'adminuser').send({ ownerAccount: 'canalx', amountCents: 5000, month, ...body });

  it.each([
    ['2027-01-01T02:59:59Z', '2026-11'], // ainda 31/12 em Brasília
    ['2027-01-01T03:00:00Z', '2026-12'],
    ['2027-03-31T12:00:00Z', '2027-02'],
  ])('em %s, o último mês fechado é %s', (now, expected) => {
    expect(lastClosedMonth(new Date(now))).toBe(expected);
  });

  it('lista as pendências com o mês fechado e o mínimo', async () => {
    payouts.findPending.mockResolvedValue([]);
    const res = await api('get', '/admin/referrals/payouts/pending', 'adminuser');
    expect(res.body).toEqual({ month, minPayoutCents: 5000, owners: [] });
    const [closedBefore] = payouts.findPending.mock.calls[0];
    expect(closedBefore.toISOString()).toMatch(/-01T03:00:00\.000Z$/);
  });

  it('marca como pago o valor visto, no nome do admin, e audita', async () => {
    payouts.pay.mockResolvedValue({ id: 7, purchases: 3 });
    const res = await pay({ note: ' Pix 123 ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 7, purchases: 3 });
    expect(payouts.pay).toHaveBeenCalledWith(
      expect.objectContaining({ ownerAccount: 'canalx', amountCents: 5000, month, note: 'Pix 123', paidBy: 'adminuser' }),
    );
    expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'admin.referral_payout_created' }));
  });

  it('segundo clique ou valor diferente: 409, sem auditoria', async () => {
    payouts.pay.mockResolvedValue(null);
    const res = await pay();
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYOUT_CHANGED');
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it('abaixo do mínimo ou mês em aberto: não paga', async () => {
    expect((await pay({ amountCents: 4999 })).body.error.code).toBe('PAYOUT_BELOW_MIN');
    expect((await pay({ month: '2099-01' })).body.error.code).toBe('MONTH_NOT_CLOSED');
    expect(payouts.pay).not.toHaveBeenCalled();
  });

  it('cancelar exige motivo e só vale para comissão pendente', async () => {
    const cancel = (body) => api('post', '/admin/referrals/commissions/9/cancel', 'adminuser').send(body);
    expect((await cancel({})).status).toBe(400);
    payouts.cancelCommission.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await cancel({ reason: 'Pix devolvido' })).status).toBe(200);
    expect(payouts.cancelCommission).toHaveBeenCalledWith(9, 'Pix devolvido');
    expect((await cancel({ reason: 'Pix devolvido' })).body.error.code).toBe('COMMISSION_NOT_PENDING');
  });

  it('jogador comum não paga nem cancela', async () => {
    expect((await api('post', '/admin/referrals/payouts').send({})).status).toBe(403);
    expect((await api('post', '/admin/referrals/commissions/9/cancel').send({ reason: 'teste' })).status).toBe(403);
  });
});

describe('pedido para ser influenciador', () => {
  const BODY = { channelName: ' Canal X ', channelUrl: 'https://youtube.com/@canalx', message: '', acceptTerms: true };
  const send = (body) => api('post', '/referrals/me/influencer', 'joao').send({ ...BODY, ...body });

  beforeEach(() => {
    referrals.findCouponByOwner.mockResolvedValue(PLAYER);
    requests.create.mockResolvedValue(true);
  });

  it('grava o pedido na conta logada', async () => {
    expect((await send()).status).toBe(201);
    expect(requests.create).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'joao', channelName: 'Canal X', channelUrl: BODY.channelUrl, message: null }),
    );
  });

  it.each([
    ['javascript:alert(1)', { channelUrl: 'javascript:alert(1)' }],
    ['link sem http', { channelUrl: 'youtube.com/@canalx' }],
    ['sem aceitar as condições', { acceptTerms: false }],
    ['sem nome', { channelName: ' ' }],
  ])('recusa %s', async (_, body) => {
    expect((await send(body)).status).toBe(400);
    expect(requests.create).not.toHaveBeenCalled();
  });

  it.each([
    [null, 'COUPON_REQUIRED'],
    [{ ...PLAYER, active: false }, 'COUPON_INACTIVE'],
    [INFLUENCER, 'ALREADY_INFLUENCER'],
  ])('cupom %j: %s', async (coupon, code) => {
    referrals.findCouponByOwner.mockResolvedValue(coupon);
    expect((await send()).body.error.code).toBe(code);
    expect(requests.create).not.toHaveBeenCalled();
  });

  it('pedido repetido: 409', async () => {
    requests.create.mockResolvedValue(false);
    expect((await send()).body.error.code).toBe('REQUEST_EXISTS');
  });

  it('o painel diz quando dá para pedir de novo', async () => {
    const mine = async (daysAgo) => {
      const reviewedAt = new Date(Date.now() - daysAgo * 86400000);
      requests.findLatest.mockResolvedValue({ status: 'rejected', reason: 'Canal novo', createdAt: reviewedAt, reviewedAt });
      return (await api('get', '/referrals/me', 'joao')).body.influencerRequest;
    };
    expect(await mine(29)).toMatchObject({ status: 'rejected', reason: 'Canal novo', retryAt: expect.any(String) });
    expect((await mine(31)).retryAt).toBeNull();
  });

  it('admin aprova com o percentual padrão e recusa com motivo, uma vez só', async () => {
    const act = (action, body = {}) => api('post', `/admin/referrals/requests/4/${action}`, 'adminuser').send(body);
    requests.approve.mockResolvedValueOnce('approved').mockResolvedValueOnce('not_pending').mockResolvedValueOnce('no_coupon');
    expect((await act('approve')).status).toBe(200);
    expect(requests.approve).toHaveBeenCalledWith(4, { commissionPercent: null, reviewedBy: 'adminuser' });
    expect((await act('approve')).body.error.code).toBe('REQUEST_NOT_PENDING');
    expect((await act('approve')).body.error.code).toBe('COUPON_REQUIRED');

    requests.reject.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await act('reject', { reason: 'Canal novo' })).status).toBe(200);
    expect(requests.reject).toHaveBeenCalledWith(4, { reason: 'Canal novo', reviewedBy: 'adminuser' });
    expect((await act('reject')).status).toBe(409);
  });

  it('jogador comum não aprova', async () => {
    expect((await api('post', '/admin/referrals/requests/4/approve').send({})).status).toBe(403);
    expect(requests.approve).not.toHaveBeenCalled();
  });
});
