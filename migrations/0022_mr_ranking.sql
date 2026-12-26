-- Migration 0022 — ranking de MR (GET /api/v1/characters/ranking/mr),
-- NÃO aplicada automaticamente.
--
-- MR = 1 troca de resets por Jewel of Excellent no Time Collector. Cada troca
-- já é 1 linha em dbo.TimeCollectorLog, gravada pela procedure
-- TIME_COLLECTOR_EXEC do GameServer (sql/2026-11-23_time_collector.sql).
-- O histórico desde o wipe de 2026-11-26 já está lá: nada muda no GameServer.
--
-- Só GRANT SELECT (leitura) para o mu_api, e só nas colunas usadas.
-- Sem índice: a tabela tem 1 linha por troca e a API cacheia o resultado.
--
-- Idempotente: pode rodar de novo sem efeito.
-- Rollback: REVOKE SELECT ON [dbo].[TimeCollectorLog] FROM [mu_api];

IF OBJECT_ID(N'dbo.TimeCollectorLog', N'U') IS NULL
BEGIN
    RAISERROR('dbo.TimeCollectorLog nao existe: rode antes sql/2026-11-23_time_collector.sql do GameServer.', 16, 1);
    RETURN;
END
GO

GRANT SELECT ON [dbo].[TimeCollectorLog] ([Name], [memb___id], [Data]) TO [mu_api];
GO

-- Conferir (opcional): os 10 primeiros, sem o filtro de HideFromRanking
-- SELECT TOP 10 Name, COUNT(Name) AS MR, MAX(Data) AS UltimaTroca
-- FROM dbo.TimeCollectorLog WITH (NOLOCK) GROUP BY Name ORDER BY MR DESC, UltimaTroca;
