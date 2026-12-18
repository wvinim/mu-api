const { getPool, sql } = require('./pool');

/**
 * Ranking mensal do evento PvP por faixa de reset (Arena, mapa 6).
 *
 * Quem grava as partidas é o GameServer (procedures PVP_PARTIDA_* do script
 * sql/2026-12-17_pvp_evento.sql do repositório do GameServer). A API só lê
 * as views vw_PvPRankingMes (mês corrente) e vw_PvPRankingMesAnterior, que
 * já trazem a posição: 1 ponto por partida vencida (Status 1), contada pelo
 * mês do fim da partida; empate = última vitória mais antiga, depois o nome;
 * HideFromRanking = 1 fica de fora. GRANT em migrations/0021_pvp_ranking.sql.
 *
 * A view também tem a conta (Conta) e a data da última vitória: nunca saem
 * daqui. Só posição, nome, classe e vitórias.
 *
 * Datas do mês calculadas NO SQL com GETDATE() (relógio da VPS = Brasília),
 * iguais às da função fn_PvPRanking. WITH (NOLOCK) como no ranking de resets.
 */
const PVP_RANKING_TOP = 30;

async function findPvpRanking({ previous = false, limit = PVP_RANKING_TOP } = {}) {
  const top = Math.min(Math.max(1, limit), PVP_RANKING_TOP);
  const view = previous ? 'dbo.vw_PvPRankingMesAnterior' : 'dbo.vw_PvPRankingMes';

  const result = await getPool()
    .request()
    .input('top', sql.Int, top)
    .input('prev', sql.Int, previous ? 1 : 0)
    .query(`
      DECLARE @Ini date, @Fim date;
      SET @Ini = DATEADD(month, DATEDIFF(month, '19000101', GETDATE()) - @prev, '19000101');
      SET @Fim = DATEADD(day, -1, DATEADD(month, 1, @Ini));

      SELECT TOP (@top)
        r.Posicao  AS rank,
        r.Nome     AS name,
        r.Class    AS classCode,
        r.Vitorias AS wins
      FROM ${view} r WITH (NOLOCK)
      ORDER BY r.Posicao;

      SELECT CONVERT(char(10), @Ini, 120) AS periodStart, CONVERT(char(10), @Fim, 120) AS periodEnd;
    `);

  return {
    items: result.recordsets[0],
    periodStart: result.recordsets[1][0].periodStart,
    periodEnd: result.recordsets[1][0].periodEnd,
  };
}

module.exports = { PVP_RANKING_TOP, findPvpRanking };
