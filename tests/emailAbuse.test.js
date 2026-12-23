// Abuso de cadastro/e-mail: aliases, limites por IP e destino do link de senha.
process.env.RATE_LIMIT_REGISTER_MAX = '2';
process.env.RATE_LIMIT_EMAIL_REQUEST_IP_MAX = '8';
process.env.RATE_LIMIT_FORGOT_PASSWORD_MAX = '3';

const request = require('supertest');

jest.mock('../src/db/accountsRepository');
jest.mock('../src/db/accountTokensRepository');
jest.mock('../src/db/auditLogRepository');
jest.mock('../src/services/emailService');

const app = require('../src/app');
const accountsRepository = require('../src/db/accountsRepository');
const emailService = require('../src/services/emailService');
const { resolveMailbox } = require('../src/utils/emailProviders');

const register = (body) =>
  request(app).post('/api/v1/auth/register').send({ username: 'novo123', password: 'senha123', email: 'novo@gmail.com', ...body });
const forgot = (email) => request(app).post('/api/v1/auth/forgot-password').send({ email });
const resend = (email) => request(app).post('/api/v1/auth/resend-confirmation').send({ email });

beforeEach(() => jest.clearAllMocks());

test.each([
  ['J.o.a.o+1@GoogleMail.com', 'joao@gmail.com'],
  ['jo-a_o@pm.me', 'joao@proton.me'],
  ['jo.ao@outlook.com', 'jo.ao@outlook.com'],
])('resolveMailbox(%s) = %s', (email, address) => {
  expect(resolveMailbox(email).address).toBe(address);
});

test('registro: "+" é recusado e recusas não gastam o limite por IP; contas criadas gastam', async () => {
  accountsRepository.findByUsername.mockResolvedValue(null);
  accountsRepository.isMailboxTaken.mockResolvedValue(false);
  accountsRepository.createAccount.mockResolvedValue({ created: true });

  for (let i = 0; i < 4; i++) {
    const res = await register({ email: `joao+${i}@gmail.com` });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EMAIL_ALIAS_NOT_ALLOWED');
  }
  expect(accountsRepository.createAccount).not.toHaveBeenCalled();

  expect((await register()).status).toBe(201);
  expect((await register()).status).toBe(201);
  const blocked = await register();
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe('TOO_MANY_REQUESTS');
});

test('e-mails vão para o endereço salvo, e grafias equivalentes dividem o mesmo limite', async () => {
  accountsRepository.findAllByEmail.mockResolvedValue([{ username: 'joao', email: 'joao@gmail.com', emailConfirmed: false }]);

  // A collation do banco ignora acento: "gmáil" encontra a conta de "gmail".
  expect((await forgot('joao@gmáil.com')).status).toBe(200);
  expect(emailService.sendPasswordResetEmail).toHaveBeenCalledWith('joao@gmail.com', expect.any(String));
  expect((await forgot('JOAO@gmail.com')).status).toBe(200);
  expect((await forgot('joão@gmail.com')).status).toBe(200);
  expect((await forgot('Joao@gmail.com')).status).toBe(429);

  expect((await resend('joao@gmáil.com')).status).toBe(200);
  expect(emailService.sendConfirmationEmail).toHaveBeenCalledWith('joao@gmail.com', expect.any(String));

  // 5 pedidos até aqui; o limite por IP (8) vale para e-mails diferentes.
  for (let i = 0; i < 3; i++) expect((await forgot(`outro${i}@gmail.com`)).status).toBe(200);
  expect((await forgot('mais-um@gmail.com')).status).toBe(429);
});
