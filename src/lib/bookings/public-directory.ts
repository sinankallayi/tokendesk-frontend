import type { SupabaseClient } from '@supabase/supabase-js';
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
  next_token: number | null;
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
  next_token: number;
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
        .select('session_date_id, next_token')
        .in('session_date_id', dates.map((date) => date.id))
    : { data: [], error: null };
  throwIfError(queueResult.error);

  const queueStates = (queueResult.data ?? []) as QueueStateRow[];
  const nextTokenByDate = new Map(
    queueStates.map((queue) => [queue.session_date_id, queue.next_token])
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
    dates: dates.map((date) => ({
      id: date.id,
      session_id: date.session_id,
      date: date.session_date,
      token_limit: date.token_limit,
      next_token: nextTokenByDate.get(date.id) ?? null,
    })),
  };
}

export async function createOnlineBooking(input: {
  sessionDateId: string;
  patientName: string;
  patientPhone: string;
  patientGender: PatientGender;
}): Promise<{ bookingId: string; tokenNumber: number; bookedAt: string | null }> {
  const db = getDbClient();
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser();

  if (authError || !user) {
    throw new Error('Sign in with your verified mobile number to book a token.');
  }
  if (!user.phone || !user.phone_confirmed_at) {
    throw new Error('Verify your mobile number with OTP before booking online.');
  }

  const patientName = input.patientName.trim();
  const patientPhone = input.patientPhone.trim();
  const patients = db.from('patients');
  const { data: existingPatient, error: patientLookupError } = await patients
    .select('id')
    .eq('owner_profile_id', user.id)
    .eq('full_name', patientName)
    .eq('mobile_number', patientPhone)
    .maybeSingle();
  throwIfError(patientLookupError);

  let patientId = (existingPatient as { id: string } | null)?.id;
  if (!patientId) {
    const { data: createdPatient, error: createPatientError } = await patients
      .insert({
        owner_profile_id: user.id,
        full_name: patientName,
        mobile_number: patientPhone,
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
  throwIfError(bookingError);

  const bookingRow = Array.isArray(booking) ? booking[0] : booking;
  if (!bookingRow || typeof bookingRow !== 'object') {
    throw new Error('The booking service did not return a token. Please check your bookings before trying again.');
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
  };
}
