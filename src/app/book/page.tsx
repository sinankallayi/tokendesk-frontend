'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Moon,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Ticket,
  User,
  Users,
} from 'lucide-react';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { QrCodeVisual } from '@/components/ui/QrCodeVisual';
import { useAppState } from '@/context/AppStateContext';
import { normalizeMobileNumber } from '@/lib/auth/phone';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  createOnlineBooking,
  fetchMyPatientProfiles,
  fetchPublicBookingDirectory,
  loadRecentPatientsLocal,
  PublicBookingError,
  saveRecentPatientLocal,
  type BookingForMode,
  type PublicBookingDirectory,
  type PublicClinic,
  type PublicDoctor,
  type PublicSession,
  type PublicSessionDate,
  type RecentPatientEntry,
  type SavedPatientProfile,
} from '@/lib/bookings/public-directory';
import { saveGuestBookingPassLocal } from '@/lib/bookings/patient-queue';
import { DOCTOR_AVATAR_COLORS } from '@/lib/constants';
import { cn, formatTime12h, getInitials } from '@/lib/utils';
import type { PatientGender } from '@/types/database';

type StepNumber = 1 | 2 | 3 | 4;

type BookedTokenPass = {
  bookingId: string;
  tokenNumber: number;
  bookedAt: string | null;
  clinic: PublicClinic;
  doctor: PublicDoctor;
  session: PublicSession;
  sessionDate: PublicSessionDate;
  patientName: string;
  patientPhone: string;
  patientGender: PatientGender;
  bookingFor: BookingForMode;
};

type CountryOption = {
  code: string;
  label: string;
};

const COUNTRY_OPTIONS: CountryOption[] = [
  { code: '+91', label: '+91 IN' },
  { code: '+1', label: '+1 US' },
  { code: '+44', label: '+44 UK' },
  { code: '+971', label: '+971 AE' },
];

const EMPTY_DIRECTORY: PublicBookingDirectory = {
  clinics: [],
  doctors: [],
  sessions: [],
  dates: [],
};

const STEPS_META: Array<{ id: StepNumber; label: string }> = [
  { id: 1, label: 'Clinic' },
  { id: 2, label: 'Doctor' },
  { id: 3, label: 'Date & Session' },
  { id: 4, label: 'Patient Details' },
];

