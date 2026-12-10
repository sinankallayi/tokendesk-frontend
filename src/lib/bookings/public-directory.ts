import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeMobileNumber } from '@/lib/auth/phone';
import { getSupabaseClient } from '@/lib/supabase/client';
import type { PatientGender } from '@/types/database';

export type PublicClinic = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
};

export type PublicDoctor = {
  id: string;
  clinic_id: string;
  full_name: string;
  specialization: string | null;
};

export type PublicSession = {
  id: string;
  doctor_id: string;
  name: string;
  start_time: string;
  end_time: string;
};

export type PublicSessionDate = {
  id: string;
  session_id: string;
  date: string;
  token_limit: number;
  current_token: number | null;
  next_token: number | null;
  queue_updated_at: string | null;
};

export type PublicBookingDirectory = {
  clinics: PublicClinic[];
  doctors: PublicDoctor[];
  sessions: PublicSession[];
  dates: PublicSessionDate[];
};

type ClinicRow = {
  id: string;
  clinic_name: string;
  address: string | null;
  city: string | null;
  state: string | null;
};

type DoctorRow = {
  id: string;
  clinic_id: string;
  full_name: string;
  specialization: string | null;
};

type SessionRow = {
  id: string;
  doctor_id: string;
  session_name: string;
  start_time: string;
  end_time: string;
};

type SessionDateRow = {
  id: string;
  session_id: string;
  session_date: string;
  token_limit: number;
};

type QueueStateRow = {
  session_date_id: string;
  current_token: number | null;
  next_token: number;
  updated_at: string | null;
};

function getDbClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Booking is unavailable because Supabase is not configured.');
  }
  return client as unknown as SupabaseClient;
}

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

function getLocalDateIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function fetchPublicBookingDirectory(): Promise<PublicBookingDirectory> {
  const db = getDbClient();
  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0);
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + 30);

  const [clinicsResult, doctorsResult] = await Promise.all([
    db
      .from('clinics')
      .select('id, clinic_name, address, city, state')
      .eq('is_active', true)
      .eq('approval_status', 'approved')
      .order('clinic_name'),
    db.rpc('get_public_doctors', { p_clinic_id: null }),
  ]);

  throwIfError(clinicsResult.error);
  throwIfError(doctorsResult.error);

  const clinics = (clinicsResult.data ?? []) as ClinicRow[];
  const doctors = (doctorsResult.data ?? []) as DoctorRow[];
  if (doctors.length === 0) {
    return {
      clinics: clinics.map((clinic) => ({
        id: clinic.id,
        name: clinic.clinic_name,
        address: clinic.address,
        city: clinic.city,
        state: clinic.state,
      })),
      doctors: [],
      sessions: [],
      dates: [],
    };
  }

  const doctorIds = doctors.map((doctor) => doctor.id);
  const sessionsResult = await db
    .from('doctor_sessions')
    .select('id, doctor_id, session_name, start_time, end_time')
    .in('doctor_id', doctorIds)
    .eq('is_active', true)
    .order('start_time');
  throwIfError(sessionsResult.error);

  const sessions = (sessionsResult.data ?? []) as SessionRow[];
  if (sessions.length === 0) {
    return {
      clinics: clinics.map((clinic) => ({
        id: clinic.id,
        name: clinic.clinic_name,
        address: clinic.address,
        city: clinic.city,
        state: clinic.state,
      })),
      doctors: doctors.map((doctor) => ({ ...doctor })),
      sessions: [],
      dates: [],
    };
  }

  const datesResult = await db
    .from('session_dates')
    .select('id, session_id, session_date, token_limit')
    .in('session_id', sessions.map((session) => session.id))
    .eq('is_enabled', true)
    .gte('session_date', getLocalDateIso(startDate))
    .lte('session_date', getLocalDateIso(endDate))
    .order('session_date');
  throwIfError(datesResult.error);

  const dates = (datesResult.data ?? []) as SessionDateRow[];
  const queueResult = dates.length
    ? await db
        .from('queue_states')
        .select('session_date_id, current_token, next_token, updated_at')
        .in('session_date_id', dates.map((date) => date.id))
    : { data: [], error: null };
  throwIfError(queueResult.error);

  const queueStates = (queueResult.data ?? []) as QueueStateRow[];
  const queueByDate = new Map(
    queueStates.map((queue) => [queue.session_date_id, queue])
  );

  return {
    clinics: clinics.map((clinic) => ({
      id: clinic.id,
      name: clinic.clinic_name,
      address: clinic.address,
      city: clinic.city,
      state: clinic.state,
    })),
    doctors: doctors.map((doctor) => ({ ...doctor })),
    sessions: sessions.map((session) => ({
      id: session.id,
      doctor_id: session.doctor_id,
      name: session.session_name,
      start_time: session.start_time,
      end_time: session.end_time,
    })),
    dates: dates.map((date) => {
      const queue = queueByDate.get(date.id);
      return {
        id: date.id,
        session_id: date.session_id,
        date: date.session_date,
        token_limit: date.token_limit,
        current_token: queue?.current_token ?? null,
        next_token: queue?.next_token ?? null,
        queue_updated_at: queue?.updated_at ?? null,
      };
    }),
  };
}

