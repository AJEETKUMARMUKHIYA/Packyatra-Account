import Database from 'better-sqlite3';
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

let dbInstance: any;
let poolInstance: any = null;

const sqlHost = process.env['SQL_HOST'];

if (sqlHost) {
  try {
    poolInstance = new Pool({
      host: sqlHost,
      user: process.env['SQL_USER'] || process.env['SQL_ADMIN_USER'],
      password: process.env['SQL_PASSWORD'] || process.env['SQL_ADMIN_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 5000,
    });
    dbInstance = drizzlePg(poolInstance, { schema });
    console.log('[Database] Connected to PostgreSQL');
  } catch (err) {
    console.warn('[Database] Failed to connect to PostgreSQL, falling back to SQLite in-memory:', err);
  }
}

if (!dbInstance) {
  const sqliteDb = new Database(':memory:');
  sqliteDb.function('now', () => new Date().toISOString());
  sqliteDb.function('NOW', () => new Date().toISOString());

  const originalPrepare = sqliteDb.prepare.bind(sqliteDb);
  sqliteDb.prepare = function (sql: string) {
    const stmt = originalPrepare(sql);
    const originalRun = stmt.run.bind(stmt);
    const originalAll = stmt.all.bind(stmt);
    const originalGet = stmt.get.bind(stmt);

    const sanitizeParams = (params: any[]) => {
      if (params.length === 1 && params[0] !== null && typeof params[0] === 'object' && !Array.isArray(params[0]) && !(params[0] instanceof Date)) {
        const obj = { ...params[0] };
        for (const key of Object.keys(obj)) {
          const val = obj[key];
          if (val instanceof Date) {
            obj[key] = val.toISOString();
          } else if (typeof val === 'boolean') {
            obj[key] = val ? 1 : 0;
          }
        }
        return [obj];
      }
      return params.map((p: any) => {
        if (p instanceof Date) {
          return p.toISOString();
        }
        if (typeof p === 'boolean') {
          return p ? 1 : 0;
        }
        return p;
      });
    };

    stmt.run = function (...args: any[]) {
      return originalRun(...sanitizeParams(args));
    };
    stmt.all = function (...args: any[]) {
      return originalAll(...sanitizeParams(args));
    };
    stmt.get = function (...args: any[]) {
      return originalGet(...sanitizeParams(args));
    };

    return stmt;
  };

  dbInstance = drizzleSqlite(sqliteDb, { schema });
  dbInstance.transaction = async (fn: any) => {
    sqliteDb.prepare('BEGIN').run();
    try {
      const result = await fn(dbInstance);
      sqliteDb.prepare('COMMIT').run();
      return result;
    } catch (err) {
      sqliteDb.prepare('ROLLBACK').run();
      throw err;
    }
  };

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      can_edit_bookings INTEGER NOT NULL DEFAULT 0,
      can_delete_bookings INTEGER NOT NULL DEFAULT 0,
      can_manage_payments INTEGER NOT NULL DEFAULT 0,
      can_manage_tax INTEGER NOT NULL DEFAULT 0,
      can_manage_settings_and_users INTEGER NOT NULL DEFAULT 0,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT UNIQUE,
      username TEXT,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT,
      role_id INTEGER,
      role_name TEXT NOT NULL DEFAULT 'Viewer',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_date TEXT,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS vendors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vendor_name TEXT NOT NULL UNIQUE,
      contact_person TEXT NOT NULL DEFAULT '',
      mobile_number TEXT NOT NULL DEFAULT '',
      email_address TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      gst_number TEXT NOT NULL DEFAULT '',
      pan_number TEXT NOT NULL DEFAULT '',
      bank_account_details TEXT NOT NULL DEFAULT '',
      ifsc_code TEXT NOT NULL DEFAULT '',
      vendor_type TEXT NOT NULL DEFAULT 'Both',
      status TEXT NOT NULL DEFAULT 'Active',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS gst_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      percentage TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS application_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      setting_key TEXT NOT NULL UNIQUE,
      setting_value TEXT NOT NULL,
      description TEXT NOT NULL,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      serial_no INTEGER NOT NULL,
      booking_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      shifting_date TEXT NOT NULL,
      shifting_from TEXT NOT NULL,
      shifting_to TEXT NOT NULL,
      gst_percentage TEXT NOT NULL,
      shifting_type TEXT NOT NULL,
      total_amount TEXT NOT NULL,
      gst_amount TEXT NOT NULL,
      total_with_gst TEXT NOT NULL,
      insurance_amount TEXT,
      vendor_id INTEGER NOT NULL,
      vendor_name TEXT NOT NULL,
      remarks TEXT NOT NULL DEFAULT '',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS booking_financials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL UNIQUE,
      local_shifting_85 TEXT NOT NULL DEFAULT '0.00',
      local_tds_1 TEXT NOT NULL DEFAULT '0.00',
      local_net_payable TEXT NOT NULL DEFAULT '0.00',
      line_shifting_80 TEXT NOT NULL DEFAULT '0.00',
      line_tds_1 TEXT NOT NULL DEFAULT '0.00',
      line_net_payable TEXT NOT NULL DEFAULT '0.00',
      packyatra_revenue_15 TEXT NOT NULL DEFAULT '0.00',
      packyatra_revenue_20 TEXT NOT NULL DEFAULT '0.00',
      gross_vendor_share TEXT NOT NULL,
      tds_amount TEXT NOT NULL,
      net_vendor_payable TEXT NOT NULL,
      packyatra_revenue TEXT NOT NULL,
      vendor_share_pct_snapshot TEXT NOT NULL,
      tds_pct_snapshot TEXT NOT NULL,
      packyatra_pct_snapshot TEXT NOT NULL,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS token_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      actual_amount_received TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      transaction_reference TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS token_refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      refund_amount TEXT NOT NULL,
      refund_date TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      transaction_reference TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS vendor_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      vendor_id INTEGER NOT NULL,
      gross_vendor_share TEXT NOT NULL,
      tds_amount TEXT NOT NULL,
      net_payable TEXT NOT NULL,
      amount_paid TEXT NOT NULL DEFAULT '0.00',
      is_authorized_adjustment INTEGER NOT NULL DEFAULT 0,
      payment_date TEXT,
      payment_mode TEXT NOT NULL DEFAULT '',
      transaction_reference TEXT NOT NULL DEFAULT '',
      payment_status TEXT NOT NULL DEFAULT 'Pending',
      remarks TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS tds_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL UNIQUE,
      vendor_id INTEGER NOT NULL,
      shifting_type TEXT NOT NULL,
      gross_vendor_share TEXT NOT NULL,
      tds_percentage TEXT NOT NULL,
      tds_amount TEXT NOT NULL,
      financial_year TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'Deducted - Pending Deposit',
      deposited_date TEXT,
      challan_number TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS gst_remittances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      period_month TEXT NOT NULL,
      gst_percentage TEXT NOT NULL,
      amount_deposited TEXT NOT NULL,
      deposited_date TEXT NOT NULL,
      challan_reference TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS other_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      amount TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      paid_to TEXT NOT NULL DEFAULT '',
      reference_number TEXT NOT NULL DEFAULT '',
      remarks TEXT NOT NULL DEFAULT '',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      modified_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_by TEXT NOT NULL DEFAULT 'system',
      modified_by TEXT NOT NULL DEFAULT 'system'
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  console.log('[Database] Using SQLite in-memory database storage');
}

export const db = dbInstance;
export const pool = poolInstance;
export const createPool = () => poolInstance;
