// Texto do SQL do pvpRepository (o pvp.test.js mocka o repositório inteiro).

jest.mock('../src/db/pool', () => ({
  sql: { Int: 'Int' },
  getPool: jest.fn(),
}));

const { getPool } = require('../src/db/pool');
const pvpRepository = require('../src/db/pvpRepository');

function mockPool() {
  const inputs = {};
  const queries = [];
  const req = {
    input: (name, type, value) => {
      inputs[name] = value;
      return req;
    },
    query: jest.fn((text) => {
      queries.push(text);
      return Promise.resolve({
        recordsets: [[{ rank: '1', name: 'Hero1', classCode: 0, wins: 2 }], [{ periodStart: '2026-12-01', periodEnd: '2026-12-31' }]],
      });
    }),
  };
  getPool.mockReturnValue({ request: () => req });
  return { inputs, queries };
}

describe('pvpRepository.findPvpRanking', () => {
  it('mês corrente: view vw_PvPRankingMes, top 30, ordem da posição', async () => {
    const { inputs, queries } = mockPool();

    const result = await pvpRepository.findPvpRanking();

    expect(inputs).toMatchObject({ top: 30, prev: 0 });
    expect(queries[0]).toMatch(/FROM dbo\.vw_PvPRankingMes r WITH \(NOLOCK\)/);
    expect(queries[0]).toMatch(/ORDER BY r\.Posicao;/);
    expect(result).toEqual({
      items: [{ rank: '1', name: 'Hero1', classCode: 0, wins: 2 }],
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
    });
  });

  it('mês anterior: vw_PvPRankingMesAnterior e @prev = 1', async () => {
    const { inputs, queries } = mockPool();

    await pvpRepository.findPvpRanking({ previous: true });

    expect(inputs.prev).toBe(1);
    expect(queries[0]).toMatch(/FROM dbo\.vw_PvPRankingMesAnterior r/);
  });

  it('nunca lê a conta nem a data da última vitória', async () => {
    const { queries } = mockPool();

    await pvpRepository.findPvpRanking();

    expect(queries[0]).not.toMatch(/Conta|UltimaVitoria|AccountID/);
  });

  it('limit acima de 30 vira 30', async () => {
    const { inputs } = mockPool();
    await pvpRepository.findPvpRanking({ limit: 100 });
    expect(inputs.top).toBe(30);
  });
});
