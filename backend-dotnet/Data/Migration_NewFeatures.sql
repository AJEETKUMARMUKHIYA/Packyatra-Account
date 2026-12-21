-- ============================================================================
-- Microsoft SQL Server Incremental Migration Script
-- PackYatra Accounting System — New Features Upgrade
-- Safe & idempotent: can be executed multiple times without data loss.
-- Includes:
--   1. 5% GST slab in GSTRates & ApplicationSettings
--   2. Optional InsuranceAmount column on Bookings
--   3. TDSRecords deposit columns & GSTRemittances table (if missing)
--   4. TokenRefunds table for Token Payment Refund Management
--   5. OtherExpenses table for Other Expenses Management
-- ============================================================================

SET NOCOUNT ON;
BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Bookings: add optional InsuranceAmount column
    IF COL_LENGTH('dbo.Bookings', 'InsuranceAmount') IS NULL
    BEGIN
        ALTER TABLE dbo.Bookings ADD InsuranceAmount DECIMAL(18,2) NULL;
    END

    -- 2. GSTRates: ensure 0%, 5%, 10%, and 18% slabs exist
    IF NOT EXISTS (SELECT 1 FROM dbo.GSTRates WHERE Percentage = 0.00)
        INSERT INTO dbo.GSTRates (Percentage, Label, IsActive) VALUES (0.00, N'0% Exempt / Non-GST', 1);
    IF NOT EXISTS (SELECT 1 FROM dbo.GSTRates WHERE Percentage = 5.00)
        INSERT INTO dbo.GSTRates (Percentage, Label, IsActive) VALUES (5.00, N'5% Reduced / GTA Shifting GST', 1);
    IF NOT EXISTS (SELECT 1 FROM dbo.GSTRates WHERE Percentage = 10.00)
        INSERT INTO dbo.GSTRates (Percentage, Label, IsActive) VALUES (10.00, N'10% Composite Shifting GST', 1);
    IF NOT EXISTS (SELECT 1 FROM dbo.GSTRates WHERE Percentage = 18.00)
        INSERT INTO dbo.GSTRates (Percentage, Label, IsActive) VALUES (18.00, N'18% Standard Relocation GST', 1);

    -- ApplicationSettings: ensure GST_RATES includes 5%
    IF NOT EXISTS (SELECT 1 FROM dbo.ApplicationSettings WHERE SettingKey = N'GST_RATES')
    BEGIN
        INSERT INTO dbo.ApplicationSettings (SettingKey, SettingValue, Description, CreatedBy, ModifiedBy)
        VALUES (N'GST_RATES', N'0,5,10,18', N'Allowed GST slab percentages', N'migration', N'migration');
    END
    ELSE IF EXISTS (
        SELECT 1 FROM dbo.ApplicationSettings
        WHERE SettingKey = N'GST_RATES'
          AND N',' + REPLACE(SettingValue, N' ', N'') + N',' NOT LIKE N'%,5,%'
    )
    BEGIN
        UPDATE dbo.ApplicationSettings
        SET SettingValue = N'0,5,10,18',
            ModifiedDate = SYSUTCDATETIME(),
            ModifiedBy = N'migration'
        WHERE SettingKey = N'GST_RATES';
    END

    -- 3. TDSRecords incremental columns
    IF COL_LENGTH('dbo.TDSRecords', 'DepositedDate') IS NULL
    BEGIN
        ALTER TABLE dbo.TDSRecords ADD DepositedDate DATE NULL;
    END
    IF COL_LENGTH('dbo.TDSRecords', 'ChallanNumber') IS NULL
    BEGIN
        ALTER TABLE dbo.TDSRecords ADD ChallanNumber NVARCHAR(120) NOT NULL DEFAULT N'';
    END

    -- GSTRemittances table
    IF OBJECT_ID('dbo.GSTRemittances', 'U') IS NULL
    BEGIN
        CREATE TABLE dbo.GSTRemittances (
            GSTRemittanceId INT IDENTITY(1,1) PRIMARY KEY,
            PeriodMonth NVARCHAR(7) NOT NULL,
            GSTPercentage DECIMAL(5,2) NOT NULL,
            AmountDeposited DECIMAL(18,2) NOT NULL,
            DepositedDate DATE NOT NULL,
            ChallanReference NVARCHAR(120) NOT NULL DEFAULT N'',
            Remarks NVARCHAR(300) NOT NULL DEFAULT N'',
            CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            CreatedBy NVARCHAR(150) NOT NULL DEFAULT N'system'
        );
        CREATE INDEX IX_GSTRemittances_PeriodMonth ON dbo.GSTRemittances(PeriodMonth);
        CREATE INDEX IX_GSTRemittances_DepositedDate ON dbo.GSTRemittances(DepositedDate);
    END

    -- 4. TokenRefunds table (Token Payment Refund Management)
    IF OBJECT_ID('dbo.TokenRefunds', 'U') IS NULL
    BEGIN
        CREATE TABLE dbo.TokenRefunds (
            TokenRefundId INT IDENTITY(1,1) PRIMARY KEY,
            BookingId INT NOT NULL FOREIGN KEY REFERENCES dbo.Bookings(BookingId) ON DELETE CASCADE,
            RefundAmount DECIMAL(18,2) NOT NULL CHECK (RefundAmount > 0),
            RefundDate DATE NOT NULL,
            PaymentMode NVARCHAR(30) NOT NULL,
            TransactionReference NVARCHAR(120) NOT NULL DEFAULT N'',
            Remarks NVARCHAR(300) NOT NULL DEFAULT N'',
            CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            CreatedBy NVARCHAR(150) NOT NULL DEFAULT N'system',
            ModifiedBy NVARCHAR(150) NOT NULL DEFAULT N'system'
        );
        CREATE INDEX IX_TokenRefunds_BookingId ON dbo.TokenRefunds(BookingId);
        CREATE INDEX IX_TokenRefunds_RefundDate ON dbo.TokenRefunds(RefundDate);
    END

    -- 5. OtherExpenses table (Non-booking Operating Expenses)
    IF OBJECT_ID('dbo.OtherExpenses', 'U') IS NULL
    BEGIN
        CREATE TABLE dbo.OtherExpenses (
            OtherExpenseId INT IDENTITY(1,1) PRIMARY KEY,
            ExpenseDate DATE NOT NULL,
            Category NVARCHAR(100) NOT NULL,
            Title NVARCHAR(250) NOT NULL,
            Amount DECIMAL(18,2) NOT NULL CHECK (Amount > 0),
            PaymentMode NVARCHAR(30) NOT NULL,
            PaidTo NVARCHAR(150) NOT NULL DEFAULT N'',
            ReferenceNumber NVARCHAR(120) NOT NULL DEFAULT N'',
            Remarks NVARCHAR(500) NOT NULL DEFAULT N'',
            IsDeleted BIT NOT NULL DEFAULT 0,
            CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
            CreatedBy NVARCHAR(150) NOT NULL DEFAULT N'system',
            ModifiedBy NVARCHAR(150) NOT NULL DEFAULT N'system'
        );
        CREATE INDEX IX_OtherExpenses_ExpenseDate ON dbo.OtherExpenses(ExpenseDate);
        CREATE INDEX IX_OtherExpenses_Category ON dbo.OtherExpenses(Category);
        CREATE INDEX IX_OtherExpenses_IsDeleted ON dbo.OtherExpenses(IsDeleted);
    END

    COMMIT TRANSACTION;
    PRINT 'PackYatra incremental migration completed successfully.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
