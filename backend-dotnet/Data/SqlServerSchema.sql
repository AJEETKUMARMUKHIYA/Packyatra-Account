-- Microsoft SQL Server DDL Script for PackYatra Accounting System
-- Normalized schema with DECIMAL(18,2) monetary fields, DECIMAL(5,2) percentages, and indexes

CREATE TABLE Roles (
    RoleId INT IDENTITY(1,1) PRIMARY KEY,
    Name NVARCHAR(50) NOT NULL UNIQUE,
    Description NVARCHAR(300) NOT NULL,
    IsSystem BIT NOT NULL DEFAULT 0,
    CanEditBookings BIT NOT NULL DEFAULT 0,
    CanDeleteBookings BIT NOT NULL DEFAULT 0,
    CanManagePayments BIT NOT NULL DEFAULT 0,
    CanManageTax BIT NOT NULL DEFAULT 0,
    CanManageSettingsAndUsers BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM Roles WHERE Name = 'Admin')
    INSERT INTO Roles (Name, Description, IsSystem, CanEditBookings, CanDeleteBookings, CanManagePayments, CanManageTax, CanManageSettingsAndUsers)
    VALUES ('Admin', 'Full system access, user management, settings, bookings, payments, and reports', 1, 1, 1, 1, 1, 1);
IF NOT EXISTS (SELECT 1 FROM Roles WHERE Name = 'Accountant')
    INSERT INTO Roles (Name, Description, IsSystem, CanEditBookings, CanDeleteBookings, CanManagePayments, CanManageTax, CanManageSettingsAndUsers)
    VALUES ('Accountant', 'Financial records, GST, TDS, token & vendor payments, and reports', 1, 0, 0, 1, 1, 0);
IF NOT EXISTS (SELECT 1 FROM Roles WHERE Name = 'Operations')
    INSERT INTO Roles (Name, Description, IsSystem, CanEditBookings, CanDeleteBookings, CanManagePayments, CanManageTax, CanManageSettingsAndUsers)
    VALUES ('Operations', 'Create and update bookings, view vendor details and MIS', 1, 1, 0, 0, 0, 0);
IF NOT EXISTS (SELECT 1 FROM Roles WHERE Name = 'Viewer')
    INSERT INTO Roles (Name, Description, IsSystem, CanEditBookings, CanDeleteBookings, CanManagePayments, CanManageTax, CanManageSettingsAndUsers)
    VALUES ('Viewer', 'Read-only access to dashboard, MIS, and reports', 1, 0, 0, 0, 0, 0);

