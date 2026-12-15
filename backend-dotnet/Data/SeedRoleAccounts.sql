-- Microsoft SQL Server Idempotent Seed Data: One Account Per Built-In Role
-- Roles: Admin, Accountant, Operations, Viewer
-- Note: Never hardcode literal passwords in SQL. Pass a PBKDF2 hash via @SeedPasswordHash
--       or leave empty and set each account's password in User Management after Admin setup.

DECLARE @SeedPasswordHash NVARCHAR(500) = N'';

IF NOT EXISTS (SELECT 1 FROM Users WHERE LOWER(Username) = 'admin' OR LOWER(Email) = 'admin@packyatra.internal')
BEGIN
    INSERT INTO Users (Username, Email, DisplayName, PasswordHash, RoleId, IsActive, CreatedBy, ModifiedBy)
    SELECT N'admin', N'admin@packyatra.internal', N'Workspace Admin', @SeedPasswordHash, RoleId, 1, N'seed', N'seed'
    FROM Roles WHERE Name = N'Admin';
END;

IF NOT EXISTS (SELECT 1 FROM Users WHERE LOWER(Username) = 'accountant' OR LOWER(Email) = 'accountant@packyatra.internal')
BEGIN
    INSERT INTO Users (Username, Email, DisplayName, PasswordHash, RoleId, IsActive, CreatedBy, ModifiedBy)
    SELECT N'accountant', N'accountant@packyatra.internal', N'PackYatra Accountant', @SeedPasswordHash, RoleId, 1, N'seed', N'seed'
    FROM Roles WHERE Name = N'Accountant';
END;

IF NOT EXISTS (SELECT 1 FROM Users WHERE LOWER(Username) = 'operations' OR LOWER(Email) = 'operations@packyatra.internal')
BEGIN
    INSERT INTO Users (Username, Email, DisplayName, PasswordHash, RoleId, IsActive, CreatedBy, ModifiedBy)
    SELECT N'operations', N'operations@packyatra.internal', N'PackYatra Operations', @SeedPasswordHash, RoleId, 1, N'seed', N'seed'
    FROM Roles WHERE Name = N'Operations';
END;

IF NOT EXISTS (SELECT 1 FROM Users WHERE LOWER(Username) = 'viewer' OR LOWER(Email) = 'viewer@packyatra.internal')
BEGIN
    INSERT INTO Users (Username, Email, DisplayName, PasswordHash, RoleId, IsActive, CreatedBy, ModifiedBy)
    SELECT N'viewer', N'viewer@packyatra.internal', N'PackYatra Viewer', @SeedPasswordHash, RoleId, 1, N'seed', N'seed'
    FROM Roles WHERE Name = N'Viewer';
END;
