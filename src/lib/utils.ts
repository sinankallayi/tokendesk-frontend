import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

const DAY_SHORTS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatTime12h(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24;
  const [hourStr, minuteStr] = time24.split(':');
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return time24;
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${period}`;
}

export function formatDurationMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function getInitials(name: string): string {
  const cleaned = name.replace(/^dr\.?\s+/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function maskPatientName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Patient';
  return parts
    .map((part) => {
      if (part.length <= 1) return part;
      return `${part[0]}${'*'.repeat(Math.min(3, part.length - 1))}`;
    })
    .join(' ');
}

export function parseTimeToMinutes(time24: string): number {
  const [h, m] = time24.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime24(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeOptimalCapacity(
  startTime: string,
  endTime: string,
  avgMinutes: number
): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (end <= start || avgMinutes <= 0) return 0;
  return Math.floor((end - start) / avgMinutes);
}

export function estimateWaitMinutes(
  tokensAhead: number,
  avgConsultationMinutes: number
): number {
  if (tokensAhead <= 0) return 0;
  return tokensAhead * Math.max(5, avgConsultationMinutes);
}

export function formatTokenCode(prefix: string, tokenNumber: number): string {
  const cleanPrefix = (prefix || 'A').trim().toUpperCase();
  return `${cleanPrefix}-${String(tokenNumber).padStart(3, '0')}`;
}

export function formatDaysShort(days: number[]): string {
  if (days.length === 7) return 'Daily';
  if (
    days.length === 6 &&
    [1, 2, 3, 4, 5, 6].every((d) => days.includes(d))
  ) {
    return 'Mon – Sat';
  }
  if (
    days.length === 5 &&
    [1, 2, 3, 4, 5].every((d) => days.includes(d))
  ) {
    return 'Mon – Fri';
  }
  return days
    .slice()
    .sort((a, b) => a - b)
    .map((d) => DAY_SHORTS[d] ?? '')
    .filter(Boolean)
    .join(', ');
}

export interface UpcomingDateOption {
  iso: string;
  label: string;
  sublabel: string;
  dayOfWeek: number; // 1=Mon .. 7=Sun
}

export function getUpcomingDates(
  count = 5,
  baseIso = '2026-12-07'
): UpcomingDateOption[] {
  const [y, m, d] = baseIso.split('-').map(Number);
  const baseDate = new Date(Date.UTC(y, m - 1, d));
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const options: UpcomingDateOption[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(baseDate.getTime() + i * 86400000);
    const iso = dt.toISOString().slice(0, 10);
    const jsDay = dt.getUTCDay();
    const dayOfWeek = jsDay === 0 ? 7 : jsDay;
    const label =
      i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayNames[jsDay];
    const sublabel = `${monthNames[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
    options.push({ iso, label, sublabel, dayOfWeek });
  }
  return options;
}

export function formatCurrencyINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}
