-- Migration 0021 — ranking mensal do evento PvP (GET /api/v1/pvp/ranking),
-- NÃO aplicada automaticamente.
--
-- PRÉ-REQUISITO: as tabelas PvPPartida/PvPPartidaJogador, a função
-- fn_PvPRanking e as views vw_PvPRankingMes / vw_PvPRankingMesAnterior,
-- criadas pelo script do repositório do GameServer:
-- sql/2026-12-17_pvp_evento.sql (já rodado na VPS em 2026-12-17).
--
-- Só GRANT SELECT nas duas views para o mu_api (leitura). Views e função são
-- do dbo, então o encadeamento de posse cobre a função e as tabelas: o mu_api
-- não ganha acesso direto a PvPPartida/PvPPartidaJogador (IP e máquina dos
-- jogadores ficam fora do alcance da API). A coluna Conta da view não é lida
-- pela API (src/db/pvpRepository.js).
--
-- Idempotente: pode rodar de novo sem efeito.

IF OBJECT_ID(N'dbo.vw_PvPRankingMes', N'V') IS NULL
   OR OBJECT_ID(N'dbo.vw_PvPRankingMesAnterior', N'V') IS NULL
BEGIN
    RAISERROR('Views do ranking PvP nao existem: rode antes sql/2026-12-17_pvp_evento.sql do GameServer.', 16, 1);
    RETURN;
END
GO

GRANT SELECT ON [dbo].[vw_PvPRankingMes] TO [mu_api];
GRANT SELECT ON [dbo].[vw_PvPRankingMesAnterior] TO [mu_api];
GO
