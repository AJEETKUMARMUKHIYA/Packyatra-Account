const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return inrFormatter.format(num);
}

export function formatINRCompact(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return inrCompactFormatter.format(num);
}

/**
 * Converts YYYY-MM-DD to DD-MM-YYYY for Indian accounting presentation.
 */
export function formatDateDDMMYYYY(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate);
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}
