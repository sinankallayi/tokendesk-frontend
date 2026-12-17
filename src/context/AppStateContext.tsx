'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  INITIAL_ADMIN_PROFILE,
  INITIAL_BOOKINGS,
  INITIAL_CLINICS,
  INITIAL_DOCTORS,
  INITIAL_SESSIONS,
  INITIAL_SESSION_DATES,
} from '@/data/mock-data';
import {
  createClinicBooking,
  createClinicDoctor,
  createClinicSession,
  createClinicSessionDate,
  deleteClinicSession,
  deleteClinicSessionDate,
  fetchClinicBookings,
  fetchClinicDoctors,
  fetchClinicSessionDates,
  fetchClinicSessions,
  isUuidLike,
  todayLocalIso,
  updateClinicBookingStatus as apiUpdateBookingStatus,
  updateClinicDoctor,
  updateClinicSession,
  updateClinicSessionDate,
  cancelClinicBooking as apiCancelClinicBooking,
  callNextClinicToken as apiCallNextClinicToken,
  setClinicCurrentToken as apiSetClinicCurrentToken,
  type CreateDoctorInput,
  type CreateSessionDateInput,
  type CreateSessionInput,
  type UpdateDoctorInput,
  type UpdateSessionDateInput,
  type UpdateSessionInput,
} from '@/lib/clinics/clinic-team';
import {
  migrateDoctorUiMeta,
  migrateSessionUiMeta,
  removeDoctorUiMeta,
  removeSessionUiMeta,
  saveDoctorUiMeta,
  saveSessionUiMeta,
  type DoctorUiMeta,
  type SessionUiMeta,
} from '@/lib/clinics/portal-ui-meta';
import { dataService } from '@/lib/services/dataService';
import {
  clearBrowserAuthCache,
  clearSigningOutFlag,
  getSupabaseClient,
  isOtpVerifyInFlight,
  isSigningOutNow,
  markSigningOut,
} from '@/lib/supabase/client';
import { slugify } from '@/lib/utils';
import type {
  BookingStatus,
  BookingType,
  Clinic,
  ClinicBooking,
  Doctor,
  DoctorSession,
  PatientGender,
  Profile,
  SessionDate,
} from '@/types/database';

const STORAGE_KEY = 'tokendesk_state_v2';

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

export type DoctorInput = CreateDoctorInput;
export type SessionInput = CreateSessionInput;
export type SessionDateInput = CreateSessionDateInput;

export interface BookTokenInput {
  session_date_id: string;
  booking_type?: Exclude<BookingType, 'online'>;
  patient_name: string;
  patient_phone: string;
  patient_gender?: PatientGender | null;
}

interface PersistedState {
  clinics: Clinic[];
  doctors: Doctor[];
  sessions: DoctorSession[];
  sessionDates: SessionDate[];
  bookings: ClinicBooking[];
  activeClinicId: string;
  currentUser: Profile | null;
}

