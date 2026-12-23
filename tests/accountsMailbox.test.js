// Texto do SQL de "mesma caixa de e-mail" — os testes de rota mockam o repositório.
jest.mock('../src/db/pool', () => ({
  sql: { VarChar: jest.fn(() => 'VarChar'), NVarChar: jest.fn(() => 'NVarChar') },
  getPool: jest.fn(),
}));

const { getPool } = require('../src/db/pool');
const accountsRepository = require('../src/db/accountsRepository');

function mockPool(recordset) {
  const inputs = {};
  const req = {
    input: (name, type, value) => {
      inputs[name] = value;
      return req;
    },
    query: jest.fn().mockResolvedValue({ recordset }),
  };
  getPool.mockReturnValue({ request: () => req });
  return { inputs, sqlText: () => req.query.mock.calls[0][0] };
}

const GMAIL_SQL =
  "(SUBSTRING(mail_addr, CHARINDEX('@', mail_addr) + 1, 50) IN ('gmail.com', 'googlemail.com') AND " +
  "REPLACE(LEFT(mail_addr, CHARINDEX('+', REPLACE(mail_addr, '@', '+') + '+') - 1), '.', '') = @mailboxLocal)";

test('isMailboxTaken: Gmail compara a caixa sem pontos', async () => {
  const { inputs, sqlText } = mockPool([{ username: 'a' }]);
  await expect(accountsRepository.isMailboxTaken('J.oao@gmail.com')).resolves.toBe(true);
  expect(inputs.mailboxLocal).toBe('joao');
  expect(sqlText()).toContain(GMAIL_SQL);
});

test('isMailboxTaken: demais provedores comparam o e-mail inteiro', async () => {
  const { inputs, sqlText } = mockPool([]);
  await expect(accountsRepository.isMailboxTaken('j.oao@outlook.com')).resolves.toBe(false);
  expect(inputs.email).toBe('j.oao@outlook.com');
  expect(sqlText()).toMatch(/WHERE mail_addr = @email$/);
});

test('createAccount: mesma checagem dentro da transação, com lock por caixa e e-mail salvo como digitado', async () => {
  const { inputs, sqlText } = mockPool([{ created: true }]);
  await accountsRepository.createAccount({ username: 'a', plainPassword: 'x', email: 'J.oao@gmail.com', passwordHash: 'h' });
  expect(inputs.lockResource).toBe('mu-api:register-email:joao@gmail.com');
  expect(inputs.email).toBe('J.oao@gmail.com');
  expect(sqlText()).toContain(`IF EXISTS (SELECT 1 FROM MEMB_INFO WHERE ${GMAIL_SQL})`);
});
