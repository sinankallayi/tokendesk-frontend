'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Plus,
  SkipForward,
  Stethoscope,
  Ticket,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { BOOKING_STATUS_META } from '@/lib/constants';
import { todayLocalIso } from '@/lib/clinics/clinic-team';
import { formatTime12h, getInitials } from '@/lib/utils';
import type { BookingStatus, ClinicBooking } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';

type QueueFilter = 'all' | BookingStatus;

function bookingTypeLabel(booking: ClinicBooking): string {
  if (booking.booking_type === 'walk_in') return 'Walk-in';
  if (booking.booking_type === 'phone') return 'Phone';
  return 'Online';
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
    teamLoading,
    teamError,
    refreshTeamData,
  } = useAppState();
  const { showToast } = useToast();

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [selectedSessionDateId, setSelectedSessionDateId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const clinicDoctors = useMemo(
    () =>
      doctors.filter((d) => d.clinic_id === activeClinicId && d.is_active),
    [doctors, activeClinicId]
  );

  const activeDoctor =
    clinicDoctors.find((d) => d.id === selectedDoctorId) ?? clinicDoctors[0];

  const doctorSessionIds = useMemo(
    () =>
      sessions
        .filter((s) => s.doctor_id === activeDoctor?.id)
        .map((s) => s.id),
    [sessions, activeDoctor]
  );

  const doctorSessionDates = useMemo(() => {
    const today = todayLocalIso();
    return sessionDates
      .filter((d) => doctorSessionIds.includes(d.session_id) && d.is_enabled)
      .sort((a, b) => a.session_date.localeCompare(b.session_date))
      .map((d) => ({ ...d, isToday: d.session_date === today }));
  }, [sessionDates, doctorSessionIds]);

  const effectiveSessionDate =
    doctorSessionDates.find((d) => d.id === selectedSessionDateId) ??
    doctorSessionDates.find((d) => d.isToday) ??
    doctorSessionDates.find((d) => d.session_date >= todayLocalIso()) ??
    doctorSessionDates[doctorSessionDates.length - 1];

  const activeSession = effectiveSessionDate
    ? sessions.find((s) => s.id === effectiveSessionDate.session_id)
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
          (b.patient_name ?? '').toLowerCase().includes(q) ||
          (b.patient_phone ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [doctorQueue, statusFilter, searchQuery]);

  const clinicBookingsToday = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.session_date === todayLocalIso() ||
          doctorSessionIds.length === 0 ||
          clinicDoctors.some((d) => d.id === b.doctor_id)
      ),
    [bookings, clinicDoctors, doctorSessionIds.length]
  );

  const totalIssuedToday = clinicBookingsToday.filter(
    (b) => b.booking_status !== 'cancelled'
  ).length;
  const waitingInQueue = clinicBookingsToday.filter((b) =>
    ['waiting', 'booked'].includes(b.booking_status)
  ).length;
  const completedToday = clinicBookingsToday.filter(
    (b) => b.booking_status === 'completed'
  ).length;
  const liveSessionsCount = sessions.filter(
    (s) =>
      s.is_active &&
      clinicDoctors.some((d) => d.id === s.doctor_id)
  ).length;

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
        title: 'Queue advanced',
        description: activeDoctor
          ? `Next patient called for ${activeDoctor.full_name}.`
          : 'Next patient called.',
      });
    });

  const handleStatusChange = (booking: ClinicBooking, next: BookingStatus) =>
    runBusy(`booking-${booking.id}`, async () => {
      await updateBookingStatus(booking.id, next);
      showToast({
        variant: next === 'cancelled' ? 'warning' : 'success',
        title: `Token #${booking.token_number} → ${BOOKING_STATUS_META[next].label}`,
      });
    });

  const handleCancel = (booking: ClinicBooking) =>
    runBusy(`booking-${booking.id}`, async () => {
      await cancelBooking(booking.id);
      showToast({
        variant: 'warning',
        title: `Token #${booking.token_number} cancelled`,
      });
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Clinic Queue Operations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor live OPD queues, advance patient tokens, and manage today’s bookings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/dashboard/doctors">
            <Button variant="outline" size="sm" leftIcon={<Stethoscope className="h-4 w-4" />}>
              Doctors ({clinicDoctors.length})
            </Button>
          </Link>
          <Link href="/dashboard/sessions">
            <Button variant="outline" size="sm" leftIcon={<CalendarClock className="h-4 w-4" />}>
              Session Rules
            </Button>
          </Link>
          <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setWalkInOpen(true)}>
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tokens Today
              </span>
              <span className="rounded-xl bg-teal-50 p-2 text-teal-700">
                <Ticket className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {totalIssuedToday}
            </p>
            <p className="text-xs text-slate-500 mt-1">Online + walk-in + phone</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Waiting in Queue
              </span>
              <span className="rounded-xl bg-sky-50 p-2 text-sky-700">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {waitingInQueue}
            </p>
            <p className="text-xs text-slate-500 mt-1">Across all clinic rooms</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Completed
              </span>
              <span className="rounded-xl bg-emerald-50 p-2 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {completedToday}
            </p>
            <p className="text-xs text-slate-500 mt-1">Consultations finished</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Sessions
              </span>
              <span className="rounded-xl bg-amber-50 p-2 text-amber-700">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {liveSessionsCount}
            </p>
            <p className="text-xs text-slate-500 mt-1">{clinicDoctors.length} active doctors</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-5">
          {clinicDoctors.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-base font-bold text-slate-900">
                  {teamLoading ? 'Loading clinic doctors…' : 'No doctors configured for this clinic yet'}
                </p>
                <p className="text-sm text-slate-500">
                  Add your first doctor and OPD session to begin managing live tokens.
                </p>
                <Link href="/dashboard/doctors" className="inline-block">
                  <Button leftIcon={<Plus className="h-4 w-4" />}>Add Doctor</Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {clinicDoctors.map((doc) => {
                  const isSelected = doc.id === activeDoctor?.id;
                  const docWait = bookings.filter(
                    (b) =>
                      b.doctor_id === doc.id &&
                      ['waiting', 'booked', 'consulting'].includes(b.booking_status)
                  ).length;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setSelectedDoctorId(doc.id);
                        setSelectedSessionDateId('');
                      }}
                      className={`shrink-0 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="h-8 w-8 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {getInitials(doc.full_name)}
                      </span>
                      <div>
                        <p className="text-xs font-bold leading-tight">{doc.full_name}</p>
                        <p className={`text-[11px] mt-0.5 ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                          {doc.specialization ?? 'General'} · {docWait} active
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {doctorSessionDates.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-500">Session date:</span>
                  {doctorSessionDates.map((date) => (
                    <button
                      key={date.id}
                      type="button"
                      onClick={() => setSelectedSessionDateId(date.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer border ${
                        effectiveSessionDate?.id === date.id
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {date.session_date}
                      {date.isToday ? ' (today)' : ''}
                    </button>
                  ))}
                </div>
              )}

              {activeDoctor && !effectiveSessionDate ? (
                <Card>
                  <CardContent className="p-8 text-center space-y-3">
                    <p className="text-base font-bold text-slate-900">
                      No enabled session dates for {activeDoctor.full_name}
                    </p>
                    <p className="text-sm text-slate-500">
                      Add an enabled date in Session Configuration before the queue can process bookings.
                    </p>
                    <Link href={`/dashboard/sessions?doctor=${activeDoctor.id}`} className="inline-block">
                      <Button leftIcon={<CalendarClock className="h-4 w-4" />}>Configure Sessions</Button>
                    </Link>
                  </CardContent>
                </Card>
              ) : (
                activeDoctor && (
                  <>
                    <div className="rounded-3xl bg-slate-950 p-5 sm:p-6 text-white shadow-lg">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                        <div className="flex items-center gap-2.5">
                          <Badge variant="emerald" dot pulse className="bg-emerald-950 text-emerald-300 border-emerald-800">
                            {activeSession ? activeSession.session_name : 'OPD Queue'}
                          </Badge>
                          <span className="text-xs text-slate-400">
                            {effectiveSessionDate?.session_date}
                          </span>
                        </div>
                        {activeSession && (
                          <button
                            type="button"
                            disabled={busyKey === 'toggle-session'}
                            onClick={() =>
                              void runBusy('toggle-session', async () => {
                                await toggleSessionActive(activeSession.id);
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 self-start sm:self-auto cursor-pointer disabled:opacity-50"
                          >
                            {activeSession.is_active ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5 text-amber-400" /> Pause Session
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-400" /> Activate Session
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                        <div className="md:col-span-7 space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-400">
                            Now Serving
                          </p>
                          {nowServingToken ? (
                            <>
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="font-mono-token text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                                  #{nowServingToken.token_number}
                                </span>
                                <div>
                                  <p className="text-base font-bold text-white">
                                    {nowServingToken.patient_name ?? 'Patient'}
                                  </p>
                                  <p className="text-xs text-slate-300">
                                    {bookingTypeLabel(nowServingToken)} · booked{' '}
                                    {bookedTimeLabel(nowServingToken)}
                                  </p>
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="py-2">
                              <p className="text-xl font-bold text-slate-200">
                                No patient currently in consultation
                              </p>
                              <p className="text-xs text-slate-400 mt-1">
                                {nextWaitingToken
                                  ? `Next up: #${nextWaitingToken.token_number} (${nextWaitingToken.patient_name ?? 'Patient'})`
                                  : 'Waiting for new online, walk-in or phone tokens.'}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="md:col-span-5 flex flex-col gap-2.5">
                          <Button
                            size="lg"
                            className="w-full"
                            onClick={handleCallNext}
                            isLoading={busyKey === 'call-next'}
                            disabled={!effectiveSessionDate}
                            rightIcon={<ArrowRight className="h-4 w-4" />}
                          >
                            {nowServingToken ? 'Complete & Call Next' : 'Call Next Patient'}
                          </Button>
                          <div className="grid grid-cols-2 gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!nowServingToken || busyKey === `booking-${nowServingToken?.id}`}
                              onClick={() =>
                                nowServingToken &&
                                void handleStatusChange(nowServingToken, 'completed')
                              }
                              className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600"
                              leftIcon={<CheckCircle2 className="h-4 w-4 text-teal-400" />}
                            >
                              Complete
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={!nowServingToken || busyKey === `booking-${nowServingToken?.id}`}
                              onClick={() =>
                                nowServingToken &&
                                void handleStatusChange(nowServingToken, 'skipped')
                              }
                              className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600"
                              leftIcon={<SkipForward className="h-4 w-4 text-amber-400" />}
                            >
                              Skip Token
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <Card>
                      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <CardTitle>
                            {activeDoctor.full_name}&apos;s Queue ({filteredQueue.length})
                          </CardTitle>
                        </div>
                        <div className="relative w-full sm:w-64">
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search token or patient..."
                            className="h-11 sm:h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                          />
                        </div>
                      </CardHeader>

                      <div className="px-5 py-3 border-b border-slate-100 flex gap-1.5 overflow-x-auto">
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
                            className={`shrink-0 rounded-lg px-3 py-2 sm:py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              statusFilter === pill.key
                                ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                : 'text-slate-600 hover:bg-slate-100 border border-transparent'
                            }`}
                          >
                            {pill.label}
                          </button>
                        ))}
                      </div>

                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                              <th className="px-5 py-3">Token</th>
                              <th className="px-4 py-3">Patient</th>
                              <th className="px-4 py-3">Source</th>
                              <th className="px-4 py-3">Booked</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-5 py-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredQueue.map((booking) => {
                              const statusMeta = BOOKING_STATUS_META[booking.booking_status];
                              const busy = busyKey === `booking-${booking.id}`;
                              return (
                                <tr key={booking.id} className="hover:bg-slate-50/70 transition-colors">
                                  <td className="px-5 py-3.5">
                                    <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                                      #{booking.token_number}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <p className="font-semibold text-slate-900">
                                      {booking.patient_name ?? '—'}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                      {booking.patient_phone ?? ''}
                                    </p>
                                  </td>
                                  <td className="px-4 py-3.5">
                                    <Badge variant="slate">{bookingTypeLabel(booking)}</Badge>
                                  </td>
                                  <td className="px-4 py-3.5 text-xs font-medium text-slate-600">
                                    {bookedTimeLabel(booking)}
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
                                          onClick={() => void handleStatusChange(booking, 'waiting')}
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
                                          onClick={() => void handleStatusChange(booking, 'consulting')}
                                        >
                                          Call In
                                        </Button>
                                      )}
                                      {booking.booking_status === 'consulting' && (
                                        <Button
                                          size="sm"
                                          disabled={busy}
                                          onClick={() => void handleStatusChange(booking, 'completed')}
                                        >
                                          Complete
                                        </Button>
                                      )}
                                      {booking.booking_status === 'skipped' && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          disabled={busy}
                                          onClick={() => void handleStatusChange(booking, 'waiting')}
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
                                <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                                  No bookings match this filter.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="md:hidden divide-y divide-slate-100">
                        {filteredQueue.map((booking) => {
                          const statusMeta = BOOKING_STATUS_META[booking.booking_status];
                          const busy = busyKey === `booking-${booking.id}`;
                          return (
                            <div key={booking.id} className="p-4 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <div className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                                    #{booking.token_number}
                                  </div>
                                  <div className="text-sm font-bold text-slate-900">
                                    {booking.patient_name ?? 'Patient'}
                                  </div>
                                </div>
                                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                              </div>
                              <div className="flex gap-2 pt-1 flex-wrap">
                                {booking.booking_status === 'booked' && (
                                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleStatusChange(booking, 'waiting')}>
                                    Check In
                                  </Button>
                                )}
                                {(booking.booking_status === 'waiting' || booking.booking_status === 'booked') && (
                                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleStatusChange(booking, 'consulting')}>
                                    Call In
                                  </Button>
                                )}
                                {booking.booking_status === 'consulting' && (
                                  <Button size="sm" disabled={busy} onClick={() => void handleStatusChange(booking, 'completed')}>
                                    Complete
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {filteredQueue.length === 0 && (
                          <p className="p-4 text-sm text-slate-500 text-center">
                            No bookings match this filter.
                          </p>
                        )}
                      </div>
                    </Card>
                  </>
                )
              )}
            </>
          )}
        </div>

        <div className="xl:col-span-4 space-y-5">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Doctors on Duty</CardTitle>
              <Link href="/dashboard/doctors" className="text-xs font-semibold text-teal-700 hover:text-teal-800">
                Manage →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {clinicDoctors.map((doc) => {
                const consulting = bookings.find(
                  (b) => b.doctor_id === doc.id && b.booking_status === 'consulting'
                );
                const sessionCount = sessions.filter(
                  (s) => s.doctor_id === doc.id && s.is_active
                ).length;
                return (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-8 w-8 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {getInitials(doc.full_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">{doc.full_name}</p>
                          <p className="truncate text-[11px] text-slate-500">
                            {doc.specialization ?? 'General'} · {sessionCount} sessions
                          </p>
                        </div>
                      </div>
                      <Badge variant={consulting ? 'emerald' : 'slate'} dot={Boolean(consulting)}>
                        {consulting ? `Token #${consulting.token_number}` : 'Available'}
                      </Badge>
                    </div>
                  </div>
                );
              })}
              {clinicDoctors.length === 0 && (
                <p className="text-xs text-slate-500">No active doctors yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Session Utilization</CardTitle>
              <Link href="/dashboard/sessions" className="text-xs font-semibold text-teal-700 hover:text-teal-800">
                Configure →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {sessions
                .filter((s) => clinicDoctors.some((d) => d.id === s.doctor_id))
                .slice(0, 5)
                .map((sess) => {
                  const todayDate = sessionDates.find(
                    (d) => d.session_id === sess.id && d.session_date === todayLocalIso()
                  );
                  const bookedCount = todayDate
                    ? bookings.filter(
                        (b) =>
                          b.session_date_id === todayDate.id &&
                          b.booking_status !== 'cancelled'
                      ).length
                    : 0;
                  const limit = todayDate?.token_limit ?? sess.token_limit;
                  const pct = Math.min(100, Math.round((bookedCount / Math.max(1, limit)) * 100));
                  return (
                    <div key={sess.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 truncate">
                          {sess.session_name}
                        </span>
                        <Badge variant={sess.is_active ? 'emerald' : 'slate'}>
                          {sess.is_active ? 'Active' : 'Paused'}
                        </Badge>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-teal-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{formatTime12h(sess.start_time)}</span>
                        <span className="font-mono-token font-semibold text-slate-700">
                          {bookedCount}/{limit} tokens today
                        </span>
                      </div>
                    </div>
                  );
                })}
              {sessions.filter((s) => clinicDoctors.some((d) => d.id === s.doctor_id)).length === 0 && (
                <p className="text-xs text-slate-500">No sessions configured yet.</p>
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
