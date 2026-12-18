const pvpRepository = require('../db/pvpRepository');
const TtlCache = require('../utils/ttlCache');
const env = require('../config/env');

// Mesmos TTLs do ranking de resets: mês corrente 3 min, mês passado 1 h.
const currentCache = new TtlCache(env.rankingCacheTtlSeconds);
const previousCache = new TtlCache(env.rankingPreviousCacheTtlSeconds);

// Mês corrente em Brasília (só para a chave do cache): na virada do mês a
// chave muda e o ranking não fica preso no mês anterior.
function brasiliaMonth() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
}

async function getRanking(req, res, next) {
  try {
    const { previous } = req.query;
    const cache = previous ? previousCache : currentCache;
    const cacheKey = brasiliaMonth();

    let result = cache.get(cacheKey);
    if (!result) {
      result = await pvpRepository.findPvpRanking({ previous });
      cache.set(cacheKey, result);
    }

    res.json({
      previous,
      periodStart: result.periodStart,
      periodEnd: result.periodEnd,
      items: result.items,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getRanking };