CREATE TABLE Users (
    UserId INT IDENTITY(1,1) PRIMARY KEY,
    Username NVARCHAR(80) NOT NULL UNIQUE,
    Email NVARCHAR(180) NOT NULL UNIQUE,
    DisplayName NVARCHAR(150) NOT NULL,
    PasswordHash NVARCHAR(500) NOT NULL,
    RoleId INT NOT NULL FOREIGN KEY REFERENCES Roles(RoleId),
    IsActive BIT NOT NULL DEFAULT 1,
    LastLoginDate DATETIME2 NULL,
    FailedLoginAttempts INT NOT NULL DEFAULT 0,
    IsLocked BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE INDEX IX_Users_Username ON Users(Username);
CREATE INDEX IX_Users_Email ON Users(Email);
CREATE INDEX IX_Users_RoleId ON Users(RoleId);

CREATE TABLE Customers (
    CustomerId INT IDENTITY(1,1) PRIMARY KEY,
    Name NVARCHAR(150) NOT NULL,
    Phone NVARCHAR(20) NOT NULL DEFAULT '',
    Email NVARCHAR(150) NOT NULL DEFAULT '',
    City NVARCHAR(120) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE TABLE Vendors (
    VendorId INT IDENTITY(1,1) PRIMARY KEY,
    VendorName NVARCHAR(200) NOT NULL UNIQUE,
    ContactPerson NVARCHAR(150) NOT NULL DEFAULT '',
    MobileNumber NVARCHAR(20) NOT NULL DEFAULT '',
    EmailAddress NVARCHAR(150) NOT NULL DEFAULT '',
    Address NVARCHAR(400) NOT NULL DEFAULT '',
    GSTNumber NVARCHAR(20) NOT NULL DEFAULT '',
    PANNumber NVARCHAR(20) NOT NULL DEFAULT '',
    BankAccountDetails NVARCHAR(200) NOT NULL DEFAULT '',
    IFSCCode NVARCHAR(20) NOT NULL DEFAULT '',
    VendorType NVARCHAR(20) NOT NULL DEFAULT 'Both',
    Status NVARCHAR(20) NOT NULL DEFAULT 'Active',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE TABLE GSTRates (
    GSTRateId INT IDENTITY(1,1) PRIMARY KEY,
    Percentage DECIMAL(5,2) NOT NULL UNIQUE,
    Label NVARCHAR(100) NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1
);

IF NOT EXISTS (SELECT 1 FROM GSTRates WHERE Percentage = 0.00)
    INSERT INTO GSTRates (Percentage, Label, IsActive) VALUES (0.00, N'0% Exempt / Non-GST', 1);
IF NOT EXISTS (SELECT 1 FROM GSTRates WHERE Percentage = 5.00)
    INSERT INTO GSTRates (Percentage, Label, IsActive) VALUES (5.00, N'5% Reduced / GTA Shifting GST', 1);
IF NOT EXISTS (SELECT 1 FROM GSTRates WHERE Percentage = 10.00)
    INSERT INTO GSTRates (Percentage, Label, IsActive) VALUES (10.00, N'10% Composite Shifting GST', 1);
IF NOT EXISTS (SELECT 1 FROM GSTRates WHERE Percentage = 18.00)
    INSERT INTO GSTRates (Percentage, Label, IsActive) VALUES (18.00, N'18% Standard Relocation GST', 1);

CREATE TABLE ApplicationSettings (
    SettingId INT IDENTITY(1,1) PRIMARY KEY,
    SettingKey NVARCHAR(80) NOT NULL UNIQUE,
    SettingValue NVARCHAR(250) NOT NULL,
    Description NVARCHAR(300) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

IF NOT EXISTS (SELECT 1 FROM ApplicationSettings WHERE SettingKey = N'GST_RATES')
    INSERT INTO ApplicationSettings (SettingKey, SettingValue, Description)
    VALUES (N'GST_RATES', N'0,5,10,18', N'Allowed GST slab percentages');

CREATE TABLE Bookings (
    BookingId INT IDENTITY(1,1) PRIMARY KEY,
    SerialNo INT NOT NULL,
    BookingNumber NVARCHAR(40) NOT NULL UNIQUE,
    CustomerId INT NULL FOREIGN KEY REFERENCES Customers(CustomerId),
    CustomerName NVARCHAR(180) NOT NULL,
    ShiftingDate DATE NOT NULL,
    ShiftingFrom NVARCHAR(200) NOT NULL,
    ShiftingTo NVARCHAR(200) NOT NULL,
    GSTPercentage DECIMAL(5,2) NOT NULL,
    ShiftingType NVARCHAR(10) NOT NULL CHECK (ShiftingType IN ('Local', 'Line')),
    TotalAmount DECIMAL(18,2) NOT NULL,
    GSTAmount DECIMAL(18,2) NOT NULL,
    TotalWithGST DECIMAL(18,2) NOT NULL,
    InsuranceAmount DECIMAL(18,2) NULL,
    VendorId INT NOT NULL FOREIGN KEY REFERENCES Vendors(VendorId),
    Remarks NVARCHAR(500) NOT NULL DEFAULT '',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE INDEX IX_Bookings_BookingNumber ON Bookings(BookingNumber);
CREATE INDEX IX_Bookings_ShiftingDate ON Bookings(ShiftingDate);
CREATE INDEX IX_Bookings_VendorId ON Bookings(VendorId);
CREATE INDEX IX_Bookings_ShiftingType ON Bookings(ShiftingType);

CREATE TABLE BookingFinancials (
    BookingFinancialId INT IDENTITY(1,1) PRIMARY KEY,
    BookingId INT NOT NULL UNIQUE FOREIGN KEY REFERENCES Bookings(BookingId) ON DELETE CASCADE,
    LocalShifting85 DECIMAL(18,2) NOT NULL DEFAULT 0,
    LocalTDS1 DECIMAL(18,2) NOT NULL DEFAULT 0,
    LocalNetPayable DECIMAL(18,2) NOT NULL DEFAULT 0,
    LineShifting80 DECIMAL(18,2) NOT NULL DEFAULT 0,
    LineTDS1 DECIMAL(18,2) NOT NULL DEFAULT 0,
    LineNetPayable DECIMAL(18,2) NOT NULL DEFAULT 0,
    PackyatraRevenue15 DECIMAL(18,2) NOT NULL DEFAULT 0,
    PackyatraRevenue20 DECIMAL(18,2) NOT NULL DEFAULT 0,
    GrossVendorShare DECIMAL(18,2) NOT NULL,
    TDSAmount DECIMAL(18,2) NOT NULL,
    NetVendorPayable DECIMAL(18,2) NOT NULL,
    PackyatraRevenue DECIMAL(18,2) NOT NULL,
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE TABLE TokenPayments (
    TokenPaymentId INT IDENTITY(1,1) PRIMARY KEY,
    BookingId INT NOT NULL FOREIGN KEY REFERENCES Bookings(BookingId) ON DELETE CASCADE,
    ActualAmountReceived DECIMAL(18,2) NOT NULL,
    PaymentDate DATE NOT NULL,
    PaymentMode NVARCHAR(30) NOT NULL,
    TransactionReference NVARCHAR(120) NOT NULL DEFAULT '',
    Remarks NVARCHAR(300) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE TABLE TokenRefunds (
    TokenRefundId INT IDENTITY(1,1) PRIMARY KEY,
    BookingId INT NOT NULL FOREIGN KEY REFERENCES Bookings(BookingId) ON DELETE CASCADE,
    RefundAmount DECIMAL(18,2) NOT NULL CHECK (RefundAmount > 0),
    RefundDate DATE NOT NULL,
    PaymentMode NVARCHAR(30) NOT NULL,
    TransactionReference NVARCHAR(120) NOT NULL DEFAULT '',
    Remarks NVARCHAR(300) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE INDEX IX_TokenRefunds_BookingId ON TokenRefunds(BookingId);
CREATE INDEX IX_TokenRefunds_RefundDate ON TokenRefunds(RefundDate);

CREATE TABLE VendorPayments (
    VendorPaymentId INT IDENTITY(1,1) PRIMARY KEY,
    BookingId INT NOT NULL FOREIGN KEY REFERENCES Bookings(BookingId) ON DELETE CASCADE,
    VendorId INT NOT NULL FOREIGN KEY REFERENCES Vendors(VendorId),
    GrossVendorShare DECIMAL(18,2) NOT NULL,
    TDSAmount DECIMAL(18,2) NOT NULL,
    NetPayable DECIMAL(18,2) NOT NULL,
    AmountPaid DECIMAL(18,2) NOT NULL,
    IsAuthorizedAdjustment BIT NOT NULL DEFAULT 0,
    PaymentDate DATE NOT NULL,
    PaymentMode NVARCHAR(30) NOT NULL,
    TransactionReference NVARCHAR(120) NOT NULL DEFAULT '',
    PaymentStatus NVARCHAR(30) NOT NULL,
    Remarks NVARCHAR(300) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE TABLE TDSRecords (
    TDSRecordId INT IDENTITY(1,1) PRIMARY KEY,
    BookingId INT NOT NULL UNIQUE FOREIGN KEY REFERENCES Bookings(BookingId) ON DELETE CASCADE,
    VendorId INT NOT NULL FOREIGN KEY REFERENCES Vendors(VendorId),
    ShiftingType NVARCHAR(10) NOT NULL,
    GrossVendorShare DECIMAL(18,2) NOT NULL,
    TDSPercentage DECIMAL(5,2) NOT NULL,
    TDSAmount DECIMAL(18,2) NOT NULL,
    FinancialYear NVARCHAR(15) NOT NULL,
    PaymentStatus NVARCHAR(40) NOT NULL DEFAULT 'Accrued',
    DepositedDate DATE NULL,
    ChallanNumber NVARCHAR(120) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE TABLE GSTRemittances (
    GSTRemittanceId INT IDENTITY(1,1) PRIMARY KEY,
    PeriodMonth NVARCHAR(7) NOT NULL,
    GSTPercentage DECIMAL(5,2) NOT NULL,
    AmountDeposited DECIMAL(18,2) NOT NULL,
    DepositedDate DATE NOT NULL,
    ChallanReference NVARCHAR(120) NOT NULL DEFAULT '',
    Remarks NVARCHAR(300) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE INDEX IX_GSTRemittances_PeriodMonth ON GSTRemittances(PeriodMonth);
CREATE INDEX IX_GSTRemittances_DepositedDate ON GSTRemittances(DepositedDate);

CREATE TABLE OtherExpenses (
    OtherExpenseId INT IDENTITY(1,1) PRIMARY KEY,
    ExpenseDate DATE NOT NULL,
    Category NVARCHAR(100) NOT NULL,
    Title NVARCHAR(250) NOT NULL,
    Amount DECIMAL(18,2) NOT NULL CHECK (Amount > 0),
    PaymentMode NVARCHAR(30) NOT NULL,
    PaidTo NVARCHAR(150) NOT NULL DEFAULT '',
    ReferenceNumber NVARCHAR(120) NOT NULL DEFAULT '',
    Remarks NVARCHAR(500) NOT NULL DEFAULT '',
    IsDeleted BIT NOT NULL DEFAULT 0,
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ModifiedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CreatedBy NVARCHAR(150) NOT NULL DEFAULT 'system',
    ModifiedBy NVARCHAR(150) NOT NULL DEFAULT 'system'
);

CREATE INDEX IX_OtherExpenses_ExpenseDate ON OtherExpenses(ExpenseDate);
CREATE INDEX IX_OtherExpenses_Category ON OtherExpenses(Category);
CREATE INDEX IX_OtherExpenses_IsDeleted ON OtherExpenses(IsDeleted);

CREATE TABLE AuditLogs (
    AuditLogId BIGINT IDENTITY(1,1) PRIMARY KEY,
    EntityType NVARCHAR(60) NOT NULL,
    EntityId NVARCHAR(60) NOT NULL,
    Action NVARCHAR(40) NOT NULL,
    ActorEmail NVARCHAR(150) NOT NULL,
    ActorRole NVARCHAR(40) NOT NULL,
    Details NVARCHAR(500) NOT NULL DEFAULT '',
    CreatedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
