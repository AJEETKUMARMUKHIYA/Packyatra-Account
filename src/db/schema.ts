import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // Built-in: Admin, Accountant, Operations, Viewer + custom roles
  description: text('description').notNull(),
  isSystem: boolean('is_system').notNull().default(false),
  canEditBookings: boolean('can_edit_bookings').notNull().default(false),
  canDeleteBookings: boolean('can_delete_bookings').notNull().default(false),
  canManagePayments: boolean('can_manage_payments').notNull().default(false),
  canManageTax: boolean('can_manage_tax').notNull().default(false),
  canManageSettingsAndUsers: boolean('can_manage_settings_and_users').notNull().default(false),
  createdDate: timestamp('created_date').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(), // Firebase Auth UID (optional)
  username: text('username'), // Internal login username (lowercase, enforced unique in app & index)
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash'), // Server-hashed scrypt password for internal login
  roleId: integer('role_id').references(() => roles.id),
  roleName: text('role_name').notNull().default('Viewer'), // Admin, Accountant, Operations, Viewer
  isActive: boolean('is_active').notNull().default(true),
  lastLoginDate: timestamp('last_login_date'),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  city: text('city').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  vendorName: text('vendor_name').notNull().unique(),
  contactPerson: text('contact_person').notNull().default(''),
  mobileNumber: text('mobile_number').notNull().default(''),
  emailAddress: text('email_address').notNull().default(''),
  address: text('address').notNull().default(''),
  gstNumber: text('gst_number').notNull().default(''),
  panNumber: text('pan_number').notNull().default(''),
  bankAccountDetails: text('bank_account_details').notNull().default(''),
  ifscCode: text('ifsc_code').notNull().default(''),
  vendorType: text('vendor_type').notNull().default('Both'), // Local, Line, Both
  status: text('status').notNull().default('Active'), // Active, Inactive
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const gstRates = pgTable('gst_rates', {
  id: serial('id').primaryKey(),
  percentage: numeric('percentage', { precision: 5, scale: 2 }).notNull().unique(),
  label: text('label').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdDate: timestamp('created_date').defaultNow().notNull(),
});

export const applicationSettings = pgTable('application_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  settingValue: text('setting_value').notNull(),
  description: text('description').notNull(),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    serialNo: integer('serial_no').notNull(),
    bookingNumber: text('booking_number').notNull().unique(),
    customerId: integer('customer_id').references(() => customers.id),
    customerName: text('customer_name').notNull(),
    shiftingDate: text('shifting_date').notNull(), // YYYY-MM-DD
    shiftingFrom: text('shifting_from').notNull(),
    shiftingTo: text('shifting_to').notNull(),
    gstPercentage: numeric('gst_percentage', { precision: 5, scale: 2 }).notNull(),
    shiftingType: text('shifting_type').notNull(), // Local | Line
    totalAmount: numeric('total_amount', { precision: 18, scale: 2 }).notNull(),
    gstAmount: numeric('gst_amount', { precision: 18, scale: 2 }).notNull(),
    totalWithGst: numeric('total_with_gst', { precision: 18, scale: 2 }).notNull(),
    insuranceAmount: numeric('insurance_amount', { precision: 18, scale: 2 }),
    vendorId: integer('vendor_id')
      .references(() => vendors.id)
      .notNull(),
    vendorName: text('vendor_name').notNull(),
    remarks: text('remarks').notNull().default(''),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdDate: timestamp('created_date').defaultNow().notNull(),
    modifiedDate: timestamp('modified_date').defaultNow().notNull(),
    createdBy: text('created_by').notNull().default('system'),
    modifiedBy: text('modified_by').notNull().default('system'),
  },
  (table) => [
    index('idx_bookings_booking_number').on(table.bookingNumber),
    index('idx_bookings_shifting_date').on(table.shiftingDate),
    index('idx_bookings_vendor_id').on(table.vendorId),
    index('idx_bookings_shifting_type').on(table.shiftingType),
    index('idx_bookings_is_deleted').on(table.isDeleted),
  ],
);

