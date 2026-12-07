import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  INITIAL_CLINICS,
  INITIAL_DOCTORS,
  INITIAL_SESSIONS,
  INITIAL_TOKENS,
} from '@/data/mock-data';
import type {
  Clinic,
  Doctor,
  DoctorSession,
  Profile,
  TokenBooking,
} from '@/types/database';

const useMockMode =
  !isSupabaseConfigured || process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true';

/**
 * Clean service boundary between the Next.js UI and Supabase PostgreSQL.
 * Currently operates with dummy data fallback until all Supabase tables & RPCs
 * (`profiles`, `clinics`, `doctors`, `doctor_sessions`, `tokens`) are finalized.
 */
export const dataService = {
  isMockMode(): boolean {
    return useMockMode;
  },

  // Supabase table: clinics
  async fetchClinics(): Promise<Clinic[]> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { data, error } = await supabase
        .from('clinics')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data) return data;
    }
    return INITIAL_CLINICS;
  },

  // Supabase table: clinics + profiles
  async registerClinic(
    clinic: Omit<Clinic, 'id' | 'created_at'>,
    adminProfile: Pick<Profile, 'full_name' | 'phone' | 'email'>
  ): Promise<{ clinicId: string; mode: 'supabase' | 'mock' }> {
    void adminProfile;
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { data, error } = await supabase
        .from('clinics')
        .insert(clinic)
        .select('id')
        .single();
      if (!error && data) {
        return { clinicId: data.id, mode: 'supabase' };
      }
    }
    return {
      clinicId: `clinic-${Date.now().toString(36)}`,
      mode: 'mock',
    };
  },

  // Supabase table: doctors
  async fetchDoctors(clinicId?: string): Promise<Doctor[]> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const query = supabase.from('doctors').select('*');
      const { data, error } = clinicId
        ? await query.eq('clinic_id', clinicId)
        : await query;
      if (!error && data) return data;
    }
    return clinicId
      ? INITIAL_DOCTORS.filter((d) => d.clinic_id === clinicId)
      : INITIAL_DOCTORS;
  },

  // Supabase table: doctors
  async upsertDoctor(doctor: Doctor): Promise<{ mode: 'supabase' | 'mock' }> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { error } = await supabase.from('doctors').upsert(doctor);
      if (!error) return { mode: 'supabase' };
    }
    return { mode: 'mock' };
  },

  // Supabase table: doctor_sessions (planned)
  async fetchSessions(doctorId?: string): Promise<DoctorSession[]> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const query = supabase.from('doctor_sessions').select('*');
      const { data, error } = doctorId
        ? await query.eq('doctor_id', doctorId)
        : await query;
      if (!error && data) return data;
    }
    return doctorId
      ? INITIAL_SESSIONS.filter((s) => s.doctor_id === doctorId)
      : INITIAL_SESSIONS;
  },

  // Supabase table: tokens (planned)
  async createTokenBooking(
    token: TokenBooking
  ): Promise<{ token: TokenBooking; mode: 'supabase' | 'mock' }> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { data, error } = await supabase
        .from('tokens')
        .insert(token)
        .select('*')
        .single();
      if (!error && data) return { token: data, mode: 'supabase' };
    }
    return { token, mode: 'mock' };
  },

  async fetchTokens(clinicId?: string): Promise<TokenBooking[]> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const query = supabase.from('tokens').select('*');
      const { data, error } = clinicId
        ? await query.eq('clinic_id', clinicId)
        : await query;
      if (!error && data) return data;
    }
    return clinicId
      ? INITIAL_TOKENS.filter((t) => t.clinic_id === clinicId)
      : INITIAL_TOKENS;
  },

  // Supabase Auth: Phone / Email OTP
  async sendOtp(params: {
    channel: 'phone' | 'email';
    destination: string;
  }): Promise<{ sent: boolean; mode: 'supabase' | 'mock' }> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { error } =
        params.channel === 'phone'
          ? await supabase.auth.signInWithOtp({ phone: params.destination })
          : await supabase.auth.signInWithOtp({ email: params.destination });
      if (!error) return { sent: true, mode: 'supabase' };
    }
    return { sent: true, mode: 'mock' };
  },

  async verifyOtp(params: {
    channel: 'phone' | 'email';
    destination: string;
    token: string;
  }): Promise<{ verified: boolean; mode: 'supabase' | 'mock' }> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { error } =
        params.channel === 'phone'
          ? await supabase.auth.verifyOtp({
              phone: params.destination,
              token: params.token,
              type: 'sms',
            })
          : await supabase.auth.verifyOtp({
              email: params.destination,
              token: params.token,
              type: 'email',
            });
      if (!error) return { verified: true, mode: 'supabase' };
    }
    return {
      verified: params.token.trim().length === 6,
      mode: 'mock',
    };
  },
};
