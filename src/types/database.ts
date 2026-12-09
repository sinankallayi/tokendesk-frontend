export type SupabaseRole =
  | 'user'
  | 'clinic_owner'
  | 'doctor'
  | 'super_admin';

export type UserRole = SupabaseRole | 'clinic_admin' | 'staff' | 'patient';

export const DASHBOARD_ALLOWED_ROLES: readonly UserRole[] = [
  'clinic_owner',
  'doctor',
  'super_admin',
  'clinic_admin',
  'staff',
];

export function isDashboardRole(role: string | null | undefined): boolean {
  return typeof role === 'string' && (DASHBOARD_ALLOWED_ROLES as readonly string[]).includes(role);
}

export function formatRoleLabel(role: string | null | undefined): string {
  switch (role) {
    case 'clinic_owner':
    case 'clinic_admin':
      return 'Clinic Owner';
    case 'doctor':
      return 'Doctor';
    case 'staff':
      return 'Clinic Staff';
    case 'super_admin':
      return 'Super Admin';
    case 'user':
    case 'patient':
    default:
      return 'Patient';
  }
}

export type Profile = {
  id: string;
  full_name: string;
  mobile_number?: string | null;
  phone: string;
  email: string;
  role: UserRole;
  clinic_id: string | null;
  avatar_url?: string | null;
  created_at: string;
};

export type ClinicStatus = 'active' | 'pending_verification' | 'paused';

export type ClinicType =
  | 'Multi-Specialty Clinic'
  | 'General Practice'
  | 'Specialty Polyclinic'
  | 'Pediatric Center'
  | 'Dental & Ortho Studio'
  | 'Diagnostic & OPD Center';

export type Clinic = {
  id: string;
  name: string;
  slug: string;
  type: ClinicType | string;
  registration_number: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  opening_time: string; // HH:mm
  closing_time: string; // HH:mm
  avg_consultation_minutes: number;
  walkin_enabled: boolean;
  status: ClinicStatus;
  created_at: string;
};

/**
 * Database-aligned shapes (live Supabase columns).
 * doctors: id, clinic_id, profile_id, full_name, specialization,
 *          phone_number, email, can_manage_queue, is_active, created_at
 * doctor_sessions: id, doctor_id, session_name, start_time, end_time,
 *                  token_limit, is_active, created_at
 * session_dates: id, session_id, session_date, token_limit, is_enabled,
 *                created_at
 * bookings: id, session_date_id, patient_id, token_number, booking_type,
 *           booking_status, booked_at, booked_by_profile_id
 */
export type Doctor = {
  id: string;
  clinic_id: string;
  profile_id: string | null;
  full_name: string;
  specialization: string | null;
  phone_number: string | null;
  email: string | null;
  can_manage_queue: boolean;
  is_active: boolean;
  created_at: string | null;
};

export type DoctorSession = {
  id: string;
  doctor_id: string;
  session_name: string;
  start_time: string; // HH:mm[:ss]
  end_time: string; // HH:mm[:ss]
  token_limit: number;
  is_active: boolean;
  created_at: string | null;
};

export type SessionDate = {
  id: string;
  session_id: string;
  session_date: string; // YYYY-MM-DD
  token_limit: number;
  is_enabled: boolean;
  created_at: string | null;
};

export type BookingStatus =
  | 'booked'
  | 'waiting'
  | 'consulting'
  | 'completed'
  | 'skipped'
  | 'cancelled';

export type PatientGender = 'Male' | 'Female' | 'Other';

export type BookingType = 'online' | 'walk_in' | 'phone';

/** Raw bookings table row. */
export type BookingRow = {
  id: string;
  session_date_id: string;
  patient_id: string | null;
  token_number: number;
  booking_type: BookingType;
  booking_status: BookingStatus;
  booked_at: string | null;
  booked_by_profile_id: string | null;
};

/** Clinic-dashboard booking view (backend-enriched; view fields nullable). */
export type ClinicBooking = BookingRow & {
  patient_name: string | null;
  patient_phone: string | null;
  session_id: string | null;
  session_name: string | null;
  session_date: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  doctor_specialization: string | null;
  current_token: number | null;
  next_token: number | null;
};

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          mobile_number: string | null;
          role: SupabaseRole;
          created_at: string | null;
        };
        Insert: {
          id: string;
          full_name: string;
          mobile_number?: string | null;
          role?: SupabaseRole;
          created_at?: string | null;
        };
        Update: {
          full_name?: string;
          mobile_number?: string | null;
        };
        Relationships: [];
      };
      clinics: {
        Row: Clinic;
        Insert: Omit<Clinic, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<Clinic, 'id'>>;
        Relationships: [];
      };
      doctors: {
        Row: Doctor;
        Insert: Omit<Doctor, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<Doctor, 'id'>>;
        Relationships: [];
      };
      doctor_sessions: {
        Row: DoctorSession;
        Insert: Omit<DoctorSession, 'id' | 'created_at'> & { id?: string; created_at?: string | null };
        Update: Partial<Omit<DoctorSession, 'id'>>;
        Relationships: [];
      };
      session_dates: {
        Row: SessionDate;
        Insert: Omit<SessionDate, 'id' | 'created_at'> & { id?: string; created_at?: string | null };
        Update: Partial<Omit<SessionDate, 'id'>>;
        Relationships: [];
      };
      bookings: {
        Row: BookingRow;
        Insert: Omit<BookingRow, 'id'> & { id?: string };
        Update: Partial<Omit<BookingRow, 'id'>>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
