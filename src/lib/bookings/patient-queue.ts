export type LiveBookingStatus =
  | 'booked'
  | 'waiting'
  | 'consulting'
  | 'completed'
  | 'cancelled'
  | 'skipped';

export type LiveBookingType = 'online' | 'walk_in' | 'phone';

import { getBrowserAuthHeaders } from '../supabase/client.ts';

export interface PatientBookingSummary {
  booking_id: string;
  patient_id: string;
  patient_name: string;
  session_date_id: string;
  session_date: string | null;
  session_name: string | null;
  start_time: string | null;
  end_time: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  doctor_specialization: string | null;
  clinic_id: string | null;
  clinic_name: string | null;
  token_number: number;
  booking_type: LiveBookingType;
  booking_status: LiveBookingStatus;
  booked_at: string | null;
  current_token: number;
  next_token: number;
}

export interface PatientLiveQueueEntry extends PatientBookingSummary {
  patients_ahead: number;
  queue_updated_at: string | null;
}

export interface CancelledBookingResult {
  id: string;
  session_date_id: string;
  patient_id: string;
  token_number: number;
  booking_type: LiveBookingType;
  booking_status: LiveBookingStatus;
  booked_at: string | null;
}

export const ACTIVE_BOOKING_STATUSES: readonly LiveBookingStatus[] = [
  'booked',
  'waiting',
  'consulting',
];

export const LIVE_BOOKING_STATUS_META: Record<
  LiveBookingStatus,
  { label: string; variant: 'sky' | 'teal' | 'emerald' | 'amber' | 'rose' | 'slate' }
> = {
  booked: { label: 'Booked', variant: 'sky' },
  waiting: { label: 'Waiting', variant: 'teal' },
  consulting: { label: 'In Consultation', variant: 'emerald' },
  completed: { label: 'Completed', variant: 'slate' },
  skipped: { label: 'Skipped', variant: 'amber' },
  cancelled: { label: 'Cancelled', variant: 'rose' },
};

export function isActiveBookingStatus(status: LiveBookingStatus): boolean {
  return ACTIVE_BOOKING_STATUSES.includes(status);
}

export function selectActiveBookings(
  bookings: readonly PatientBookingSummary[]
): PatientBookingSummary[] {
  return bookings.filter((b) => isActiveBookingStatus(b.booking_status));
}

export function selectPastBookings(
  bookings: readonly PatientBookingSummary[]
): PatientBookingSummary[] {
  return bookings.filter((b) => !isActiveBookingStatus(b.booking_status));
}

export function pickSelectedActiveBooking(
  activeBookings: readonly PatientBookingSummary[],
  requestedBookingId?: string | null
): PatientBookingSummary | null {
  if (activeBookings.length === 0) return null;
  if (requestedBookingId) {
    const exact = activeBookings.find((b) => b.booking_id === requestedBookingId);
    if (exact) return exact;
  }
  const consulting = activeBookings.find((b) => b.booking_status === 'consulting');
  return consulting ?? activeBookings[0];
}

export function formatTokenNumber(tokenNumber: number | null | undefined): string {
  if (!tokenNumber || tokenNumber <= 0) return '—';
  return `#${String(tokenNumber).padStart(3, '0')}`;
}

export function estimateBookingWaitMinutes(
  patientsAhead: number,
  minutesPerPatient = 10
): number {
  if (patientsAhead <= 0) return 0;
  return patientsAhead * Math.max(5, Math.round(minutesPerPatient));
}

export function getQueueBannerMeta(entry: PatientLiveQueueEntry): {
  bg: string;
  accent: string;
  headline: string;
} {
  if (entry.booking_status === 'consulting') {
    return {
      bg: 'bg-emerald-950',
      accent: 'text-emerald-300',
      headline: "It's your turn! Please proceed to the doctor's cabin.",
    };
  }
  if (entry.booking_status === 'completed') {
    return {
      bg: 'bg-slate-900',
      accent: 'text-slate-300',
      headline: 'Consultation Completed — Thank you for visiting.',
    };
  }
  if (entry.booking_status === 'cancelled') {
    return {
      bg: 'bg-rose-950',
      accent: 'text-rose-300',
      headline: 'This token has been cancelled.',
    };
  }
  if (entry.booking_status === 'skipped') {
    return {
      bg: 'bg-amber-950',
      accent: 'text-amber-300',
      headline: 'Token skipped — Please check with the clinic desk.',
    };
  }
  return {
    bg: 'bg-slate-950',
    accent: 'text-teal-300',
    headline:
      entry.patients_ahead === 0
        ? 'You are next in line — Please stay near the waiting lobby.'
        : `${entry.patients_ahead} patient${entry.patients_ahead > 1 ? 's' : ''} ahead of you`,
  };
}

export class ApiRequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiRequestError';
  }
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === 'object' &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new ApiRequestError(response.status, message);
  }

  return payload as T;
}

export async function fetchMyBookings(): Promise<PatientBookingSummary[]> {
  const authHeaders = await getBrowserAuthHeaders();
  const res = await fetch('/api/my/bookings', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}),
  });
  const data = await readJsonResponse<{ bookings: PatientBookingSummary[] }>(res);
  return data.bookings ?? [];
}

export async function fetchMyBookingLiveQueue(
  bookingId: string
): Promise<PatientLiveQueueEntry> {
  const authHeaders = await getBrowserAuthHeaders();
  const res = await fetch(
    `/api/my/bookings/${encodeURIComponent(bookingId)}/queue`,
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}),
    }
  );
  const data = await readJsonResponse<{ queue: PatientLiveQueueEntry }>(res);
  return data.queue;
}

export async function cancelMyBookingRequest(
  bookingId: string
): Promise<CancelledBookingResult> {
  const authHeaders = await getBrowserAuthHeaders();
  const res = await fetch(
    `/api/my/bookings/${encodeURIComponent(bookingId)}/cancel`,
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}),
    }
  );
  const data = await readJsonResponse<{ booking: CancelledBookingResult }>(res);
  return data.booking;
}
