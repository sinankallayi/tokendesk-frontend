import { getBrowserAuthHeaders } from '../supabase/client.ts';
import type {
  BookingStatus,
  BookingType,
  ClinicBooking,
  Doctor,
  DoctorSession,
  SessionDate,
} from '@/types/database';

/**
 * Clinic-team API client (backend-for-frontend via the /api rewrite).
 * Live mode only: every failure throws ClinicApiError — never falls back
 * to mock/demo data.
 */
export class ClinicApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ClinicApiError';
    this.status = status;
  }
}

interface ApiBody<T> {
  error?: string;
  message?: string;
  errors?: Record<string, string>;
  data?: T;
  [key: string]: unknown;
}

async function clinicRequest<T>(
  path: string,
  init?: RequestInit
): Promise<{ status: number; body: ApiBody<T> & T }> {
  let response: Response;
  const authHeaders = await getBrowserAuthHeaders();
  try {
    response = await fetch(path, {
      credentials: 'include',
      cache: 'no-store',
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...authHeaders,
        ...init?.headers,
      },
    });
  } catch {
    throw new ClinicApiError('Network error while contacting the clinic service.', 0);
  }

  const body = (await response.json().catch(() => null)) as
    | (ApiBody<T> & T)
    | null;
  if (!response.ok) {
    const message =
      body?.error?.trim() ||
      body?.message?.trim() ||
      `Request failed (${response.status}).`;
    throw new ClinicApiError(message, response.status);
  }
  if (!body) {
    throw new ClinicApiError('Clinic service returned an empty response.', 500);
  }
  return { status: response.status, body };
}

function jsonInit(method: string, payload: unknown): RequestInit {
  return { method, body: JSON.stringify(payload) };
}

export function todayLocalIso(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

// ---------------------------------------------------------------------------
// Doctors (existing backend APIs)
// ---------------------------------------------------------------------------

export interface CreateDoctorInput {
  full_name: string;
  specialization?: string | null;
  phone_number?: string | null;
  email?: string | null;
  profile_id?: string | null;
  can_manage_queue?: boolean;
  is_active?: boolean;
}

export type UpdateDoctorInput = Partial<CreateDoctorInput>;

export async function fetchClinicDoctors(clinicId: string): Promise<Doctor[]> {
  const { body } = await clinicRequest<{ doctors: Doctor[] }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/doctors`
  );
  return body.doctors ?? [];
}

export async function createClinicDoctor(
  clinicId: string,
  input: CreateDoctorInput
): Promise<Doctor> {
  const { body } = await clinicRequest<{ doctor: Doctor }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/doctors`,
    jsonInit('POST', input)
  );
  return body.doctor;
}

export async function updateClinicDoctor(
  clinicId: string,
  doctorId: string,
  patch: UpdateDoctorInput
): Promise<Doctor> {
  const { body } = await clinicRequest<{ doctor: Doctor }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/doctors/${encodeURIComponent(doctorId)}`,
    jsonInit('PATCH', patch)
  );
  return body.doctor;
}

// ---------------------------------------------------------------------------
// Doctor sessions
// ---------------------------------------------------------------------------

export interface CreateSessionInput {
  doctor_id: string;
  session_name: string;
  start_time: string;
  end_time: string;
  token_limit: number;
  is_active?: boolean;
}

export type UpdateSessionInput = Partial<Omit<CreateSessionInput, 'doctor_id'>>;

export async function fetchClinicSessions(clinicId: string): Promise<DoctorSession[]> {
  const { body } = await clinicRequest<{ sessions: DoctorSession[] }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/sessions`
  );
  return body.sessions ?? [];
}

export async function createClinicSession(
  clinicId: string,
  input: CreateSessionInput
): Promise<DoctorSession> {
  const { body } = await clinicRequest<{ session: DoctorSession }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/sessions`,
    jsonInit('POST', input)
  );
  return body.session;
}

export async function updateClinicSession(
  clinicId: string,
  sessionId: string,
  patch: UpdateSessionInput
): Promise<DoctorSession> {
  const { body } = await clinicRequest<{ session: DoctorSession }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/sessions/${encodeURIComponent(sessionId)}`,
    jsonInit('PATCH', patch)
  );
  return body.session;
}

export async function deleteClinicSession(
  clinicId: string,
  sessionId: string
): Promise<{ id: string }> {
  const { body } = await clinicRequest<{ session: { id: string } }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  );
  return body.session;
}

// ---------------------------------------------------------------------------
// Session dates
// ---------------------------------------------------------------------------

