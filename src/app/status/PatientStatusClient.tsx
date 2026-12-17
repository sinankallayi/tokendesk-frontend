'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  LogIn,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Ticket,
  X,
  XCircle,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { normalizeMobileNumber } from '@/lib/auth/phone';
import {
  confirmedPatientPhone,
  createEmptyPatientHistory,
  ensureAuthenticatedProfile,
  isPatientAccountRole,
  mergeGuestBookings,
  syncGuestBrowserProfileData,
  type PatientHistory,
} from '@/lib/bookings/patient-history';
import { dataService } from '@/lib/services/dataService';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  ApiRequestError,
  cancelMyBookingRequest,
  estimateBookingWaitMinutes,
  fetchMyBookingLiveQueue,
  fetchMyBookings,
  fetchPublicGuestBookingQueue,
  formatTokenNumber,
  getQueueBannerMeta,
  LIVE_BOOKING_STATUS_META,
  loadGuestBookingPassesLocal,
  pickSelectedActiveBooking,
  selectActiveBookings,
  selectPastBookings,
  type GuestBookingPass,
  type LiveBookingStatus,
  type PatientLiveQueueEntry,
} from '@/lib/bookings/patient-queue';
import {
  fetchPublicBookingDirectory,
  type PublicBookingDirectory,
  type PublicClinic,
  type PublicDoctor,
  type PublicSession,
} from '@/lib/bookings/public-directory';
import { DOCTOR_AVATAR_COLORS } from '@/lib/constants';
import { formatTime12h, getInitials } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';
import { QueueStatusSkeleton } from '@/components/ui/Skeleton';

const PROGRESS_STAGES: { reachedOn: LiveBookingStatus[]; label: string }[] = [
  { reachedOn: ['booked', 'waiting', 'consulting', 'completed'], label: 'Booked' },
  { reachedOn: ['waiting', 'consulting', 'completed'], label: 'Waiting' },
  { reachedOn: ['consulting', 'completed'], label: 'Consulting' },
  { reachedOn: ['completed'], label: 'Done' },
];

const EMPTY_DIRECTORY: PublicBookingDirectory = {
  clinics: [],
  doctors: [],
  sessions: [],
  dates: [],
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TopTabMode = 'boards' | 'track';
type DateScopeMode = 'today' | 'upcoming';

type LiveSessionBoardRow = {
  sessionDateId: string;
  date: string;
  isToday: boolean;
  clinicId: string;
  clinicName: string;
  clinicLocation: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string | null;
  doctorColorIndex: number;
  sessionId: string;
  sessionName: string;
  startTime: string;
  endTime: string;
  tokenLimit: number;
  currentToken: number;
  nextToken: number;
  issuedCount: number;
  spotsLeft: number;
  isServing: boolean;
};

type GroupedDoctorEntry = {
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string | null;
  doctorColorIndex: number;
  primarySession: LiveSessionBoardRow;
  sessions: LiveSessionBoardRow[];
  isAnyServing: boolean;
  totalSpotsLeft: number;
};

type GroupedClinicDirectory = {
  clinicId: string;
  clinicName: string;
  clinicLocation: string;
  doctors: GroupedDoctorEntry[];
  servingDoctorCount: number;
  totalSpotsLeft: number;
};

type QuickPersonalTokenChip = {
  bookingId: string;
  tokenNumber: number;
  patientName: string;
  sessionDateId: string;
  doctorName: string;
  clinicName: string;
  sessionDate: string;
  source: 'auth' | 'guest';
  statusToken?: string | null;
  patientPhone?: string | null;
};

function formatSmartTitleCase(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  return trimmed
    .split(/\s+/)
    .map((word) => {
      // Preserve intentional mixed-case or uppercase words/acronyms (e.g. OPD, ENT, Dr.)
      if (word !== word.toLowerCase()) return word;
      return word.replace(/[a-z]/i, (ch) => ch.toUpperCase());
    })
    .join(' ');
}

function formatDoctorDisplayName(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) return 'Doctor';
  const withoutPrefix = trimmed.replace(/^dr\.?\s+/i, '').trim();
  const formatted = formatSmartTitleCase(withoutPrefix);
  return formatted ? `Dr. ${formatted}` : 'Doctor';
}

