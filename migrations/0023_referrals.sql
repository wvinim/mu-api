-- Migration 0023 — sistema de indicação por cupom (docs/SECTION_16_REFERRALS.md),
-- NÃO aplicada automaticamente.
--
-- ⚠ Aplicar ANTES do deploy da API: a compra de gold por Pix passa a gravar e
-- ler as colunas novas de WebPixCharges. A API antiga continua funcionando com
-- a migration aplicada (colunas novas são NULL ou têm DEFAULT).
--
-- Não mexe em nenhuma tabela usada pelo gameserver. Idempotente.
-- O sistema nasce DESLIGADO (WebReferralSettings.Enabled = 0); ligar em
-- /admin/indicacoes.

IF OBJECT_ID(N'dbo.WebCampaigns', N'U') IS NULL OR OBJECT_ID(N'dbo.WebPixCharges', N'U') IS NULL
BEGIN
    RAISERROR('Faltam migrations anteriores (0002 e 0015).', 16, 1);
    SET NOEXEC ON;
END
GO

-- ============================================================
-- 1. WebReferralSettings (uma linha só)
-- ============================================================
IF OBJECT_ID(N'dbo.WebReferralSettings', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[WebReferralSettings] (
        [Id]                       TINYINT   NOT NULL,
        [Enabled]                  BIT       NOT NULL DEFAULT 0,
        [SignupBonusCredits]       INT       NOT NULL DEFAULT 30,
        [PurchaseBonusPercent]     TINYINT   NOT NULL DEFAULT 10,
        [DefaultCommissionPercent] TINYINT   NOT NULL DEFAULT 10,
        [MinPayoutCents]           INT       NOT NULL DEFAULT 5000,
        [UpdatedAt]                DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_WebReferralSettings] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [CK_WebReferralSettings_Id] CHECK ([Id] = 1),
        CONSTRAINT [CK_WebReferralSettings_Valores] CHECK (
            [SignupBonusCredits] BETWEEN 0 AND 1000
            AND [PurchaseBonusPercent] <= 100
            AND [DefaultCommissionPercent] <= 50
            AND [MinPayoutCents] >= 0)
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM [dbo].[WebReferralSettings] WHERE [Id] = 1)
    INSERT INTO [dbo].[WebReferralSettings] ([Id]) VALUES (1);
GO

-- ============================================================
-- 2. WebCampaigns: dono, tipo, percentual e ativo
--    Campanhas atuais ficam sem dono (não geram comissão) e ativas.
-- ============================================================
IF COL_LENGTH(N'dbo.WebCampaigns', N'OwnerAccount') IS NULL
BEGIN
    DECLARE @collation1 sysname = (
        SELECT collation_name FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.MEMB_INFO') AND name = N'memb___id'
    );
    DECLARE @sql1 NVARCHAR(MAX) = N'
    ALTER TABLE [dbo].[WebCampaigns]
        ADD [OwnerAccount] VARCHAR(10) COLLATE ' + @collation1 + N' NULL;';
    EXEC sp_executesql @sql1;
END
GO

IF COL_LENGTH(N'dbo.WebCampaigns', N'Kind') IS NULL
    ALTER TABLE [dbo].[WebCampaigns] ADD
        [Kind] VARCHAR(10) NOT NULL
            CONSTRAINT [DF_WebCampaigns_Kind] DEFAULT 'influencer'
            CONSTRAINT [CK_WebCampaigns_Kind] CHECK ([Kind] IN ('player', 'influencer')),
        [CommissionPercent] TINYINT NULL -- NULL = DefaultCommissionPercent
            CONSTRAINT [CK_WebCampaigns_Commission] CHECK ([CommissionPercent] <= 50),
        [Active] BIT NOT NULL
            CONSTRAINT [DF_WebCampaigns_Active] DEFAULT 1;
GO

-- Um cupom por conta.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_WebCampaigns_OwnerAccount' AND object_id = OBJECT_ID(N'dbo.WebCampaigns'))
    CREATE UNIQUE INDEX [UX_WebCampaigns_OwnerAccount] ON [dbo].[WebCampaigns] ([OwnerAccount])
        WHERE [OwnerAccount] IS NOT NULL;
GO

-- ============================================================
-- 3. WebAccountReferrals: bônus prometido no cadastro
--    Contas antigas ficam com 0 e não recebem nada.
-- ============================================================
IF COL_LENGTH(N'dbo.WebAccountReferrals', N'BonusCredits') IS NULL
    ALTER TABLE [dbo].[WebAccountReferrals] ADD
        [BonusCredits] INT NOT NULL
            CONSTRAINT [DF_WebAccountReferrals_BonusCredits] DEFAULT 0,
        [ConfirmedAt] DATETIME2 NULL; -- e-mail confirmado (só a partir desta migration)
