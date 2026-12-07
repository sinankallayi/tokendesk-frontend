export type UserRole = 'clinic_admin' | 'doctor' | 'staff' | 'patient';

export type Profile = {
  id: string;
  full_name: string;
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

export type DoctorStatus =
  | 'available'
  | 'in_consultation'
  | 'on_break'
  | 'off_duty';

export type Doctor = {
  id: string;
  clinic_id: string;
  profile_id: string | null;
  full_name: string;
  specialty: string;
  qualification: string;
  registration_number: string;
  experience_years: number;
  consultation_fee: number;
  avg_consultation_minutes: number;
  room_number: string;
  bio: string;
  avatar_initials: string;
  avatar_color: string;
  status: DoctorStatus;
  is_active: boolean;
  created_at: string;
};

export type SessionStatus = 'scheduled' | 'live' | 'paused' | 'completed';

export type DoctorSession = {
  id: string;
  clinic_id: string;
  doctor_id: string;
  name: string;
  days_of_week: number[]; // 1 = Mon .. 7 = Sun
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  max_tokens: number;
  walkin_buffer_tokens: number;
  token_prefix: string;
  avg_minutes_per_patient: number;
  booking_opens_before_minutes: number;
  is_active: boolean;
  status: SessionStatus;
};

export type TokenStatus =
  | 'waiting'
  | 'checked_in'
  | 'called'
  | 'in_consultation'
  | 'completed'
  | 'skipped'
  | 'cancelled';

export type VisitType = 'new' | 'follow_up' | 'priority';

export type PatientGender = 'Male' | 'Female' | 'Other';

export type TokenBooking = {
  id: string;
  token_code: string; // e.g., A-014
  token_number: number;
  clinic_id: string;
  doctor_id: string;
  session_id: string;
  patient_name: string;
  patient_phone: string;
  patient_age: number;
  patient_gender: PatientGender;
  visit_type: VisitType;
  notes?: string;
  status: TokenStatus;
  booking_date: string; // YYYY-MM-DD
  booked_at: string;
  estimated_time: string; // HH:mm
  called_at?: string | null;
  completed_at?: string | null;
  source: 'online' | 'walk_in';
};

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: Omit<Profile, 'id' | 'created_at'> & { id?: string; created_at?: string };
        Update: Partial<Omit<Profile, 'id'>>;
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
        Insert: Omit<DoctorSession, 'id'> & { id?: string };
        Update: Partial<Omit<DoctorSession, 'id'>>;
        Relationships: [];
      };
      tokens: {
        Row: TokenBooking;
        Insert: Omit<TokenBooking, 'id' | 'booked_at'> & { id?: string; booked_at?: string };
        Update: Partial<Omit<TokenBooking, 'id'>>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