export type BookingForMode = 'self' | 'other';

export type PublicBookingErrorCode =
  | 'GUEST_ENDPOINT_UNAVAILABLE'
  | 'DUPLICATE_BOOKING'
  | 'VALIDATION'
  | 'UNKNOWN';

export class PublicBookingError extends Error {
  readonly code: PublicBookingErrorCode;

  constructor(code: PublicBookingErrorCode, message: string) {
    super(message);
    this.name = 'PublicBookingError';
    this.code = code;
  }
}

export type SavedPatientProfile = {
  id: string;
  fullName: string;
  mobileNumber: string;
  gender: PatientGender | null;
};

export type RecentPatientEntry = {
  fullName: string;
  mobileNumber: string;
  gender: PatientGender;
  relationMode: BookingForMode;
  updatedAt: string;
};

const RECENT_PATIENTS_STORAGE_KEY = 'tokendesk_recent_patients';

export function loadRecentPatientsLocal(): RecentPatientEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_PATIENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentPatientEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentPatientEntry).fullName === 'string' &&
          typeof (item as RecentPatientEntry).mobileNumber === 'string'
      )
      .slice(0, 8);
  } catch {
    return [];
  }
}

export function saveRecentPatientLocal(entry: {
  fullName: string;
  mobileNumber: string;
  gender: PatientGender;
  relationMode: BookingForMode;
}): RecentPatientEntry[] {
  const fullName = entry.fullName.trim();
  const mobileNumber = entry.mobileNumber.trim();
  if (!fullName || !mobileNumber) {
    return loadRecentPatientsLocal();
  }

  const nextEntry: RecentPatientEntry = {
    fullName,
    mobileNumber,
    gender: entry.gender,
    relationMode: entry.relationMode,
    updatedAt: new Date().toISOString(),
  };

  const existing = loadRecentPatientsLocal().filter(
    (item) =>
      !(
        item.fullName.toLowerCase() === fullName.toLowerCase() &&
        item.mobileNumber === mobileNumber
      )
  );
  const nextList = [nextEntry, ...existing].slice(0, 8);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_PATIENTS_STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore storage quota errors
    }
  }

  return nextList;
}

export async function fetchMyPatientProfiles(): Promise<SavedPatientProfile[]> {
  try {
    const db = getDbClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return [];

    const { data, error } = await db
      .from('patients')
      .select('id, full_name, mobile_number, gender')
      .eq('owner_profile_id', user.id)
      .order('created_at', { ascending: false })
      .limit(12);

    if (error || !Array.isArray(data)) return [];
    return data.map((row) => {
      const record = row as {
        id: string;
        full_name: string;
        mobile_number: string;
        gender: PatientGender | null;
      };
      return {
        id: record.id,
        fullName: record.full_name,
        mobileNumber: record.mobile_number,
        gender: record.gender,
      };
    });
  } catch {
    return [];
  }
}

function isDuplicateBookingMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes('already has an active booking') ||
    normalized.includes('already booked') ||
    normalized.includes('duplicate key') ||
    normalized.includes('unique constraint')
  );
}

function extractApiErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as Record<string, unknown>;
  if (typeof record.error === 'string' && record.error.trim()) return record.error;
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  return fallback;
}

function extractGuestBookingPayload(payload: unknown): {
  bookingId: string;
  tokenNumber: number;
  bookedAt: string | null;
  statusToken: string | null;
} | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const source =
    root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root.booking && typeof root.booking === 'object'
        ? (root.booking as Record<string, unknown>)
        : root;

  const bookingId =
    typeof source.bookingId === 'string'
      ? source.bookingId
      : typeof source.booking_id === 'string'
        ? source.booking_id
        : typeof source.id === 'string'
          ? source.id
          : null;
  const tokenNumber =
    typeof source.tokenNumber === 'number'
      ? source.tokenNumber
      : typeof source.token_number === 'number'
        ? source.token_number
        : null;
  const bookedAt =
    typeof source.bookedAt === 'string'
      ? source.bookedAt
      : typeof source.booked_at === 'string'
        ? source.booked_at
        : null;
  const statusToken =
    typeof source.statusToken === 'string' && source.statusToken.trim()
      ? source.statusToken.trim()
      : typeof source.status_token === 'string' && source.status_token.trim()
        ? source.status_token.trim()
        : null;

  if (!bookingId || tokenNumber === null) return null;
  return { bookingId, tokenNumber, bookedAt, statusToken };
}

