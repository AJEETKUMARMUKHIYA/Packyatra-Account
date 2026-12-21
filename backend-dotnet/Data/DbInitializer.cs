using Microsoft.EntityFrameworkCore;
using PackYatra.Api.Models;
using PackYatra.Api.Services;

namespace PackYatra.Api.Data;

public static class DbInitializer
{
    public static async Task InitializeAsync(IServiceProvider services, ILogger logger)
    {
        try
        {
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PackYatraDbContext>();

            // Create schema if running against a fresh SQL Server database
            await db.Database.EnsureCreatedAsync();

            // Ensure incremental schema extensions exist on pre-existing databases
            await db.Database.ExecuteSqlRawAsync(@"
IF COL_LENGTH('TDSRecords', 'DepositedDate') IS NULL
    ALTER TABLE TDSRecords ADD DepositedDate DATE NULL;
IF COL_LENGTH('TDSRecords', 'ChallanNumber') IS NULL
    ALTER TABLE TDSRecords ADD ChallanNumber NVARCHAR(120) NOT NULL DEFAULT N'';
IF OBJECT_ID('GSTRemittances', 'U') IS NULL
CREATE TABLE GSTRemittances (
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
IF COL_LENGTH('Bookings', 'InsuranceAmount') IS NULL
    ALTER TABLE Bookings ADD InsuranceAmount DECIMAL(18,2) NULL;
IF OBJECT_ID('TokenRefunds', 'U') IS NULL
CREATE TABLE TokenRefunds (
    TokenRefundId INT IDENTITY(1,1) PRIMARY KEY,
    BookingId INT NOT NULL FOREIGN KEY REFERENCES Bookings(BookingId) ON DELETE CASCADE,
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
IF OBJECT_ID('OtherExpenses', 'U') IS NULL
CREATE TABLE OtherExpenses (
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
);");

            // 1. Seed built-in roles idempotently
            var defaultRoles = new[]
            {
                new Role { Name = "Admin", Description = "Full system access, user management, settings, bookings, payments, and reports", IsSystem = true, CanEditBookings = true, CanDeleteBookings = true, CanManagePayments = true, CanManageTax = true, CanManageSettingsAndUsers = true },
                new Role { Name = "Accountant", Description = "Financial records, GST, TDS, token & vendor payments, and reports", IsSystem = true, CanEditBookings = false, CanDeleteBookings = false, CanManagePayments = true, CanManageTax = true, CanManageSettingsAndUsers = false },
                new Role { Name = "Operations", Description = "Create and update bookings, view vendor details and MIS", IsSystem = true, CanEditBookings = true, CanDeleteBookings = false, CanManagePayments = false, CanManageTax = false, CanManageSettingsAndUsers = false },
                new Role { Name = "Viewer", Description = "Read-only access to dashboard, MIS, and reports", IsSystem = true, CanEditBookings = false, CanDeleteBookings = false, CanManagePayments = false, CanManageTax = false, CanManageSettingsAndUsers = false }
            };

            foreach (var r in defaultRoles)
            {
                var existing = await db.Roles.FirstOrDefaultAsync(x => x.Name == r.Name);
                if (existing is null)
                {
                    db.Roles.Add(r);
                }
            }
            await db.SaveChangesAsync();

            // 2. Seed starter role accounts idempotently (Admin starts with empty PasswordHash unless SEED_DEFAULT_PASSWORD is set)
            var seedPassword = Environment.GetEnvironmentVariable("SEED_DEFAULT_PASSWORD");
            var auth = scope.ServiceProvider.GetRequiredService<IAuthService>();
            var hashedSeed = !string.IsNullOrWhiteSpace(seedPassword) && seedPassword.Length >= 6
                ? auth.HashPassword(seedPassword)
                : string.Empty;

            var rolesMap = await db.Roles.ToDictionaryAsync(r => r.Name, r => r);
            var starterUsers = new[]
            {
                ("admin", "admin@packyatra.internal", "Workspace Admin", "Admin"),
                ("accountant", "accountant@packyatra.internal", "PackYatra Accountant", "Accountant"),
                ("operations", "operations@packyatra.internal", "PackYatra Operations", "Operations"),
                ("viewer", "viewer@packyatra.internal", "PackYatra Viewer", "Viewer")
            };

            foreach (var (username, email, displayName, roleName) in starterUsers)
            {
                if (!rolesMap.TryGetValue(roleName, out var role)) continue;
                var existing = await db.Users.FirstOrDefaultAsync(u =>
                    u.Username.ToLower() == username || u.Email.ToLower() == email);
                if (existing is null)
                {
                    db.Users.Add(new User
                    {
                        Username = username,
                        Email = email,
                        DisplayName = displayName,
                        PasswordHash = hashedSeed,
                        RoleId = role.RoleId,
                        IsActive = true,
                        CreatedBy = "seed",
                        ModifiedBy = "seed"
                    });
                }
            }
            await db.SaveChangesAsync();

            // 3. Seed default GST rates
            var defaultRates = new[]
            {
                new GSTRate { Percentage = 0m, Label = "0% Exempt / Non-GST", IsActive = true },
                new GSTRate { Percentage = 5m, Label = "5% Reduced / GTA Shifting GST", IsActive = true },
                new GSTRate { Percentage = 10m, Label = "10% Composite Shifting GST", IsActive = true },
                new GSTRate { Percentage = 18m, Label = "18% Standard Relocation GST", IsActive = true }
            };
            foreach (var rate in defaultRates)
            {
                if (!await db.GSTRates.AnyAsync(g => g.Percentage == rate.Percentage))
                {
                    db.GSTRates.Add(rate);
                }
            }
            await db.SaveChangesAsync();

            // 4. Seed default ApplicationSettings
            var defaultSettings = new[]
            {
                ("COMPANY_NAME", "Packyatra Relocation Private Limited", "Legal entity name printed on MIS reports and exports"),
                ("LOCAL_VENDOR_SHARE_PCT", "85", "Vendor share percentage for Local shifting"),
                ("LOCAL_TDS_PCT", "1", "TDS percentage deducted on Local vendor share"),
                ("LOCAL_PACKYATRA_PCT", "15", "PackYatra revenue share percentage for Local shifting"),
                ("LINE_VENDOR_SHARE_PCT", "80", "Vendor share percentage for Line shifting"),
                ("LINE_TDS_PCT", "1", "TDS percentage deducted on Line vendor share"),
                ("LINE_PACKYATRA_PCT", "20", "PackYatra revenue share percentage for Line shifting"),
                ("GST_RATES", "0,5,10,18", "Allowed GST slab percentages")
            };
            foreach (var (key, value, desc) in defaultSettings)
            {
                if (!await db.ApplicationSettings.AnyAsync(s => s.SettingKey == key))
                {
                    db.ApplicationSettings.Add(new ApplicationSetting
                    {
                        SettingKey = key,
                        SettingValue = value,
                        Description = desc,
                        CreatedBy = "seed",
                        ModifiedBy = "seed"
                    });
                }
            }
            await db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Database initialization skipped or failed; check ConnectionStrings:DefaultConnection.");
        }
    }
}
