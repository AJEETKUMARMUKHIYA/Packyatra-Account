export type ShiftingType = 'Local' | 'Line';

export interface CalculationSettings {
  localVendorSharePct: number;
  localTdsPct: number;
  localPackyatraPct: number;
  lineVendorSharePct: number;
  lineTdsPct: number;
  linePackyatraPct: number;
  allowedGstRates: number[];
}

export const DEFAULT_CALCULATION_SETTINGS: CalculationSettings = {
  localVendorSharePct: 85,
  localTdsPct: 1,
  localPackyatraPct: 15,
  lineVendorSharePct: 80,
  lineTdsPct: 1,
  linePackyatraPct: 20,
  allowedGstRates: [0, 5, 10, 18],
};

export interface BookingCalculationInput {
  totalAmount: number;
  gstPercentage: number;
  shiftingType: ShiftingType;
  shiftingDate?: string;
}

export interface BookingCalculationResult {
  baseAmount: number;
  gstPercentage: number;
  gstAmount: number;
  totalWithGst: number;
  shiftingType: ShiftingType;
  localShifting85: number;
  localTds1: number;
  localNetPayable: number;
  lineShifting80: number;
  lineTds1: number;
  lineNetPayable: number;
  packyatraRevenue15: number;
  packyatraRevenue20: number;
  grossVendorShare: number;
  tdsPercentage: number;
  tdsAmount: number;
  netVendorPayable: number;
  packyatraRevenue: number;
  vendorSharePctApplied: number;
  packyatraPctApplied: number;
  financialYear: string;
}

/**
 * Deterministic currency rounding to 2 decimal places.
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error('Financial value must be a finite number.');
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Derives Indian Financial Year (April to March) from YYYY-MM-DD date string.
 * Example: 2026-12-13 -> "2026-27", 2026-02-15 -> "2025-26".
 */
export function getIndianFinancialYear(dateStr?: string): string {
  const parsed = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00Z`)
    : new Date();
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth() + 1; // 1-12
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

/**
 * Core backend financial calculation engine.
 * Rules:
 * - GST is calculated on base Total Amount.
 * - Token (10%) is calculated on base Total Amount.
 * - Vendor share & PackYatra revenue are ALWAYS calculated on base Total Amount (never on GST-inclusive total).
 * - TDS (1%) is calculated strictly on the applicable Gross Vendor Share.
 * - Local: 85% Vendor Share, 1% TDS of 85%, 15% PackYatra Revenue.
 * - Line: 80% Vendor Share, 1% TDS of 80%, 20% PackYatra Revenue.
 */
export function calculateBookingFinancials(
  input: BookingCalculationInput,
  settings: CalculationSettings = DEFAULT_CALCULATION_SETTINGS,
): BookingCalculationResult {
  const totalAmount = Number(input.totalAmount);
  const gstPercentage = Number(input.gstPercentage);

  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    throw new Error('Total Amount must be a non-negative number.');
  }
  if (totalAmount === 0) {
    throw new Error('Total Amount must be greater than zero.');
  }
  if (!Number.isFinite(gstPercentage) || gstPercentage < 0) {
    throw new Error('GST Percentage must be a valid non-negative rate.');
  }
  if (!settings.allowedGstRates.includes(gstPercentage)) {
    throw new Error(
      `GST Percentage ${gstPercentage}% is not allowed. Permitted rates: ${settings.allowedGstRates.join('%, ')}%.`,
    );
  }
  if (input.shiftingType !== 'Local' && input.shiftingType !== 'Line') {
    throw new Error('Shifting Type must be either "Local" or "Line".');
  }

  const baseAmount = round2(totalAmount);
  const gstAmount = round2((baseAmount * gstPercentage) / 100);
  const totalWithGst = round2(baseAmount + gstAmount);

  let localShifting85 = 0;
  let localTds1 = 0;
  let localNetPayable = 0;
  let lineShifting80 = 0;
  let lineTds1 = 0;
  let lineNetPayable = 0;
  let packyatraRevenue15 = 0;
  let packyatraRevenue20 = 0;
  let grossVendorShare = 0;
  let tdsAmount = 0;
  let packyatraRevenue = 0;
  let vendorSharePctApplied = 0;
  let tdsPercentage = 0;
  let packyatraPctApplied = 0;

  if (input.shiftingType === 'Local') {
    vendorSharePctApplied = settings.localVendorSharePct;
    tdsPercentage = settings.localTdsPct;
    packyatraPctApplied = settings.localPackyatraPct;

    localShifting85 = round2((baseAmount * vendorSharePctApplied) / 100);
    localTds1 = round2((localShifting85 * tdsPercentage) / 100);
    localNetPayable = round2(localShifting85 - localTds1);
    packyatraRevenue15 = round2((baseAmount * packyatraPctApplied) / 100);

    grossVendorShare = localShifting85;
    tdsAmount = localTds1;
    packyatraRevenue = packyatraRevenue15;
  } else {
    vendorSharePctApplied = settings.lineVendorSharePct;
    tdsPercentage = settings.lineTdsPct;
    packyatraPctApplied = settings.linePackyatraPct;

    lineShifting80 = round2((baseAmount * vendorSharePctApplied) / 100);
    lineTds1 = round2((lineShifting80 * tdsPercentage) / 100);
    lineNetPayable = round2(lineShifting80 - lineTds1);
    packyatraRevenue20 = round2((baseAmount * packyatraPctApplied) / 100);

    grossVendorShare = lineShifting80;
    tdsAmount = lineTds1;
    packyatraRevenue = packyatraRevenue20;
  }

  const netVendorPayable = round2(grossVendorShare - tdsAmount);

  return {
    baseAmount,
    gstPercentage,
    gstAmount,
    totalWithGst,
    shiftingType: input.shiftingType,
    localShifting85,
    localTds1,
    localNetPayable,
    lineShifting80,
    lineTds1,
    lineNetPayable,
    packyatraRevenue15,
    packyatraRevenue20,
    grossVendorShare,
    tdsPercentage,
    tdsAmount,
    netVendorPayable,
    packyatraRevenue,
    vendorSharePctApplied,
    packyatraPctApplied,
    financialYear: getIndianFinancialYear(input.shiftingDate),
  };
}
