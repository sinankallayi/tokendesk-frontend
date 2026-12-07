'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  INITIAL_ADMIN_PROFILE,
  INITIAL_CLINICS,
  INITIAL_DOCTORS,
  INITIAL_SESSIONS,
  INITIAL_TOKENS,
  TODAY_DATE_ISO,
} from '@/data/mock-data';
import { DOCTOR_AVATAR_COLORS } from '@/lib/constants';
import {
  formatTokenCode,
  getInitials,
  minutesToTime24,
  parseTimeToMinutes,
  slugify,
} from '@/lib/utils';
import type {
  Clinic,
  Doctor,
  DoctorSession,
  DoctorStatus,
  PatientGender,
  Profile,
  SessionStatus,
  TokenBooking,
  TokenStatus,
  VisitType,
} from '@/types/database';

const STORAGE_KEY = 'tokendesk_state_v1';

export interface RegisterClinicInput {
  name: string;
  type: string;
  registration_number: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  opening_time: string;
  closing_time: string;
  avg_consultation_minutes: number;
  walkin_enabled: boolean;
}

export interface RegisterAdminInput {
  full_name: string;
  phone: string;
  email: string;
}

export interface DoctorInput {
  clinic_id: string;
  full_name: string;
  specialty: string;
  qualification: string;
  registration_number: string;
  experience_years: number;
  consultation_fee: number;
  avg_consultation_minutes: number;
  room_number: string;
  bio: string;
  avatar_color?: string;
  status: DoctorStatus;
  is_active: boolean;
}

export interface SessionInput {
  clinic_id: string;
  doctor_id: string;
  name: string;
  days_of_week: number[];
  start_time: string;
  end_time: string;
  max_tokens: number;
  walkin_buffer_tokens: number;
  token_prefix: string;
  avg_minutes_per_patient: number;
  booking_opens_before_minutes: number;
  is_active: boolean;
  status: SessionStatus;
}

export interface BookTokenInput {
  clinic_id: string;
  doctor_id: string;
  session_id: string;
  patient_name: string;
  patient_phone: string;
  patient_age: number;
  patient_gender: PatientGender;
  visit_type: VisitType;
  notes?: string;
  booking_date?: string;
  source?: 'online' | 'walk_in';
}

interface PersistedState {
  clinics: Clinic[];
  doctors: Doctor[];
  sessions: DoctorSession[];
  tokens: TokenBooking[];
  activeClinicId: string;
  currentUser: Profile | null;
}

interface AppStateContextValue extends PersistedState {
  isHydrated: boolean;
  activeClinic: Clinic;
  setActiveClinicId: (clinicId: string) => void;
  loginUser: (profile: Profile) => void;
  logoutUser: () => void;
  registerClinic: (
    clinicData: RegisterClinicInput,
    adminData: RegisterAdminInput
  ) => { clinic: Clinic; admin: Profile };
  addDoctor: (input: DoctorInput) => Doctor;
  updateDoctor: (id: string, patch: Partial<Doctor>) => void;
  toggleDoctorActive: (id: string) => void;
  updateDoctorStatus: (id: string, status: DoctorStatus) => void;
  addSession: (input: SessionInput) => DoctorSession;
  updateSession: (id: string, patch: Partial<DoctorSession>) => void;
  deleteSession: (id: string) => void;
  toggleSessionStatus: (id: string) => void;
  bookToken: (input: BookTokenInput) => TokenBooking;
  updateTokenStatus: (id: string, status: TokenStatus) => void;
  callNextToken: (
    doctorId: string,
    sessionId?: string
  ) => { completedToken: TokenBooking | null; calledToken: TokenBooking | null };
  resetDemoData: () => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [clinics, setClinics] = useState<Clinic[]>(INITIAL_CLINICS);
  const [doctors, setDoctors] = useState<Doctor[]>(INITIAL_DOCTORS);
  const [sessions, setSessions] = useState<DoctorSession[]>(INITIAL_SESSIONS);
  const [tokens, setTokens] = useState<TokenBooking[]>(INITIAL_TOKENS);
  const [activeClinicId, setActiveClinicIdState] = useState<string>(
    INITIAL_CLINICS[0].id
  );
  const [currentUser, setCurrentUser] = useState<Profile | null>(
    INITIAL_ADMIN_PROFILE
  );
  const [isHydrated, setIsHydrated] = useState(false);

