const Joi = require('joi');

// Ranking = top 30 por período (top 10 de 2026-11-26 a 2026-12-02). `page` e `limit` até 100
// continuam aceitos para o front antigo não receber 400 durante o deploy:
// `page` é ignorado e `limit` passa por min(limit, 30) no repositório.
const rankingQuery = Joi.object({
  period: Joi.string().valid('total', 'char', 'month', 'week', 'day').default('total'),
  // Período anterior (semana passada, ontem...). Não existe para total e char.
  previous: Joi.boolean().default(false).when('period', {
    is: Joi.valid('total', 'char'),
    then: Joi.valid(false),
  }),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  classCode: Joi.number().integer().min(0).max(255),
});

// Ranking de MR: sempre o top 30 desde o wipe, com filtro opcional de raça.
const mrRankingQuery = Joi.object({
  classCode: Joi.number().integer().min(0).max(255),
});

module.exports = { rankingQuery, mrRankingQuery };
