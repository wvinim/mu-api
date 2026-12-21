const AppError = require('../utils/AppError');
const accountsRepository = require('../db/accountsRepository');
const charactersRepository = require('../db/charactersRepository');
const autopickRepository = require('../db/autopickRepository');
const auditLog = require('../db/auditLogRepository');
const { getRole } = require('../services/roleService');
const vipAutopickCatalog = require('../services/vipAutopickCatalog');

async function getMe(req, res, next) {
  try {
    const account = await accountsRepository.findByUsername(req.user.username);
    if (!account) throw new AppError(404, 'NOT_FOUND', 'Conta não encontrada.');

    res.json({
      username: account.username,
      displayName: account.displayName,
      email: account.email,
      role: getRole(account.username),
      emailConfirmed: account.emailConfirmed,
      cash: account.cash,
      vip: account.vip,
      vipStartDate: account.vipStartDate,
      vipEndDate: account.vipEndDate,
      createdAt: account.createdAt,
    });
  } catch (err) {
    next(err);
  }
}

async function updateMe(req, res, next) {
  try {
    const { displayName } = req.body;
    await accountsRepository.updateProfile(req.user.username, { displayName });
    await auditLog.record({
      accountId: req.user.username,
      username: req.user.username,
      eventType: 'account.update_profile',
      success: true,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    res.json({ message: 'Perfil atualizado com sucesso.' });
  } catch (err) {
    next(err);
  }
}

async function getCharacters(req, res, next) {
  try {
    const characters = await charactersRepository.findByAccountId(req.user.username);
    res.json({ characters });
  } catch (err) {
    next(err);
  }
}

async function getSecurityLog(req, res, next) {
  try {
    const { page, limit } = req.query;
    const { items, total } = await auditLog.findByAccount(req.user.username, { page, limit });
    res.json({ page, limit, total, items });
  } catch (err) {
    next(err);
  }
}

/**
 * Retorna a seleção salva independente da tier atual (decisão do
 * usuário: downgrade/expiração do Mega Vip não limpa a seleção — quem
 * decide se usa é o gameserver, olhando a tier no momento). Ver
 * docs/SECTION_9_VIP.md.
 */
async function getAutopick(req, res, next) {
  try {
    const items = await autopickRepository.findByAccount(req.user.username);
    res.json({
      items: items.map((row) => {
        const option = vipAutopickCatalog.findOption(row.ItemGroup, row.ItemIndex, row.ItemLevel);
        return { itemGroup: row.ItemGroup, itemIndex: row.ItemIndex, itemLevel: row.ItemLevel, name: option?.name ?? null };
      }),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * A seleção do autopick passou para dentro do jogo em 2026-12-21 (janela
 * Recursos > Autopicker, GameServer /pick set, que grava MEMB_AUTOPICK_ITEMS
 * e troca a lista na hora). O PUT fica respondendo 410 para um site antigo
 * em cache mostrar o motivo em vez de um erro genérico.
 */
function updateAutopick(req, res, next) {
  next(
    new AppError(
      410,
      'AUTOPICK_IN_GAME',
      'O Autopicker agora é configurado dentro do jogo: botão Recursos > Autopicker.',
    ),
  );
}

module.exports = { getMe, updateMe, getCharacters, getSecurityLog, getAutopick, updateAutopick };
