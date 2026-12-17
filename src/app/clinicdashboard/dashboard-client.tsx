'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  ListOrdered,
  PauseCircle,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SkipForward,
  Stethoscope,
  Ticket,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  BOOKING_STATUS_META,
  BOOKING_TYPE_META,
  DOCTOR_STATUS_META,
  type DoctorDutyStatus,
} from '@/lib/constants';
import { todayLocalIso } from '@/lib/clinics/clinic-team';
import {
  getDoctorAvatarColor,
  resolveDoctorDutyStatus,
  usePortalUiMeta,
} from '@/lib/clinics/portal-ui-meta';
import { formatTime12h, getInitials } from '@/lib/utils';
import type { BookingStatus, ClinicBooking } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';

type QueueFilter = 'all' | BookingStatus;

function formatTokenNum(num: number): string {
  return `#${String(num).padStart(3, '0')}`;
}

function bookedTimeLabel(booking: ClinicBooking): string {
  if (!booking.booked_at) return '—';
  const time = booking.booked_at.slice(11, 16);
  return time ? formatTime12h(time) : '—';
}

export default function ClinicAdminDashboardPage() {
  const {
    activeClinicId,
    doctors,
    sessions,
    sessionDates,
    bookings,
    callNextToken,
    updateBookingStatus,
    cancelBooking,
    toggleSessionActive,
    addSessionDate,
    teamLoading,
    teamInitialLoading,
    teamError,
    refreshTeamData,
  } = useAppState();
  const { doctorMeta, sessionMeta, updateDoctorDutyStatus } = usePortalUiMeta();
  const { showToast } = useToast();

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [selectedSessionDateId, setSelectedSessionDateId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const todayIso = todayLocalIso();

  const clinicDoctors = useMemo(
    () =>
      doctors.filter((d) => d.clinic_id === activeClinicId && d.is_active),
    [doctors, activeClinicId]
  );

  const clinicDoctorIdSet = useMemo(
    () => new Set(clinicDoctors.map((d) => d.id)),
    [clinicDoctors]
  );

  const sessionById = useMemo(
    () => new Map(sessions.map((s) => [s.id, s])),
    [sessions]
  );

  const sessionDateById = useMemo(
    () => new Map(sessionDates.map((d) => [d.id, d])),
    [sessionDates]
  );

  const resolveBookingDate = useCallback(
    (b: ClinicBooking): string | null =>
      b.session_date ??
      sessionDateById.get(b.session_date_id)?.session_date ??
      null,
    [sessionDateById]
  );

  const resolveBookingDoctorId = useCallback(
    (b: ClinicBooking): string | null => {
      if (b.doctor_id) return b.doctor_id;
      if (b.session_id) {
        const sess = sessionById.get(b.session_id);
        if (sess) return sess.doctor_id;
      }
      const sd = sessionDateById.get(b.session_date_id);
      if (sd) {
        return sessionById.get(sd.session_id)?.doctor_id ?? null;
      }
      return null;
    },
    [sessionById, sessionDateById]
  );

  const activeDoctor =
    clinicDoctors.find((d) => d.id === selectedDoctorId) ?? clinicDoctors[0];

  const activeDoctorSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.doctor_id === activeDoctor?.id)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [sessions, activeDoctor]
  );

  const doctorSessionIds = useMemo(
    () => activeDoctorSessions.map((s) => s.id),
    [activeDoctorSessions]
  );

  const bookingCountBySessionDateId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of bookings) {
      if (b.booking_status === 'cancelled') continue;
      map.set(b.session_date_id, (map.get(b.session_date_id) ?? 0) + 1);
    }
    return map;
  }, [bookings]);

  const doctorSessionDates = useMemo(() => {
    const enabled = sessionDates
      .filter((d) => doctorSessionIds.includes(d.session_id) && d.is_enabled)
      .sort((a, b) => a.session_date.localeCompare(b.session_date));
    const dateCounts = new Map<string, number>();
    for (const d of enabled) {
      dateCounts.set(d.session_date, (dateCounts.get(d.session_date) ?? 0) + 1);
    }
    return enabled.map((d) => ({
      ...d,
      isToday: d.session_date === todayIso,
      hasMultipleSessions: (dateCounts.get(d.session_date) ?? 0) > 1,
      sessionName: sessionById.get(d.session_id)?.session_name ?? '',
      bookingCount: bookingCountBySessionDateId.get(d.id) ?? 0,
    }));
  }, [
    sessionDates,
    doctorSessionIds,
    todayIso,
    sessionById,
    bookingCountBySessionDateId,
  ]);

  const effectiveSessionDate =
    doctorSessionDates.find((d) => d.id === selectedSessionDateId) ??
    doctorSessionDates.find((d) => d.isToday) ??
    doctorSessionDates.find((d) => d.session_date >= todayIso) ??
    doctorSessionDates[doctorSessionDates.length - 1];

  const selectedDateIso = effectiveSessionDate?.session_date ?? todayIso;
  const isSelectedDateToday = selectedDateIso === todayIso;

  const activeSession =
    (effectiveSessionDate
      ? sessions.find((s) => s.id === effectiveSessionDate.session_id)
      : undefined) ??
    activeDoctorSessions.find((s) => s.is_active) ??
    activeDoctorSessions[0];

  const activeDoctorRoom = activeDoctor
    ? doctorMeta[activeDoctor.id]?.room_number?.trim()
    : undefined;

  const doctorQueue = useMemo(() => {
    if (!effectiveSessionDate) return [];
    return bookings
      .filter((b) => b.session_date_id === effectiveSessionDate.id)
      .sort((a, b) => a.token_number - b.token_number);
  }, [bookings, effectiveSessionDate]);

  const nowServingToken =
    doctorQueue.find((b) => b.booking_status === 'consulting') ?? null;
  const nextWaitingToken =
    doctorQueue.find(
      (b) => b.booking_status === 'waiting' || b.booking_status === 'booked'
    ) ?? null;

  const filteredQueue = useMemo(() => {
    return doctorQueue.filter((b) => {
      if (statusFilter !== 'all' && b.booking_status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          String(b.token_number).includes(q) ||
          formatTokenNum(b.token_number).toLowerCase().includes(q) ||
          (b.patient_name ?? '').toLowerCase().includes(q) ||
          (b.patient_phone ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [doctorQueue, statusFilter, searchQuery]);

  const clinicSessionsAll = useMemo(
    () =>
      sessions.filter((s) => clinicDoctors.some((d) => d.id === s.doctor_id)),
    [sessions, clinicDoctors]
  );

  const clinicBookingsForSelectedDate = useMemo(
    () =>
      bookings.filter((b) => {
        const bDoctorId = resolveBookingDoctorId(b);
        if (bDoctorId && !clinicDoctorIdSet.has(bDoctorId)) return false;
        return resolveBookingDate(b) === selectedDateIso;
      }),
    [
      bookings,
      clinicDoctorIdSet,
      resolveBookingDoctorId,
      resolveBookingDate,
      selectedDateIso,
    ]
  );

  const totalUpcomingIssued = useMemo(
    () =>
      bookings.filter((b) => {
        if (b.booking_status === 'cancelled') return false;
        const bDoctorId = resolveBookingDoctorId(b);
        if (bDoctorId && !clinicDoctorIdSet.has(bDoctorId)) return false;
        const bDate = resolveBookingDate(b);
        return Boolean(bDate && bDate >= todayIso);
      }).length,
    [
      bookings,
      clinicDoctorIdSet,
      resolveBookingDoctorId,
      resolveBookingDate,
      todayIso,
    ]
  );

  const totalIssuedForDate = clinicBookingsForSelectedDate.filter(
    (b) => b.booking_status !== 'cancelled'
  ).length;
  const waitingInQueue = clinicBookingsForSelectedDate.filter((b) =>
    ['waiting', 'booked'].includes(b.booking_status)
  ).length;
  const completedForDate = clinicBookingsForSelectedDate.filter(
    (b) => b.booking_status === 'completed'
  ).length;
  const liveSessionsCount = clinicSessionsAll.filter((s) => s.is_active).length;

  const runBusy = async (key: string, action: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await action();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Operation failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCallNext = () =>
    runBusy('call-next', async () => {
      if (!effectiveSessionDate) return;
      await callNextToken(effectiveSessionDate.id);
      showToast({
        variant: 'success',
        title: 'Queue Advanced',
        description: activeDoctor
          ? `Next patient called for ${activeDoctor.full_name}.`
          : 'Next patient called.',
      });
    });

  const handleEnableTodaySession = () =>
    runBusy('enable-today', async () => {
      if (!activeSession) return;
      const created = await addSessionDate({
        session_id: activeSession.id,
        session_date: todayLocalIso(),
        token_limit: activeSession.token_limit,
        is_enabled: true,
      });
      setSelectedSessionDateId(created.id);
      showToast({
        variant: 'success',
        title: "Today's OPD Session Enabled",
        description: `${activeSession.session_name} is now open for ${todayLocalIso()}.`,
      });
    });

  const handleStatusChange = (booking: ClinicBooking, next: BookingStatus) =>
    runBusy(`booking-${booking.id}`, async () => {
      await updateBookingStatus(booking.id, next);
      showToast({
        variant: next === 'cancelled' ? 'warning' : 'success',
        title: `Token ${formatTokenNum(booking.token_number)} → ${BOOKING_STATUS_META[next].label}`,
      });
    });

  const handleCancel = (booking: ClinicBooking) =>
    runBusy(`booking-${booking.id}`, async () => {
      await cancelBooking(booking.id);
      showToast({
        variant: 'warning',
        title: `Token ${formatTokenNum(booking.token_number)} Cancelled`,
      });
    });

  return (
    <div className="space-y-6">
      {/* Top Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Clinic Queue Operations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor live OPD queues, advance patient tokens, and manage doctor
            duty states.
          </p>
        </div>

        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:gap-2.5 max-sm:[&_button]:w-full max-sm:[&>button:last-child]:col-span-2">
          <Button
            variant="outline"
            size="sm"
            isLoading={teamLoading}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void refreshTeamData()}
          >
            Refresh
          </Button>
          <Link href="/clinicdashboard/queue">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ListOrdered className="h-4 w-4" />}
            >
              All Queues
            </Button>
          </Link>
          <Link href="/clinicdashboard/doctors">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Stethoscope className="h-4 w-4" />}
            >
              Doctors ({teamInitialLoading ? '…' : clinicDoctors.length})
            </Button>
          </Link>
          <Link href="/clinicdashboard/sessions">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<CalendarClock className="h-4 w-4" />}
            >
              Session Rules
            </Button>
          </Link>
          <Button
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setWalkInOpen(true)}
          >
            Issue Walk-In
          </Button>
        </div>
      </div>

      {teamError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-3">
          <span>Could not load live queue data: {teamError}</span>
          <Button size="sm" variant="outline" onClick={() => void refreshTeamData()}>
            Retry
          </Button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                {isSelectedDateToday ? 'Tokens Today' : `Tokens · ${selectedDateIso}`}
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-teal-50 p-2 text-teal-700">
                <Ticket className="h-4 w-4" />
              </span>
            </div>
            {teamInitialLoading ? (
              <Skeleton className="mt-2 h-9 w-16" />
            ) : (
              <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
                {totalIssuedForDate}
              </p>
            )}
            <p className="text-xs text-slate-500 mt-1">
              {totalUpcomingIssued > totalIssuedForDate
                ? `${totalUpcomingIssued} total upcoming bookings`
                : 'Online + Walk-in combined'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                Waiting in Queue
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-sky-50 p-2 text-sky-700">
                <Users className="h-4 w-4" />
              </span>
            </div>
            {teamInitialLoading ? (
              <Skeleton className="mt-2 h-9 w-16" />
            ) : (
              <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
                {waitingInQueue}
              </p>
            )}
            <p className="text-xs text-slate-500 mt-1">
              {isSelectedDateToday
                ? 'Across all clinic rooms'
                : `For ${selectedDateIso}`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                Completed
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-emerald-50 p-2 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            {teamInitialLoading ? (
              <Skeleton className="mt-2 h-9 w-16" />
            ) : (
              <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
                {completedForDate}
              </p>
            )}
            <p className="text-xs text-slate-500 mt-1">Consultations finished</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                Live OPD Sessions
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-amber-50 p-2 text-amber-700">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            {teamInitialLoading ? (
              <Skeleton className="mt-2 h-9 w-20" />
            ) : (
              <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
                {liveSessionsCount}
                <span className="text-sm font-semibold text-slate-400">
                  /{clinicSessionsAll.length}
                </span>
              </p>
            )}
            {teamInitialLoading ? (
              <Skeleton className="mt-2 h-3.5 w-28" />
            ) : (
              <p className="text-xs text-slate-500 mt-1">
                {clinicDoctors.length} active doctors
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Queue Control (8 cols) */}
        <div className="xl:col-span-8 space-y-5">
          {teamInitialLoading || (teamLoading && clinicDoctors.length === 0) ? (
            <Card role="status" aria-label="Loading clinic queue">
              <CardContent className="p-6 space-y-5">
                <div className="flex gap-2 overflow-hidden">
                  <Skeleton className="h-10 w-36 rounded-xl" />
                  <Skeleton className="h-10 w-36 rounded-xl" />
                  <Skeleton className="h-10 w-32 rounded-xl" />
                </div>
                <Skeleton className="h-44 w-full rounded-2xl" />
                <div className="space-y-2.5">
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
                <span className="sr-only">Loading clinic doctors and queue</span>
              </CardContent>
            </Card>
          ) : clinicDoctors.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-base font-bold text-slate-900">
                  No doctors configured for this clinic yet
                </p>
                <p className="text-sm text-slate-500">
                  Add your first doctor and OPD session to begin managing live
                  tokens.
                </p>
                <Link href="/clinicdashboard/doctors" className="inline-block">
                  <Button leftIcon={<Plus className="h-4 w-4" />}>
                    Add Doctor
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Doctor Selector Tabs */}
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {clinicDoctors.map((doc, idx) => {
                  const isSelected = doc.id === activeDoctor?.id;
                  const docWait = bookings.filter((b) => {
                    const bDocId = resolveBookingDoctorId(b);
                    const bDate = resolveBookingDate(b);
                    return (
                      bDocId === doc.id &&
                      (!bDate || bDate >= todayIso) &&
                      ['waiting', 'booked', 'consulting'].includes(
                        b.booking_status
                      )
                    );
                  }).length;
                  const avatarBg = getDoctorAvatarColor(
                    doc.id,
                    idx,
                    doctorMeta[doc.id]
                  );

                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setSelectedDoctorId(doc.id);
                        setSelectedSessionDateId('');
                      }}
                      className={`max-w-full shrink-0 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className={`h-8 w-8 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${avatarBg}`}
                      >
                        {getInitials(doc.full_name)}
                      </span>
                      <div>
                        <p className="text-xs font-bold leading-tight">
                          {doc.full_name}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            isSelected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {doc.specialization ?? 'General'} · {docWait} active
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {doctorSessionDates.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-500">
                    Session date:
                  </span>
                  {doctorSessionDates.map((date) => (
                    <button
                      key={date.id}
                      type="button"
                      onClick={() => setSelectedSessionDateId(date.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border transition-colors ${
                        effectiveSessionDate?.id === date.id
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span>
                        {date.session_date}
                        {date.isToday ? ' (today)' : ''}
                        {date.hasMultipleSessions && date.sessionName
                          ? ` · ${date.sessionName}`
                          : ''}
                      </span>
                      {date.bookingCount > 0 && (
                        <span
                          className={`font-mono-token rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            effectiveSessionDate?.id === date.id
                              ? 'bg-teal-700 text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {date.bookingCount}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Now Serving Spotlight */}
              {activeDoctor && (
                <div className="rounded-3xl bg-slate-950 p-5 sm:p-6 text-white shadow-lg">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <Badge
                        variant={activeSession?.is_active ? 'emerald' : 'amber'}
                        dot={Boolean(activeSession?.is_active)}
                        pulse={Boolean(activeSession?.is_active)}
                        className={
                          activeSession?.is_active
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-800'
                            : 'bg-amber-950 text-amber-300 border-amber-800'
                        }
                      >
                        {activeSession ? activeSession.session_name : 'OPD Queue'}
                      </Badge>
                      {(activeDoctorRoom || effectiveSessionDate?.session_date) && (
                        <span className="text-xs text-slate-400">
                          {[activeDoctorRoom, effectiveSessionDate?.session_date]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </div>

                    {activeSession && (
                      <button
                        type="button"
                        disabled={busyKey === 'toggle-session'}
                        onClick={() =>
                          void runBusy('toggle-session', async () => {
                            await toggleSessionActive(activeSession.id);
                            showToast({
                              variant: 'info',
                              title: activeSession.is_active
                                ? 'Session Paused'
                                : 'Session Resumed',
                              description: activeSession.session_name,
                            });
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 self-start sm:self-auto cursor-pointer disabled:opacity-50"
                      >
                        {activeSession.is_active ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                            Pause Queue
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-400" />
                            Resume Queue
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                    <div className="md:col-span-7 space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1.5">
                        <Radio className="h-3.5 w-3.5" />
                        {activeDoctorRoom
                          ? `Now Serving in ${activeDoctorRoom}`
                          : 'Now Serving'}
                      </p>

                      {nowServingToken ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono-token text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                            {formatTokenNum(nowServingToken.token_number)}
                          </span>
                          <div>
                            <p className="text-base font-bold text-white">
                              {nowServingToken.patient_name ?? 'Patient'}
                            </p>
                            <p className="text-xs text-slate-300">
                              {BOOKING_TYPE_META[nowServingToken.booking_type].label} ·
                              booked {bookedTimeLabel(nowServingToken)}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="py-2">
                          <p className="text-xl font-bold text-slate-200">
                            No patient currently inside cabin
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {nextWaitingToken
                              ? `Next up: ${formatTokenNum(nextWaitingToken.token_number)} (${nextWaitingToken.patient_name ?? 'Patient'})`
                              : !effectiveSessionDate && activeSession
                              ? "Enable today's session date to start issuing & calling tokens."
                              : !effectiveSessionDate
                              ? 'Configure an OPD session and bookable date to start calling tokens.'
                              : 'Waiting for new online or walk-in tokens.'}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-5 flex flex-col gap-2.5">
                      {!effectiveSessionDate && activeSession ? (
                        <Button
                          size="lg"
                          className="w-full"
                          onClick={handleEnableTodaySession}
                          isLoading={busyKey === 'enable-today'}
                          leftIcon={<CalendarClock className="h-4 w-4" />}
                        >
                          Enable Today&apos;s Session
                        </Button>
                      ) : !effectiveSessionDate ? (
                        <Link
                          href={`/clinicdashboard/sessions?doctor=${activeDoctor.id}`}
                          className="w-full"
                        >
                          <Button
                            size="lg"
                            className="w-full"
                            rightIcon={<ArrowRight className="h-4 w-4" />}
                          >
                            Configure Sessions
                          </Button>
                        </Link>
                      ) : (
                        <Button
                          size="lg"
                          className="w-full"
                          onClick={handleCallNext}
                          isLoading={busyKey === 'call-next'}
                          rightIcon={<ArrowRight className="h-4 w-4" />}
                        >
                          {nowServingToken
                            ? 'Complete & Call Next'
                            : 'Call Next Patient'}
                        </Button>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!nowServingToken}
                          onClick={() =>
                            nowServingToken &&
                            showToast({
                              variant: 'info',
                              title: `Alert Sent to ${formatTokenNum(nowServingToken.token_number)}`,
                              description: `SMS & display chime triggered for ${nowServingToken.patient_name ?? 'Patient'}.`,
                            })
                          }
                          className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600"
                          leftIcon={<BellRing className="h-3.5 w-3.5 text-teal-400" />}
                        >
                          Notify
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            !nowServingToken ||
                            busyKey === `booking-${nowServingToken?.id}`
                          }
                          onClick={() =>
                            nowServingToken &&
                            void handleStatusChange(nowServingToken, 'skipped')
                          }
                          className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600"
                          leftIcon={<SkipForward className="h-3.5 w-3.5 text-amber-400" />}
                        >
                          Skip Token
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Queue Table & Mobile Cards */}
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle>
                      {activeDoctor?.full_name}&apos;s Queue ({filteredQueue.length})
                    </CardTitle>
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search token or patient..."
                      className="h-10 sm:h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </CardHeader>

                {/* Status Filter Pills */}
                <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'all', label: 'All' },
                      { key: 'consulting', label: 'In Consult' },
                      { key: 'waiting', label: 'Waiting' },
                      { key: 'booked', label: 'Booked' },
                      { key: 'completed', label: 'Completed' },
                      { key: 'skipped', label: 'Skipped' },
                      { key: 'cancelled', label: 'Cancelled' },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setStatusFilter(pill.key)}
                      className={`shrink-0 pointer-coarse:min-h-10 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        statusFilter === pill.key
                          ? 'bg-teal-50 text-teal-800 border border-teal-200'
                          : 'text-slate-600 hover:bg-slate-100 border border-transparent'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                        <th className="px-5 py-3">Token</th>
                        <th className="px-4 py-3">Patient</th>
                        <th className="px-4 py-3">Visit / Source</th>
                        <th className="px-4 py-3">Booked</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredQueue.map((booking) => {
                        const statusMeta =
                          BOOKING_STATUS_META[booking.booking_status];
                        const typeMeta =
                          BOOKING_TYPE_META[booking.booking_type];
                        const busy = busyKey === `booking-${booking.id}`;

                        return (
                          <tr
                            key={booking.id}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="px-5 py-3.5">
                              <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                                {formatTokenNum(booking.token_number)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-slate-900">
                                {booking.patient_name ?? 'Patient'}
                              </p>
                              <p className="text-xs text-slate-500">
                                {booking.patient_phone || '—'}
                              </p>
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge variant={typeMeta.variant}>
                                {typeMeta.label}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5 text-xs font-medium text-slate-600">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-slate-400" />
                                {bookedTimeLabel(booking)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge
                                variant={statusMeta.variant}
                                dot={booking.booking_status === 'consulting'}
                                pulse={booking.booking_status === 'consulting'}
                              >
                                {statusMeta.label}
                              </Badge>
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {booking.booking_status === 'booked' && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleStatusChange(booking, 'waiting')
                                    }
                                    leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                                  >
                                    Check In
                                  </Button>
                                )}
                                {(booking.booking_status === 'waiting' ||
                                  booking.booking_status === 'booked') && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleStatusChange(
                                        booking,
                                        'consulting'
                                      )
                                    }
                                  >
                                    Call In
                                  </Button>
                                )}
                                {booking.booking_status === 'consulting' && (
                                  <Button
                                    size="sm"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleStatusChange(
                                        booking,
                                        'completed'
                                      )
                                    }
                                  >
                                    Complete
                                  </Button>
                                )}
                                {booking.booking_status === 'skipped' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleStatusChange(booking, 'waiting')
                                    }
                                  >
                                    Re-queue
                                  </Button>
                                )}
                                {(booking.booking_status === 'booked' ||
                                  booking.booking_status === 'waiting') && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy}
                                    className="text-rose-600 hover:bg-rose-50"
                                    onClick={() => void handleCancel(booking)}
                                  >
                                    Cancel
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredQueue.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-5 py-10 text-center text-sm text-slate-500"
                          >
                            No tokens match this filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredQueue.map((booking) => {
                    const statusMeta = BOOKING_STATUS_META[booking.booking_status];
                    const busy = busyKey === `booking-${booking.id}`;
                    return (
                      <div key={booking.id} className="p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-token font-bold text-slate-900 bg-slate-100 shrink-0 rounded-lg px-2.5 py-1 text-xs">
                              {formatTokenNum(booking.token_number)}
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {booking.patient_name ?? 'Patient'}
                            </span>
                          </div>
                          <Badge variant={statusMeta.variant}>
                            {statusMeta.label}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>{booking.patient_phone || 'Walk-in / Online'}</span>
                          <span>Booked {bookedTimeLabel(booking)}</span>
                        </div>
                        <div className="flex gap-2 pt-1 flex-wrap">
                          {booking.booking_status === 'booked' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() =>
                                void handleStatusChange(booking, 'waiting')
                              }
                            >
                              Check In
                            </Button>
                          )}
                          {(booking.booking_status === 'waiting' ||
                            booking.booking_status === 'booked') && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void handleStatusChange(booking, 'consulting')
                              }
                            >
                              Call In
                            </Button>
                          )}
                          {booking.booking_status === 'consulting' && (
                            <>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void handleStatusChange(booking, 'completed')
                                }
                              >
                                Complete
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  void handleStatusChange(booking, 'skipped')
                                }
                              >
                                Skip
                              </Button>
                            </>
                          )}
                          {booking.booking_status === 'skipped' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void handleStatusChange(booking, 'waiting')
                              }
                            >
                              Re-queue
                            </Button>
                          )}
                          {(booking.booking_status === 'booked' ||
                            booking.booking_status === 'waiting') && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              className="text-rose-600 hover:bg-rose-50"
                              onClick={() => void handleCancel(booking)}
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredQueue.length === 0 && (
                    <p className="p-5 text-sm text-slate-500 text-center">
                      No tokens match this filter.
                    </p>
                  )}
                </div>
              </Card>
            </>
          )}
        </div>

        {/* Right Side Rail (4 cols) */}
        <div className="xl:col-span-4 space-y-5">
          {/* Doctors Duty Panel */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Doctors on Duty</CardTitle>
              <Link
                href="/clinicdashboard/doctors"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Manage →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {clinicDoctors.map((doc, idx) => {
                const meta = doctorMeta[doc.id];
                const isConsulting = bookings.some(
                  (b) => b.doctor_id === doc.id && b.booking_status === 'consulting'
                );
                const dutyStatus = resolveDoctorDutyStatus(
                  doc,
                  meta,
                  isConsulting
                );
                const statusMeta = DOCTOR_STATUS_META[dutyStatus];
                const sessionCount = sessions.filter(
                  (s) => s.doctor_id === doc.id && s.is_active
                ).length;
                const avatarBg = getDoctorAvatarColor(doc.id, idx, meta);
                const subtitle = [
                  doc.specialization ?? 'General',
                  meta?.room_number?.trim() || `${sessionCount} sessions`,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-8 w-8 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${avatarBg}`}
                        >
                          {getInitials(doc.full_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {doc.full_name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {subtitle}
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant={statusMeta.variant}
                        dot={dutyStatus === 'in_consultation'}
                        pulse={dutyStatus === 'in_consultation'}
                      >
                        {statusMeta.label}
                      </Badge>
                    </div>

                    <select
                      aria-label={`Set status for ${doc.full_name}`}
                      value={dutyStatus}
                      onChange={(e) => {
                        const next = e.target.value as DoctorDutyStatus;
                        updateDoctorDutyStatus(doc.id, next);
                        showToast({
                          variant: 'info',
                          title: `${doc.full_name} → ${DOCTOR_STATUS_META[next].label}`,
                        });
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="available">Available</option>
                      <option value="in_consultation">In Consultation</option>
                      <option value="on_break">On Break</option>
                      <option value="off_duty">Off Duty</option>
                    </select>
                  </div>
                );
              })}
              {clinicDoctors.length === 0 && (
                <p className="text-xs text-slate-500">No active doctors yet.</p>
              )}
            </CardContent>
          </Card>

          {/* Session Utilization */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle>Session Utilization</CardTitle>
                {!isSelectedDateToday && (
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                    Date: {selectedDateIso}
                  </p>
                )}
              </div>
              <Link
                href="/clinicdashboard/sessions"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 shrink-0"
              >
                Configure →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {clinicSessionsAll.slice(0, 5).map((sess) => {
                const targetDate = sessionDates.find(
                  (d) =>
                    d.session_id === sess.id &&
                    d.session_date === selectedDateIso
                );
                const bookedCount = targetDate
                  ? bookings.filter(
                      (b) =>
                        b.session_date_id === targetDate.id &&
                        b.booking_status !== 'cancelled'
                    ).length
                  : 0;
                const limit = targetDate?.token_limit ?? sess.token_limit;
                const pct = Math.min(
                  100,
                  Math.round((bookedCount / Math.max(1, limit)) * 100)
                );
                const prefix = sessionMeta[sess.id]?.token_prefix?.trim();

                return (
                  <div key={sess.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        {sess.session_name}
                      </span>
                      <Badge
                        variant={sess.is_active ? 'emerald' : 'amber'}
                        dot={sess.is_active}
                        pulse={sess.is_active}
                      >
                        {sess.is_active ? 'Live Now' : 'Paused'}
                      </Badge>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {prefix ? `Prefix ${prefix} · ` : ''}
                        {formatTime12h(sess.start_time)} –{' '}
                        {formatTime12h(sess.end_time)}
                      </span>
                      <span className="font-mono-token font-semibold text-slate-700">
                        {bookedCount}/{limit} tokens
                      </span>
                    </div>
                  </div>
                );
              })}
              {clinicSessionsAll.length === 0 && (
                <p className="text-xs text-slate-500">
                  No sessions configured yet.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <WalkInTokenModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        defaultDoctorId={activeDoctor?.id}
      />
    </div>
  );
}