interface AppStateContextValue {
  isHydrated: boolean;
  /** Mock-mode only clinic list; empty in live mode (backend list lives in DashboardShell). */
  clinics: Clinic[];
  doctors: Doctor[];
  sessions: DoctorSession[];
  sessionDates: SessionDate[];
  bookings: ClinicBooking[];
  activeClinicId: string;
  activeClinic: Clinic;
  currentUser: Profile | null;
  teamLoading: boolean;
  /** True until the first real database load for the active clinic completes (live mode only). */
  teamInitialLoading: boolean;
  teamError: string | null;
  setActiveClinicId: (clinicId: string) => void;
  loginUser: (profile: Profile) => void;
  logoutUser: () => void;
  refreshCurrentProfile: () => Promise<Profile | null>;
  refreshTeamData: (options?: { silent?: boolean }) => Promise<void>;
  registerClinic: (
    clinicData: RegisterClinicInput,
    adminData: RegisterAdminInput
  ) => { clinic: Clinic; admin: Profile };
  addDoctor: (input: DoctorInput, uiMeta?: DoctorUiMeta) => Promise<Doctor>;
  updateDoctor: (id: string, patch: UpdateDoctorInput) => Promise<void>;
  toggleDoctorActive: (id: string) => Promise<void>;
  addSession: (
    input: SessionInput,
    options?: { uiMeta?: SessionUiMeta; autoEnableDates?: string[] }
  ) => Promise<DoctorSession>;
  updateSession: (id: string, patch: UpdateSessionInput) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  toggleSessionActive: (id: string) => Promise<void>;
  addSessionDate: (input: SessionDateInput) => Promise<SessionDate>;
  updateSessionDate: (id: string, patch: UpdateSessionDateInput) => Promise<void>;
  deleteSessionDate: (id: string) => Promise<void>;
  toggleSessionDateEnabled: (id: string) => Promise<void>;
  bookToken: (input: BookTokenInput) => Promise<ClinicBooking>;
  updateBookingStatus: (id: string, status: BookingStatus) => Promise<void>;
  cancelBooking: (id: string) => Promise<void>;
  callNextToken: (sessionDateId: string) => Promise<void>;
  setCurrentToken: (sessionDateId: string, currentToken: number) => Promise<void>;
  resetDemoData: () => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

function sortSessionDates(dates: SessionDate[]): SessionDate[] {
  return [...dates].sort((a, b) => a.session_date.localeCompare(b.session_date));
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const isMockMode = dataService.isMockMode();
  const teamClinicIdRef = useRef<string>('');
  const currentUserRef = useRef<Profile | null>(null);

  const [clinics, setClinics] = useState<Clinic[]>(isMockMode ? INITIAL_CLINICS : []);
  const [doctors, setDoctors] = useState<Doctor[]>(isMockMode ? INITIAL_DOCTORS : []);
  const [sessions, setSessions] = useState<DoctorSession[]>(
    isMockMode ? INITIAL_SESSIONS : []
  );
  const [sessionDates, setSessionDates] = useState<SessionDate[]>(
    isMockMode ? INITIAL_SESSION_DATES : []
  );
  const [bookings, setBookings] = useState<ClinicBooking[]>(
    isMockMode ? INITIAL_BOOKINGS : []
  );
  const [activeClinicId, setActiveClinicIdState] = useState<string>(
    isMockMode ? INITIAL_CLINICS[0].id : ''
  );
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [loadedClinicId, setLoadedClinicId] = useState<string | null>(null);

  const refreshTeamData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (isMockMode) return;
      if (!currentUserRef.current || isSigningOutNow()) return;
      const clinicId = teamClinicIdRef.current || activeClinicId;
      if (!clinicId || !isUuidLike(clinicId)) return;

      if (!options?.silent) {
        setTeamLoading(true);
      }
      setTeamError(null);
      try {
        const today = todayLocalIso();
        const [docs, sess, dates, allBookings] = await Promise.all([
          fetchClinicDoctors(clinicId),
          fetchClinicSessions(clinicId),
          fetchClinicSessionDates(clinicId, {
            from: addDaysIso(today, -30),
            to: addDaysIso(today, 180),
          }),
          fetchClinicBookings(clinicId),
        ]);
        if (
          teamClinicIdRef.current !== clinicId ||
          !currentUserRef.current ||
          isSigningOutNow()
        ) {
          return;
        }
        setDoctors(docs);
        setSessions(sess);
        setSessionDates(sortSessionDates(dates));
        setBookings(allBookings);
        setLoadedClinicId(clinicId);
      } catch (err) {
        if (
          teamClinicIdRef.current !== clinicId ||
          !currentUserRef.current ||
          isSigningOutNow()
        ) {
          return;
        }
        setTeamError(
          err instanceof Error ? err.message : 'Failed to load clinic team data.'
        );
        setLoadedClinicId(clinicId);
        if (!options?.silent) {
          setDoctors([]);
          setSessions([]);
          setSessionDates([]);
          setBookings([]);
        }
      } finally {
        if (!options?.silent) {
          setTeamLoading(false);
        }
      }
    },
    [isMockMode, activeClinicId]
  );

  const clearTeamData = useCallback(() => {
    teamClinicIdRef.current = '';
    if (!isMockMode) {
      setActiveClinicIdState('');
    }
    setDoctors([]);
    setSessions([]);
    setSessionDates([]);
    setBookings([]);
    setTeamError(null);
    setTeamLoading(false);
    setLoadedClinicId(null);
  }, [isMockMode]);

  // Hydrate client state safely after mount.
  // Live mode: NEVER seed or restore demo datasets — auth profile comes from
  // Supabase only, and team data loads via APIs once a real clinic is active.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        if (isMockMode) {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<PersistedState>;
            if (Array.isArray(parsed.clinics) && parsed.clinics.length > 0) {
              setClinics(parsed.clinics);
            }
            if (Array.isArray(parsed.doctors)) setDoctors(parsed.doctors);
            if (Array.isArray(parsed.sessions)) setSessions(parsed.sessions);
            if (Array.isArray(parsed.sessionDates)) setSessionDates(parsed.sessionDates);
            if (Array.isArray(parsed.bookings)) setBookings(parsed.bookings);
            if (typeof parsed.activeClinicId === 'string') {
              setActiveClinicIdState(parsed.activeClinicId);
            }
            if (parsed.currentUser !== undefined) setCurrentUser(parsed.currentUser);
          }
        } else {
          const realProfile = await dataService.fetchCurrentProfile();
          if (active && !isSigningOutNow()) {
            currentUserRef.current = realProfile;
            setCurrentUser(realProfile);
          }
        }
      } catch {
        // Ignore malformed localStorage payload and continue with clean defaults
      } finally {
        if (active) setIsHydrated(true);
      }
    }, 0);

    const supabase = !isMockMode ? getSupabaseClient() : null;
    const subscription = supabase
      ? supabase.auth.onAuthStateChange(async (event, session) => {
          if (!active) return;
          if (event === 'SIGNED_OUT') {
            clearBrowserAuthCache();
            currentUserRef.current = null;
            setCurrentUser(null);
            clearTeamData();
            return;
          }
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            if (!session?.access_token) return;
            if (event === 'SIGNED_IN' && isOtpVerifyInFlight()) {
              return;
            }
            if (isSigningOutNow() && event !== 'SIGNED_IN') {
              return;
            }
            if (
              session?.user?.id &&
              currentUserRef.current?.id === session.user.id
            ) {
              return;
            }
            const profile = await dataService.fetchCurrentProfile();
            if (active && !isSigningOutNow()) {
              currentUserRef.current = profile;
              setCurrentUser(profile);
            }
            return;
          }
          if (event === 'USER_UPDATED') {
            if (isSigningOutNow()) return;
            const profile = await dataService.fetchCurrentProfile();
            if (active && !isSigningOutNow()) {
              currentUserRef.current = profile;
              setCurrentUser(profile);
            }
          }
        }).data.subscription
      : null;

    return () => {
      active = false;
      window.clearTimeout(timer);
      subscription?.unsubscribe();
    };
  }, [isMockMode, clearTeamData]);

  // Persist demo state only in mock mode.
  useEffect(() => {
    if (!isMockMode || !isHydrated) return;
    try {
      const payload: PersistedState = {
        clinics,
        doctors,
        sessions,
        sessionDates,
        bookings,
        activeClinicId,
        currentUser,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    isMockMode,
    isHydrated,
    clinics,
    doctors,
    sessions,
    sessionDates,
    bookings,
    activeClinicId,
    currentUser,
  ]);

  // Live mode: load real team data whenever the active backend clinic changes.
  // (Stale team data is cleared in the sign-out handlers below, not here.)
  const currentUserId = currentUser?.id;
  useEffect(() => {
    if (isMockMode) return;
    if (!currentUserId || isSigningOutNow()) {
      teamClinicIdRef.current = '';
      return;
    }
    if (!activeClinicId || !isUuidLike(activeClinicId)) return;
    teamClinicIdRef.current = activeClinicId;
    const timer = window.setTimeout(() => {
      if (!isSigningOutNow()) {
        void refreshTeamData();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isMockMode, activeClinicId, currentUserId, refreshTeamData]);

  // Live mode: keep clinic bookings & queues fresh when online guests book tokens
  // or receptionists switch back to the dashboard tab.
  useEffect(() => {
    if (isMockMode || !currentUserId || isSigningOutNow()) return;
    if (!activeClinicId || !isUuidLike(activeClinicId)) return;

    let active = true;
    let debounceTimer: number | null = null;
    let lastFocusSyncAt = 0;

    const scheduleSilentSync = () => {
      if (!active || isSigningOutNow()) return;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (active && !isSigningOutNow()) {
          void refreshTeamData({ silent: true });
        }
      }, 400);
    };

    const handleWindowFocus = () => {
      const now = Date.now();
      if (now - lastFocusSyncAt < 3000) return;
      lastFocusSyncAt = now;
      scheduleSilentSync();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleWindowFocus();
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const supabase = getSupabaseClient();
    const channel = supabase
      ? supabase
          .channel(`clinic-bookings-live:${activeClinicId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'bookings' },
            scheduleSilentSync
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'queue_states' },
            scheduleSilentSync
          )
          .subscribe()
      : null;

    return () => {
      active = false;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [isMockMode, activeClinicId, currentUserId, refreshTeamData]);

  const activeClinic = useMemo<Clinic>(() => {
    const found = clinics.find((c) => c.id === activeClinicId);
    if (found) return found;
    if (isMockMode) return clinics[0] ?? INITIAL_CLINICS[0];
    return {
      id: activeClinicId || 'no-clinic-selected',
      name: '',
      slug: '',
      type: '',
      registration_number: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      postal_code: '',
      opening_time: '',
      closing_time: '',
      avg_consultation_minutes: 0,
      walkin_enabled: false,
      status: 'paused',
      created_at: '',
    };
  }, [clinics, activeClinicId, isMockMode]);

  const setActiveClinicId = useCallback((clinicId: string) => {
    setActiveClinicIdState(clinicId);
  }, []);

  const loginUser = useCallback((profile: Profile) => {
    clearSigningOutFlag();
    currentUserRef.current = profile;
    setCurrentUser(profile);
    if (profile.clinic_id) {
      setActiveClinicIdState(profile.clinic_id);
    }
  }, []);

  const logoutUser = useCallback(() => {
    markSigningOut();
    clearBrowserAuthCache();
    currentUserRef.current = null;
    setCurrentUser(null);
    clearTeamData();
  }, [clearTeamData]);

  const refreshCurrentProfile = useCallback(async (): Promise<Profile | null> => {
    if (isMockMode) {
      return currentUser;
    }
    if (isSigningOutNow()) {
      return null;
    }
    const realProfile = await dataService.fetchCurrentProfile();
    if (isSigningOutNow()) {
      return null;
    }
    currentUserRef.current = realProfile;
    setCurrentUser(realProfile);
    return realProfile;
  }, [currentUser, isMockMode]);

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
      if (isMockMode) {
        setCurrentUser(newAdmin);
      }

      return { clinic: newClinic, admin: newAdmin };
    },
    [clinics, isMockMode]
  );

  // -------------------------------------------------------------------------
  // Doctors
  // -------------------------------------------------------------------------

  const addDoctor = useCallback(
    async (input: DoctorInput, uiMeta?: DoctorUiMeta): Promise<Doctor> => {
      if (!isMockMode) {
        const tempId = `temp-doc-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const optimisticDoctor: Doctor = {
          id: tempId,
          clinic_id: activeClinicId,
          profile_id: input.profile_id ?? null,
          full_name: input.full_name,
          specialization: input.specialization ?? null,
          phone_number: input.phone_number ?? null,
          email: input.email ?? null,
          can_manage_queue: input.can_manage_queue ?? true,
          is_active: input.is_active ?? true,
          created_at: new Date().toISOString(),
        };
        setDoctors((prev) => [optimisticDoctor, ...prev]);
        if (uiMeta) {
          saveDoctorUiMeta(tempId, uiMeta);
        }
        try {
          const created = await createClinicDoctor(activeClinicId, input);
          setDoctors((prev) => prev.map((d) => (d.id === tempId ? created : d)));
          migrateDoctorUiMeta(tempId, created.id);
          return created;
        } catch (err) {
          setDoctors((prev) => prev.filter((d) => d.id !== tempId));
          removeDoctorUiMeta(tempId);
          throw err;
        }
      }
      const newDoctor: Doctor = {
        id: `doc-${Date.now().toString(36)}`,
        clinic_id: activeClinicId,
        profile_id: input.profile_id ?? null,
        full_name: input.full_name,
        specialization: input.specialization ?? null,
        phone_number: input.phone_number ?? null,
        email: input.email ?? null,
        can_manage_queue: input.can_manage_queue ?? true,
        is_active: input.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      setDoctors((prev) => [newDoctor, ...prev]);
      if (uiMeta) {
        saveDoctorUiMeta(newDoctor.id, uiMeta);
      }
      return newDoctor;
    },
    [activeClinicId, isMockMode]
  );

  const updateDoctor = useCallback(
    async (id: string, patch: UpdateDoctorInput): Promise<void> => {
      if (!isMockMode) {
        let previousDoctor: Doctor | undefined;
        setDoctors((prev) =>
          prev.map((doc) => {
            if (doc.id !== id) return doc;
            previousDoctor = doc;
            return { ...doc, ...patch };
          })
        );
        try {
          const updated = await updateClinicDoctor(activeClinicId, id, patch);
          setDoctors((prev) => prev.map((d) => (d.id === id ? updated : d)));
        } catch (err) {
          if (previousDoctor) {
            const restore = previousDoctor;
            setDoctors((prev) => prev.map((d) => (d.id === id ? restore : d)));
          }
          throw err;
        }
        return;
      }
      setDoctors((prev) =>
        prev.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc))
      );
    },
    [activeClinicId, isMockMode]
  );

  const toggleDoctorActive = useCallback(
    async (id: string): Promise<void> => {
      const doc = doctors.find((d) => d.id === id);
      if (!doc) return;
      await updateDoctor(id, { is_active: !doc.is_active });
    },
    [doctors, updateDoctor]
  );

  // -------------------------------------------------------------------------
  // Sessions
  // -------------------------------------------------------------------------

  const addSession = useCallback(
    async (
      input: SessionInput,
      options?: { uiMeta?: SessionUiMeta; autoEnableDates?: string[] }
    ): Promise<DoctorSession> => {
      if (!isMockMode) {
        const tempId = `temp-sess-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const optimisticSession: DoctorSession = {
          id: tempId,
          doctor_id: input.doctor_id,
          session_name: input.session_name,
          start_time: input.start_time,
          end_time: input.end_time,
          token_limit: input.token_limit,
          is_active: input.is_active ?? true,
          created_at: new Date().toISOString(),
        };
        setSessions((prev) => [...prev, optimisticSession]);
        if (options?.uiMeta) {
          saveSessionUiMeta(tempId, options.uiMeta);
        }
        try {
          const created = await createClinicSession(activeClinicId, input);
          setSessions((prev) => prev.map((s) => (s.id === tempId ? created : s)));
          migrateSessionUiMeta(tempId, created.id);

          const datesToEnable = options?.autoEnableDates ?? [];
          if (datesToEnable.length > 0 && created.id) {
            void Promise.allSettled(
              datesToEnable.map((session_date) =>
                createClinicSessionDate(activeClinicId, {
                  session_id: created.id,
                  session_date,
                  token_limit: created.token_limit,
                  is_enabled: true,
                })
              )
            ).then((results) => {
              const fulfilled = results
                .filter(
                  (r): r is PromiseFulfilledResult<SessionDate> =>
                    r.status === 'fulfilled'
                )
                .map((r) => r.value);
              if (fulfilled.length > 0) {
                setSessionDates((prev) => {
                  const existingIds = new Set(prev.map((d) => d.id));
                  const merged = [
                    ...prev,
                    ...fulfilled.filter((d) => !existingIds.has(d.id)),
                  ];
                  return sortSessionDates(merged);
                });
              }
            });
          }

          return created;
        } catch (err) {
          setSessions((prev) => prev.filter((s) => s.id !== tempId));
          removeSessionUiMeta(tempId);
          throw err;
        }
      }
      const newSession: DoctorSession = {
        id: `sess-${Date.now().toString(36)}`,
        doctor_id: input.doctor_id,
        session_name: input.session_name,
        start_time: input.start_time,
        end_time: input.end_time,
        token_limit: input.token_limit,
        is_active: input.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      setSessions((prev) => [...prev, newSession]);
      if (options?.uiMeta) {
        saveSessionUiMeta(newSession.id, options.uiMeta);
      }
      setSessionDates((prev) => [
        ...prev,
        {
          id: `sdate-${newSession.id}`,
          session_id: newSession.id,
          session_date: todayLocalIso(),
          token_limit: newSession.token_limit,
          is_enabled: newSession.is_active,
          created_at: newSession.created_at,
        },
      ]);
      return newSession;
    },
    [activeClinicId, isMockMode]
  );

  const updateSession = useCallback(
    async (id: string, patch: UpdateSessionInput): Promise<void> => {
      if (!isMockMode) {
        let previousSession: DoctorSession | undefined;
        setSessions((prev) =>
          prev.map((sess) => {
            if (sess.id !== id) return sess;
            previousSession = sess;
            return { ...sess, ...patch };
          })
        );
        try {
          const updated = await updateClinicSession(activeClinicId, id, patch);
          setSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
        } catch (err) {
          if (previousSession) {
            const restore = previousSession;
            setSessions((prev) => prev.map((s) => (s.id === id ? restore : s)));
          }
          throw err;
        }
        return;
      }
      setSessions((prev) =>
        prev.map((sess) => (sess.id === id ? { ...sess, ...patch } : sess))
      );
    },
    [activeClinicId, isMockMode]
  );

  const deleteSession = useCallback(
    async (id: string): Promise<void> => {
      if (!isMockMode) {
        let removedSession: DoctorSession | undefined;
        let removedDates: SessionDate[] = [];
        setSessions((prev) => {
          removedSession = prev.find((s) => s.id === id);
          return prev.filter((s) => s.id !== id);
        });
        setSessionDates((prev) => {
          removedDates = prev.filter((d) => d.session_id === id);
          return prev.filter((d) => d.session_id !== id);
        });
        try {
          await deleteClinicSession(activeClinicId, id);
          removeSessionUiMeta(id);
        } catch (err) {
          if (removedSession) {
            const restoreSess = removedSession;
            setSessions((prev) => [...prev, restoreSess]);
          }
          if (removedDates.length > 0) {
            const restoreDates = removedDates;
            setSessionDates((prev) => sortSessionDates([...prev, ...restoreDates]));
          }
          throw err;
        }
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== id));
      setSessionDates((prev) => prev.filter((d) => d.session_id !== id));
    },
    [activeClinicId, isMockMode]
  );

  const toggleSessionActive = useCallback(
    async (id: string): Promise<void> => {
      const sess = sessions.find((s) => s.id === id);
      if (!sess) return;
      await updateSession(id, { is_active: !sess.is_active });
    },
    [sessions, updateSession]
  );

  // -------------------------------------------------------------------------
  // Session dates
  // -------------------------------------------------------------------------

  const addSessionDate = useCallback(
    async (input: SessionDateInput): Promise<SessionDate> => {
      if (!isMockMode) {
        const tempId = `temp-sdate-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const optimisticDate: SessionDate = {
          id: tempId,
          session_id: input.session_id,
          session_date: input.session_date,
          token_limit: input.token_limit ?? 20,
          is_enabled: input.is_enabled ?? true,
          created_at: new Date().toISOString(),
        };
        setSessionDates((prev) => sortSessionDates([...prev, optimisticDate]));
        try {
          const created = await createClinicSessionDate(activeClinicId, input);
          setSessionDates((prev) =>
            sortSessionDates(prev.map((d) => (d.id === tempId ? created : d)))
          );
          return created;
        } catch (err) {
          setSessionDates((prev) => prev.filter((d) => d.id !== tempId));
          throw err;
        }
      }
      const created: SessionDate = {
        id: `sdate-${Date.now().toString(36)}`,
        session_id: input.session_id,
        session_date: input.session_date,
        token_limit: input.token_limit ?? 20,
        is_enabled: input.is_enabled ?? true,
        created_at: new Date().toISOString(),
      };
      setSessionDates((prev) => sortSessionDates([...prev, created]));
      return created;
    },
    [activeClinicId, isMockMode]
  );

  const updateSessionDate = useCallback(
    async (id: string, patch: UpdateSessionDateInput): Promise<void> => {
      if (!isMockMode) {
        let previousDate: SessionDate | undefined;
        setSessionDates((prev) =>
          sortSessionDates(
            prev.map((d) => {
              if (d.id !== id) return d;
              previousDate = d;
              return { ...d, ...patch };
            })
          )
        );
        try {
          const updated = await updateClinicSessionDate(activeClinicId, id, patch);
          setSessionDates((prev) =>
            sortSessionDates(prev.map((d) => (d.id === id ? updated : d)))
          );
        } catch (err) {
          if (previousDate) {
            const restore = previousDate;
            setSessionDates((prev) =>
              sortSessionDates(prev.map((d) => (d.id === id ? restore : d)))
            );
          }
          throw err;
        }
        return;
      }
      setSessionDates((prev) =>
        sortSessionDates(
          prev.map((d) => (d.id === id ? { ...d, ...patch } : d))
        )
      );
    },
    [activeClinicId, isMockMode]
  );

  const deleteSessionDate = useCallback(
    async (id: string): Promise<void> => {
      if (!isMockMode) {
        let removedDate: SessionDate | undefined;
        setSessionDates((prev) => {
          removedDate = prev.find((d) => d.id === id);
          return prev.filter((d) => d.id !== id);
        });
        try {
          await deleteClinicSessionDate(activeClinicId, id);
        } catch (err) {
          if (removedDate) {
            const restore = removedDate;
            setSessionDates((prev) => sortSessionDates([...prev, restore]));
          }
          throw err;
        }
        return;
      }
      setSessionDates((prev) => prev.filter((d) => d.id !== id));
    },
    [activeClinicId, isMockMode]
  );

  const toggleSessionDateEnabled = useCallback(
    async (id: string): Promise<void> => {
      const date = sessionDates.find((d) => d.id === id);
      if (!date) return;
      await updateSessionDate(id, { is_enabled: !date.is_enabled });
    },
    [sessionDates, updateSessionDate]
  );

  // -------------------------------------------------------------------------
  // Bookings & live queue
  // -------------------------------------------------------------------------

  const bookToken = useCallback(
    async (input: BookTokenInput): Promise<ClinicBooking> => {
      if (!isMockMode) {
        const created = await createClinicBooking(activeClinicId, {
          session_date_id: input.session_date_id,
          booking_type: input.booking_type ?? 'walk_in',
          patient: {
            full_name: input.patient_name,
            mobile_number: input.patient_phone,
            gender: input.patient_gender ?? null,
          },
        });
        setBookings((prev) => [created, ...prev]);
        return created;
      }

      const sessionDate = sessionDates.find((d) => d.id === input.session_date_id);
      const session = sessionDate
        ? sessions.find((s) => s.id === sessionDate.session_id)
        : undefined;
      const doctor = session
        ? doctors.find((d) => d.id === session.doctor_id)
        : undefined;
      const existing = bookings.filter(
        (b) =>
          b.session_date_id === input.session_date_id &&
          b.booking_status !== 'cancelled'
      );
      const tokenNumber =
        existing.reduce((max, b) => Math.max(max, b.token_number), 0) + 1;
      const created: ClinicBooking = {
        id: `tok-${Date.now().toString(36)}-${tokenNumber}`,
        session_date_id: input.session_date_id,
        patient_id: null,
        token_number: tokenNumber,
        booking_type: input.booking_type ?? 'walk_in',
        booking_status: 'booked',
        booked_at: new Date().toISOString(),
        booked_by_profile_id: null,
        patient_name: input.patient_name,
        patient_phone: input.patient_phone,
        session_id: session?.id ?? null,
        session_name: session?.session_name ?? null,
        session_date: sessionDate?.session_date ?? todayLocalIso(),
        doctor_id: doctor?.id ?? null,
        doctor_name: doctor?.full_name ?? null,
        doctor_specialization: doctor?.specialization ?? null,
        current_token: null,
        next_token: tokenNumber + 1,
      };
      setBookings((prev) => [created, ...prev]);
      return created;
    },
    [activeClinicId, bookings, doctors, isMockMode, sessionDates, sessions]
  );

  const updateBookingStatus = useCallback(
    async (id: string, status: BookingStatus): Promise<void> => {
      if (!isMockMode) {
        const updated = await apiUpdateBookingStatus(activeClinicId, id, status);
        setBookings((prev) =>
          prev.map((b) =>
            b.id === id
              ? { ...b, ...updated, patient_name: b.patient_name, patient_phone: b.patient_phone }
              : b
          )
        );
        return;
      }
      setBookings((prev) =>
        prev.map((b) => (b.id === id ? { ...b, booking_status: status } : b))
      );
    },
    [activeClinicId, isMockMode]
  );

  const cancelBooking = useCallback(
    async (id: string): Promise<void> => {
      if (!isMockMode) {
        const updated = await apiCancelClinicBooking(activeClinicId, id);
        setBookings((prev) =>
          prev.map((b) =>
            b.id === id
              ? { ...b, ...updated, patient_name: b.patient_name, patient_phone: b.patient_phone }
              : b
          )
        );
        return;
      }
      setBookings((prev) =>
        prev.map((b) =>
          b.id === id ? { ...b, booking_status: 'cancelled' } : b
        )
      );
    },
    [activeClinicId, isMockMode]
  );

  const callNextToken = useCallback(
    async (sessionDateId: string): Promise<void> => {
      if (!isMockMode) {
        await apiCallNextClinicToken(activeClinicId, sessionDateId);
        const refreshed = await fetchClinicBookings(activeClinicId);
        setBookings(refreshed);
        return;
      }
      setBookings((prev) => {
        const relevant = prev
          .filter((b) => b.session_date_id === sessionDateId)
          .sort((a, b) => a.token_number - b.token_number);
        const current = relevant.find((b) => b.booking_status === 'consulting');
        const next = relevant.find(
          (b) => b.booking_status === 'waiting' || b.booking_status === 'booked'
        );
        return prev.map((b) => {
          if (current && b.id === current.id) {
            return { ...b, booking_status: 'completed' as const };
          }
          if (next && b.id === next.id) {
            return { ...b, booking_status: 'consulting' as const };
          }
          return b;
        });
      });
    },
    [activeClinicId, isMockMode]
  );

  const setCurrentToken = useCallback(
    async (sessionDateId: string, currentToken: number): Promise<void> => {
      if (!isMockMode) {
        await apiSetClinicCurrentToken(activeClinicId, sessionDateId, currentToken);
        const refreshed = await fetchClinicBookings(activeClinicId);
        setBookings(refreshed);
        return;
      }
      setBookings((prev) =>
        prev.map((b) =>
          b.session_date_id === sessionDateId
            ? { ...b, current_token: currentToken }
            : b
        )
      );
    },
    [activeClinicId, isMockMode]
  );

  const resetDemoData = useCallback(() => {
    setClinics(INITIAL_CLINICS);
    setDoctors(INITIAL_DOCTORS);
    setSessions(INITIAL_SESSIONS);
    setSessionDates(INITIAL_SESSION_DATES);
    setBookings(INITIAL_BOOKINGS);
    setActiveClinicIdState(INITIAL_CLINICS[0].id);
    if (isMockMode) {
      setCurrentUser(INITIAL_ADMIN_PROFILE);
    }
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, [isMockMode]);

  // Only wait for a clinic that refreshTeamData can actually request.
  const teamInitialLoading =
    !isMockMode && !teamError && loadedClinicId !== activeClinicId &&
    (!isHydrated || (Boolean(currentUserId) && isUuidLike(activeClinicId)));

  const value = useMemo<AppStateContextValue>(
    () => ({
      isHydrated,
      clinics,
      doctors,
      sessions,
      sessionDates,
      bookings,
      activeClinicId,
      activeClinic,
      currentUser,
      teamLoading,
      teamInitialLoading,
      teamError,
      setActiveClinicId,
      loginUser,
      logoutUser,
      refreshCurrentProfile,
      refreshTeamData,
      registerClinic,
      addDoctor,
      updateDoctor,
      toggleDoctorActive,
      addSession,
      updateSession,
      deleteSession,
      toggleSessionActive,
      addSessionDate,
      updateSessionDate,
      deleteSessionDate,
      toggleSessionDateEnabled,
      bookToken,
      updateBookingStatus,
      cancelBooking,
      callNextToken,
      setCurrentToken,
      resetDemoData,
    }),
    [
      isHydrated,
      clinics,
      doctors,
      sessions,
      sessionDates,
      bookings,
      activeClinicId,
      activeClinic,
      currentUser,
      teamLoading,
      teamInitialLoading,
      teamError,
      setActiveClinicId,
      loginUser,
      logoutUser,
      refreshCurrentProfile,
      refreshTeamData,
      registerClinic,
      addDoctor,
      updateDoctor,
      toggleDoctorActive,
      addSession,
      updateSession,
      deleteSession,
      toggleSessionActive,
      addSessionDate,
      updateSessionDate,
      deleteSessionDate,
      toggleSessionDateEnabled,
      bookToken,
      updateBookingStatus,
      cancelBooking,
      callNextToken,
      setCurrentToken,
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
