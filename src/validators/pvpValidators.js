const Joi = require('joi');

// Ranking PvP: sempre o top 30 do mês corrente ou (previous=true) do anterior.
const pvpRankingQuery = Joi.object({
  previous: Joi.boolean().default(false),
});

module.exports = { pvpRankingQuery };