  // Hydrate client state safely from localStorage after mount to avoid SSR mismatches
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          if (Array.isArray(parsed.clinics) && parsed.clinics.length > 0) {
            setClinics(parsed.clinics);
          }
          if (Array.isArray(parsed.doctors)) {
            setDoctors(parsed.doctors);
          }
          if (Array.isArray(parsed.sessions)) {
            setSessions(parsed.sessions);
          }
          if (Array.isArray(parsed.tokens)) {
            setTokens(parsed.tokens);
          }
          if (typeof parsed.activeClinicId === 'string') {
            setActiveClinicIdState(parsed.activeClinicId);
          }
          if (parsed.currentUser !== undefined) {
            setCurrentUser(parsed.currentUser);
          }
        }
      } catch {
        // Ignore malformed localStorage payload and continue with clean defaults
      } finally {
        setIsHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist changes once hydrated
  useEffect(() => {
    if (!isHydrated) return;
    try {
      const payload: PersistedState = {
        clinics,
        doctors,
        sessions,
        tokens,
        activeClinicId,
        currentUser,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    isHydrated,
    clinics,
    doctors,
    sessions,
    tokens,
    activeClinicId,
    currentUser,
  ]);

  const activeClinic = useMemo(() => {
    return (
      clinics.find((c) => c.id === activeClinicId) ?? clinics[0] ?? INITIAL_CLINICS[0]
    );
  }, [clinics, activeClinicId]);

  const setActiveClinicId = useCallback((clinicId: string) => {
    setActiveClinicIdState(clinicId);
  }, []);

  const loginUser = useCallback((profile: Profile) => {
    setCurrentUser(profile);
    if (profile.clinic_id) {
      setActiveClinicIdState(profile.clinic_id);
    }
  }, []);

  const logoutUser = useCallback(() => {
    setCurrentUser(null);
  }, []);

  const registerClinic = useCallback(
    (clinicData: RegisterClinicInput, adminData: RegisterAdminInput) => {
      const nowIso = new Date().toISOString();
      const clinicId = `clinic-${Date.now().toString(36)}`;
      const baseSlug = slugify(clinicData.name) || 'medical-clinic';
      const uniqueSlug = clinics.some((c) => c.slug === baseSlug)
        ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
        : baseSlug;

      const newClinic: Clinic = {
        id: clinicId,
        slug: uniqueSlug,
        status: 'active',
        created_at: nowIso,
        ...clinicData,
      };

      const newAdmin: Profile = {
        id: `prof-${Date.now().toString(36)}`,
        full_name: adminData.full_name,
        phone: adminData.phone,
        email: adminData.email,
        role: 'clinic_admin',
        clinic_id: clinicId,
        created_at: nowIso,
      };

      setClinics((prev) => [newClinic, ...prev]);
      setActiveClinicIdState(clinicId);
      setCurrentUser(newAdmin);

      return { clinic: newClinic, admin: newAdmin };
    },
    [clinics]
  );

  const addDoctor = useCallback((input: DoctorInput): Doctor => {
    const id = `doc-${Date.now().toString(36)}`;
    const color =
      input.avatar_color ??
      DOCTOR_AVATAR_COLORS[Math.floor(Math.random() * DOCTOR_AVATAR_COLORS.length)];

    const newDoctor: Doctor = {
      id,
      profile_id: null,
      avatar_initials: getInitials(input.full_name),
      avatar_color: color,
      created_at: new Date().toISOString(),
      clinic_id: input.clinic_id,
      full_name: input.full_name,
      specialty: input.specialty,
      qualification: input.qualification,
      registration_number: input.registration_number,
      experience_years: input.experience_years,
      consultation_fee: input.consultation_fee,
      avg_consultation_minutes: input.avg_consultation_minutes,
      room_number: input.room_number,
      bio: input.bio,
      status: input.status,
      is_active: input.is_active,
    };

    setDoctors((prev) => [newDoctor, ...prev]);
    return newDoctor;
  }, []);

  const updateDoctor = useCallback((id: string, patch: Partial<Doctor>) => {
    setDoctors((prev) =>
      prev.map((doc) => {
        if (doc.id !== id) return doc;
        const nextName = patch.full_name ?? doc.full_name;
        return {
          ...doc,
          ...patch,
          avatar_initials: getInitials(nextName),
        };
      })
    );
  }, []);

  const toggleDoctorActive = useCallback((id: string) => {
    setDoctors((prev) =>
      prev.map((doc) =>
        doc.id === id ? { ...doc, is_active: !doc.is_active } : doc
      )
    );
  }, []);

  const updateDoctorStatus = useCallback((id: string, status: DoctorStatus) => {
    setDoctors((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, status } : doc))
    );
  }, []);

  const addSession = useCallback((input: SessionInput): DoctorSession => {
    const newSession: DoctorSession = {
      id: `sess-${Date.now().toString(36)}`,
      ...input,
      token_prefix: (input.token_prefix || 'A').trim().toUpperCase().slice(0, 3),
    };
    setSessions((prev) => [...prev, newSession]);
    return newSession;
  }, []);

  const updateSession = useCallback(
    (id: string, patch: Partial<DoctorSession>) => {
      setSessions((prev) =>
        prev.map((sess) =>
          sess.id === id
            ? {
                ...sess,
                ...patch,
                token_prefix: (patch.token_prefix ?? sess.token_prefix)
                  .trim()
                  .toUpperCase()
                  .slice(0, 3),
              }
            : sess
        )
      );
    },
    []
  );

  const deleteSession = useCallback((id: string) => {
    setSessions((prev) => prev.filter((sess) => sess.id !== id));
  }, []);

  const toggleSessionStatus = useCallback((id: string) => {
    setSessions((prev) =>
      prev.map((sess) => {
        if (sess.id !== id) return sess;
        const nextStatus: SessionStatus =
          sess.status === 'live' ? 'paused' : 'live';
        return { ...sess, status: nextStatus };
      })
    );
  }, []);

  const bookToken = useCallback(
    (input: BookTokenInput): TokenBooking => {
      const bookingDate = input.booking_date ?? TODAY_DATE_ISO;
      const targetSession = sessions.find((s) => s.id === input.session_id);
      const targetDoctor = doctors.find((d) => d.id === input.doctor_id);
      const prefix = targetSession?.token_prefix ?? 'T';

      const existingSessionTokens = tokens.filter(
        (t) => t.session_id === input.session_id && t.booking_date === bookingDate
      );

      const maxNum = existingSessionTokens.reduce(
        (max, t) => Math.max(max, t.token_number),
        0
      );
      const nextNumber = maxNum + 1;
      const tokenCode = formatTokenCode(prefix, nextNumber);

      const activeAhead = existingSessionTokens.filter((t) =>
        ['waiting', 'checked_in', 'called', 'in_consultation'].includes(t.status)
      ).length;

      const avgMins =
        targetSession?.avg_minutes_per_patient ??
        targetDoctor?.avg_consultation_minutes ??
        12;

      const startMins = parseTimeToMinutes(targetSession?.start_time ?? '09:00');
      const estMinutes = startMins + (nextNumber - 1) * avgMins;
      const estimatedTime = minutesToTime24(
        Math.max(estMinutes, parseTimeToMinutes('11:15') + activeAhead * avgMins)
      );

      const newToken: TokenBooking = {
        id: `tok-${Date.now().toString(36)}-${nextNumber}`,
        token_code: tokenCode,
        token_number: nextNumber,
        clinic_id: input.clinic_id,
        doctor_id: input.doctor_id,
        session_id: input.session_id,
        patient_name: input.patient_name.trim(),
        patient_phone: input.patient_phone.trim(),
        patient_age: input.patient_age,
        patient_gender: input.patient_gender,
        visit_type: input.visit_type,
        notes: input.notes?.trim() || undefined,
        status: input.source === 'walk_in' ? 'checked_in' : 'waiting',
        booking_date: bookingDate,
        booked_at: new Date().toISOString(),
        estimated_time: estimatedTime,
        source: input.source ?? 'online',
      };

      setTokens((prev) => [...prev, newToken]);
      return newToken;
    },
    [doctors, sessions, tokens]
  );

  const updateTokenStatus = useCallback((id: string, status: TokenStatus) => {
    const nowIso = new Date().toISOString();
    setTokens((prev) =>
      prev.map((tok) => {
        if (tok.id !== id) return tok;
        return {
          ...tok,
          status,
          called_at:
            status === 'called' || status === 'in_consultation'
              ? tok.called_at ?? nowIso
              : tok.called_at,
          completed_at: status === 'completed' ? nowIso : tok.completed_at,
        };
      })
    );
  }, []);

  const callNextToken = useCallback(
    (doctorId: string, sessionId?: string) => {
      const nowIso = new Date().toISOString();
      const relevant = tokens
        .filter(
          (t) =>
            t.doctor_id === doctorId &&
            t.booking_date === TODAY_DATE_ISO &&
            (!sessionId || t.session_id === sessionId)
        )
        .sort((a, b) => a.token_number - b.token_number);

      const currentServing =
        relevant.find((t) => t.status === 'in_consultation') ??
        relevant.find((t) => t.status === 'called') ??
        null;

      const nextWaiting =
        relevant.find((t) => t.status === 'checked_in') ??
        relevant.find((t) => t.status === 'waiting') ??
        null;

      setTokens((prev) =>
        prev.map((t) => {
          if (currentServing && t.id === currentServing.id) {
            return { ...t, status: 'completed', completed_at: nowIso };
          }
          if (nextWaiting && t.id === nextWaiting.id) {
            return { ...t, status: 'in_consultation', called_at: nowIso };
          }
          return t;
        })
      );

      setDoctors((prev) =>
        prev.map((d) => {
          if (d.id !== doctorId) return d;
          return {
            ...d,
            status: nextWaiting ? 'in_consultation' : 'available',
          };
        })
      );

      return {
        completedToken: currentServing,
        calledToken: nextWaiting,
      };
    },
    [tokens]
  );

  const resetDemoData = useCallback(() => {
    setClinics(INITIAL_CLINICS);
    setDoctors(INITIAL_DOCTORS);
    setSessions(INITIAL_SESSIONS);
    setTokens(INITIAL_TOKENS);
    setActiveClinicIdState(INITIAL_CLINICS[0].id);
    setCurrentUser(INITIAL_ADMIN_PROFILE);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const value = useMemo<AppStateContextValue>(
    () => ({
      isHydrated,
      clinics,
      doctors,
      sessions,
      tokens,
      activeClinicId,
      activeClinic,
      currentUser,
      setActiveClinicId,
      loginUser,
      logoutUser,
      registerClinic,
      addDoctor,
      updateDoctor,
      toggleDoctorActive,
      updateDoctorStatus,
      addSession,
      updateSession,
      deleteSession,
      toggleSessionStatus,
      bookToken,
      updateTokenStatus,
      callNextToken,
      resetDemoData,
    }),
    [
      isHydrated,
      clinics,
      doctors,
      sessions,
      tokens,
      activeClinicId,
      activeClinic,
      currentUser,
      setActiveClinicId,
      loginUser,
      logoutUser,
      registerClinic,
      addDoctor,
      updateDoctor,
      toggleDoctorActive,
      updateDoctorStatus,
      addSession,
      updateSession,
      deleteSession,
      toggleSessionStatus,
      bookToken,
      updateTokenStatus,
      callNextToken,
      resetDemoData,
    ]
  );

  return (
    <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  return ctx;
}
