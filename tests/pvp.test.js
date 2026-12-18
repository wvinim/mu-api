const request = require('supertest');

jest.mock('../src/db/pvpRepository');

const app = require('../src/app');
const pvpRepository = require('../src/db/pvpRepository');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GET /api/v1/pvp/ranking', () => {
  const ok = (extra = {}) => ({
    items: [{ rank: '1', name: 'Hero1', classCode: 16, wins: 3 }],
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    ...extra,
  });

  it('público; padrão = mês corrente; cacheia', async () => {
    pvpRepository.findPvpRanking.mockResolvedValue(ok());

    const res1 = await request(app).get('/api/v1/pvp/ranking');
    const res2 = await request(app).get('/api/v1/pvp/ranking');

    expect(res1.status).toBe(200);
    expect(res1.body).toEqual({
      previous: false,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      items: [{ rank: '1', name: 'Hero1', classCode: 16, wins: 3 }],
    });
    expect(res2.body).toEqual(res1.body);
    expect(pvpRepository.findPvpRanking).toHaveBeenCalledTimes(1);
    expect(pvpRepository.findPvpRanking).toHaveBeenCalledWith({ previous: false });
  });

  it('previous=true usa outro cache e devolve o mês passado', async () => {
    pvpRepository.findPvpRanking.mockResolvedValue(ok({ periodStart: '2026-11-01', periodEnd: '2026-11-30' }));

    const res = await request(app).get('/api/v1/pvp/ranking?previous=true');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ previous: true, periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    expect(pvpRepository.findPvpRanking).toHaveBeenCalledWith({ previous: true });
  });

  it('rejeita previous inválido', async () => {
    expect((await request(app).get('/api/v1/pvp/ranking?previous=talvez')).status).toBe(400);
    expect(pvpRepository.findPvpRanking).not.toHaveBeenCalled();
  });
});