GO

-- ============================================================
-- 4. WebPixCharges: cupom, bônus e comissão, congelados na criação
-- ============================================================
IF COL_LENGTH(N'dbo.WebPixCharges', N'CouponCode') IS NULL
BEGIN
    DECLARE @collation2 sysname = (
        SELECT collation_name FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.MEMB_INFO') AND name = N'memb___id'
    );
    DECLARE @sql2 NVARCHAR(MAX) = N'
    ALTER TABLE [dbo].[WebPixCharges] ADD
        [CouponCode]       VARCHAR(30) NULL,
        [BonusCredits]     INT NOT NULL CONSTRAINT [DF_WebPixCharges_BonusCredits] DEFAULT 0,
        [CommissionOwner]  VARCHAR(10) COLLATE ' + @collation2 + N' NULL,
        [CommissionKind]   VARCHAR(10) NULL,  -- gold | pix
        [CommissionAmount] INT NULL,          -- gold ou centavos
        [BuyerIp]          VARCHAR(45) NULL;  -- so em compra com cupom (alerta de fraude)';
    EXEC sp_executesql @sql2;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WebPixCharges_CouponCode' AND object_id = OBJECT_ID(N'dbo.WebPixCharges'))
    CREATE INDEX [IX_WebPixCharges_CouponCode] ON [dbo].[WebPixCharges] ([CouponCode], [Status]);
GO

-- ============================================================
-- 5. WebCommissions: uma linha por cobrança paga com cupom de alguém
-- ============================================================
IF OBJECT_ID(N'dbo.WebCommissions', N'U') IS NULL
BEGIN
    DECLARE @collation3 sysname = (
        SELECT collation_name FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.MEMB_INFO') AND name = N'memb___id'
    );
    DECLARE @sql3 NVARCHAR(MAX) = N'
    CREATE TABLE [dbo].[WebCommissions] (
        [Id]           BIGINT IDENTITY(1,1) NOT NULL,
        [PixChargeId]  BIGINT        NOT NULL,
        [CouponCode]   VARCHAR(30)   NOT NULL,
        [OwnerAccount] VARCHAR(10) COLLATE ' + @collation3 + N' NOT NULL,
        [Kind]         VARCHAR(10)   NOT NULL,
        [Amount]       INT           NOT NULL, -- gold ou centavos, conforme Kind
        [Status]       VARCHAR(10)   NOT NULL,
        [CancelReason] NVARCHAR(200) NULL,
        [CreatedAt]    DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_WebCommissions] PRIMARY KEY CLUSTERED ([Id] ASC),
        CONSTRAINT [UQ_WebCommissions_PixChargeId] UNIQUE ([PixChargeId]),
        CONSTRAINT [CK_WebCommissions_Kind] CHECK ([Kind] IN (''gold'', ''pix'')),
        CONSTRAINT [CK_WebCommissions_Status] CHECK ([Status] IN (''credited'', ''pending'', ''paid'', ''cancelled'')),
        CONSTRAINT [FK_WebCommissions_WebPixCharges] FOREIGN KEY ([PixChargeId])
            REFERENCES [dbo].[WebPixCharges] ([Id])
    );';
    EXEC sp_executesql @sql3;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_WebCommissions_Owner' AND object_id = OBJECT_ID(N'dbo.WebCommissions'))
    CREATE INDEX [IX_WebCommissions_Owner] ON [dbo].[WebCommissions] ([OwnerAccount], [CreatedAt]);
GO

-- ============================================================
-- 6. Permissões do login da API
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'mu_api')
BEGIN
    GRANT SELECT, UPDATE ON [dbo].[WebReferralSettings] TO [mu_api];
    GRANT INSERT, UPDATE ON [dbo].[WebCampaigns] TO [mu_api]; -- já tinha SELECT
    GRANT UPDATE ON [dbo].[WebAccountReferrals] ([ConfirmedAt]) TO [mu_api];
    GRANT SELECT, INSERT, UPDATE ON [dbo].[WebCommissions] TO [mu_api];
END
GO

-- Conferência: 1 linha com Enabled = 0 e as 6 colunas novas de WebPixCharges.
SELECT * FROM [dbo].[WebReferralSettings];
SELECT name FROM sys.columns
WHERE object_id = OBJECT_ID(N'dbo.WebPixCharges')
  AND name IN (N'CouponCode', N'BonusCredits', N'CommissionOwner', N'CommissionKind', N'CommissionAmount', N'BuyerIp');
GO

SET NOEXEC OFF;
GO
