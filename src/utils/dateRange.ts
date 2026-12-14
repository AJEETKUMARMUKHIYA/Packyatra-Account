export type DatePreset =
  | 'all'
  | 'today'
  | 'week'
  | 'month'
  | 'prevMonth'
  | 'fy'
  | 'custom';

export function resolveDateRange(
  preset?: string,
  fromDate?: string,
  toDate?: string,
): { startDate: string | null; endDate: string | null } {
  const now = new Date();
  const toIso = (d: Date) => d.toISOString().slice(0, 10);

  switch (preset) {
    case 'today': {
      const today = toIso(now);
      return { startDate: today, endDate: today };
    }
    case 'week': {
      const day = now.getDay(); // 0=Sun..6=Sat
      const diffToMon = day === 0 ? -6 : 1 - day;
      const start = new Date(now);
      start.setDate(now.getDate() + diffToMon);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { startDate: toIso(start), endDate: toIso(end) };
    }
    case 'month': {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
      return { startDate: toIso(start), endDate: toIso(end) };
    }
    case 'prevMonth': {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
      return { startDate: toIso(start), endDate: toIso(end) };
    }
    case 'fy': {
      const year = now.getUTCFullYear();
      const month = now.getUTCMonth() + 1;
      const fyStartYear = month >= 4 ? year : year - 1;
      return {
        startDate: `${fyStartYear}-04-01`,
        endDate: `${fyStartYear + 1}-03-31`,
      };
    }
    case 'custom': {
      const validFrom = fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? fromDate : null;
      const validTo = toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate) ? toDate : null;
      return { startDate: validFrom, endDate: validTo };
    }
    default: {
      const validFrom = fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? fromDate : null;
      const validTo = toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate) ? toDate : null;
      return { startDate: validFrom, endDate: validTo };
    }
  }
}

export function normalizeIncomingDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // Support DD-MM-YYYY or DD/MM/YYYY
  const ddmmyyyy = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}
