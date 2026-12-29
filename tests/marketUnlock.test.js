process.env.RATE_LIMIT_MARKET_WRITE_MAX = '1000';
process.env.MARKET_ENABLED = 'true';
process.env.MARKET_MIN_RESETS = '40';

const request = require('supertest');

jest.mock('../src/db/marketRepository');
jest.mock('../src/db/accountsRepository');
jest.mock('../src/db/charactersRepository');
jest.mock('../src/db/auditLogRepository');

const app = require('../src/app');
const env = require('../src/config/env');
const marketRepository = require('../src/db/marketRepository');
const charactersRepository = require('../src/db/charactersRepository');
const tokenService = require('../src/services/tokenService');
const { makeItemBytes, makeVault } = require('./helpers/marketItems');

const auth = `Bearer ${tokenService.issueAccessToken({ username: 'player1' })}`;
const HELM = makeItemBytes({ group: 7, index: 1, level: 9, exc: 0x21, luck: true, serial: 777 });

function listing(sellerAccount) {
  return {
    id: '42', itemBytes: HELM, itemGroup: 7, itemIndex: 1, itemName: 'Dragon Helm', width: 2, height: 2,
    price: 100, createdAt: new Date(), expiresAt: new Date(), sellerAccount, status: 'active', expired: 0,
  };
}

const post = (path, body = {}) => request(app).post(`/api/v1${path}`).set('Authorization', auth).send(body);

beforeEach(() => {
  jest.clearAllMocks();
  env.market.minResets = 40;
  marketRepository.findVault.mockResolvedValue({ vaultId: 0, items: makeVault({ 0: HELM }), stored: false });
  marketRepository.createListing.mockResolvedValue({ Result: 0, ListingId: '99' });
  marketRepository.buyListing.mockResolvedValue({ Result: 0, Price: 100, SellerReceived: 90 });
  marketRepository.returnListing.mockResolvedValue({ Result: 0 });
  marketRepository.renewListing.mockResolvedValue({ Result: 0 });
});

const ACTIONS = [
  ['anunciar', 'createListing', 'player2', () => post('/market/listings', { vaultId: 0, slot: 0, price: 100 }), 201],
  ['comprar', 'buyListing', 'player2', () => post('/market/listings/42/buy', { vaultId: 0 }), 200],
  ['renovar', 'renewListing', 'player1', () => post('/market/listings/42/renew'), 200],
];

describe.each(ACTIONS)('trava do mercado: %s', (_name, procedure, seller, call, okStatus) => {
  beforeEach(() => marketRepository.findListingById.mockResolvedValue(listing(seller)));

  it('39 resets: 403 MARKET_LOCKED e nada é gravado', async () => {
    charactersRepository.findMaxTotalResets.mockResolvedValue(39);
    const res = await call();
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MARKET_LOCKED');
    expect(marketRepository[procedure]).not.toHaveBeenCalled();
  });

  it('40 resets: liberado', async () => {
    charactersRepository.findMaxTotalResets.mockResolvedValue(40);
    const res = await call();
    expect(res.status).toBe(okStatus);
    expect(marketRepository[procedure]).toHaveBeenCalledTimes(1);
  });

  it('MARKET_MIN_RESETS=0: liberado sem consultar personagens', async () => {
    env.market.minResets = 0;
    const res = await call();
    expect(res.status).toBe(okStatus);
    expect(charactersRepository.findMaxTotalResets).not.toHaveBeenCalled();
  });
});

it('retirar o próprio item funciona com a conta travada', async () => {
  charactersRepository.findMaxTotalResets.mockResolvedValue(0);
  marketRepository.findListingById.mockResolvedValue(listing('player1'));
  const res = await post('/market/listings/42/return', { vaultId: 0 });
  expect(res.status).toBe(200);
  expect(marketRepository.returnListing).toHaveBeenCalledTimes(1);
});

it('ver os anúncios funciona com a conta travada', async () => {
  charactersRepository.findMaxTotalResets.mockResolvedValue(0);
  marketRepository.findListingById.mockResolvedValue(listing('player2'));
  const res = await request(app).get('/api/v1/market/listings/42').set('Authorization', auth);
  expect(res.status).toBe(200);
});

it('GET /market/unlock mostra quanto falta', async () => {
  charactersRepository.findMaxTotalResets.mockResolvedValue(12);
  const res = await request(app).get('/api/v1/market/unlock').set('Authorization', auth);
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ minResets: 40, resets: 12, unlocked: false });
});
