const serverStatusRepository = require('../db/serverStatusRepository');
const TtlCache = require('../utils/ttlCache');
const env = require('../config/env');

const statusCache = new TtlCache(env.server.statusCacheTtlSeconds);
const STATUS_CACHE_KEY = 'status';

const boostStartMs = (() => {
  const parsed = Date.parse(env.server.onlineBoost.start);
  return Number.isNaN(parsed) ? Date.now() : parsed;
})();

// Acréscimo atual ao contador (ver env.server.onlineBoost). Calculado a
// partir do relógio, sem estado — não depende de timer nem do cache.
function currentOnlineBoost(now = Date.now()) {
  const { max, perMinute } = env.server.onlineBoost;
  if (max <= 0 || perMinute <= 0) return 0;
  const minutes = Math.max(0, Math.floor((now - boostStartMs) / 60000));
  return Math.min(max, minutes * perMinute);
}

async function getStatus(req, res, next) {
  try {
    let status = statusCache.get(STATUS_CACHE_KEY);
    if (!status) {
      const playersOnline = await serverStatusRepository.getOnlineCount();
      status = { status: 'online', playersOnline };
      statusCache.set(STATUS_CACHE_KEY, status);
    }
    // Sem jogadores reais (gameserver fora/reiniciando) não soma nada,
    // para não exibir gente online num servidor vazio.
    const boost = status.playersOnline > 0 ? currentOnlineBoost() : 0;
    res.json({ ...status, playersOnline: status.playersOnline + boost });
  } catch (err) {
    next(err);
  }
}

// Metadados estáticos, vindos do .env — não há tabela no banco com essa
// informação. Ver docs/SECTION_8_SERVER.md.
function getInfo(req, res) {
  res.json({
    name: env.server.name,
    season: env.server.season,
    expRate: env.server.expRate,
    dropRate: env.server.dropRate,
    maxResets: env.server.maxResets,
    websiteUrl: env.appUrl,
  });
}

module.exports = { getStatus, getInfo, currentOnlineBoost };
