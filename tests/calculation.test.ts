import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBookingFinancials,
  DEFAULT_CALCULATION_SETTINGS,
  getIndianFinancialYear,
} from '../src/services/calculationService.ts';

test('Local shifting benchmark: ₹10,000 base with 18% GST', () => {
  const res = calculateBookingFinancials({
    totalAmount: 10000,
    gstPercentage: 18,
    shiftingType: 'Local',
    shiftingDate: '2026-12-13',
  });

  assert.equal(res.baseAmount, 10000);
  assert.equal(res.gstAmount, 1800);
  assert.equal(res.totalWithGst, 11800);
  assert.equal(res.localShifting85, 8500);
  assert.equal(res.localTds1, 85);
  assert.equal(res.localNetPayable, 8415);
  assert.equal(res.packyatraRevenue15, 1500);
  assert.equal(res.lineShifting80, 0);
  assert.equal(res.lineTds1, 0);
  assert.equal(res.lineNetPayable, 0);
  assert.equal(res.packyatraRevenue20, 0);
  assert.equal(res.grossVendorShare, 8500);
  assert.equal(res.tdsAmount, 85);
  assert.equal(res.netVendorPayable, 8415);
  assert.equal(res.packyatraRevenue, 1500);
  assert.equal(res.financialYear, '2026-27');
});

test('Line shifting benchmark: ₹10,000 base with 18% GST', () => {
  const res = calculateBookingFinancials({
    totalAmount: 10000,
    gstPercentage: 18,
    shiftingType: 'Line',
    shiftingDate: '2026-02-15',
  });

  assert.equal(res.baseAmount, 10000);
  assert.equal(res.gstAmount, 1800);
  assert.equal(res.totalWithGst, 11800);
  assert.equal(res.localShifting85, 0);
  assert.equal(res.localTds1, 0);
  assert.equal(res.localNetPayable, 0);
  assert.equal(res.packyatraRevenue15, 0);
  assert.equal(res.lineShifting80, 8000);
  assert.equal(res.lineTds1, 80);
  assert.equal(res.lineNetPayable, 7920);
  assert.equal(res.packyatraRevenue20, 2000);
  assert.equal(res.grossVendorShare, 8000);
  assert.equal(res.tdsAmount, 80);
  assert.equal(res.netVendorPayable, 7920);
  assert.equal(res.packyatraRevenue, 2000);
  assert.equal(res.financialYear, '2025-26');
});

test('Supports 0%, 5%, and 10% GST with decimal rounding', () => {
  const res0 = calculateBookingFinancials({
    totalAmount: 12345.67,
    gstPercentage: 0,
    shiftingType: 'Local',
  });
  assert.equal(res0.gstAmount, 0);
  assert.equal(res0.totalWithGst, 12345.67);
  assert.equal(res0.localShifting85, 10493.82);
  assert.equal(res0.localTds1, 104.94);
  assert.equal(res0.localNetPayable, 10388.88);
  assert.equal(res0.lineNetPayable, 0);
  assert.equal(res0.netVendorPayable, 10388.88);
  assert.equal(res0.packyatraRevenue15, 1851.85);

  const res5 = calculateBookingFinancials({
    totalAmount: 20000,
    gstPercentage: 5,
    shiftingType: 'Local',
  });
  assert.equal(res5.gstAmount, 1000);
  assert.equal(res5.totalWithGst, 21000);
  assert.equal(res5.grossVendorShare, 17000);
  assert.equal(res5.tdsAmount, 170);
  assert.equal(res5.localNetPayable, 16830);
  assert.equal(res5.packyatraRevenue, 3000);

  const res10 = calculateBookingFinancials({
    totalAmount: 25000,
    gstPercentage: 10,
    shiftingType: 'Line',
  });
  assert.equal(res10.gstAmount, 2500);
  assert.equal(res10.totalWithGst, 27500);
  assert.equal(res10.grossVendorShare, 20000);
  assert.equal(res10.tdsAmount, 200);
  assert.equal(res10.lineNetPayable, 19800);
  assert.equal(res10.localNetPayable, 0);
  assert.equal(res10.netVendorPayable, 19800);
  assert.equal(res10.packyatraRevenue, 5000);
});

test('Rejects negative amounts, zero amounts, and disallowed GST rates', () => {
  assert.throws(() =>
    calculateBookingFinancials({
      totalAmount: -5000,
      gstPercentage: 18,
      shiftingType: 'Local',
    }),
  );

  assert.throws(() =>
    calculateBookingFinancials({
      totalAmount: 0,
      gstPercentage: 18,
      shiftingType: 'Local',
    }),
  );

  assert.throws(() =>
    calculateBookingFinancials({
      totalAmount: 10000,
      gstPercentage: 12,
      shiftingType: 'Local',
    }),
  );
});

test('Respects custom configurable percentages from Application Settings', () => {
  const custom = {
    ...DEFAULT_CALCULATION_SETTINGS,
    localVendorSharePct: 82,
    localTdsPct: 2,
    localPackyatraPct: 18,
  };
  const res = calculateBookingFinancials(
    { totalAmount: 10000, gstPercentage: 18, shiftingType: 'Local' },
    custom,
  );
  assert.equal(res.localShifting85, 8200);
  assert.equal(res.localTds1, 164);
  assert.equal(res.localNetPayable, 8036);
  assert.equal(res.netVendorPayable, 8036);
  assert.equal(res.packyatraRevenue15, 1800);
});

test('Indian Financial Year derivation handles April boundary cleanly', () => {
  assert.equal(getIndianFinancialYear('2026-03-31'), '2025-26');
  assert.equal(getIndianFinancialYear('2026-04-01'), '2026-27');
});
