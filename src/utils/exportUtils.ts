import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateDDMMYYYY, formatINR } from './formatters.ts';

export interface MisBookingRow {
  id: number;
  serialNo: number;
  bookingNumber: string;
  customerName: string;
  shiftingDate: string;
  shiftingFrom: string;
  shiftingTo: string;
  gstPercentage: number;
  shiftingType: 'Local' | 'Line';
  totalAmount: number;
  gstAmount: number;
  totalWithGst: number;
  insuranceAmount?: number | null;
  actualTokenReceived: number;
  vendorId: number;
  vendorName: string;
  localShifting85: number;
  localTds1: number;
  localNetPayable: number;
  lineShifting80: number;
  lineTds1: number;
  lineNetPayable: number;
  packyatraRevenue15: number;
  packyatraRevenue20: number;
  grossVendorShare: number;
  tdsAmount: number;
  netVendorPayable: number;
  vendorAmountPaid: number;
  vendorOutstanding: number;
  packyatraRevenue: number;
  remarks: string;
}

/**
 * Exports Revenue MIS rows in the 20-column PackYatra MIS Excel structure.
 */
export function exportRevenueMisToExcel(rows: MisBookingRow[], filename = 'PackYatra_Revenue_MIS.xlsx') {
  const mapped = rows.map((r) => ({
    'Sl No': r.serialNo,
    'Customer Name': r.customerName,
    'Shifting Date': formatDateDDMMYYYY(r.shiftingDate),
    'Shifting From': r.shiftingFrom,
    'Shifting To': r.shiftingTo,
    'GST %': `${r.gstPercentage}%`,
    'Shifting Type': r.shiftingType,
    'Total Amount': r.totalAmount,
    'GST Amount': r.gstAmount,
    'Total + GST': r.totalWithGst,
    'Vendor Name': r.vendorName,
    'Local Shifting (85%)': r.shiftingType === 'Local' ? r.localShifting85 : 0,
    'Local 1% TDS of 85%': r.shiftingType === 'Local' ? r.localTds1 : 0,
    'Local Shifting (85%) - 1% TDS of 85%': r.shiftingType === 'Local' ? r.localNetPayable : 0,
    'Line Shifting (80%)': r.shiftingType === 'Line' ? r.lineShifting80 : 0,
    'Line 1% TDS of 80%': r.shiftingType === 'Line' ? r.lineTds1 : 0,
    'Line Shifting (80%) - 1% TDS of 80%': r.shiftingType === 'Line' ? r.lineNetPayable : 0,
    'Packyatra Revenue (15%)': r.shiftingType === 'Local' ? r.packyatraRevenue15 : 0,
    'Packyatra Revenue (20%)': r.shiftingType === 'Line' ? r.packyatraRevenue20 : 0,
    'Insurance Amount': r.insuranceAmount !== null && r.insuranceAmount !== undefined ? r.insuranceAmount : '',
    Remarks: r.remarks || '',
  }));

  const ws = XLSX.utils.json_to_sheet(mapped);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Revenue MIS');
  XLSX.writeFile(wb, filename);
}

export function exportGenericToExcel(
  data: Array<Record<string, unknown>>,
  sheetName: string,
  filename: string,
) {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}

export function exportReportToPdf(params: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Packyatra Relocation Private Limited', 40, 36);
  doc.setFontSize(11);
  doc.setTextColor(29, 78, 216);
  doc.text(params.title, 40, 54);
  if (params.subtitle) {
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(params.subtitle, 40, 68);
  }

  autoTable(doc, {
    startY: params.subtitle ? 80 : 66,
    head: [params.headers],
    body: params.rows,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [29, 78, 216], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(params.filename);
}

export function downloadSampleMisTemplate() {
  const sample = [
    {
      'Sl No': 1,
      'Customer Name': 'Test Customer',
      'Shifting Date': '13-12-2026',
      'Shifting From': 'Whitefield, Bengaluru',
      'Shifting To': 'HSR Layout, Bengaluru',
      'GST %': '18%',
      'Shifting Type': 'Local',
      'Total Amount': 10000,
      'GST Amount': 1800,
      'Total + GST': 11800,
      'Vendor Name': 'Southern Cargo Carriers',
      'Local Shifting (85%)': 8500,
      'Local 1% TDS of 85%': 85,
      'Local Shifting (85%) - 1% TDS of 85%': 8415,
      'Line Shifting (80%)': 0,
      'Line 1% TDS of 80%': 0,
      'Line Shifting (80%) - 1% TDS of 80%': 0,
      'Packyatra Revenue (15%)': 1500,
      'Packyatra Revenue (20%)': 0,
      'Insurance Amount': '',
      Remarks: 'Sample Local Shifting import row (backend recalculates all amounts)',
    },
  ];
  exportGenericToExcel(sample, 'Revenue MIS', 'PackYatra_MIS_Import_Template.xlsx');
}

export { formatINR };
