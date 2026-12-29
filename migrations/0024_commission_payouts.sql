-- Migration 0024 — pagamentos de comissão aos influenciadores
-- (docs/SECTION_16_REFERRALS.md), NÃO aplicada automaticamente.
--
-- ⚠ Aplicar ANTES do deploy da API. A API antiga continua funcionando com ela
-- aplicada. Não mexe em nenhuma tabela usada pelo gameserver. Idempotente.

IF OBJECT_ID(N'dbo.WebCommissions', N'U') IS NULL
BEGIN
    RAISERROR('Falta a migration 0023.', 16, 1);
    SET NOEXEC ON;
END
GO

-- Um registro por Pix feito ao influenciador (o Pix em si é feito fora do sistema).
IF OBJECT_ID(N'dbo.WebCommissionPayouts', N'U') IS NULL
BEGIN
    DECLARE @collation sysname = (
        SELECT collation_name FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.MEMB_INFO') AND name = N'memb___id'
    );
    DECLARE @sql NVARCHAR(MAX) = N'
    CREATE TABLE [dbo].[WebCommissionPayouts] (
        [Id]           BIGINT IDENTITY(1,1) NOT NULL,
        [OwnerAccount] VARCHAR(10) COLLATE ' + @collation + N' NOT NULL,
        [AmountCents]  INT           NOT NULL,
        [Purchases]    INT           NOT NULL,
        [PeriodMonth]  CHAR(7)       NOT NULL, -- "2026-12": pago ate o fim deste mes (Brasilia)
        [Note]         NVARCHAR(200) NULL,
        [PaidBy]       VARCHAR(10)   NOT NULL,
        [PaidAt]       DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_WebCommissionPayouts] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_WebCommissionPayouts_Amount] CHECK ([AmountCents] > 0)
    );';
    EXEC sp_executesql @sql;
END
GO

IF COL_LENGTH(N'dbo.WebCommissions', N'PayoutId') IS NULL
    ALTER TABLE [dbo].[WebCommissions] ADD
        [PayoutId] BIGINT NULL
            CONSTRAINT [FK_WebCommissions_WebCommissionPayouts]
            REFERENCES [dbo].[WebCommissionPayouts] ([Id]);
GO

IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'mu_api')
    GRANT SELECT, INSERT ON [dbo].[WebCommissionPayouts] TO [mu_api];
GO

-- Conferência: uma linha, com 1 e 1.
SELECT
    CASE WHEN OBJECT_ID(N'dbo.WebCommissionPayouts', N'U') IS NULL THEN 0 ELSE 1 END AS TabelaCriada,
    CASE WHEN COL_LENGTH(N'dbo.WebCommissions', N'PayoutId') IS NULL THEN 0 ELSE 1 END AS ColunaCriada;
GO

SET NOEXEC OFF;
GO