export const bookingFinancials = pgTable('booking_financials', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  localShifting85: numeric('local_shifting_85', { precision: 18, scale: 2 }).notNull().default('0.00'),
  localTds1: numeric('local_tds_1', { precision: 18, scale: 2 }).notNull().default('0.00'),
  localNetPayable: numeric('local_net_payable', { precision: 18, scale: 2 }).notNull().default('0.00'),
  lineShifting80: numeric('line_shifting_80', { precision: 18, scale: 2 }).notNull().default('0.00'),
  lineTds1: numeric('line_tds_1', { precision: 18, scale: 2 }).notNull().default('0.00'),
  lineNetPayable: numeric('line_net_payable', { precision: 18, scale: 2 }).notNull().default('0.00'),
  packyatraRevenue15: numeric('packyatra_revenue_15', { precision: 18, scale: 2 }).notNull().default('0.00'),
  packyatraRevenue20: numeric('packyatra_revenue_20', { precision: 18, scale: 2 }).notNull().default('0.00'),
  grossVendorShare: numeric('gross_vendor_share', { precision: 18, scale: 2 }).notNull(),
  tdsAmount: numeric('tds_amount', { precision: 18, scale: 2 }).notNull(),
  netVendorPayable: numeric('net_vendor_payable', { precision: 18, scale: 2 }).notNull(),
  packyatraRevenue: numeric('packyatra_revenue', { precision: 18, scale: 2 }).notNull(),
  vendorSharePctSnapshot: numeric('vendor_share_pct_snapshot', { precision: 5, scale: 2 }).notNull(),
  tdsPctSnapshot: numeric('tds_pct_snapshot', { precision: 5, scale: 2 }).notNull(),
  packyatraPctSnapshot: numeric('packyatra_pct_snapshot', { precision: 5, scale: 2 }).notNull(),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const tokenPayments = pgTable('token_payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  actualAmountReceived: numeric('actual_amount_received', { precision: 18, scale: 2 }).notNull(),
  paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
  paymentMode: text('payment_mode').notNull(), // UPI, NEFT, RTGS, IMPS, Cash, Cheque
  transactionReference: text('transaction_reference').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const tokenRefunds = pgTable('token_refunds', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  refundAmount: numeric('refund_amount', { precision: 18, scale: 2 }).notNull(),
  refundDate: text('refund_date').notNull(), // YYYY-MM-DD
  paymentMode: text('payment_mode').notNull(), // UPI, NEFT, RTGS, IMPS, Cash, Cheque
  transactionReference: text('transaction_reference').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const vendorPayments = pgTable('vendor_payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  vendorId: integer('vendor_id')
    .references(() => vendors.id)
    .notNull(),
  grossVendorShare: numeric('gross_vendor_share', { precision: 18, scale: 2 }).notNull(),
  tdsAmount: numeric('tds_amount', { precision: 18, scale: 2 }).notNull(),
  netPayable: numeric('net_payable', { precision: 18, scale: 2 }).notNull(),
  amountPaid: numeric('amount_paid', { precision: 18, scale: 2 }).notNull(),
  isAuthorizedAdjustment: boolean('is_authorized_adjustment').notNull().default(false),
  paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
  paymentMode: text('payment_mode').notNull(), // NEFT, RTGS, IMPS, UPI, Cash, Cheque
  transactionReference: text('transaction_reference').notNull().default(''),
  paymentStatus: text('payment_status').notNull(), // Pending, Partially Paid, Paid
  remarks: text('remarks').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const tdsRecords = pgTable('tds_records', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  vendorId: integer('vendor_id')
    .references(() => vendors.id)
    .notNull(),
  shiftingType: text('shifting_type').notNull(), // Local | Line
  grossVendorShare: numeric('gross_vendor_share', { precision: 18, scale: 2 }).notNull(),
  tdsPercentage: numeric('tds_percentage', { precision: 5, scale: 2 }).notNull(),
  tdsAmount: numeric('tds_amount', { precision: 18, scale: 2 }).notNull(),
  financialYear: text('financial_year').notNull(), // e.g. 2026-27
  paymentStatus: text('payment_status').notNull().default('Deducted - Pending Deposit'),
  depositedDate: text('deposited_date'),
  challanNumber: text('challan_number').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const gstRemittances = pgTable('gst_remittances', {
  id: serial('id').primaryKey(),
  periodMonth: text('period_month').notNull(), // YYYY-MM
  gstPercentage: numeric('gst_percentage', { precision: 5, scale: 2 }).notNull(),
  amountDeposited: numeric('amount_deposited', { precision: 18, scale: 2 }).notNull(),
  depositedDate: text('deposited_date').notNull(), // YYYY-MM-DD
  challanReference: text('challan_reference').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
});

export const otherExpenses = pgTable('other_expenses', {
  id: serial('id').primaryKey(),
  expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
  category: text('category').notNull(),
  title: text('title').notNull(),
  amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
  paymentMode: text('payment_mode').notNull(), // UPI, NEFT, RTGS, IMPS, Cash, Cheque, Card
  paidTo: text('paid_to').notNull().default(''),
  referenceNumber: text('reference_number').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdDate: timestamp('created_date').defaultNow().notNull(),
  modifiedDate: timestamp('modified_date').defaultNow().notNull(),
  createdBy: text('created_by').notNull().default('system'),
  modifiedBy: text('modified_by').notNull().default('system'),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  action: text('action').notNull(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  details: text('details').notNull().default(''),
  createdDate: timestamp('created_date').defaultNow().notNull(),
});

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  vendor: one(vendors, {
    fields: [bookings.vendorId],
    references: [vendors.id],
  }),
  customer: one(customers, {
    fields: [bookings.customerId],
    references: [customers.id],
  }),
  financials: one(bookingFinancials, {
    fields: [bookings.id],
    references: [bookingFinancials.bookingId],
  }),
  tokenPayments: many(tokenPayments),
  tokenRefunds: many(tokenRefunds),
  vendorPayments: many(vendorPayments),
  tdsRecord: one(tdsRecords, {
    fields: [bookings.id],
    references: [tdsRecords.bookingId],
  }),
}));

export const vendorsRelations = relations(vendors, ({ many }) => ({
  bookings: many(bookings),
  vendorPayments: many(vendorPayments),
  tdsRecords: many(tdsRecords),
}));