export interface CreateSessionDateInput {
  session_id: string;
  session_date: string;
  token_limit?: number;
  is_enabled?: boolean;
}

export type UpdateSessionDateInput = Partial<
  Omit<CreateSessionDateInput, 'session_id'>
>;

export async function fetchClinicSessionDates(
  clinicId: string,
  options?: { sessionId?: string; from?: string; to?: string }
): Promise<SessionDate[]> {
  const params = new URLSearchParams();
  if (options?.sessionId) params.set('session_id', options.sessionId);
  if (options?.from) params.set('from', options.from);
  if (options?.to) params.set('to', options.to);
  const query = params.toString();
  const { body } = await clinicRequest<{ session_dates: SessionDate[] }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/session-dates${query ? `?${query}` : ''}`
  );
  return body.session_dates ?? [];
}

export async function createClinicSessionDate(
  clinicId: string,
  input: CreateSessionDateInput
): Promise<SessionDate> {
  const { body } = await clinicRequest<{ session_date: SessionDate }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/session-dates`,
    jsonInit('POST', input)
  );
  return body.session_date;
}

export async function updateClinicSessionDate(
  clinicId: string,
  sessionDateId: string,
  patch: UpdateSessionDateInput
): Promise<SessionDate> {
  const { body } = await clinicRequest<{ session_date: SessionDate }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/session-dates/${encodeURIComponent(sessionDateId)}`,
    jsonInit('PATCH', patch)
  );
  return body.session_date;
}

export async function deleteClinicSessionDate(
  clinicId: string,
  sessionDateId: string
): Promise<{ id: string }> {
  const { body } = await clinicRequest<{ session_date: { id: string } }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/session-dates/${encodeURIComponent(sessionDateId)}`,
    { method: 'DELETE' }
  );
  return body.session_date;
}

// ---------------------------------------------------------------------------
// Clinic bookings & live queue (secure RPC-backed APIs)
// ---------------------------------------------------------------------------

export async function fetchClinicBookings(
  clinicId: string,
  options?: { date?: string; status?: BookingStatus }
): Promise<ClinicBooking[]> {
  const params = new URLSearchParams();
  if (options?.date) params.set('date', options.date);
  if (options?.status) params.set('status', options.status);
  const query = params.toString();
  const { body } = await clinicRequest<{ bookings: ClinicBooking[] }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/bookings${query ? `?${query}` : ''}`
  );
  return body.bookings ?? [];
}

export interface CreateClinicBookingApiInput {
  session_date_id: string;
  booking_type: Exclude<BookingType, 'online'>;
  patient?: {
    full_name: string;
    mobile_number: string;
    gender?: 'Male' | 'Female' | 'Other' | null;
  } | null;
  patient_id?: string | null;
}

export async function createClinicBooking(
  clinicId: string,
  input: CreateClinicBookingApiInput
): Promise<ClinicBooking> {
  const { body } = await clinicRequest<{ booking: ClinicBooking }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/bookings`,
    jsonInit('POST', input)
  );
  return body.booking;
}

export async function updateClinicBookingStatus(
  clinicId: string,
  bookingId: string,
  status: BookingStatus
): Promise<ClinicBooking> {
  const { body } = await clinicRequest<{ booking: ClinicBooking }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/bookings/${encodeURIComponent(bookingId)}`,
    jsonInit('PATCH', { booking_status: status })
  );
  return body.booking;
}

export async function cancelClinicBooking(
  clinicId: string,
  bookingId: string
): Promise<ClinicBooking> {
  const { body } = await clinicRequest<{ booking: ClinicBooking }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { method: 'POST' }
  );
  return body.booking;
}

export interface QueueStateResult {
  id?: string;
  session_date_id?: string;
  current_token?: number;
  next_token?: number;
}

export async function callNextClinicToken(
  clinicId: string,
  sessionDateId: string
): Promise<QueueStateResult | null> {
  const { body } = await clinicRequest<{ queue: QueueStateResult | null }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/queue/call-next`,
    jsonInit('POST', { session_date_id: sessionDateId })
  );
  return body.queue ?? null;
}

export async function setClinicCurrentToken(
  clinicId: string,
  sessionDateId: string,
  currentToken: number
): Promise<QueueStateResult | null> {
  const { body } = await clinicRequest<{ queue: QueueStateResult | null }>(
    `/api/clinics/${encodeURIComponent(clinicId)}/queue/set-current`,
    jsonInit('POST', { session_date_id: sessionDateId, current_token: currentToken })
  );
  return body.queue ?? null;
}