function formatSmartTitleCase(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  return trimmed
    .split(/\s+/)
    .map((word) => {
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

function formatDateIso(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateFull(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateStripParts(
  dateStr: string,
  todayIso: string,
  tomorrowIso: string
): { badge: string | null; weekday: string; dayNum: string; month: string } {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { badge: null, weekday: '', dayNum: dateStr, month: '' };
  }
  const badge =
    dateStr === todayIso ? 'Today' : dateStr === tomorrowIso ? 'Tomorrow' : null;
  const weekday = parsed.toLocaleDateString('en-IN', { weekday: 'short' });
  const dayNum = String(parsed.getDate());
  const month = parsed.toLocaleDateString('en-IN', { month: 'short' });
  return { badge, weekday, dayNum, month };
}

function formatTokenCode(tokenNumber: number): string {
  return `#${String(tokenNumber).padStart(3, '0')}`;
}

function getSlotCapacity(date: PublicSessionDate): {
  nextToken: number;
  issued: number;
  remaining: number;
  usedPercent: number;
} {
  const nextToken = date.next_token ?? 1;
  const issued = Math.max(0, nextToken - 1);
  const remaining = Math.max(0, date.token_limit - issued);
  const usedPercent =
    date.token_limit > 0
      ? Math.min(100, Math.round((issued / date.token_limit) * 100))
      : 100;
  return { nextToken, issued, remaining, usedPercent };
}

function getShiftAppearance(sessionName: string, startTime: string): {
  label: string;
  Icon: typeof Sun;
  badgeBg: string;
  iconColor: string;
} {
  const hour = Number(startTime.split(':')[0] ?? '9');
  const lowered = sessionName.toLowerCase();
  if (lowered.includes('evening') || lowered.includes('night') || hour >= 16) {
    return {
      label: 'Evening',
      Icon: Moon,
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      iconColor: 'text-indigo-600',
    };
  }
  if (lowered.includes('afternoon') || (hour >= 12 && hour < 16)) {
    return {
      label: 'Afternoon',
      Icon: Clock,
      badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
      iconColor: 'text-sky-600',
    };
  }
  return {
    label: 'Morning',
    Icon: Sun,
    badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
    iconColor: 'text-amber-600',
  };
}

function splitCountryAndLocalPhone(rawPhone: string): {
  countryCode: string;
  localNumber: string;
} {
  const trimmed = rawPhone.trim();
  if (!trimmed) return { countryCode: '+91', localNumber: '' };
  const matchedCountry = COUNTRY_OPTIONS.find((opt) =>
    trimmed.startsWith(opt.code)
  );
  if (matchedCountry) {
    return {
      countryCode: matchedCountry.code,
      localNumber: trimmed.slice(matchedCountry.code.length).replace(/^\s+/, ''),
    };
  }
  return {
    countryCode: '+91',
    localNumber: trimmed.replace(/^\+?91/, '').trim(),
  };
}

function BookTokenContent() {
  const searchParams = useSearchParams();
  const preselectedClinicParam = searchParams.get('clinic');
  const { currentUser, loginUser } = useAppState();
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [directory, setDirectory] = useState<PublicBookingDirectory>(EMPTY_DIRECTORY);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);

  const [step, setStep] = useState<StepNumber>(1);
  const [clinicQuery, setClinicQuery] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('ALL');

  const [selectedClinicId, setSelectedClinicId] = useState<string | null>(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string | null>(null);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [selectedSessionDateId, setSelectedSessionDateId] = useState<string | null>(null);

  const [todayDates, setTodayDates] = useState<{ today: string; tomorrow: string }>({
    today: '',
    tomorrow: '',
  });

  // Patient form state
  const [bookingFor, setBookingFor] = useState<BookingForMode>('self');
  const [patientName, setPatientName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientGender, setPatientGender] = useState<PatientGender>('Female');
  const [editingSelfDetails, setEditingSelfDetails] = useState(false);

  // Saved + local patients (enables quick 1-tap Self & Family switching on same mobile)
  const [savedProfiles, setSavedProfiles] = useState<SavedPatientProfile[]>([]);
  const [recentPatients, setRecentPatients] = useState<RecentPatientEntry[]>([]);

  // Submission & confirmation state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [latestPass, setLatestPass] = useState<BookedTokenPass | null>(null);
  const [sessionBookedPasses, setSessionBookedPasses] = useState<BookedTokenPass[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadDirectoryData = async () => {
    setDirectoryLoading(true);
    setDirectoryError(null);
    try {
      const data = await fetchPublicBookingDirectory();
      setDirectory(data);
    } catch (error) {
      setDirectoryError(
        error instanceof Error
          ? error.message
          : 'Unable to load available clinics and schedules.'
      );
    } finally {
      setDirectoryLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const initTimer = window.setTimeout(() => {
      if (!active) return;
      const now = new Date();
      const tmr = new Date(now.getTime() + 86400000);
      setTodayDates({
        today: formatDateIso(now),
        tomorrow: formatDateIso(tmr),
      });
      setRecentPatients(loadRecentPatientsLocal());
    }, 0);

    fetchPublicBookingDirectory()
      .then((data) => {
        if (!active) return;
        setDirectory(data);
        setDirectoryError(null);
        if (
          preselectedClinicParam &&
          data.clinics.some((c) => c.id === preselectedClinicParam)
        ) {
          setSelectedClinicId((prev) => prev ?? preselectedClinicParam);
          setStep((prev) => (prev === 1 ? 2 : prev));
        }
      })
      .catch((error) => {
        if (!active) return;
        setDirectoryError(
          error instanceof Error
            ? error.message
            : 'Unable to load available clinics and schedules.'
        );
      })
      .finally(() => {
        if (active) setDirectoryLoading(false);
      });

    fetchMyPatientProfiles().then((profiles) => {
      if (active) setSavedProfiles(profiles);
    });

    return () => {
      active = false;
      window.clearTimeout(initTimer);
    };
  }, [preselectedClinicParam]);

  // Pre-fill signed-in user mobile number without blocking unauthenticated visitors
  useEffect(() => {
    if (!currentUser) return;
    const timer = window.setTimeout(() => {
      const userPhone = currentUser.phone || currentUser.mobile_number;
      if (userPhone) {
        const parsed = splitCountryAndLocalPhone(userPhone);
        setCountryCode(parsed.countryCode);
        setPatientPhone((prev) => (prev.trim() ? prev : parsed.localNumber));
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [currentUser]);

  // Derived directory maps
  const clinicStatsMap = useMemo(() => {
    const doctorsByClinic = new Map<string, PublicDoctor[]>();
    for (const doc of directory.doctors) {
      const list = doctorsByClinic.get(doc.clinic_id) ?? [];
      list.push(doc);
      doctorsByClinic.set(doc.clinic_id, list);
    }

    const sessionsByDoctor = new Map<string, PublicSession[]>();
    for (const session of directory.sessions) {
      const list = sessionsByDoctor.get(session.doctor_id) ?? [];
      list.push(session);
      sessionsByDoctor.set(session.doctor_id, list);
    }

    const datesBySession = new Map<string, PublicSessionDate[]>();
    for (const d of directory.dates) {
      const list = datesBySession.get(d.session_id) ?? [];
      list.push(d);
      datesBySession.set(d.session_id, list);
    }

    const stats = new Map<
      string,
      { doctorCount: number; openDatesCount: number; totalRemaining: number }
    >();
    for (const clinic of directory.clinics) {
      const docs = doctorsByClinic.get(clinic.id) ?? [];
      let openDatesCount = 0;
      let totalRemaining = 0;
      for (const doc of docs) {
        const sessions = sessionsByDoctor.get(doc.id) ?? [];
        for (const sess of sessions) {
          const dates = datesBySession.get(sess.id) ?? [];
          for (const d of dates) {
            const { remaining } = getSlotCapacity(d);
            if (remaining > 0) {
              openDatesCount += 1;
              totalRemaining += remaining;
            }
          }
        }
      }
      stats.set(clinic.id, {
        doctorCount: docs.length,
        openDatesCount,
        totalRemaining,
      });
    }
    return stats;
  }, [directory]);

  const filteredClinics = useMemo(() => {
    const query = clinicQuery.trim().toLowerCase();
    const list = directory.clinics.filter((c) => {
      if (!query) return true;
      const haystack = [c.name, c.address ?? '', c.city ?? '', c.state ?? '']
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
    return [...list].sort((a, b) => {
      const aOpen = clinicStatsMap.get(a.id)?.openDatesCount ?? 0;
      const bOpen = clinicStatsMap.get(b.id)?.openDatesCount ?? 0;
      if ((aOpen > 0) !== (bOpen > 0)) return bOpen - aOpen;
      return a.name.localeCompare(b.name);
    });
  }, [directory.clinics, clinicQuery, clinicStatsMap]);

  const selectedClinic = useMemo(
    () => directory.clinics.find((c) => c.id === selectedClinicId) ?? null,
    [directory.clinics, selectedClinicId]
  );

  const clinicDoctors = useMemo(() => {
    if (!selectedClinicId) return [];
    return directory.doctors.filter((d) => d.clinic_id === selectedClinicId);
  }, [directory.doctors, selectedClinicId]);

  const specialties = useMemo(() => {
    const set = new Set<string>();
    for (const doc of clinicDoctors) {
      if (doc.specialization?.trim()) set.add(doc.specialization.trim());
    }
    return Array.from(set).sort();
  }, [clinicDoctors]);

  const filteredDoctors = useMemo(() => {
    if (specialtyFilter === 'ALL') return clinicDoctors;
    return clinicDoctors.filter(
      (doc) => (doc.specialization?.trim() || '') === specialtyFilter
    );
  }, [clinicDoctors, specialtyFilter]);

  const doctorAvailabilityMap = useMemo(() => {
    const map = new Map<
      string,
      { totalRemaining: number; nextOpenDate: string | null; openSessions: number }
    >();
    const sessionsByDoctor = new Map<string, PublicSession[]>();
    for (const s of directory.sessions) {
      const arr = sessionsByDoctor.get(s.doctor_id) ?? [];
      arr.push(s);
      sessionsByDoctor.set(s.doctor_id, arr);
    }

    for (const doc of clinicDoctors) {
      const docSessions = sessionsByDoctor.get(doc.id) ?? [];
      const docSessionIds = new Set(docSessions.map((s) => s.id));
      const docDates = directory.dates
        .filter((d) => docSessionIds.has(d.session_id))
        .sort((a, b) => a.date.localeCompare(b.date));

      let totalRemaining = 0;
      let nextOpenDate: string | null = null;
      let openSessions = 0;

      for (const d of docDates) {
        const { remaining } = getSlotCapacity(d);
        if (remaining > 0) {
          openSessions += 1;
          totalRemaining += remaining;
          if (!nextOpenDate) nextOpenDate = d.date;
        }
      }
      map.set(doc.id, { totalRemaining, nextOpenDate, openSessions });
    }
    return map;
  }, [clinicDoctors, directory.sessions, directory.dates]);

  const selectedDoctor = useMemo(
    () => clinicDoctors.find((d) => d.id === selectedDoctorId) ?? null,
    [clinicDoctors, selectedDoctorId]
  );

  // All session slots for the selected doctor, enriched & sorted chronologically
  const doctorSlots = useMemo(() => {
    if (!selectedDoctorId) return [];
    const sessionsById = new Map(
      directory.sessions
        .filter((s) => s.doctor_id === selectedDoctorId)
        .map((s) => [s.id, s])
    );

    return directory.dates
      .filter((d) => sessionsById.has(d.session_id))
      .map((dateRow) => ({
        session: sessionsById.get(dateRow.session_id)!,
        sessionDate: dateRow,
        capacity: getSlotCapacity(dateRow),
      }))
      .sort((a, b) => {
        const dateCmp = a.sessionDate.date.localeCompare(b.sessionDate.date);
        if (dateCmp !== 0) return dateCmp;
        return a.session.start_time.localeCompare(b.session.start_time);
      });
  }, [selectedDoctorId, directory.sessions, directory.dates]);

  // Group dates for the horizontal Calendar Date Strip
  const dateGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        slotCount: number;
        totalRemaining: number;
      }
    >();

    for (const slot of doctorSlots) {
      const existing = groups.get(slot.sessionDate.date) ?? {
        date: slot.sessionDate.date,
        slotCount: 0,
        totalRemaining: 0,
      };
      existing.slotCount += 1;
      existing.totalRemaining += slot.capacity.remaining;
      groups.set(slot.sessionDate.date, existing);
    }

    return Array.from(groups.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [doctorSlots]);

  const effectiveDateKey = useMemo(() => {
    if (selectedDateKey === 'ALL') return 'ALL';
    if (selectedDateKey && dateGroups.some((g) => g.date === selectedDateKey)) {
      return selectedDateKey;
    }
    const firstWithCapacity = dateGroups.find((g) => g.totalRemaining > 0);
    return firstWithCapacity?.date ?? dateGroups[0]?.date ?? 'ALL';
  }, [selectedDateKey, dateGroups]);

  const visibleSlots = useMemo(() => {
    if (effectiveDateKey === 'ALL') return doctorSlots;
    return doctorSlots.filter((s) => s.sessionDate.date === effectiveDateKey);
  }, [doctorSlots, effectiveDateKey]);

  const selectedSlot = useMemo(
    () =>
      doctorSlots.find((s) => s.sessionDate.id === selectedSessionDateId) ?? null,
    [doctorSlots, selectedSessionDateId]
  );

  // Derive validated phone and matching Self / Others patient profiles
  const validatedPhoneE164 = useMemo(() => {
    if (!patientPhone.trim()) return null;
    const check = normalizeMobileNumber(patientPhone, countryCode);
    return check.ok ? check.e164 : null;
  }, [patientPhone, countryCode]);

  const isPhoneReady = Boolean(validatedPhoneE164);

  const selfProfileForNumber = useMemo<{
    fullName: string;
    mobileNumber: string;
    gender: PatientGender;
  } | null>(() => {
    if (!validatedPhoneE164) return null;

    const recentSelf = recentPatients.find(
      (item) =>
        item.mobileNumber === validatedPhoneE164 &&
        item.relationMode === 'self' &&
        item.fullName.trim().length > 0
    );
    if (recentSelf) {
      return {
        fullName: recentSelf.fullName,
        mobileNumber: recentSelf.mobileNumber,
        gender: recentSelf.gender,
      };
    }

    const currentFullName = currentUser?.full_name?.trim() ?? '';
    if (currentFullName && currentFullName.toLowerCase() !== 'user') {
      const accountRawPhone =
        currentUser!.phone || currentUser!.mobile_number || '';
      const accountNorm = accountRawPhone
        ? normalizeMobileNumber(accountRawPhone, '+91')
        : null;
      if (accountNorm?.ok && accountNorm.e164 === validatedPhoneE164) {
        const matchedSaved = savedProfiles.find(
          (item) =>
            item.mobileNumber === validatedPhoneE164 &&
            item.fullName.trim().toLowerCase() ===
              currentFullName.toLowerCase()
        );
        return {
          fullName: currentFullName,
          mobileNumber: validatedPhoneE164,
          gender: matchedSaved?.gender ?? 'Female',
        };
      }
    }

    const savedMatch = savedProfiles.find(
      (item) =>
        item.mobileNumber === validatedPhoneE164 && item.fullName.trim().length > 0
    );
    if (savedMatch) {
      return {
        fullName: savedMatch.fullName,
        mobileNumber: savedMatch.mobileNumber,
        gender: savedMatch.gender ?? 'Female',
      };
    }

    return null;
  }, [validatedPhoneE164, recentPatients, savedProfiles, currentUser]);

  const otherProfilesForNumber = useMemo(() => {
    if (!validatedPhoneE164) return [];
    const seen = new Set<string>();
    if (selfProfileForNumber) {
      seen.add(selfProfileForNumber.fullName.trim().toLowerCase());
    }

    const list: Array<{
      key: string;
      fullName: string;
      mobileNumber: string;
      gender: PatientGender;
    }> = [];

    for (const item of recentPatients) {
      if (item.mobileNumber !== validatedPhoneE164) continue;
      const lower = item.fullName.trim().toLowerCase();
      if (!lower || seen.has(lower)) continue;
      seen.add(lower);
      list.push({
        key: `${lower}::${item.mobileNumber}`,
        fullName: item.fullName,
        mobileNumber: item.mobileNumber,
        gender: item.gender,
      });
    }

    for (const item of savedProfiles) {
      if (item.mobileNumber !== validatedPhoneE164) continue;
      const lower = item.fullName.trim().toLowerCase();
      if (!lower || seen.has(lower)) continue;
      seen.add(lower);
      list.push({
        key: `${lower}::${item.mobileNumber}`,
        fullName: item.fullName,
        mobileNumber: item.mobileNumber,
        gender: item.gender ?? 'Female',
      });
    }

    return list.slice(0, 6);
  }, [validatedPhoneE164, recentPatients, savedProfiles, selfProfileForNumber]);

  const effectivePatientName =
    bookingFor === 'self' && selfProfileForNumber && !editingSelfDetails
      ? selfProfileForNumber.fullName
      : patientName;

  const effectivePatientGender =
    bookingFor === 'self' && selfProfileForNumber && !editingSelfDetails
      ? selfProfileForNumber.gender
      : patientGender;

  // Handlers
  const handleSelectClinic = (clinicId: string) => {
    setSelectedClinicId(clinicId);
    setSelectedDoctorId(null);
    setSelectedDateKey(null);
    setSelectedSessionDateId(null);
    setSpecialtyFilter('ALL');
    setSubmitError(null);
    setStep(2);
  };

  const handleSelectDoctor = (doctorId: string) => {
    setSelectedDoctorId(doctorId);
    setSelectedDateKey(null);
    setSelectedSessionDateId(null);
    setSubmitError(null);
    setStep(3);
  };

  const handleSelectSessionDate = (sessionDateId: string) => {
    setSelectedSessionDateId(sessionDateId);
    setSubmitError(null);
    setSubmitErrorCode(null);
    setStep(4);
  };

  const handleSwitchBookingFor = (mode: BookingForMode) => {
    setBookingFor(mode);
    setSubmitError(null);
    setSubmitErrorCode(null);
    setEditingSelfDetails(false);
    if (mode === 'other') {
      // Keep the entered mobile number so family/other booking under the same mobile is instant
      setPatientName('');
      window.setTimeout(() => nameInputRef.current?.focus(), 40);
    }
  };

  const handlePrepareAnotherPatientSameNumber = () => {
    setLatestPass(null);
    setBookingFor('other');
    setEditingSelfDetails(false);
    setPatientName('');
    setSubmitError(null);
    setSubmitErrorCode(null);
    setStep(4);
    window.setTimeout(() => nameInputRef.current?.focus(), 60);
  };

  const finalizeSuccessBooking = (
    result: {
      bookingId: string;
      tokenNumber: number;
      bookedAt: string | null;
      statusToken?: string | null;
    },
    normalizedPhone: string,
    trimmedName: string,
    resolvedGender: PatientGender
  ) => {
    if (!selectedClinic || !selectedDoctor || !selectedSlot) return;

    const pass: BookedTokenPass = {
      bookingId: result.bookingId,
      tokenNumber: result.tokenNumber,
      bookedAt: result.bookedAt,
      clinic: selectedClinic,
      doctor: selectedDoctor,
      session: selectedSlot.session,
      sessionDate: selectedSlot.sessionDate,
      patientName: trimmedName,
      patientPhone: normalizedPhone,
      patientGender: resolvedGender,
      bookingFor,
    };

    const updatedRecent = saveRecentPatientLocal({
      fullName: trimmedName,
      mobileNumber: normalizedPhone,
      gender: resolvedGender,
      relationMode: bookingFor,
    });
    setRecentPatients(updatedRecent);

    saveGuestBookingPassLocal({
      bookingId: result.bookingId,
      tokenNumber: result.tokenNumber,
      bookedAt: result.bookedAt,
      statusToken: result.statusToken ?? null,
      patientName: trimmedName,
      patientPhone: normalizedPhone,
      clinicId: selectedClinic.id,
      clinicName: selectedClinic.name,
      doctorId: selectedDoctor.id,
      doctorName: selectedDoctor.full_name,
      doctorSpecialization: selectedDoctor.specialization,
      sessionId: selectedSlot.session.id,
      sessionName: selectedSlot.session.name,
      sessionDateId: selectedSlot.sessionDate.id,
      sessionDate: selectedSlot.sessionDate.date,
      startTime: selectedSlot.session.start_time,
      endTime: selectedSlot.session.end_time,
    });

    // Optimistically advance next_token in directory so immediate 2nd family booking shows updated #
    setDirectory((prev) => ({
      ...prev,
      dates: prev.dates.map((d) =>
        d.id === selectedSlot.sessionDate.id
          ? { ...d, next_token: result.tokenNumber + 1 }
          : d
      ),
    }));

    setSessionBookedPasses((prev) => [pass, ...prev]);
    setLatestPass(pass);
    setEditingSelfDetails(false);

    if (
      currentUser &&
      bookingFor === 'self' &&
      (!currentUser.full_name?.trim() ||
        currentUser.full_name.trim().toLowerCase() === 'user')
    ) {
      const supabase = getSupabaseClient();
      if (supabase) {
        void supabase
          .from('profiles')
          .update({ full_name: trimmedName })
          .eq('id', currentUser.id)
          .then(({ error }) => {
            if (!error) {
              loginUser({ ...currentUser, full_name: trimmedName });
            }
          });
      }
    }
  };

  const handleConfirmBooking = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!selectedSlot) {
      setSubmitError('Please pick a date and consultation session first.');
      return;
    }

    const phoneResult = normalizeMobileNumber(patientPhone, countryCode);
    if (!phoneResult.ok) {
      setSubmitError(phoneResult.error);
      return;
    }
    const normalizedPhone = phoneResult.e164;

    const trimmedName = effectivePatientName.trim();
    if (trimmedName.length < 2) {
      setSubmitError('Please enter the patient full name (at least 2 characters).');
      return;
    }
    const resolvedGender = effectivePatientGender;

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitErrorCode(null);

    try {
      const result = await createOnlineBooking({
        sessionDateId: selectedSlot.sessionDate.id,
        patientName: trimmedName,
        patientPhone: normalizedPhone,
        patientGender: resolvedGender,
        bookingFor,
      });
      finalizeSuccessBooking(result, normalizedPhone, trimmedName, resolvedGender);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Unable to complete booking. Please try again.'
      );
      if (error instanceof PublicBookingError) {
        setSubmitErrorCode(error.code);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyBookingId = async (bookingId: string) => {
    try {
      await navigator.clipboard.writeText(bookingId);
      setCopiedId(bookingId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleStartOver = () => {
    setLatestPass(null);
    setSelectedSessionDateId(null);
    setSelectedDoctorId(null);
    setSelectedClinicId(null);
    setSelectedDateKey(null);
    setSubmitError(null);
    setSubmitErrorCode(null);
    setStep(1);
  };

  const normalizedPhonePreview = useMemo(() => {
    if (!patientPhone.trim()) return '';
    const check = normalizeMobileNumber(patientPhone, countryCode);
    return check.ok ? check.e164 : `${countryCode} ${patientPhone.trim()}`;
  }, [patientPhone, countryCode]);

  // Confirmation Pass View
  if (latestPass) {
    const shiftInfo = getShiftAppearance(
      latestPass.session.name,
      latestPass.session.start_time
    );

    return (
      <main className="flex-1 bg-gradient-to-b from-[#E7F3F2]/70 via-[#EEF2F6] to-[#EEF2F6] py-6 sm:py-10">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-6">
          {/* Success Header */}
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 shadow-sm">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Token Confirmed
            </h1>
            <p className="text-sm sm:text-base text-slate-600">
              Digital OPD pass issued for{' '}
              <span className="font-semibold text-slate-900">
                {latestPass.patientName}
              </span>
              . You can also book another family member using the same mobile number.
            </p>
          </div>

          {/* Perforated Digital Token Pass */}
          <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/[0.07]">
            {/* Top Clinic Banner */}
            <div className="bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 px-4 sm:px-6 py-4 sm:py-5 text-white">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-teal-100">
                    TokenDesk Digital OPD Pass
                  </p>
                  <h2 className="mt-0.5 text-lg sm:text-xl font-bold">
                    {formatSmartTitleCase(latestPass.clinic.name) || latestPass.clinic.name}
                  </h2>
                  {latestPass.clinic.city && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-teal-50/90">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {[
                        formatSmartTitleCase(latestPass.clinic.address),
                        formatSmartTitleCase(latestPass.clinic.city),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  )}
                </div>
                <div className="rounded-xl bg-white/15 px-3.5 py-2 text-right backdrop-blur-sm shrink-0">
                  <p className="text-[11px] uppercase tracking-wider text-teal-100">
                    Your Token
                  </p>
                  <p className="font-mono text-2xl sm:text-3xl font-extrabold tabular-nums">
                    {formatTokenCode(latestPass.tokenNumber)}
                  </p>
                </div>
              </div>
            </div>

            {/* Ticket Body & QR */}
            <div className="p-5 sm:p-8">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-12 sm:items-center">
                <div className="sm:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Patient</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {latestPass.patientName}
                      </p>
                      <p className="text-xs text-slate-500 capitalize">
                        {latestPass.patientGender} ·{' '}
                        {latestPass.bookingFor === 'other'
                          ? 'Family / Other'
                          : 'Self'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Mobile Number
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                        {latestPass.patientPhone}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">Doctor</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {formatDoctorDisplayName(latestPass.doctor.full_name)}
                      </p>
                      {latestPass.doctor.specialization && (
                        <p className="text-xs text-slate-500">
                          {formatSmartTitleCase(latestPass.doctor.specialization)}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Date &amp; Session
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {formatDateFull(latestPass.sessionDate.date)}
                      </p>
                      <p className="text-xs text-slate-600">
                        {formatSmartTitleCase(latestPass.session.name)} ({shiftInfo.label}) ·{' '}
                        {formatTime12h(latestPass.session.start_time)}–
                        {formatTime12h(latestPass.session.end_time)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Deterministic QR */}
                <div className="sm:col-span-4 flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-[#F4F7FA] p-4">
                  <QrCodeVisual value={latestPass.bookingId} size={112} />
                  <span className="mt-2 text-[11px] font-medium text-slate-500">
                    Scan at reception desk
                  </span>
                </div>
              </div>

              {/* Perforated Tear Seam */}
              <div className="relative my-6 border-t-2 border-dashed border-slate-200">
                <div className="absolute -left-9 -top-3 h-6 w-6 rounded-full bg-[#EEF2F6] border border-slate-200" />
                <div className="absolute -right-9 -top-3 h-6 w-6 rounded-full bg-[#EEF2F6] border border-slate-200" />
              </div>

              {!currentUser && (
                <div className="mb-5 flex items-start gap-3 rounded-2xl bg-teal-50 p-4 text-sm text-teal-950">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                  <div>
                    <p className="font-bold">Find this guest booking later</p>
                    <p className="mt-1 leading-relaxed">
                      Sign in on this browser with the number ending in{' '}
                      <strong>{latestPass.patientPhone.slice(-4)}</strong>. Keep a copy of your
                      booking reference in case you clear your browser data.
                    </p>
                    <Link href="/login?next=/bookings" className="mt-2 inline-flex items-center gap-1 font-bold text-teal-800 hover:underline">
                      Sign in to view bookings <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              )}

              {/* Reference & Actions */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Ref ID:</span>
                  <code className="rounded-md bg-[#F4F7FA] border border-slate-200/70 px-2 py-0.5 font-mono text-slate-700">
                    {latestPass.bookingId.slice(0, 12)}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyBookingId(latestPass.bookingId)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedId === latestPass.bookingId ? 'Copied' : 'Copy'}
                  </button>
                </div>

                <div className="flex flex-col min-[480px]:flex-row flex-wrap items-stretch min-[480px]:items-center gap-2.5">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    className="h-auto min-h-11 w-full whitespace-normal px-3 py-2 text-center min-[480px]:w-auto"
                    leftIcon={<Users className="h-4 w-4" />}
                    onClick={handlePrepareAnotherPatientSameNumber}
                  >
                    Book Another Patient (Same Number)
                  </Button>
                  <Link
                    href={`/status?booking=${encodeURIComponent(latestPass.bookingId)}`}
                    className="w-full min-[480px]:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Activity className="h-4 w-4 text-teal-600" />
                    Track Live Queue
                  </Link>
                  {currentUser && (
                    <Link
                      href="/bookings"
                      className="w-full min-[480px]:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Calendar className="h-4 w-4 text-teal-600" />
                      My Bookings
                    </Link>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    className="w-full min-[480px]:w-auto"
                    onClick={handleStartOver}
                  >
                    New Booking
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* All Tokens Booked In This Session */}
          {sessionBookedPasses.length > 1 && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm shadow-slate-900/[0.04]">
              <h3 className="text-sm font-semibold text-slate-900">
                Tokens booked in this session ({sessionBookedPasses.length})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Each patient receives a dedicated token number even when sharing one mobile number.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {sessionBookedPasses.map((pass) => (
                  <div
                    key={pass.bookingId}
                    className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-[#F4F7FA] px-3.5 py-2.5"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {pass.patientName}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatDoctorDisplayName(pass.doctor.full_name)} · {pass.patientPhone}
                      </p>
                    </div>
                    <Badge variant="teal" className="font-mono font-bold shrink-0">
                      {formatTokenCode(pass.tokenNumber)}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 bg-gradient-to-b from-[#E7F3F2]/70 via-[#EEF2F6] to-[#EEF2F6] pb-14 pt-5 sm:pb-16 sm:pt-7">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 xl:px-10">
        {/* Page Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-white/90 px-3 py-1 text-xs font-semibold text-teal-800 shadow-2xs">
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              Instant Online OPD Token Desk
            </div>
            <h1 className="mt-2.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Book a doctor token
            </h1>
            <p className="mt-1 text-sm sm:text-base text-slate-600">
              Pick a clinic, choose an available consultation date, and generate a token for yourself or family members.
            </p>
          </div>

          <Link
            href="/status"
            className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200/90 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 transition-colors"
          >
            <Activity className="h-4 w-4 text-teal-600" />
            Live Queue Board
          </Link>
        </div>

        {/* 4-Step Interactive Stepper */}
        <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02]">
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {STEPS_META.map((item) => {
              const isCompleted =
                (item.id === 1 && Boolean(selectedClinicId) && step > 1) ||
                (item.id === 2 && Boolean(selectedDoctorId) && step > 2) ||
                (item.id === 3 && Boolean(selectedSessionDateId) && step > 3);
              const isCurrent = step === item.id;
              const isAccessible =
                item.id === 1 ||
                (item.id === 2 && Boolean(selectedClinicId)) ||
                (item.id === 3 && Boolean(selectedDoctorId)) ||
                (item.id === 4 && Boolean(selectedSessionDateId));

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={!isAccessible}
                    onClick={() => {
                      if (isAccessible) {
                        setStep(item.id);
                        setSubmitError(null);
                      }
                    }}
                    className={cn(
                      'flex h-full min-h-11 w-full items-center gap-1.5 rounded-xl px-2 py-2 text-left transition-colors sm:gap-2.5 sm:px-3',
                      isCurrent
                        ? 'bg-teal-600 text-white shadow-sm'
                        : isCompleted
                          ? 'bg-teal-50 text-teal-900 hover:bg-teal-100/80'
                          : isAccessible
                            ? 'bg-[#F4F7FA] text-slate-700 hover:bg-slate-100'
                            : 'cursor-not-allowed bg-[#F4F7FA]/70 text-slate-400'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                        isCurrent
                          ? 'bg-white text-teal-700'
                          : isCompleted
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                      )}
                    >
                      {isCompleted ? <Check className="h-3.5 w-3.5" /> : item.id}
                    </span>
                    <span className="text-xs leading-tight md:text-sm font-semibold">
                      {item.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="mt-6 grid grid-cols-1 gap-6 xl:gap-8 lg:grid-cols-12 lg:items-start">
          {/* Primary Step Panel */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-5">
            {directoryError && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800">
                <span>{directoryError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={loadDirectoryData}
                >
                  Retry
                </Button>
              </div>
            )}

            {/* STEP 1: CLINIC SELECTION */}
            {step === 1 && (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02] space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Select a clinic
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500">
                      Verified clinics accepting online tokens on TokenDesk.
                    </p>
                  </div>

                  <div className="w-full sm:w-72">
                    <Input
                      placeholder="Search clinic or city..."
                      value={clinicQuery}
                      onChange={(e) => setClinicQuery(e.target.value)}
                      leftIcon={<Search className="h-4 w-4" />}
                    />
                  </div>
                </div>

                {directoryLoading ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {[1, 2, 3, 4].map((skeleton) => (
                      <div
                        key={skeleton}
                        className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-[#F4F7FA]"
                      />
                    ))}
                  </div>
                ) : filteredClinics.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F4F7FA] px-6 py-10 text-center">
                    <Building2 className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="mt-2 text-sm font-semibold text-slate-800">
                      No matching clinics found
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {clinicQuery
                        ? 'Try clearing your search filter or searching another city.'
                        : 'Verified clinics with active doctors will appear here.'}
                    </p>
                    {clinicQuery && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-4"
                        onClick={() => setClinicQuery('')}
                      >
                        Clear search
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredClinics.map((clinic) => {
                      const stats = clinicStatsMap.get(clinic.id) ?? {
                        doctorCount: 0,
                        openDatesCount: 0,
                        totalRemaining: 0,
                      };
                      const isSelected = selectedClinicId === clinic.id;
                      const locationLine = [
                        formatSmartTitleCase(clinic.address),
                        formatSmartTitleCase(clinic.city),
                        formatSmartTitleCase(clinic.state),
                      ]
                        .filter(Boolean)
                        .join(', ');

                      return (
                        <button
                          key={clinic.id}
                          type="button"
                          onClick={() => handleSelectClinic(clinic.id)}
                          className={cn(
                            'group h-full flex flex-col justify-between rounded-2xl border p-5 text-left transition-all hover:shadow-md',
                            isSelected
                              ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/20'
                              : 'border-slate-200/90 bg-white hover:border-teal-300'
                          )}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 shrink-0">
                                <Building2 className="h-5 w-5" />
                              </div>
                              {stats.totalRemaining > 0 ? (
                                <Badge variant="emerald" dot pulse>
                                  {stats.totalRemaining} tokens open
                                </Badge>
                              ) : (
                                <Badge variant="slate">No open slots</Badge>
                              )}
                            </div>

                            <h3 className="mt-3.5 text-base font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                              {formatSmartTitleCase(clinic.name) || clinic.name}
                            </h3>
                            <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-500 line-clamp-2">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span>{locationLine || 'Location provided at clinic'}</span>
                            </p>
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium text-slate-600">
                            <span>
                              {stats.doctorCount}{' '}
                              {stats.doctorCount === 1 ? 'Doctor' : 'Doctors'}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-teal-700 group-hover:translate-x-0.5 transition-transform">
                              Choose Clinic
                              <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* STEP 2: DOCTOR SELECTION */}
            {step === 2 && selectedClinic && (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02] space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                      {formatSmartTitleCase(selectedClinic.name) || selectedClinic.name}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900">
                      Choose a specialist
                    </h2>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                    onClick={() => setStep(1)}
                  >
                    Change clinic
                  </Button>
                </div>

                {/* Specialty Chips */}
                {specialties.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSpecialtyFilter('ALL')}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                        specialtyFilter === 'ALL'
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-200 bg-[#F4F7FA] text-slate-600 hover:bg-slate-100'
                      )}
                    >
                      All Specialties ({clinicDoctors.length})
                    </button>
                    {specialties.map((spec) => (
                      <button
                        key={spec}
                        type="button"
                        onClick={() => setSpecialtyFilter(spec)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                          specialtyFilter === spec
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 bg-[#F4F7FA] text-slate-600 hover:bg-slate-100'
                        )}
                      >
                        {formatSmartTitleCase(spec)}
                      </button>
                    ))}
                  </div>
                )}

                {filteredDoctors.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F4F7FA] px-6 py-10 text-center">
                    <User className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="mt-2 text-sm font-semibold text-slate-800">
                      No doctors available for this clinic yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Please select another clinic or check back shortly.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredDoctors.map((doc, idx) => {
                      const avail = doctorAvailabilityMap.get(doc.id) ?? {
                        totalRemaining: 0,
                        nextOpenDate: null,
                        openSessions: 0,
                      };
                      const avatarColor =
                        DOCTOR_AVATAR_COLORS[idx % DOCTOR_AVATAR_COLORS.length];
                      const isSelected = selectedDoctorId === doc.id;

                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handleSelectDoctor(doc.id)}
                          className={cn(
                            'group h-full flex flex-col justify-between rounded-2xl border p-5 text-left transition-all hover:shadow-md',
                            isSelected
                              ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/20'
                              : 'border-slate-200/90 bg-white hover:border-teal-300'
                          )}
                        >
                          <div className="flex items-start gap-3.5">
                            <div
                              className={cn(
                                'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-sm',
                                avatarColor
                              )}
                            >
                              {getInitials(doc.full_name)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-base font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                                {formatDoctorDisplayName(doc.full_name)}
                              </h3>
                              <p className="text-xs font-medium text-slate-500">
                                {doc.specialization
                                  ? formatSmartTitleCase(doc.specialization)
                                  : 'General Consultant'}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {avail.totalRemaining > 0 ? (
                                  <Badge variant="emerald">
                                    {avail.totalRemaining} tokens open
                                  </Badge>
                                ) : (
                                  <Badge variant="slate">Schedule full</Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                            <span className="text-slate-500">
                              {avail.nextOpenDate ? (
                                <>
                                  Next open:{' '}
                                  <strong className="text-slate-800">
                                    {avail.nextOpenDate === todayDates.today
                                      ? 'Today'
                                      : avail.nextOpenDate === todayDates.tomorrow
                                        ? 'Tomorrow'
                                        : formatDateFull(avail.nextOpenDate)}
                                  </strong>
                                </>
                              ) : (
                                'No upcoming dates'
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-teal-700 group-hover:translate-x-0.5 transition-transform">
                              View Schedule
                              <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* STEP 3: HORIZONTAL DATE CALENDAR STRIP & SHIFT CARDS */}
            {step === 3 && selectedClinic && selectedDoctor && (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02] space-y-6">
                {/* Selected Doctor Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-sm font-bold text-white">
                      {getInitials(selectedDoctor.full_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500">
                        {formatSmartTitleCase(selectedClinic.name) || selectedClinic.name}
                      </p>
                      <h2 className="text-lg font-bold text-slate-900">
                        {formatDoctorDisplayName(selectedDoctor.full_name)}
                        {selectedDoctor.specialization && (
                          <span className="ml-2 text-sm font-medium text-teal-700">
                            · {formatSmartTitleCase(selectedDoctor.specialization)}
                          </span>
                        )}
                      </h2>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                    onClick={() => setStep(2)}
                  >
                    Change doctor
                  </Button>
                </div>

                {doctorSlots.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-[#F4F7FA] px-6 py-10 text-center">
                    <Calendar className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="mt-2 text-sm font-semibold text-slate-800">
                      No upcoming sessions published yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Please select another doctor at{' '}
                      {formatSmartTitleCase(selectedClinic.name) || selectedClinic.name}.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Horizontal Calendar Date Strip */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          1. Choose Consultation Date
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDateKey(
                              effectiveDateKey === 'ALL'
                                ? dateGroups[0]?.date ?? 'ALL'
                                : 'ALL'
                            )
                          }
                          className={cn(
                            'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                            effectiveDateKey === 'ALL'
                              ? 'bg-teal-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          )}
                        >
                          {effectiveDateKey === 'ALL'
                            ? `Showing All Dates (${dateGroups.length})`
                            : `View All Dates (${dateGroups.length})`}
                        </button>
                      </div>

                      <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2">
                        {dateGroups.map((group) => {
                          const parts = formatDateStripParts(
                            group.date,
                            todayDates.today,
                            todayDates.tomorrow
                          );
                          const isSelected = effectiveDateKey === group.date;
                          const hasOpen = group.totalRemaining > 0;

                          return (
                            <button
                              key={group.date}
                              type="button"
                              onClick={() => setSelectedDateKey(group.date)}
                              className={cn(
                                'flex min-w-[92px] shrink-0 flex-col items-center rounded-2xl border px-3 py-2.5 text-center transition-all',
                                isSelected
                                  ? 'border-teal-600 bg-teal-600 text-white shadow-md shadow-teal-600/20'
                                  : hasOpen
                                    ? 'border-slate-200 bg-white text-slate-800 hover:border-teal-300 hover:bg-teal-50/40'
                                    : 'border-slate-200 bg-slate-50 text-slate-400 opacity-75'
                              )}
                            >
                              <span
                                className={cn(
                                  'text-[10px] font-bold uppercase tracking-wider',
                                  isSelected
                                    ? 'text-teal-100'
                                    : parts.badge
                                      ? 'text-teal-700'
                                      : 'text-slate-400'
                                )}
                              >
                                {parts.badge ?? parts.weekday}
                              </span>
                              <span className="mt-0.5 text-xl font-extrabold leading-tight">
                                {parts.dayNum}
                              </span>
                              <span
                                className={cn(
                                  'text-xs font-medium',
                                  isSelected ? 'text-teal-50' : 'text-slate-500'
                                )}
                              >
                                {parts.month}
                              </span>
                              <span
                                className={cn(
                                  'mt-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : hasOpen
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-slate-200 text-slate-500'
                                )}
                              >
                                {hasOpen ? `${group.totalRemaining} left` : 'Full'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Consultation Sessions for Selected Date */}
                    <div className="space-y-3">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                        2. Pick Session Shift & Token Slot
                      </label>

                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                        {visibleSlots.map(({ session, sessionDate, capacity }) => {
                          const isFull = capacity.remaining <= 0;
                          const isSelected =
                            selectedSessionDateId === sessionDate.id;
                          const shift = getShiftAppearance(
                            session.name,
                            session.start_time
                          );
                          const ShiftIcon = shift.Icon;
                          const isLow =
                            capacity.remaining > 0 &&
                            capacity.remaining <= Math.ceil(sessionDate.token_limit * 0.25);

                          return (
                            <button
                              key={sessionDate.id}
                              type="button"
                              disabled={isFull}
                              onClick={() => handleSelectSessionDate(sessionDate.id)}
                              className={cn(
                                'group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all',
                                isFull
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-50/70 opacity-65'
                                  : isSelected
                                    ? 'border-teal-600 bg-teal-50/40 ring-2 ring-teal-500/20 shadow-sm'
                                    : 'border-slate-200 bg-white hover:border-teal-400 hover:shadow-md'
                              )}
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <span
                                    className={cn(
                                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                                      shift.badgeBg
                                    )}
                                  >
                                    <ShiftIcon className={cn('h-3 w-3', shift.iconColor)} />
                                    {shift.label}
                                  </span>

                                  {isFull ? (
                                    <Badge variant="rose">Session Full</Badge>
                                  ) : (
                                    <Badge variant="teal" className="font-mono font-bold">
                                      Next {formatTokenCode(capacity.nextToken)}
                                    </Badge>
                                  )}
                                </div>

                                <h3 className="mt-3 text-base font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                                  {formatSmartTitleCase(session.name) || session.name}
                                </h3>
                                <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                                  {formatTime12h(session.start_time)} –{' '}
                                  {formatTime12h(session.end_time)}
                                  {effectiveDateKey === 'ALL' && (
                                    <span className="text-slate-400">
                                      · {formatDateFull(sessionDate.date)}
                                    </span>
                                  )}
                                </p>
                              </div>

                              {/* Capacity Progress Bar */}
                              <div className="mt-4 space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <span
                                    className={cn(
                                      'font-semibold',
                                      isFull
                                        ? 'text-rose-600'
                                        : isLow
                                          ? 'text-amber-700'
                                          : 'text-emerald-700'
                                    )}
                                  >
                                    {isFull
                                      ? '0 tokens remaining'
                                      : `${capacity.remaining} of ${sessionDate.token_limit} remaining`}
                                  </span>
                                  {!isFull && (
                                    <span className="inline-flex items-center gap-1 font-semibold text-teal-700 group-hover:translate-x-0.5 transition-transform">
                                      Select
                                      <ArrowRight className="h-3.5 w-3.5" />
                                    </span>
                                  )}
                                </div>

                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className={cn(
                                      'h-full rounded-full transition-all',
                                      isFull
                                        ? 'bg-rose-400'
                                        : isLow
                                          ? 'bg-amber-500'
                                          : 'bg-emerald-500'
                                    )}
                                    style={{
                                      width: `${Math.max(
                                        capacity.remaining > 0 ? 12 : 100,
                                        100 - capacity.usedPercent
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* STEP 4: PATIENT DETAILS & MULTI-PATIENT FLOW (ZERO LOGIN WALL) */}
            {step === 4 && selectedClinic && selectedDoctor && selectedSlot && (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02] space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                      {formatDateFull(selectedSlot.sessionDate.date)} ·{' '}
                      {formatSmartTitleCase(selectedSlot.session.name) || selectedSlot.session.name}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900">
                      Patient details
                    </h2>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}
                    onClick={() => setStep(3)}
                  >
                    Change session
                  </Button>
                </div>

                {/* Mobile-First Patient Form */}
                <form onSubmit={handleConfirmBooking} className="space-y-5">
                  {/* Step 4.1: Mobile Number First */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Mobile number
                      <span className="ml-0.5 text-rose-500">*</span>
                    </label>
                    <div className="flex flex-col min-[360px]:flex-row gap-2">
                      <select
                        aria-label="Country dialing code"
                        value={countryCode}
                        onChange={(e) => {
                          setCountryCode(e.target.value);
                          setEditingSelfDetails(false);
                          setSubmitError(null);
                        }}
                        className="h-11 shrink-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-base sm:text-sm font-medium text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      >
                        {COUNTRY_OPTIONS.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <div className="min-w-0 flex-1">
                        <Input
                          type="tel"
                          inputMode="tel"
                          placeholder="e.g. 9876543210"
                          value={patientPhone}
                          onChange={(e) => {
                            setPatientPhone(e.target.value);
                            setEditingSelfDetails(false);
                            setSubmitError(null);
                          }}
                          leftIcon={<Phone className="h-4 w-4" />}
                          required
                        />
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">
                      {currentUser
                        ? 'Choose Myself or Others to book with this number.'
                        : 'Use the mobile number you’ll sign in with to see this guest booking in My Bookings.'}
                    </p>
                  </div>

                  {/* Step 4.2: Myself / Others Appears After Valid Mobile Number */}
                  {!isPhoneReady ? (
                    <div className="rounded-xl border border-slate-200/80 bg-[#F4F7FA] px-4 py-3 text-xs text-slate-500">
                      Enter a valid mobile number above to select <strong>Myself</strong> or <strong>Others</strong>.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Compact Myself / Others Toggle */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                          Booking for
                        </label>
                        <div className="grid grid-cols-2 rounded-xl bg-[#E9EFF4] p-1 border border-slate-200/70">
                          <button
                            type="button"
                            onClick={() => handleSwitchBookingFor('self')}
                            className={cn(
                              'flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition-all',
                              bookingFor === 'self'
                                ? 'bg-white text-teal-700 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            )}
                          >
                            <User className="h-4 w-4" />
                            Myself
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSwitchBookingFor('other')}
                            className={cn(
                              'flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition-all',
                              bookingFor === 'other'
                                ? 'bg-white text-teal-700 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            )}
                          >
                            <Users className="h-4 w-4" />
                            Others
                          </button>
                        </div>
                      </div>

                      {/* Self Mode: Auto-resolve saved details for this number */}
                      {bookingFor === 'self' &&
                      selfProfileForNumber &&
                      !editingSelfDetails ? (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-xs font-bold text-white">
                              {getInitials(selfProfileForNumber.fullName)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-slate-900 truncate">
                                  {selfProfileForNumber.fullName}
                                </p>
                                <Badge variant="teal">Myself</Badge>
                              </div>
                              <p className="text-xs text-slate-600">
                                {selfProfileForNumber.gender} · {selfProfileForNumber.mobileNumber}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setPatientName(selfProfileForNumber.fullName);
                              setPatientGender(selfProfileForNumber.gender);
                              setEditingSelfDetails(true);
                              window.setTimeout(() => nameInputRef.current?.focus(), 40);
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {/* Saved Other-Patient Chips for this Mobile */}
                          {bookingFor === 'other' &&
                            otherProfilesForNumber.length > 0 && (
                              <div className="space-y-2">
                                <span className="block text-xs font-semibold text-slate-500">
                                  Saved patients on {validatedPhoneE164}
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {otherProfilesForNumber.map((chip) => {
                                    const isActive =
                                      patientName.trim().toLowerCase() ===
                                      chip.fullName.trim().toLowerCase();
                                    return (
                                      <button
                                        key={chip.key}
                                        type="button"
                                        onClick={() => {
                                          setPatientName(chip.fullName);
                                          setPatientGender(chip.gender);
                                          setSubmitError(null);
                                          setSubmitErrorCode(null);
                                        }}
                                        className={cn(
                                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                                          isActive
                                            ? 'border-teal-600 bg-teal-600 text-white'
                                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300 hover:bg-teal-50/50'
                                        )}
                                      >
                                        {chip.fullName}
                                      </button>
                                    );
                                  })}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPatientName('');
                                      setSubmitError(null);
                                      setSubmitErrorCode(null);
                                      window.setTimeout(
                                        () => nameInputRef.current?.focus(),
                                        40
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full border border-dashed border-teal-300 bg-white px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50/60"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    New patient
                                  </button>
                                </div>
                              </div>
                            )}

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                Patient full name
                                <span className="ml-0.5 text-rose-500">*</span>
                              </span>
                              {bookingFor === 'self' &&
                                editingSelfDetails &&
                                selfProfileForNumber && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingSelfDetails(false)}
                                    className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                                  >
                                    Use saved details
                                  </button>
                                )}
                            </div>
                            <Input
                              ref={nameInputRef}
                              aria-label="Patient full name"
                              placeholder={
                                bookingFor === 'other'
                                  ? 'Enter family member or other patient name'
                                  : 'Enter your full name'
                              }
                              value={patientName}
                              onChange={(e) => {
                                setPatientName(e.target.value);
                                setSubmitError(null);
                                setSubmitErrorCode(null);
                              }}
                              leftIcon={<User className="h-4 w-4" />}
                              required
                            />
                            {bookingFor === 'self' && !selfProfileForNumber && (
                              <p className="text-xs text-slate-500">
                                Saved automatically for this number so you won&apos;t need to re-type next time.
                              </p>
                            )}
                          </div>

                          {/* Gender Segmented Control */}
                          <div className="space-y-1.5">
                            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                              Gender
                            </label>
                            <div className="grid grid-cols-3 gap-2.5">
                              {(['Female', 'Male', 'Other'] as PatientGender[]).map(
                                (genderOption) => (
                                  <button
                                    key={genderOption}
                                    type="button"
                                    onClick={() => setPatientGender(genderOption)}
                                    className={cn(
                                      'rounded-xl border py-2.5 text-sm font-semibold transition-all',
                                      patientGender === genderOption
                                        ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                    )}
                                  >
                                    {genderOption}
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {submitError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 space-y-2">
                      <p>{submitError}</p>
                      {submitErrorCode === 'DUPLICATE_BOOKING' && (
                        <button
                          type="button"
                          onClick={handlePrepareAnotherPatientSameNumber}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-100/60"
                        >
                          <Users className="h-3.5 w-3.5" />
                          Book a Different Patient Name (Same Number)
                        </button>
                      )}
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={!isPhoneReady}
                    isLoading={isSubmitting}
                    leftIcon={<Ticket className="h-4 w-4" />}
                  >
                    Confirm & Generate Token
                  </Button>
                </form>
              </section>
            )}
          </div>

          {/* Right Sticky Booking Summary Rail */}
          <aside className="lg:col-span-4 xl:col-span-3 lg:[@media(min-height:48rem)]:sticky lg:top-24 space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.02] space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Booking Summary
                </h2>
                <Badge variant="teal">Live OPD</Badge>
              </div>

              <div className="space-y-3.5 text-sm">
                <div className="flex items-start gap-3">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Clinic</p>
                    <p className="font-semibold text-slate-900">
                      {selectedClinic
                        ? formatSmartTitleCase(selectedClinic.name) || selectedClinic.name
                        : 'Not selected yet'}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <User className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Doctor</p>
                    <p className="font-semibold text-slate-900">
                      {selectedDoctor
                        ? formatDoctorDisplayName(selectedDoctor.full_name)
                        : 'Not selected yet'}
                    </p>
                    {selectedDoctor?.specialization && (
                      <p className="text-xs text-slate-500 truncate">
                        {formatSmartTitleCase(selectedDoctor.specialization)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Date & Session</p>
                    {selectedSlot ? (
                      <>
                        <p className="font-semibold text-slate-900">
                          {formatDateFull(selectedSlot.sessionDate.date)}
                        </p>
                        <p className="text-xs text-slate-600">
                          {formatSmartTitleCase(selectedSlot.session.name) ||
                            selectedSlot.session.name}{' '}
                          · {formatTime12h(selectedSlot.session.start_time)}–
                          {formatTime12h(selectedSlot.session.end_time)}
                        </p>
                      </>
                    ) : (
                      <p className="font-semibold text-slate-400">
                        Choose a slot in Step 3
                      </p>
                    )}
                  </div>
                </div>

                {selectedSlot && (
                  <div className="rounded-xl border border-teal-100 bg-teal-50/70 px-3.5 py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                        Expected Token
                      </p>
                      <p className="text-xs text-teal-800">
                        {selectedSlot.capacity.remaining} spots open
                      </p>
                    </div>
                    <span className="font-mono text-lg font-extrabold text-teal-800 tabular-nums">
                      {formatTokenCode(selectedSlot.capacity.nextToken)}
                    </span>
                  </div>
                )}

                {step === 4 && (
                  <div className="border-t border-slate-100 pt-3 flex items-start gap-3">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">
                        Patient ({bookingFor === 'other' ? 'Others' : 'Myself'})
                      </p>
                      <p className="font-semibold text-slate-900">
                        {effectivePatientName.trim() ||
                          (isPhoneReady ? 'Enter patient name' : 'Enter mobile number')}
                      </p>
                      {normalizedPhonePreview && (
                        <p className="text-xs text-slate-500 tabular-nums">
                          {normalizedPhonePreview}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-2 text-xs text-slate-500">
                <p className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  Instant token assignment with zero double-booking
                </p>
                <p className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                  Book multiple family patients on one number
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

export default function BookTokenPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">
      <Suspense
        fallback={
          <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8 xl:px-10">
            <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          </main>
        }
      >
        <BookTokenContent />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
