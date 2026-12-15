-- PostgreSQL Idempotent Seed Data: One Account Per Built-In Role
-- Roles: Admin, Accountant, Operations, Viewer
-- Note: Passwords are never hardcoded in SQL. Assign passwords via User Management
--       in the UI or configure SEED_DEFAULT_PASSWORD in server environment secrets.

INSERT INTO users (username, email, display_name, password_hash, role_id, role_name, is_active, created_by, modified_by)
SELECT 'admin', 'admin@packyatra.internal', 'Workspace Admin', NULL, r.id, r.name, TRUE, 'seed', 'seed'
FROM roles r
WHERE r.name = 'Admin'
  AND NOT EXISTS (
    SELECT 1 FROM users u WHERE LOWER(u.username) = 'admin' OR LOWER(u.email) = 'admin@packyatra.internal'
  );

INSERT INTO users (username, email, display_name, password_hash, role_id, role_name, is_active, created_by, modified_by)
SELECT 'accountant', 'accountant@packyatra.internal', 'PackYatra Accountant', NULL, r.id, r.name, TRUE, 'seed', 'seed'
FROM roles r
WHERE r.name = 'Accountant'
  AND NOT EXISTS (
    SELECT 1 FROM users u WHERE LOWER(u.username) = 'accountant' OR LOWER(u.email) = 'accountant@packyatra.internal'
  );

INSERT INTO users (username, email, display_name, password_hash, role_id, role_name, is_active, created_by, modified_by)
SELECT 'operations', 'operations@packyatra.internal', 'PackYatra Operations', NULL, r.id, r.name, TRUE, 'seed', 'seed'
FROM roles r
WHERE r.name = 'Operations'
  AND NOT EXISTS (
    SELECT 1 FROM users u WHERE LOWER(u.username) = 'operations' OR LOWER(u.email) = 'operations@packyatra.internal'
  );

INSERT INTO users (username, email, display_name, password_hash, role_id, role_name, is_active, created_by, modified_by)
SELECT 'viewer', 'viewer@packyatra.internal', 'PackYatra Viewer', NULL, r.id, r.name, TRUE, 'seed', 'seed'
FROM roles r
WHERE r.name = 'Viewer'
  AND NOT EXISTS (
    SELECT 1 FROM users u WHERE LOWER(u.username) = 'viewer' OR LOWER(u.email) = 'viewer@packyatra.internal'
  );