export async function createOnlineBooking(input: {
  sessionDateId: string;
  patientName: string;
  patientPhone: string;
  patientGender: PatientGender;
  bookingFor?: BookingForMode;
}): Promise<{
  bookingId: string;
  tokenNumber: number;
  bookedAt: string | null;
  statusToken: string | null;
}> {
  const patientName = input.patientName.trim();
  if (patientName.length < 2) {
    throw new PublicBookingError(
      'VALIDATION',
      'Please enter the patient full name (at least 2 characters).'
    );
  }

  const normalizedPhoneResult = normalizeMobileNumber(input.patientPhone, '+91');
  if (!normalizedPhoneResult.ok) {
    throw new PublicBookingError('VALIDATION', normalizedPhoneResult.error);
  }
  const normalizedPhone = normalizedPhoneResult.e164;

  const db = getDbClient();
  const {
    data: { user },
  } = await db.auth.getUser();

  if (user && user.phone && user.phone_confirmed_at) {
    const patients = db.from('patients');
    const { data: existingPatients, error: patientLookupError } = await patients
      .select('id')
      .eq('owner_profile_id', user.id)
      .ilike('full_name', patientName)
      .eq('mobile_number', normalizedPhone)
      .limit(1);
    throwIfError(patientLookupError);

    let patientId =
      Array.isArray(existingPatients) && existingPatients.length > 0
        ? (existingPatients[0] as { id: string }).id
        : undefined;

    if (!patientId) {
      const { data: createdPatient, error: createPatientError } = await patients
        .insert({
          owner_profile_id: user.id,
          full_name: patientName,
          mobile_number: normalizedPhone,
          gender: input.patientGender,
        })
        .select('id')
        .single();
      throwIfError(createPatientError);
      patientId = (createdPatient as { id: string }).id;
    }

    const { data: booking, error: bookingError } = await db.rpc('book_token', {
      p_session_date_id: input.sessionDateId,
      p_patient_id: patientId,
      p_booking_type: 'online',
    });

    if (bookingError) {
      const msg = bookingError.message || 'Unable to confirm booking.';
      if (isDuplicateBookingMessage(msg)) {
        throw new PublicBookingError(
          'DUPLICATE_BOOKING',
          `${patientName} already has an active token in this session. You can still book another patient using the same mobile number.`
        );
      }
      throw new PublicBookingError('UNKNOWN', msg);
    }

    const bookingRow = Array.isArray(booking) ? booking[0] : booking;
    if (!bookingRow || typeof bookingRow !== 'object') {
      throw new PublicBookingError(
        'UNKNOWN',
        'The booking service did not return a token. Please check your bookings before trying again.'
      );
    }
    const result = bookingRow as {
      id: string;
      token_number: number;
      booked_at: string | null;
    };
    return {
      bookingId: result.id,
      tokenNumber: result.token_number,
      bookedAt: result.booked_at,
      statusToken: null,
    };
  }

  const response = await fetch('/api/public/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      session_date_id: input.sessionDateId,
      patient_name: patientName,
      patient_phone: normalizedPhone,
      patient_gender: input.patientGender,
      booking_for: input.bookingFor ?? 'self',
    }),
  });

  if (response.status === 404 || response.status === 405) {
    throw new PublicBookingError(
      'GUEST_ENDPOINT_UNAVAILABLE',
      'Direct guest booking is waiting on the backend POST /api/public/bookings endpoint (currently returning 404 on the live backend). Ask the backend team to deploy /api/public/bookings so visitors can book without login or OTP.'
    );
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = extractApiErrorMessage(
      payload,
      'Unable to confirm your token booking right now.'
    );
    if (isDuplicateBookingMessage(message)) {
      throw new PublicBookingError(
        'DUPLICATE_BOOKING',
        `${patientName} already has an active token in this session. You can still book another patient using the same mobile number.`
      );
    }
    throw new PublicBookingError('UNKNOWN', message);
  }

  const parsedBooking = extractGuestBookingPayload(payload);
  if (!parsedBooking) {
    throw new PublicBookingError(
      'UNKNOWN',
      'The booking service did not return a valid token confirmation.'
    );
  }
  return parsedBooking;
}
