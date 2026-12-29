-- Migration 0025 — pedidos para ser influenciador
-- (docs/SECTION_16_REFERRALS.md), NÃO aplicada automaticamente.
--
-- ⚠ Aplicar ANTES do deploy da API: o painel "Indique e ganhe" passa a ler
-- esta tabela. A API antiga continua funcionando com ela aplicada. Não mexe em
-- nenhuma tabela usada pelo gameserver. Idempotente.

IF OBJECT_ID(N'dbo.WebReferralSettings', N'U') IS NULL
BEGIN
    RAISERROR('Falta a migration 0023.', 16, 1);
    SET NOEXEC ON;
END
GO

IF OBJECT_ID(N'dbo.WebInfluencerRequests', N'U') IS NULL
BEGIN
    DECLARE @collation sysname = (
        SELECT collation_name FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.MEMB_INFO') AND name = N'memb___id'
    );
    DECLARE @sql NVARCHAR(MAX) = N'
    CREATE TABLE [dbo].[WebInfluencerRequests] (
        [Id]          INT IDENTITY(1,1) NOT NULL,
        [AccountId]   VARCHAR(10) COLLATE ' + @collation + N' NOT NULL,
        [ChannelName] NVARCHAR(60)  NOT NULL,
        [ChannelUrl]  NVARCHAR(200) NOT NULL,
        [Message]     NVARCHAR(500) NULL,
        [Status]      VARCHAR(10)   NOT NULL DEFAULT ''pending'',
        [Reason]      NVARCHAR(200) NULL, -- recusa, mostrada ao jogador
        [CreatedAt]   DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        [ReviewedAt]  DATETIME2     NULL,
        [ReviewedBy]  VARCHAR(10)   NULL,
        CONSTRAINT [PK_WebInfluencerRequests] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_WebInfluencerRequests_Status] CHECK ([Status] IN (''pending'', ''approved'', ''rejected''))
    );';
    EXEC sp_executesql @sql;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WebInfluencerRequests_Account' AND object_id = OBJECT_ID(N'dbo.WebInfluencerRequests'))
    CREATE INDEX [IX_WebInfluencerRequests_Account] ON [dbo].[WebInfluencerRequests] ([AccountId], [Id]);
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'mu_api')
    GRANT SELECT, INSERT, UPDATE ON [dbo].[WebInfluencerRequests] TO [mu_api];
GO

-- Conferência: uma linha, com 1.
SELECT CASE WHEN OBJECT_ID(N'dbo.WebInfluencerRequests', N'U') IS NULL THEN 0 ELSE 1 END AS TabelaCriada;
GO

SET NOEXEC OFF;
GO