function formatDateBadge(dateIso: string, todayIso: string): string {
  if (todayIso && dateIso === todayIso) return 'Today';
  const parsed = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  return parsed.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function hashColorIndex(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % DOCTOR_AVATAR_COLORS.length;
}

function PatientStatusGate() {
  const searchParams = useSearchParams();
  const { currentUser, isHydrated, loginUser } = useAppState();
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [resolvedProfile, setResolvedProfile] = useState(currentUser);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      const timer = window.setTimeout(() => {
        setAuthChecking(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    let active = true;
    let revision = 0;
    const checkUser = async () => {
      const request = ++revision;
      const { data } = await supabase.auth
        .getUser()
        .catch(() => ({ data: { user: null } }));
      if (!active || request !== revision) return;
      const loadedProfile = data.user
        ? await ensureAuthenticatedProfile(data.user, currentUser)
        : null;
      if (!active || request !== revision) return;
      setUser(data.user);
      setResolvedProfile(loadedProfile);
      if (loadedProfile && !currentUser) {
        loginUser(loadedProfile);
      }
      setAuthChecking(false);
    };
    void checkUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      if (!session) {
        revision++;
        setUser(null);
        setResolvedProfile(null);
        setAuthChecking(false);
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        revision++;
        setUser((prev) => (prev?.id === session.user.id ? prev : null));
        window.setTimeout(() => {
          if (active) void checkUser();
        }, 0);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [currentUser, loginUser]);

  const isMockMode = dataService.isMockMode();
  const effectiveProfile = isMockMode
    ? currentUser
    : currentUser && user && currentUser.id === user.id
      ? currentUser
      : resolvedProfile;
  const confirmedPhone = isMockMode
    ? effectiveProfile && isPatientAccountRole(effectiveProfile.role)
      ? effectiveProfile.phone || effectiveProfile.mobile_number || null
      : null
    : confirmedPatientPhone(user, effectiveProfile);

  useEffect(() => {
    if (!user || !effectiveProfile || !confirmedPhone) return;
    let active = true;
    void syncGuestBrowserProfileData({
      userId: user.id,
      profile: effectiveProfile,
      confirmedPhone,
    }).then((synced) => {
      if (active && synced) {
        loginUser(synced);
      }
    });
    return () => {
      active = false;
    };
  }, [user, effectiveProfile, confirmedPhone, loginUser]);

  const qs = searchParams.toString();
  const returnToStatusPath = qs ? `/status?${qs}` : '/status';
  const loginHref = `/login?next=${encodeURIComponent(returnToStatusPath)}`;

  if (authChecking || !isHydrated) {
    return (
      <main className="flex-1 mx-auto max-w-[1440px] w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-8">
        <QueueStatusSkeleton />
      </main>
    );
  }

  const signedIn = isMockMode ? Boolean(currentUser) : Boolean(user);
  const isPatientUser = Boolean(
    signedIn && effectiveProfile && isPatientAccountRole(effectiveProfile.role)
  );

  if (!signedIn) {
    return (
      <main className="flex-1 mx-auto max-w-4xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <Badge variant="teal" dot>
            Patient Queue Access
          </Badge>
          <h1 className="mt-1.5 text-2xl font-extrabold text-slate-900 tracking-tight">
            My Queue
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track your live OPD token position, cabin counter, and estimated wait time.
          </p>
        </div>

        <Card>
          <CardContent className="p-8 sm:p-10 text-center space-y-4">
            <LogIn className="h-9 w-9 text-teal-600 mx-auto" />
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-slate-900">
                Sign in to access My Queue
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Log in as a patient with your mobile number and 6-digit OTP to view
                your live queue details and sync tokens booked on this browser.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <Link href={loginHref}>
                <Button className="w-full sm:w-auto">Sign In with Mobile OTP</Button>
              </Link>
              <Link href="/book">
                <Button variant="outline" className="w-full sm:w-auto">
                  Book Doctor Token
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (!isPatientUser) {
    const portalHref =
      effectiveProfile?.role === 'super_admin' ? '/super-admin' : '/clinicdashboard';
    const portalLabel =
      effectiveProfile?.role === 'super_admin'
        ? 'Open Super Admin Portal'
        : 'Open Clinic Dashboard';
    return (
      <main className="flex-1 mx-auto max-w-4xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
        <Card>
          <CardContent className="p-8 sm:p-10 text-center space-y-4">
            <ShieldCheck className="h-9 w-9 text-teal-600 mx-auto" />
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900">
                Patient account required for My Queue
              </h1>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                My Queue is exclusively for logged-in patient accounts. Manage live
                clinic queues from your workspace instead.
              </p>
            </div>
            <div className="flex justify-center">
              <Link href={portalHref}>
                <Button>{portalLabel}</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  const activeUserId = (isMockMode ? currentUser?.id : user?.id) ?? null;

  return (
    <PatientStatusContent
      key={`${activeUserId}:${confirmedPhone}`}
      authenticatedUserId={activeUserId}
      confirmedPhone={confirmedPhone}
      loginHref={loginHref}
    />
  );
}

function PatientStatusContent({
  authenticatedUserId,
  confirmedPhone,
  loginHref,
}: {
  authenticatedUserId: string | null;
  confirmedPhone: string | null;
  loginHref: string;
}) {
  const searchParams = useSearchParams();
  const bookingParam = searchParams.get('booking')?.trim() || null;
  const clinicParam = searchParams.get('clinic')?.trim() || null;
  const sessionDateParam = searchParams.get('sessionDate')?.trim() || null;

  const { showToast } = useToast();
  const heroCardRef = useRef<HTMLDivElement | null>(null);

  const normalizedConfirmedPhone = useMemo(() => {
    if (!confirmedPhone) return null;
    const norm = normalizeMobileNumber(confirmedPhone);
    return norm.ok ? norm.e164 : null;
  }, [confirmedPhone]);

  // Live clinic directory for authenticated patients
  const [directory, setDirectory] = useState<PublicBookingDirectory>(EMPTY_DIRECTORY);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [todayIso, setTodayIso] = useState('');

  // Authenticated patient bookings + verified same-phone browser guest bookings
  const [expired, setExpired] = useState(false);
  const [patientHistory, setPatientHistory] = useState<PatientHistory>(() =>
    createEmptyPatientHistory()
  );

  // Top navigation mode & scalable directory filters
  const [activeTab, setActiveTab] = useState<TopTabMode>(
    bookingParam ? 'track' : 'boards'
  );
  const [viewMode, setViewMode] = useState<'board' | 'personal'>('board');
  const [preferredDateScope, setPreferredDateScope] = useState<DateScopeMode | null>(
    null
  );
  const [searchFilterQuery, setSearchFilterQuery] = useState('');
  const [clinicFilterId, setClinicFilterId] = useState<string>(clinicParam ?? 'ALL');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('ALL');
  const [selectedSessionDateId, setSelectedSessionDateId] = useState<string | null>(
    sessionDateParam
  );
  const [clinicExpandOverrides, setClinicExpandOverrides] = useState<
    Record<string, boolean>
  >({});

  // Personal token tracker state
  const [trackedBookingId, setTrackedBookingId] = useState<string | null>(bookingParam);
  const [trackedBookingSource, setTrackedBookingSource] = useState<'auth' | 'guest'>(
    'guest'
  );
  const [guestLookupCreds, setGuestLookupCreds] = useState<{
    bookingId: string;
    phone?: string | null;
    statusToken?: string | null;
  } | null>(null);
  const [liveQueue, setLiveQueue] = useState<PatientLiveQueueEntry | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  // Ref ID + Mobile lookup inputs (inside Track My Token tab)
  const [refIdInput, setRefIdInput] = useState(bookingParam ?? '');
  const [lookupPhoneInput, setLookupPhoneInput] = useState(
    normalizedConfirmedPhone ?? ''
  );

  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const activePatientBookings = useMemo(
    () => selectActiveBookings(patientHistory.bookings),
    [patientHistory.bookings]
  );
  const pastPatientBookings = useMemo(
    () => selectPastBookings(patientHistory.bookings),
    [patientHistory.bookings]
  );

  // Active verified tokens belonging strictly to this logged-in patient's account or confirmed phone
  const personalTokenChips = useMemo<QuickPersonalTokenChip[]>(() => {
    const chips: QuickPersonalTokenChip[] = [];

    for (const b of activePatientBookings) {
      const isGuest = patientHistory.guestIds.has(b.booking_id);
      const pass = patientHistory.guestPassesById.get(b.booking_id);
      chips.push({
        bookingId: b.booking_id,
        tokenNumber: b.token_number,
        patientName: b.patient_name,
        sessionDateId: b.session_date_id,
        doctorName: b.doctor_name ?? 'Doctor',
        clinicName: formatSmartTitleCase(b.clinic_name) || 'OPD Clinic',
        sessionDate: b.session_date ?? '',
        source: isGuest ? 'guest' : 'auth',
        statusToken: pass?.statusToken ?? null,
        patientPhone: normalizedConfirmedPhone,
      });
    }

    return chips;
  }, [activePatientBookings, patientHistory.guestIds, patientHistory.guestPassesById, normalizedConfirmedPhone]);

  const personalTokenBySessionDate = useMemo(() => {
    const map = new Map<string, QuickPersonalTokenChip>();
    for (const chip of personalTokenChips) {
      if (!map.has(chip.sessionDateId)) {
        map.set(chip.sessionDateId, chip);
      }
    }
    return map;
  }, [personalTokenChips]);

  // All normalized real session rows sorted Today + Active first
  const allLiveSessionRows = useMemo<LiveSessionBoardRow[]>(() => {
    const clinicById = new Map<string, PublicClinic>();
    for (const clinic of directory.clinics) {
      clinicById.set(clinic.id, clinic);
    }

    const doctorById = new Map<string, PublicDoctor>();
    for (const doctor of directory.doctors) {
      doctorById.set(doctor.id, doctor);
    }

    const sessionById = new Map<string, PublicSession>();
    for (const session of directory.sessions) {
      sessionById.set(session.id, session);
    }

    const rows: LiveSessionBoardRow[] = [];
    for (const dateRow of directory.dates) {
      if (todayIso && dateRow.date < todayIso) continue;
      const session = sessionById.get(dateRow.session_id);
      if (!session) continue;
      const doctor = doctorById.get(session.doctor_id);
      if (!doctor) continue;
      const clinic = clinicById.get(doctor.clinic_id);
      if (!clinic) continue;

      const currentToken = dateRow.current_token ?? 0;
      const nextToken = dateRow.next_token ?? 1;
      const issuedCount = Math.max(0, nextToken - 1);
      const spotsLeft = Math.max(0, dateRow.token_limit - issuedCount);
      const locationParts = [clinic.city, clinic.state]
        .filter(Boolean)
        .map((part) => formatSmartTitleCase(part));

      rows.push({
        sessionDateId: dateRow.id,
        date: dateRow.date,
        isToday: Boolean(todayIso && dateRow.date === todayIso),
        clinicId: clinic.id,
        clinicName: formatSmartTitleCase(clinic.name) || 'OPD Clinic',
        clinicLocation:
          locationParts.join(', ') ||
          formatSmartTitleCase(clinic.address) ||
          'Outpatient Clinic',
        doctorId: doctor.id,
        doctorName: doctor.full_name,
        doctorSpecialization: doctor.specialization
          ? formatSmartTitleCase(doctor.specialization)
          : null,
        doctorColorIndex: hashColorIndex(doctor.id),
        sessionId: session.id,
        sessionName: formatSmartTitleCase(session.name) || 'OPD Session',
        startTime: session.start_time,
        endTime: session.end_time,
        tokenLimit: dateRow.token_limit,
        currentToken,
        nextToken,
        issuedCount,
        spotsLeft,
        isServing: currentToken > 0,
      });
    }

    return rows.sort((a, b) => {
      if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.isServing !== b.isServing) return a.isServing ? -1 : 1;
      if ((a.issuedCount > 0) !== (b.issuedCount > 0)) {
        return b.issuedCount - a.issuedCount;
      }
      if ((a.spotsLeft > 0) !== (b.spotsLeft > 0)) {
        return a.spotsLeft > 0 ? -1 : 1;
      }
      const timeCmp = a.startTime.localeCompare(b.startTime);
      if (timeCmp !== 0) return timeCmp;
      return a.clinicName.localeCompare(b.clinicName);
    });
  }, [directory, todayIso]);

  const todaySessionCount = useMemo(
    () => allLiveSessionRows.filter((row) => row.isToday).length,
    [allLiveSessionRows]
  );

  const upcomingSessionCount = useMemo(
    () => allLiveSessionRows.filter((row) => !row.isToday).length,
    [allLiveSessionRows]
  );

  // Determine effective date scope without setting state inside an effect
  const effectiveDateScope: DateScopeMode = useMemo(() => {
    if (selectedSessionDateId) {
      const explicitRow = allLiveSessionRows.find(
        (row) => row.sessionDateId === selectedSessionDateId
      );
      if (explicitRow && !preferredDateScope) {
        return explicitRow.isToday ? 'today' : 'upcoming';
      }
    }
    if (preferredDateScope) return preferredDateScope;
    return todaySessionCount > 0 ? 'today' : 'upcoming';
  }, [
    allLiveSessionRows,
    preferredDateScope,
    selectedSessionDateId,
    todaySessionCount,
  ]);

  // Unique approved clinics & specialties for scalable filter dropdowns
  const clinicOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; location: string; count: number; serving: number }
    >();
    for (const row of allLiveSessionRows) {
      const existing = map.get(row.clinicId);
      if (existing) {
        existing.count += 1;
        if (row.isServing) existing.serving += 1;
      } else {
        map.set(row.clinicId, {
          id: row.clinicId,
          name: row.clinicName,
          location: row.clinicLocation,
          count: 1,
          serving: row.isServing ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allLiveSessionRows]);

  const availableSpecialties = useMemo(() => {
    const set = new Set<string>();
    for (const row of allLiveSessionRows) {
      if (row.doctorSpecialization) set.add(row.doctorSpecialization);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allLiveSessionRows]);

  // Filter rows cleanly by Date Scope + Clinic + Specialty + Search
  const filteredSessionRows = useMemo(() => {
    const q = searchFilterQuery.trim().toLowerCase();
    return allLiveSessionRows.filter((row) => {
      if (todayIso) {
        if (effectiveDateScope === 'today' && !row.isToday) return false;
        if (effectiveDateScope === 'upcoming' && row.isToday) return false;
      }
      if (clinicFilterId !== 'ALL' && row.clinicId !== clinicFilterId) {
        return false;
      }
      if (
        specialtyFilter !== 'ALL' &&
        row.doctorSpecialization !== specialtyFilter
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        row.clinicName,
        row.clinicLocation,
        row.doctorName,
        row.doctorSpecialization ?? '',
        row.sessionName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [
    allLiveSessionRows,
    todayIso,
    effectiveDateScope,
    clinicFilterId,
    specialtyFilter,
    searchFilterQuery,
  ]);

  const selectedSession = useMemo(() => {
    if (selectedSessionDateId) {
      const exactFiltered = filteredSessionRows.find(
        (row) => row.sessionDateId === selectedSessionDateId
      );
      if (exactFiltered) return exactFiltered;
      if (preferredDateScope === null && !searchFilterQuery.trim()) {
        const exactAny = allLiveSessionRows.find(
          (row) => row.sessionDateId === selectedSessionDateId
        );
        if (exactAny) return exactAny;
      }
    }
    if (filteredSessionRows.length > 0) return filteredSessionRows[0];
    return allLiveSessionRows[0] ?? null;
  }, [
    selectedSessionDateId,
    filteredSessionRows,
    preferredDateScope,
    searchFilterQuery,
    allLiveSessionRows,
  ]);

  // Same-doctor alternate shifts/dates for the hero shift switcher
  const selectedDoctorOtherShifts = useMemo(() => {
    if (!selectedSession) return [];
    return filteredSessionRows.filter(
      (row) =>
        row.doctorId === selectedSession.doctorId &&
        row.clinicId === selectedSession.clinicId
    );
  }, [selectedSession, filteredSessionRows]);

  // Group filtered rows hierarchically: Clinic -> Doctor -> Sessions (no repeated clutter)
  const groupedClinicDirectory = useMemo<GroupedClinicDirectory[]>(() => {
    const clinicMap = new Map<
      string,
      {
        clinicId: string;
        clinicName: string;
        clinicLocation: string;
        doctorMap: Map<string, LiveSessionBoardRow[]>;
      }
    >();

    for (const row of filteredSessionRows) {
      let clinicEntry = clinicMap.get(row.clinicId);
      if (!clinicEntry) {
        clinicEntry = {
          clinicId: row.clinicId,
          clinicName: row.clinicName,
          clinicLocation: row.clinicLocation,
          doctorMap: new Map(),
        };
        clinicMap.set(row.clinicId, clinicEntry);
      }
      const existingDocSessions = clinicEntry.doctorMap.get(row.doctorId) ?? [];
      existingDocSessions.push(row);
      clinicEntry.doctorMap.set(row.doctorId, existingDocSessions);
    }

    const groups: GroupedClinicDirectory[] = [];
    for (const clinicEntry of clinicMap.values()) {
      const doctors: GroupedDoctorEntry[] = [];
      let servingDoctorCount = 0;
      let totalSpotsLeft = 0;

      for (const [doctorId, docSessions] of clinicEntry.doctorMap.entries()) {
        const primarySession =
          docSessions.find((s) => s.isServing) ?? docSessions[0];
        const isAnyServing = docSessions.some((s) => s.isServing);
        const docSpotsLeft = docSessions.reduce(
          (acc, item) => acc + item.spotsLeft,
          0
        );
        if (isAnyServing) servingDoctorCount += 1;
        totalSpotsLeft += docSpotsLeft;

        doctors.push({
          doctorId,
          doctorName: primarySession.doctorName,
          doctorSpecialization: primarySession.doctorSpecialization,
          doctorColorIndex: primarySession.doctorColorIndex,
          primarySession,
          sessions: docSessions,
          isAnyServing,
          totalSpotsLeft: docSpotsLeft,
        });
      }

      doctors.sort((a, b) => {
        if (a.isAnyServing !== b.isAnyServing) return a.isAnyServing ? -1 : 1;
        return formatDoctorDisplayName(a.doctorName).localeCompare(
          formatDoctorDisplayName(b.doctorName)
        );
      });

      groups.push({
        clinicId: clinicEntry.clinicId,
        clinicName: clinicEntry.clinicName,
        clinicLocation: clinicEntry.clinicLocation,
        doctors,
        servingDoctorCount,
        totalSpotsLeft,
      });
    }

    return groups.sort((a, b) => {
      if ((a.servingDoctorCount > 0) !== (b.servingDoctorCount > 0)) {
        return b.servingDoctorCount - a.servingDoctorCount;
      }
      return a.clinicName.localeCompare(b.clinicName);
    });
  }, [filteredSessionRows]);

  const totalVisibleDoctors = useMemo(
    () => groupedClinicDirectory.reduce((sum, g) => sum + g.doctors.length, 0),
    [groupedClinicDirectory]
  );

  const totalServingDoctors = useMemo(
    () =>
      groupedClinicDirectory.reduce((sum, g) => sum + g.servingDoctorCount, 0),
    [groupedClinicDirectory]
  );

  const isClinicExpanded = useCallback(
    (clinicId: string): boolean => {
      if (clinicId in clinicExpandOverrides) {
        return clinicExpandOverrides[clinicId];
      }
      if (
        clinicFilterId !== 'ALL' ||
        specialtyFilter !== 'ALL' ||
        searchFilterQuery.trim().length > 0
      ) {
        return true;
      }
      if (selectedSession?.clinicId === clinicId) return true;
      return groupedClinicDirectory.length <= 4;
    },
    [
      clinicExpandOverrides,
      clinicFilterId,
      specialtyFilter,
      searchFilterQuery,
      selectedSession?.clinicId,
      groupedClinicDirectory.length,
    ]
  );

  const toggleClinicGroup = (clinicId: string) => {
    const currentlyExpanded = isClinicExpanded(clinicId);
    setClinicExpandOverrides((prev) => ({
      ...prev,
      [clinicId]: !currentlyExpanded,
    }));
  };

  const loadDirectory = useCallback(async (showSpinner = true) => {
    if (showSpinner) setDirectoryLoading(true);
    setDirectoryError(null);
    try {
      const data = await fetchPublicBookingDirectory();
      setDirectory(data);
    } catch (err) {
      setDirectoryError(
        err instanceof Error ? err.message : 'Unable to load live clinic queues.'
      );
    } finally {
      if (showSpinner) setDirectoryLoading(false);
    }
  }, []);

  const reloadPatientHistory = useCallback(async (): Promise<PatientHistory | null> => {
    try {
      const accountList = await fetchMyBookings();
      const localPasses = confirmedPhone ? loadGuestBookingPassesLocal() : [];
      const merged = await mergeGuestBookings(accountList, confirmedPhone, localPasses);
      setPatientHistory(merged);
      return merged;
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setExpired(true);
        return null;
      }
      return null;
    }
  }, [confirmedPhone]);

  const applySyncedGuestQueue = useCallback(
    (entry: PatientLiveQueueEntry, pass?: GuestBookingPass | null) => {
      setQueueError(null);
      setLiveQueue(entry);
      setTrackedBookingId(entry.booking_id);
      setTrackedBookingSource('guest');
      setGuestLookupCreds({
        bookingId: entry.booking_id,
        phone: normalizedConfirmedPhone,
        statusToken: pass?.statusToken ?? null,
      });
      setSelectedSessionDateId(entry.session_date_id);
      setViewMode('personal');
      setActiveTab('track');
    },
    [normalizedConfirmedPhone]
  );

  const trackAuthBooking = useCallback(
    async (bookingId: string, showSpinner = true): Promise<boolean> => {
      if (showSpinner) setQueueLoading(true);
      setQueueError(null);
      try {
        const entry = await fetchMyBookingLiveQueue(bookingId);
        setLiveQueue(entry);
        setTrackedBookingId(entry.booking_id);
        setTrackedBookingSource('auth');
        setSelectedSessionDateId(entry.session_date_id);
        setViewMode('personal');
        setActiveTab('track');
        return true;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          setExpired(true);
        } else {
          setQueueError(
            err instanceof Error ? err.message : 'Unable to fetch live queue status.'
          );
        }
        return false;
      } finally {
        if (showSpinner) setQueueLoading(false);
      }
    },
    []
  );

  const trackGuestBooking = useCallback(
    async (
      bookingId: string,
      creds: { phone?: string | null; statusToken?: string | null },
      showSpinner = true
    ): Promise<boolean> => {
      if (showSpinner) setQueueLoading(true);
      setQueueError(null);
      try {
        let entry: PatientLiveQueueEntry;
        if (creds.statusToken) {
          try {
            entry = await fetchPublicGuestBookingQueue(bookingId, {
              statusToken: creds.statusToken,
            });
          } catch (err) {
            if (
              creds.phone &&
              err instanceof ApiRequestError &&
              (err.status === 401 || err.status === 403)
            ) {
              entry = await fetchPublicGuestBookingQueue(bookingId, {
                phone: creds.phone,
              });
            } else {
              throw err;
            }
          }
        } else {
          entry = await fetchPublicGuestBookingQueue(bookingId, creds);
        }
        setLiveQueue(entry);
        setTrackedBookingId(entry.booking_id);
        setTrackedBookingSource('guest');
        setGuestLookupCreds({
          bookingId: entry.booking_id,
          phone: creds.phone ?? null,
          statusToken: creds.statusToken ?? null,
        });
        setSelectedSessionDateId(entry.session_date_id);
        setViewMode('personal');
        setActiveTab('track');
        return true;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to track this booking right now.';
        setQueueError(message);
        return false;
      } finally {
        if (showSpinner) setQueueLoading(false);
      }
    },
    []
  );

  // Bootstrap directory + verified patient history (account + same-phone browser passes)
  useEffect(() => {
    let active = true;

    const initTimer = window.setTimeout(() => {
      if (!active) return;
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      setTodayIso(`${yyyy}-${mm}-${dd}`);
    }, 0);

    fetchPublicBookingDirectory()
      .then((data) => {
        if (!active) return;
        setDirectory(data);
        setDirectoryError(null);
      })
      .catch((err) => {
        if (!active) return;
        setDirectoryError(
          err instanceof Error ? err.message : 'Unable to load live clinic queues.'
        );
      })
      .finally(() => {
        if (active) setDirectoryLoading(false);
      });

    const bootstrapPersonal = async () => {
      let merged = createEmptyPatientHistory();
      try {
        const accountList = await fetchMyBookings();
        if (!active) return;
        const localPasses = confirmedPhone ? loadGuestBookingPassesLocal() : [];
        merged = await mergeGuestBookings(accountList, confirmedPhone, localPasses);
        if (!active) return;
        setPatientHistory(merged);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setExpired(true);
          return;
        }
      }

      if (!active) return;

      if (bookingParam) {
        const matchedAccount =
          !merged.guestIds.has(bookingParam) &&
          merged.bookings.some((b) => b.booking_id === bookingParam);
        if (matchedAccount) {
          await trackAuthBooking(bookingParam, true);
          return;
        }

        if (merged.guestIds.has(bookingParam)) {
          const syncedQueue = merged.guestQueuesById.get(bookingParam);
          const syncedPass = merged.guestPassesById.get(bookingParam);
          if (syncedQueue) {
            applySyncedGuestQueue(syncedQueue, syncedPass);
            return;
          }
          await trackGuestBooking(
            bookingParam,
            {
              statusToken: syncedPass?.statusToken ?? null,
              phone: normalizedConfirmedPhone,
            },
            true
          );
          return;
        }

        if (UUID_REGEX.test(bookingParam) && normalizedConfirmedPhone) {
          const ok = await trackGuestBooking(
            bookingParam,
            { phone: normalizedConfirmedPhone },
            true
          );
          if (ok) return;
        }

        setActiveTab('track');
        setRefIdInput(bookingParam);
        return;
      }

      // When opening My Queue directly without explicit clinic/session filter,
      // auto-focus the patient's active token (including synced same-phone guest passes).
      if (!clinicParam && !sessionDateParam) {
        const activeMerged = selectActiveBookings(merged.bookings);
        const primaryActive = pickSelectedActiveBooking(activeMerged, null);
        if (primaryActive) {
          if (!merged.guestIds.has(primaryActive.booking_id)) {
            await trackAuthBooking(primaryActive.booking_id, true);
          } else {
            const syncedQueue = merged.guestQueuesById.get(primaryActive.booking_id);
            const syncedPass = merged.guestPassesById.get(primaryActive.booking_id);
            if (syncedQueue) {
              applySyncedGuestQueue(syncedQueue, syncedPass);
            } else {
              await trackGuestBooking(
                primaryActive.booking_id,
                {
                  statusToken: syncedPass?.statusToken ?? null,
                  phone: normalizedConfirmedPhone,
                },
                true
              );
            }
          }
        }
      }
    };

    void bootstrapPersonal();

    return () => {
      active = false;
      window.clearTimeout(initTimer);
    };
  }, [
    applySyncedGuestQueue,
    bookingParam,
    clinicParam,
    confirmedPhone,
    normalizedConfirmedPhone,
    sessionDateParam,
    trackAuthBooking,
    trackGuestBooking,
  ]);

  // Public Supabase Realtime subscription on queue_states + optional auth bookings
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`public-live-queue-${trackedBookingId ?? 'board'}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_states',
        },
        (payload) => {
          const nextRow = (payload.new ?? null) as {
            session_date_id?: string;
            current_token?: number | null;
            next_token?: number;
            updated_at?: string | null;
          } | null;

          if (nextRow?.session_date_id) {
            setDirectory((prev) => ({
              ...prev,
              dates: prev.dates.map((d) =>
                d.id === nextRow.session_date_id
                  ? {
                      ...d,
                      current_token:
                        typeof nextRow.current_token === 'number'
                          ? nextRow.current_token
                          : d.current_token,
                      next_token:
                        typeof nextRow.next_token === 'number'
                          ? nextRow.next_token
                          : d.next_token,
                      queue_updated_at: nextRow.updated_at ?? d.queue_updated_at,
                    }
                  : d
              ),
            }));

            if (
              viewMode === 'personal' &&
              trackedBookingId &&
              liveQueue?.session_date_id === nextRow.session_date_id
            ) {
              if (trackedBookingSource === 'auth' && authenticatedUserId) {
                void trackAuthBooking(trackedBookingId, false);
              } else if (guestLookupCreds) {
                void trackGuestBooking(
                  guestLookupCreds.bookingId,
                  {
                    phone: guestLookupCreds.phone,
                    statusToken: guestLookupCreds.statusToken,
                  },
                  false
                );
              }
            }
          }
        }
      );

    if (authenticatedUserId && trackedBookingId && trackedBookingSource === 'auth') {
      channel.on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'bookings',
          filter: `id=eq.${trackedBookingId}`,
        },
        () => {
          void trackAuthBooking(trackedBookingId, false);
        }
      );
    }

    channel.subscribe((status) => {
      setRealtimeConnected(status === 'SUBSCRIBED');
    });

    return () => {
      setRealtimeConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [
    authenticatedUserId,
    guestLookupCreds,
    liveQueue?.session_date_id,
    trackedBookingId,
    trackedBookingSource,
    trackAuthBooking,
    trackGuestBooking,
    viewMode,
  ]);

  const scrollHeroIntoViewMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      heroCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectSessionBoard = (row: LiveSessionBoardRow) => {
    setQueueError(null);
    setSelectedSessionDateId(row.sessionDateId);
    setPreferredDateScope(row.isToday ? 'today' : 'upcoming');
    setViewMode('board');
    setActiveTab('boards');
    scrollHeroIntoViewMobile();
  };

  const handleSelectPersonalChip = async (chip: QuickPersonalTokenChip) => {
    setQueueError(null);
    if (chip.source === 'auth') {
      await trackAuthBooking(chip.bookingId, true);
    } else {
      await trackGuestBooking(
        chip.bookingId,
        {
          statusToken: chip.statusToken,
          phone: chip.patientPhone,
        },
        true
      );
    }
    scrollHeroIntoViewMobile();
  };

  const handleTrackByRefSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedRef = refIdInput.trim();
    setQueueError(null);

    if (!trimmedRef) {
      setQueueError('Enter your Booking Ref ID (from your confirmation pass).');
      return;
    }

    const matchedChip = personalTokenChips.find(
      (chip) => chip.bookingId.toLowerCase() === trimmedRef.toLowerCase()
    );
    if (matchedChip) {
      await handleSelectPersonalChip(matchedChip);
      return;
    }

    if (!UUID_REGEX.test(trimmedRef)) {
      setQueueError(
        'Enter a valid Booking Ref ID (for example from your TokenDesk pass).'
      );
      return;
    }

    const rawLookupPhone = lookupPhoneInput.trim() || normalizedConfirmedPhone || '';
    const normalizedPhoneResult = normalizeMobileNumber(rawLookupPhone, '+91');
    if (!normalizedPhoneResult.ok) {
      setQueueError(normalizedPhoneResult.error);
      return;
    }

    if (
      normalizedConfirmedPhone &&
      normalizedPhoneResult.e164 !== normalizedConfirmedPhone
    ) {
      setQueueError(
        'You can only look up bookings linked to your signed-in mobile number.'
      );
      return;
    }

    const ok = await trackGuestBooking(
      trimmedRef,
      { phone: normalizedPhoneResult.e164 },
      true
    );
    if (ok) {
      showToast({
        variant: 'success',
        title: 'Token Loaded',
        description: 'Tracking live queue position for your booking.',
      });
      scrollHeroIntoViewMobile();
    }
  };

  const handleRefresh = async () => {
    await Promise.all([loadDirectory(false), reloadPatientHistory()]);
    if (viewMode === 'personal' && trackedBookingId) {
      if (trackedBookingSource === 'auth' && authenticatedUserId) {
        await trackAuthBooking(trackedBookingId, false);
      } else if (guestLookupCreds) {
        await trackGuestBooking(
          guestLookupCreds.bookingId,
          {
            phone: guestLookupCreds.phone ?? normalizedConfirmedPhone,
            statusToken: guestLookupCreds.statusToken,
          },
          false
        );
      }
    }
    showToast({
      variant: 'info',
      title: 'Queue Refreshed',
      description:
        viewMode === 'personal' && liveQueue
          ? `Now serving ${formatTokenNumber(liveQueue.current_token)}`
          : selectedSession
            ? `Now serving ${formatTokenNumber(selectedSession.currentToken)} · ${formatDoctorDisplayName(selectedSession.doctorName)}`
            : 'Synced latest live clinic queue data.',
    });
  };

  const handleCopyShareLink = () => {
    const shareUrl =
      viewMode === 'personal' && liveQueue
        ? `${window.location.origin}/status?booking=${encodeURIComponent(liveQueue.booking_id)}`
        : selectedSession
          ? `${window.location.origin}/status?sessionDate=${encodeURIComponent(selectedSession.sessionDateId)}`
          : `${window.location.origin}/status`;
    navigator.clipboard?.writeText(shareUrl);
    showToast({
      variant: 'info',
      title: 'Live Tracking Link Copied',
      description: shareUrl,
    });
  };

  const handleConfirmCancel = async () => {
    if (!liveQueue || cancelling || trackedBookingSource !== 'auth') return;
    setCancelling(true);
    try {
      await cancelMyBookingRequest(liveQueue.booking_id);
      setCancelModalOpen(false);
      showToast({
        variant: 'warning',
        title: `Token ${formatTokenNumber(liveQueue.token_number)} Cancelled`,
        description: 'Your slot has been released back to the clinic queue.',
      });
      await reloadPatientHistory();
      setLiveQueue(null);
      setViewMode('board');
      setActiveTab('boards');
      await loadDirectory(false);
    } catch (err) {
      showToast({
        variant: 'warning',
        title: 'Cancellation Failed',
        description:
          err instanceof Error ? err.message : 'Unable to cancel this booking.',
      });
    } finally {
      setCancelling(false);
    }
  };

  const clearBoardFilters = () => {
    setSearchFilterQuery('');
    setClinicFilterId('ALL');
    setSpecialtyFilter('ALL');
  };

  const bannerTheme = useMemo(
    () => (liveQueue ? getQueueBannerMeta(liveQueue) : null),
    [liveQueue]
  );

  const estWaitMins = liveQueue
    ? estimateBookingWaitMinutes(liveQueue.patients_ahead, 10)
    : 0;

  const showPersonalView = viewMode === 'personal' && liveQueue && bannerTheme;
  const hasActiveFilters =
    Boolean(searchFilterQuery.trim()) ||
    clinicFilterId !== 'ALL' ||
    specialtyFilter !== 'ALL';

  if (expired) {
    return (
      <main className="flex-1 mx-auto max-w-4xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
        <Card>
          <CardContent className="p-8 sm:p-10 text-center space-y-4">
            <LogIn className="h-9 w-9 text-teal-600 mx-auto" />
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900">
                Session expired — sign in again
              </h1>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Verify your mobile OTP again to continue tracking your live queue.
              </p>
            </div>
            <div className="flex justify-center">
              <Link href={loginHref}>
                <Button>Sign In with Mobile OTP</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="flex-1 mx-auto max-w-[1440px] w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-8 space-y-6">
      {/* Top Command Header & Scalable Filter Toolbar */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={realtimeConnected ? 'emerald' : 'teal'}
                dot
                pulse={realtimeConnected}
              >
                Real-Time OPD Queue
              </Badge>
              <span className="text-xs font-medium text-slate-500">
                Authenticated Patient Queue
              </span>
            </div>
            <h1 className="text-2xl sm:text-[26px] font-extrabold text-slate-900 tracking-tight">
              Live Token Status &amp; Queue Board
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Select a clinic and doctor to follow live cabin tokens, or track your
              booked OPD token.
            </p>
          </div>

          {/* Primary Segmented View Switcher */}
          <div
            role="tablist"
            aria-label="Queue tracker mode"
            className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-stretch rounded-2xl bg-[#E9EFF4] p-1 border border-slate-200/70 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'boards'}
              onClick={() => {
                setActiveTab('boards');
                setViewMode('board');
                setQueueError(null);
              }}
              className={`inline-flex min-h-11 items-center justify-center gap-1 min-[390px]:gap-1.5 rounded-xl px-1 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold leading-tight sm:whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'boards'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="hidden min-[400px]:block h-3.5 w-3.5 text-teal-600 shrink-0" />
              Live Clinic Boards
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'track'}
              onClick={() => {
                setActiveTab('track');
                if (liveQueue) {
                  setViewMode('personal');
                }
              }}
              className={`inline-flex min-h-11 items-center justify-center gap-1 min-[390px]:gap-1.5 rounded-xl px-1 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold leading-tight sm:whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'track'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Ticket className="hidden min-[400px]:block h-3.5 w-3.5 text-teal-600 shrink-0" />
              Track My Token
              {personalTokenChips.length > 0 && (
                <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-600 px-1.5 text-[10px] font-bold text-white">
                  {personalTokenChips.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mode A: Scalable Filter Bar for Multi-Clinic & Multi-Doctor Directory */}
        {activeTab === 'boards' ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-slate-200/80 bg-[#F4F7FA] p-2.5 flex flex-col lg:flex-row lg:items-center gap-2.5">
              {/* Live Search */}
              <div className="relative flex-1 min-w-0">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchFilterQuery}
                  onChange={(e) => setSearchFilterQuery(e.target.value)}
                  placeholder="Search clinic, city, doctor, or specialty..."
                  className="h-11 sm:h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-8 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                />
                {searchFilterQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchFilterQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Clinic Filter Dropdown */}
              <select
                aria-label="Filter by clinic"
                value={clinicFilterId}
                onChange={(e) => {
                  setClinicFilterId(e.target.value);
                  setViewMode('board');
                }}
                className="h-11 sm:h-10 w-full lg:w-auto rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm font-semibold text-slate-700 focus:border-teal-600 focus:outline-none lg:max-w-[280px]"
              >
                <option value="ALL">All Clinics ({clinicOptions.length})</option>
                {clinicOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.serving > 0 ? ` (${c.serving} live)` : ''}
                  </option>
                ))}
              </select>

              {/* Specialty Filter Dropdown */}
              {availableSpecialties.length > 1 && (
                <select
                  aria-label="Filter by specialty"
                  value={specialtyFilter}
                  onChange={(e) => setSpecialtyFilter(e.target.value)}
                  className="h-11 sm:h-10 w-full lg:w-auto rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm font-semibold text-slate-700 focus:border-teal-600 focus:outline-none lg:max-w-[240px]"
                >
                  <option value="ALL">All Specialties</option>
                  {availableSpecialties.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </select>
              )}

              {/* Today vs Upcoming Segmented Pill */}
              <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-center rounded-xl border border-slate-200 bg-white p-1 shrink-0 self-start lg:self-auto">
                <button
                  type="button"
                  onClick={() => setPreferredDateScope('today')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    effectiveDateScope === 'today'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Today ({todaySessionCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPreferredDateScope('upcoming')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    effectiveDateScope === 'upcoming'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Upcoming ({upcomingSessionCount})
                </button>
              </div>
            </div>

            {/* Slim Quick-Switch Banner when visitor already booked token(s) */}
            {personalTokenChips.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-teal-200/80 bg-teal-50/75 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 font-bold text-teal-800">
                    <Ticket className="h-3.5 w-3.5" />
                    Your Booked Token:
                  </span>
                  {personalTokenChips.slice(0, 3).map((chip) => (
                    <button
                      key={chip.bookingId}
                      type="button"
                      onClick={() => void handleSelectPersonalChip(chip)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white px-2.5 py-1 font-semibold text-teal-900 hover:border-teal-400 transition-colors cursor-pointer"
                    >
                      <span className="font-mono-token font-bold text-teal-700">
                        {formatTokenNumber(chip.tokenNumber)}
                      </span>
                      <span>
                        {chip.patientName} · {formatDoctorDisplayName(chip.doctorName)}
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleSelectPersonalChip(personalTokenChips[0])}
                  className="inline-flex items-center gap-1 font-bold text-teal-700 hover:text-teal-900 self-end sm:self-auto shrink-0 cursor-pointer"
                >
                  Track My Turn
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Mode B: Dedicated Personal Token Tracker Form & Saved Passes */
          <div className="space-y-4 pt-1 border-t border-slate-100">
            {personalTokenChips.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Saved Tokens on This Device / Account
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {personalTokenChips.map((chip) => {
                    const isSelected =
                      showPersonalView && liveQueue?.booking_id === chip.bookingId;
                    return (
                      <button
                        key={chip.bookingId}
                        type="button"
                        onClick={() => void handleSelectPersonalChip(chip)}
                        className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-teal-600 bg-teal-50/80 ring-1 ring-teal-500/20'
                            : 'border-slate-200/80 bg-[#F4F7FA] hover:bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`font-mono-token text-xs font-bold rounded-lg px-2 py-1 shrink-0 ${
                              isSelected
                                ? 'bg-teal-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-800'
                            }`}
                          >
                            {formatTokenNumber(chip.tokenNumber)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {chip.patientName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {formatDoctorDisplayName(chip.doctorName)} ·{' '}
                              {chip.clinicName}
                            </p>
                          </div>
                        </div>
                        {isSelected && <Badge variant="teal">Active</Badge>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <form
              onSubmit={handleTrackByRefSubmit}
              className="rounded-2xl border border-slate-200/80 bg-[#F4F7FA] p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-5 space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Booking Reference ID
                </label>
                <div className="relative">
                  <Ticket className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={refIdInput}
                    onChange={(e) => setRefIdInput(e.target.value)}
                    placeholder="Enter your Booking Ref ID..."
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-4 space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Patient Mobile Number
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={lookupPhoneInput}
                    onChange={(e) => setLookupPhoneInput(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  size="md"
                  className="w-full"
                  isLoading={queueLoading}
                >
                  Track Token
                </Button>
              </div>
            </form>

            {queueError && (
              <div
                role="alert"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>{queueError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setQueueError(null)}
                  className="text-amber-700 font-semibold hover:underline self-end sm:self-auto cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      {directoryLoading && allLiveSessionRows.length === 0 && !showPersonalView ? (
        <QueueStatusSkeleton />
      ) : directoryError && allLiveSessionRows.length === 0 && !showPersonalView ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <AlertTriangle className="h-9 w-9 text-amber-500 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">
              Unable to load live clinic queues
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {directoryError}
            </p>
            <div className="pt-1">
              <Button size="sm" onClick={() => void loadDirectory(true)}>
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : !showPersonalView && allLiveSessionRows.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-4">
            <Activity className="h-9 w-9 text-teal-600 mx-auto" />
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-slate-900">
                No active OPD queues right now
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Clinics haven&apos;t published upcoming OPD consultation shifts yet.
                Check back shortly or browse clinics to book.
              </p>
            </div>
            <Link href="/book">
              <Button size="sm" leftIcon={<CalendarPlus className="h-4 w-4" />}>
                Book Doctor Token
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
          {/* Left: Hero Live Board / Personal Token Tracker (7 cols) */}
          <div ref={heroCardRef} className="lg:col-span-7 space-y-5">
            {showPersonalView ? (
              <>
                <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  <div className={`${bannerTheme.bg} p-6 sm:p-7 text-white`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${bannerTheme.accent}`}
                      >
                        <Radio className="h-3.5 w-3.5" />
                        {LIVE_BOOKING_STATUS_META[liveQueue.booking_status].label}
                      </span>
                      <Badge
                        variant={
                          LIVE_BOOKING_STATUS_META[liveQueue.booking_status].variant
                        }
                        dot={liveQueue.booking_status === 'consulting'}
                        pulse={liveQueue.booking_status === 'consulting'}
                      >
                        {liveQueue.session_date
                          ? formatDateBadge(liveQueue.session_date, todayIso)
                          : 'Active Session'}
                      </Badge>
                    </div>

                    <p className="mt-2 text-xs font-medium text-slate-300 truncate">
                      {formatSmartTitleCase(liveQueue.clinic_name) || 'OPD Clinic'} ·{' '}
                      {formatDoctorDisplayName(liveQueue.doctor_name)}
                    </p>
                    <h2 className="mt-0.5 text-lg sm:text-xl font-bold text-white">
                      {bannerTheme.headline}
                    </h2>

                    {/* Split Monospace Showcase */}
                    <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-white/10 p-4 sm:p-5 border border-white/10">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                          Your Token
                        </p>
                        <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-white mt-1 tabular-nums">
                          {formatTokenNumber(liveQueue.token_number)}
                        </p>
                        <p className="text-xs text-slate-300 mt-1 truncate">
                          {liveQueue.patient_name}
                        </p>
                      </div>
                      <div className="border-l border-white/15 pl-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                          Now Serving
                        </p>
                        <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-teal-300 mt-1 tabular-nums">
                          {formatTokenNumber(liveQueue.current_token)}
                        </p>
                        <p className="text-xs text-slate-300 mt-1 truncate">
                          {formatSmartTitleCase(liveQueue.clinic_name) || 'OPD Desk'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 3 Key Metrics */}
                  <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 text-center">
                    <div className="p-3 sm:p-4">
                      <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                        {liveQueue.patients_ahead}
                      </p>
                      <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                        Ahead of You
                      </p>
                    </div>
                    <div className="p-3 sm:p-4">
                      <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-teal-700 tabular-nums">
                        {liveQueue.booking_status === 'consulting'
                          ? 'Now'
                          : `~${estWaitMins}m`}
                      </p>
                      <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                        Est. Wait
                      </p>
                    </div>
                    <div className="p-3 sm:p-4">
                      <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                        {formatTokenNumber(liveQueue.next_token)}
                      </p>
                      <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                        Next Issued
                      </p>
                    </div>
                  </div>

                  {/* Visit Progress & Actions */}
                  <div className="p-5 sm:p-6 space-y-5">
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Visit Progress
                      </p>
                      <div className="grid grid-cols-4 gap-1 sm:gap-2">
                        {PROGRESS_STAGES.map((stage) => {
                          const reached = stage.reachedOn.includes(
                            liveQueue.booking_status
                          );
                          return (
                            <div key={stage.label} className="space-y-1.5">
                              <div
                                className={`h-2 rounded-full transition-colors ${
                                  reached ? 'bg-teal-600' : 'bg-slate-100'
                                }`}
                              />
                              <p
                                className={`text-[10px] sm:text-[11px] font-semibold text-center leading-tight ${
                                  reached ? 'text-slate-900' : 'text-slate-400'
                                }`}
                              >
                                {stage.label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-slate-100 [&_button]:w-full sm:[&_button]:w-auto">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRefresh()}
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      >
                        Refresh
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleCopyShareLink}
                        leftIcon={<Copy className="h-3.5 w-3.5" />}
                      >
                        Share Link
                      </Button>
                      <Link href="/book">
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
                        >
                          Book Token
                        </Button>
                      </Link>
                      {selectedSession && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setViewMode('board');
                            setActiveTab('boards');
                          }}
                        >
                          Browse Clinics
                        </Button>
                      )}

                      {trackedBookingSource === 'auth' &&
                        ['booked', 'waiting'].includes(liveQueue.booking_status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="col-span-2 text-rose-600 hover:bg-rose-50 hover:text-rose-700 sm:ml-auto"
                            leftIcon={<XCircle className="h-3.5 w-3.5" />}
                            onClick={() => setCancelModalOpen(true)}
                          >
                            Cancel Token
                          </Button>
                        )}
                    </div>
                  </div>
                </div>

                {/* Doctor & Clinic Info */}
                <Card>
                  <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`h-12 w-12 rounded-2xl text-white text-sm font-bold flex items-center justify-center shrink-0 ${
                          DOCTOR_AVATAR_COLORS[
                            hashColorIndex(liveQueue.doctor_name ?? 'doc')
                          ]
                        }`}
                      >
                        {getInitials(liveQueue.doctor_name ?? 'DR')}
                      </span>
                      <div className="min-w-0">
                        <p className="text-base font-bold text-slate-900">
                          {formatDoctorDisplayName(liveQueue.doctor_name)}
                        </p>
                        {liveQueue.doctor_specialization && (
                          <p className="text-xs font-semibold text-teal-700 flex items-start gap-1">
                            <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                            {formatSmartTitleCase(liveQueue.doctor_specialization)}
                          </p>
                        )}
                        <p className="text-xs text-slate-500 flex items-start gap-1 mt-0.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          {formatSmartTitleCase(liveQueue.clinic_name) || 'Clinic'}
                        </p>
                      </div>
                    </div>

                    <div className="text-left sm:text-right text-xs text-slate-500 sm:max-w-[45%]">
                      <p className="font-semibold text-slate-800">
                        {formatSmartTitleCase(liveQueue.session_name) || 'OPD Session'}
                      </p>
                      {liveQueue.start_time && liveQueue.end_time && (
                        <p className="flex sm:justify-end items-center gap-1 mt-0.5">
                          <Clock className="h-3.5 w-3.5" />
                          {formatTime12h(liveQueue.start_time)} –{' '}
                          {formatTime12h(liveQueue.end_time)}
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </>
            ) : (
              selectedSession && (
                <>
                  {/* Live Clinic & Doctor OPD Session Board Hero Card */}
                  <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                    <div
                      className={`${
                        selectedSession.isServing ? 'bg-emerald-950' : 'bg-slate-950'
                      } p-6 sm:p-7 text-white`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                            selectedSession.isServing
                              ? 'text-emerald-300'
                              : 'text-teal-300'
                          }`}
                        >
                          <Radio className="h-3.5 w-3.5" />
                          {selectedSession.isServing
                            ? 'Queue In Progress'
                            : 'Open OPD Session'}
                        </span>
                        <Badge
                          variant={selectedSession.isServing ? 'emerald' : 'teal'}
                          dot={selectedSession.isServing}
                          pulse={selectedSession.isServing}
                        >
                          {formatDateBadge(selectedSession.date, todayIso)} ·{' '}
                          {selectedSession.sessionName}
                        </Badge>
                      </div>

                      <p className="mt-2.5 text-xs font-medium text-slate-300 flex items-center gap-1.5 truncate">
                        <Building2 className="h-3.5 w-3.5 text-teal-400 shrink-0" />
                        <span>
                          {selectedSession.clinicName} · {selectedSession.clinicLocation}
                        </span>
                      </p>
                      <h2 className="mt-0.5 text-lg sm:text-xl font-bold text-white">
                        {selectedSession.isServing
                          ? `${formatDoctorDisplayName(selectedSession.doctorName)} is serving ${formatTokenNumber(selectedSession.currentToken)}`
                          : selectedSession.spotsLeft > 0
                            ? `${formatDoctorDisplayName(selectedSession.doctorName)} — Instant online tokens open`
                            : `${formatDoctorDisplayName(selectedSession.doctorName)} — Session capacity reached`}
                      </h2>

                      {/* Split Monospace Showcase */}
                      <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-white/10 p-4 sm:p-5 border border-white/10">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                            Now Serving
                          </p>
                          <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-teal-300 mt-1 tabular-nums">
                            {formatTokenNumber(selectedSession.currentToken)}
                          </p>
                          <p className="text-xs text-slate-300 mt-1 truncate">
                            {selectedSession.isServing
                              ? 'Live Cabin Counter'
                              : 'Waiting for first call'}
                          </p>
                        </div>
                        <div className="border-l border-white/15 pl-4">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                            Next Available
                          </p>
                          <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-white mt-1 tabular-nums">
                            {selectedSession.spotsLeft > 0
                              ? formatTokenNumber(selectedSession.nextToken)
                              : 'Full'}
                          </p>
                          <p className="text-xs text-slate-300 mt-1 truncate">
                            {selectedSession.spotsLeft} of {selectedSession.tokenLimit}{' '}
                            spots remaining
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 3 Scannable Key Metrics */}
                    <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 text-center">
                      <div className="p-3 sm:p-4">
                        <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                          {selectedSession.issuedCount}
                        </p>
                        <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                          Issued
                        </p>
                      </div>
                      <div className="p-3 sm:p-4">
                        {(() => {
                          const waitingCount = Math.max(
                            0,
                            selectedSession.issuedCount - selectedSession.currentToken
                          );
                          return (
                            <>
                              <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-teal-700 tabular-nums">
                                {waitingCount}
                              </p>
                              <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                                In Queue
                              </p>
                            </>
                          );
                        })()}
                      </div>
                      <div className="p-3 sm:p-4">
                        <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
                          {selectedSession.spotsLeft}
                        </p>
                        <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                          Spots Left
                        </p>
                      </div>
                    </div>

                    {/* Shifts Switcher (only when doctor has > 1 shift/date) + Capacity Bar + Actions */}
                    <div className="p-5 sm:p-6 space-y-5">
                      {selectedDoctorOtherShifts.length > 1 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Shifts for {formatDoctorDisplayName(selectedSession.doctorName)}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {selectedDoctorOtherShifts.map((shift) => {
                              const isShiftSelected =
                                shift.sessionDateId === selectedSession.sessionDateId;
                              return (
                                <button
                                  key={shift.sessionDateId}
                                  type="button"
                                  onClick={() => handleSelectSessionBoard(shift)}
                                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                                    isShiftSelected
                                      ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {formatDateBadge(shift.date, todayIso)} ·{' '}
                                  {shift.sessionName} ({formatTime12h(shift.startTime)})
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {(() => {
                        const pct =
                          selectedSession.tokenLimit > 0
                            ? Math.min(
                                100,
                                Math.round(
                                  (selectedSession.issuedCount /
                                    selectedSession.tokenLimit) *
                                    100
                                )
                              )
                            : 0;
                        const barColor =
                          selectedSession.spotsLeft === 0
                            ? 'bg-rose-500'
                            : pct >= 80
                              ? 'bg-amber-500'
                              : 'bg-teal-600';
                        return (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              <span>Session Capacity Fill</span>
                              <span className="font-mono-token text-slate-600">
                                {selectedSession.issuedCount} / {selectedSession.tokenLimit}{' '}
                                booked ({pct}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${barColor}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-slate-100 [&_button]:w-full sm:[&_button]:w-auto">
                        <Link
                          href={`/book?clinic=${encodeURIComponent(selectedSession.clinicId)}`}
                        >
                          <Button
                            size="sm"
                            leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
                          >
                            Book Next Token
                          </Button>
                        </Link>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleRefresh()}
                          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                        >
                          Refresh
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleCopyShareLink}
                          leftIcon={<Copy className="h-3.5 w-3.5" />}
                        >
                          Share Link
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Doctor & Clinic Info */}
                  <Card>
                    <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span
                          className={`h-12 w-12 rounded-2xl text-white text-sm font-bold flex items-center justify-center shrink-0 ${
                            DOCTOR_AVATAR_COLORS[selectedSession.doctorColorIndex]
                          }`}
                        >
                          {getInitials(selectedSession.doctorName)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-base font-bold text-slate-900">
                            {formatDoctorDisplayName(selectedSession.doctorName)}
                          </p>
                          {selectedSession.doctorSpecialization && (
                            <p className="text-xs font-semibold text-teal-700 flex items-start gap-1">
                              <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                              {selectedSession.doctorSpecialization}
                            </p>
                          )}
                          <p className="text-xs text-slate-500 flex items-start gap-1 mt-0.5">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            {selectedSession.clinicName} · {selectedSession.clinicLocation}
                          </p>
                        </div>
                      </div>

                      <div className="text-left sm:text-right text-xs text-slate-500 sm:max-w-[45%]">
                        <p className="font-semibold text-slate-800">
                          {selectedSession.sessionName}
                        </p>
                        <p className="flex sm:justify-end items-center gap-1 mt-0.5">
                          <Clock className="h-3.5 w-3.5" />
                          {formatTime12h(selectedSession.startTime)} –{' '}
                          {formatTime12h(selectedSession.endTime)}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </>
              )
            )}
          </div>

          {/* Right: Grouped Clinic -> Doctor Directory + Personal Summary (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            {showPersonalView && (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Your Booking Summary</CardTitle>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live counter synced with clinic queue
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {trackedBookingSource === 'guest' && (
                      <Badge variant="sky">Guest · this browser</Badge>
                    )}
                    <Badge variant={realtimeConnected ? 'emerald' : 'slate'} dot>
                      {realtimeConnected ? 'Live' : 'Synced'}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="p-5 space-y-4">
                  <dl className="divide-y divide-slate-100 text-sm">
                    <div className="py-2 flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-slate-500">Patient</dt>
                      <dd className="font-semibold text-slate-900 text-right">
                        {liveQueue.patient_name}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Your Token</dt>
                      <dd className="font-mono-token font-bold text-slate-900">
                        {formatTokenNumber(liveQueue.token_number)}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Session Date</dt>
                      <dd className="font-medium text-slate-800">
                        {liveQueue.session_date}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Now Serving</dt>
                      <dd className="font-mono-token font-bold text-teal-700">
                        {formatTokenNumber(liveQueue.current_token)}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Patients Ahead</dt>
                      <dd className="font-mono-token font-bold text-slate-900">
                        {liveQueue.patients_ahead}
                      </dd>
                    </div>
                  </dl>

                  <div className="rounded-2xl border border-teal-100 bg-teal-50/70 p-3 flex items-start gap-2.5 text-xs text-teal-900">
                    <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      Other patients&apos; names and contact details always stay
                      private.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Grouped Clinics & Doctors Live Queue Directory */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle>Clinics &amp; Doctors</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {groupedClinicDirectory.length} clinic
                    {groupedClinicDirectory.length === 1 ? '' : 's'} ·{' '}
                    {totalVisibleDoctors} doctor
                    {totalVisibleDoctors === 1 ? '' : 's'}
                    {totalServingDoctors > 0
                      ? ` · ${totalServingDoctors} serving now`
                      : ''}
                  </p>
                </div>
                <Badge
                  variant={effectiveDateScope === 'today' ? 'emerald' : 'teal'}
                  dot={effectiveDateScope === 'today'}
                  pulse={effectiveDateScope === 'today' && totalServingDoctors > 0}
                >
                  {effectiveDateScope === 'today' ? 'Today Live' : 'Upcoming'}
                </Badge>
              </CardHeader>

              <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100">
                {groupedClinicDirectory.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <CalendarDays className="h-7 w-7 text-slate-300 mx-auto" />
                    <p className="text-xs text-slate-500">
                      No doctors have sessions in{' '}
                      <strong>
                        {effectiveDateScope === 'today' ? 'Today' : 'Upcoming'}
                      </strong>{' '}
                      for this filter.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {effectiveDateScope === 'today' && upcomingSessionCount > 0 && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setPreferredDateScope('upcoming')}
                        >
                          View Upcoming ({upcomingSessionCount})
                        </Button>
                      )}
                      {hasActiveFilters && (
                        <Button size="sm" variant="outline" onClick={clearBoardFilters}>
                          Reset Filters
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  groupedClinicDirectory.map((clinicGroup) => {
                    const expanded = isClinicExpanded(clinicGroup.clinicId);
                    return (
                      <section key={clinicGroup.clinicId} className="bg-white">
                        {/* Collapsible Clinic Group Header */}
                        <button
                          type="button"
                          onClick={() => toggleClinicGroup(clinicGroup.clinicId)}
                          aria-expanded={expanded}
                          className="w-full px-4 py-3 flex items-center justify-between gap-2 bg-[#F4F7FA] hover:bg-[#E9EFF4] transition-colors text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="h-8 w-8 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-teal-700 shrink-0">
                              <Building2 className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {clinicGroup.clinicName}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {clinicGroup.clinicLocation} ·{' '}
                                {clinicGroup.doctors.length} doctor
                                {clinicGroup.doctors.length === 1 ? '' : 's'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {clinicGroup.servingDoctorCount > 0 ? (
                              <Badge variant="emerald" dot pulse>
                                {clinicGroup.servingDoctorCount} Live
                              </Badge>
                            ) : (
                              <Badge variant="slate">
                                {clinicGroup.totalSpotsLeft} spots
                              </Badge>
                            )}
                            <ChevronDown
                              className={`h-4 w-4 text-slate-400 transition-transform ${
                                expanded ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </button>

                        {/* Doctor Cards inside Clinic (collapsed shifts into pills cleanly) */}
                        {expanded && (
                          <div className="p-3 space-y-2">
                            {clinicGroup.doctors.map((doctorGroup) => {
                              const activeDocSession =
                                doctorGroup.sessions.find(
                                  (s) => s.sessionDateId === selectedSession?.sessionDateId
                                ) ?? doctorGroup.primarySession;
                              const isDoctorSelected =
                                !showPersonalView &&
                                selectedSession?.doctorId === doctorGroup.doctorId &&
                                selectedSession?.clinicId === clinicGroup.clinicId;

                              const ownedChip = doctorGroup.sessions
                                .map((s) =>
                                  personalTokenBySessionDate.get(s.sessionDateId)
                                )
                                .find(Boolean);

                              return (
                                <div
                                  key={doctorGroup.doctorId}
                                  className={`rounded-2xl border p-3 transition-all ${
                                    ownedChip
                                      ? 'border-teal-500 bg-teal-50/70 ring-1 ring-teal-500/20'
                                      : isDoctorSelected
                                        ? 'border-teal-500 bg-teal-50/50 ring-1 ring-teal-500/20'
                                        : activeDocSession.isServing
                                          ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-300'
                                          : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50/60'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectSessionBoard(activeDocSession)
                                    }
                                    className="w-full flex items-center justify-between gap-2.5 text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span
                                        className={`h-9 w-9 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${
                                          DOCTOR_AVATAR_COLORS[
                                            doctorGroup.doctorColorIndex
                                          ]
                                        }`}
                                      >
                                        {getInitials(doctorGroup.doctorName)}
                                      </span>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <p className="text-xs font-bold text-slate-900 truncate">
                                            {formatDoctorDisplayName(
                                              doctorGroup.doctorName
                                            )}
                                          </p>
                                          {ownedChip && (
                                            <span className="inline-flex items-center gap-0.5 rounded-md bg-teal-600 px-1.5 py-0.5 font-mono-token text-[10px] font-bold text-white shrink-0">
                                              <Ticket className="h-2.5 w-2.5" />
                                              {formatTokenNumber(ownedChip.tokenNumber)}
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11px] text-slate-500 truncate">
                                          {doctorGroup.doctorSpecialization ||
                                            'General OPD'}{' '}
                                          · {activeDocSession.sessionName}
                                        </p>
                                        <p className="text-[11px] text-slate-400 truncate">
                                          {formatDateBadge(
                                            activeDocSession.date,
                                            todayIso
                                          )}{' '}
                                          · {formatTime12h(activeDocSession.startTime)}–
                                          {formatTime12h(activeDocSession.endTime)}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="flex flex-col items-end gap-1 shrink-0">
                                      {activeDocSession.isServing ? (
                                        <>
                                          <span className="font-mono-token font-bold rounded-lg bg-emerald-600 px-2 py-0.5 text-xs text-white tabular-nums">
                                            Now{' '}
                                            {formatTokenNumber(
                                              activeDocSession.currentToken
                                            )}
                                          </span>
                                          <span className="text-[10px] font-semibold text-emerald-700">
                                            {activeDocSession.spotsLeft} left
                                          </span>
                                        </>
                                      ) : activeDocSession.spotsLeft > 0 ? (
                                        <>
                                          <Badge variant="teal">
                                            Next{' '}
                                            {formatTokenNumber(
                                              activeDocSession.nextToken
                                            )}
                                          </Badge>
                                          <span className="text-[10px] font-medium text-slate-500">
                                            {activeDocSession.spotsLeft} left
                                          </span>
                                        </>
                                      ) : (
                                        <Badge variant="amber">Full</Badge>
                                      )}
                                    </div>
                                  </button>

                                  {/* Compact Shift / Upcoming Date Switcher inside Doctor Card */}
                                  {doctorGroup.sessions.length > 1 && (
                                    <div className="mt-2 pt-2 border-t border-slate-100/80 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                                      {doctorGroup.sessions.map((shift) => {
                                        const isShiftActive =
                                          selectedSession?.sessionDateId ===
                                          shift.sessionDateId;
                                        return (
                                          <button
                                            key={shift.sessionDateId}
                                            type="button"
                                            onClick={() =>
                                              handleSelectSessionBoard(shift)
                                            }
                                            className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                                              isShiftActive
                                                ? 'border-teal-600 bg-teal-600 text-white'
                                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                            }`}
                                          >
                                            {formatDateBadge(shift.date, todayIso)} ·{' '}
                                            {formatTime12h(shift.startTime)} (
                                            {shift.spotsLeft} left)
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })
                )}
              </div>
            </Card>

            {pastPatientBookings.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Your Recent Bookings</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-slate-100 p-0">
                  {pastPatientBookings.slice(0, 5).map((b) => {
                    const meta = LIVE_BOOKING_STATUS_META[b.booking_status];
                    return (
                      <div
                        key={b.booking_id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono-token font-bold rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-800 shrink-0">
                            {formatTokenNumber(b.token_number)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {formatDoctorDisplayName(b.doctor_name)} ·{' '}
                              {formatSmartTitleCase(b.clinic_name) || 'Clinic'}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {b.patient_name}
                              {patientHistory.guestIds.has(b.booking_id) &&
                                ' · Guest on this browser'}
                              {b.session_date ? ` · ${b.session_date}` : ''}
                            </p>
                          </div>
                        </div>
                        <Badge className="w-fit" variant={meta.variant}>{meta.label}</Badge>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal (Authenticated Patient Bookings Only) */}
      <Modal
        open={cancelModalOpen}
        onClose={() => !cancelling && setCancelModalOpen(false)}
        title="Cancel OPD Token?"
        description="This releases your slot so another waiting patient can be seen."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Are you sure you want to cancel token{' '}
            <strong className="font-mono-token text-slate-900">
              {formatTokenNumber(liveQueue?.token_number)}
            </strong>{' '}
            with {formatDoctorDisplayName(liveQueue?.doctor_name)}?
          </p>
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              disabled={cancelling}
              onClick={() => setCancelModalOpen(false)}
            >
              Keep Token
            </Button>
            <Button
              variant="danger"
              isLoading={cancelling}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={() => void handleConfirmCancel()}
            >
              Confirm Cancellation
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}

export default function PatientStatusClient() {
  return (
    <Suspense fallback={<QueueStatusSkeleton />}>
      <PatientStatusGate />
    </Suspense>
  );
}
