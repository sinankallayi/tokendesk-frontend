'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DAYS_OF_WEEK } from '@/lib/constants';
import { todayLocalIso } from '@/lib/clinics/clinic-team';
import {
  getDoctorAvatarColor,
  resolveSessionDays,
  usePortalUiMeta,
} from '@/lib/clinics/portal-ui-meta';
import {
  computeOptimalCapacity,
  formatDaysShort,
  formatTime12h,
  formatTokenCode,
  getInitials,
} from '@/lib/utils';
import type { DoctorSession } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { DashboardPageSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { SessionFormModal } from '@/components/dashboard/SessionFormModal';

function SessionConfigContent() {
  const searchParams = useSearchParams();
  const doctorParam = searchParams.get('doctor');

  const {
    activeClinicId,
    doctors,
    sessions,
    sessionDates,
    bookings,
    toggleSessionActive,
    deleteSession,
    addSessionDate,
    toggleSessionDateEnabled,
    deleteSessionDate,
    teamLoading,
    teamInitialLoading,
    teamError,
    refreshTeamData,
  } = useAppState();
  const { doctorMeta, sessionMeta } = usePortalUiMeta();
  const { showToast } = useToast();

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId),
    [doctors, activeClinicId]
  );

  const [manualDoctorId, setManualDoctorId] = useState<string | null>(null);
  const [dayFilter, setDayFilter] = useState<number | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<DoctorSession | null>(
    null
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [newDateBySession, setNewDateBySession] = useState<
    Record<string, string>
  >({});

  const activeDoctor =
    (manualDoctorId
      ? clinicDoctors.find((d) => d.id === manualDoctorId)
      : undefined) ??
    (doctorParam
      ? clinicDoctors.find((d) => d.id === doctorParam)
      : undefined) ??
    clinicDoctors[0];

  const doctorSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.doctor_id === activeDoctor?.id)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [sessions, activeDoctor]
  );

  const sessionDaysById = useMemo(() => {
    const map: Record<string, number[]> = {};
    for (const s of doctorSessions) {
      map[s.id] = resolveSessionDays(s.id, sessionMeta[s.id], sessionDates);
    }
    return map;
  }, [doctorSessions, sessionMeta, sessionDates]);

  const filteredSessions = useMemo(() => {
    if (dayFilter === 'all') return doctorSessions;
    return doctorSessions.filter((s) =>
      (sessionDaysById[s.id] ?? []).includes(dayFilter)
    );
  }, [doctorSessions, dayFilter, sessionDaysById]);

  const toastError = (err: unknown) =>
    showToast({
      variant: 'error',
      title: 'Operation failed',
      description: err instanceof Error ? err.message : 'Please try again.',
    });

  const handleOpenCreate = () => {
    setEditingSession(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (sess: DoctorSession) => {
    setEditingSession(sess);
    setModalOpen(true);
  };

  const handleDeleteSession = async (sess: DoctorSession) => {
    setBusyKey(`session-${sess.id}`);
    try {
      await deleteSession(sess.id);
      showToast({
        variant: 'warning',
        title: 'Session Removed',
        description: `${sess.session_name} has been deleted.`,
      });
    } catch (err) {
      toastError(err);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleSession = async (sess: DoctorSession) => {
    setBusyKey(`session-${sess.id}`);
    try {
      await toggleSessionActive(sess.id);
      showToast({
        variant: 'info',
        title: sess.is_active ? 'Session Paused' : 'Session Set Live',
        description: sess.session_name,
      });
    } catch (err) {
      toastError(err);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddDate = async (
    session: DoctorSession,
    explicitDate?: string
  ) => {
    const dateValue =
      explicitDate || newDateBySession[session.id] || todayLocalIso();
    setBusyKey(`date-add-${session.id}`);
    try {
      await addSessionDate({
        session_id: session.id,
        session_date: dateValue,
        token_limit: session.token_limit,
        is_enabled: true,
      });
      showToast({
        variant: 'success',
        title: 'Session Date Added',
        description: `${session.session_name} is now bookable on ${dateValue}.`,
      });
    } catch (err) {
      toastError(err);
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleDate = async (id: string) => {
    setBusyKey(`date-${id}`);
    try {
      await toggleSessionDateEnabled(id);
    } catch (err) {
      toastError(err);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteDate = async (id: string) => {
    setBusyKey(`date-${id}`);
    try {
      await deleteSessionDate(id);
      showToast({ variant: 'info', title: 'Session date removed' });
    } catch (err) {
      toastError(err);
    } finally {
      setBusyKey(null);
    }
  };

  const todayIso = todayLocalIso();
  const activeDoctorTemp = Boolean(activeDoctor?.id.startsWith('temp-'));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Doctor Session Configuration
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Define OPD shifts, token prefixes, daily capacity limits, and
            walk-in reserves.
          </p>
        </div>

        <Button
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={handleOpenCreate}
          disabled={!activeDoctor || activeDoctorTemp}
          className="w-full sm:w-auto"
        >
          Configure Session
        </Button>
      </div>

      {teamError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-3">
          <span>Could not load sessions: {teamError}</span>
          <Button size="sm" variant="outline" onClick={() => void refreshTeamData()}>
            Retry
          </Button>
        </div>
      )}

      {/* Doctor Selector Strip */}
      {(teamInitialLoading || teamLoading) && clinicDoctors.length === 0 ? (
        <Card role="status" aria-label="Loading clinic sessions">
          <CardContent className="p-6 space-y-4">
            <div className="flex gap-2.5 overflow-hidden">
              <Skeleton className="h-12 w-40 rounded-2xl" />
              <Skeleton className="h-12 w-40 rounded-2xl" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Skeleton className="h-36 rounded-2xl" />
              <Skeleton className="h-36 rounded-2xl" />
            </div>
            <span className="sr-only">Loading clinic doctors and sessions</span>
          </CardContent>
        </Card>
      ) : clinicDoctors.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Add a doctor to this clinic before configuring OPD sessions.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {clinicDoctors.map((doc, idx) => {
              const isSelected = doc.id === activeDoctor?.id;
              const count = sessions.filter((s) => s.doctor_id === doc.id).length;
              const avatarBg = getDoctorAvatarColor(
                doc.id,
                idx,
                doctorMeta[doc.id]
              );
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setManualDoctorId(doc.id)}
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
                      {doc.specialization ?? 'General'} · {count} sessions
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Weekly Day Filter */}
          <div className="flex flex-wrap items-center gap-1.5 pb-1 pointer-coarse:[&_button]:min-h-10">
            <button
              type="button"
              onClick={() => setDayFilter('all')}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold border transition-colors cursor-pointer ${
                dayFilter === 'all'
                  ? 'bg-teal-600 text-white border-teal-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Days ({doctorSessions.length})
            </button>
            {DAYS_OF_WEEK.map((day) => {
              const dayCount = doctorSessions.filter((s) =>
                (sessionDaysById[s.id] ?? []).includes(day.value)
              ).length;
              return (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => setDayFilter(day.value)}
                  className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                    dayFilter === day.value
                      ? 'bg-teal-50 text-teal-800 border-teal-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {day.short} ({dayCount})
                </button>
              );
            })}
          </div>

          {/* Sessions Grid */}
          {filteredSessions.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center space-y-3">
                <CalendarClock className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-base font-bold text-slate-900">
                  No OPD sessions configured for this filter
                </p>
                <p className="text-sm text-slate-500">
                  Create a morning, afternoon, or evening token session for{' '}
                  {activeDoctor?.full_name}.
                </p>
                <Button
                  size="sm"
                  onClick={handleOpenCreate}
                  disabled={!activeDoctor || activeDoctorTemp}
                >
                  + Configure Session
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-5">
              {filteredSessions.map((sess) => {
                const isTempSess = sess.id.startsWith('temp-');
                const meta = sessionMeta[sess.id];
                const prefix = meta?.token_prefix?.trim() || 'A';
                const days = sessionDaysById[sess.id] ?? [1, 2, 3, 4, 5, 6];
                const avgMins = meta?.avg_minutes_per_patient ?? 12;
                const walkinBuffer = meta?.walkin_buffer_tokens ?? 0;

                const dates = sessionDates
                  .filter((d) => d.session_id === sess.id)
                  .sort((a, b) => a.session_date.localeCompare(b.session_date));
                const bookedOnDate = (sessionDateId: string) =>
                  bookings.filter(
                    (b) =>
                      b.session_date_id === sessionDateId &&
                      b.booking_status !== 'cancelled'
                  ).length;

                const todayDateRow = dates.find(
                  (d) => d.session_date === todayIso
                );
                const todayBooked = todayDateRow
                  ? bookedOnDate(todayDateRow.id)
                  : 0;
                const todayLimit =
                  todayDateRow?.token_limit ?? sess.token_limit;
                const utilPct = Math.min(
                  100,
                  Math.round((todayBooked / Math.max(1, todayLimit)) * 100)
                );
                const enabledDatesCount = dates.filter((d) => d.is_enabled).length;

                const optimal = computeOptimalCapacity(
                  sess.start_time.slice(0, 5),
                  sess.end_time.slice(0, 5),
                  avgMins
                );
                const overCap = optimal > 0 && sess.token_limit > optimal;

                return (
                  <Card key={sess.id}>
                    <CardContent className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono-token rounded-lg bg-slate-900 text-white px-2 py-0.5 text-xs font-bold">
                              {prefix}-Series
                            </span>
                            {isTempSess ? (
                              <Badge variant="sky">Saving...</Badge>
                            ) : (
                              <Badge
                                variant={sess.is_active ? 'emerald' : 'amber'}
                                dot={sess.is_active}
                                pulse={sess.is_active}
                              >
                                {sess.is_active ? 'Live Now' : 'Paused'}
                              </Badge>
                            )}
                          </div>
                          <h3 className="mt-2 text-lg font-bold text-slate-900">
                            {sess.session_name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-teal-600" />
                              {formatTime12h(sess.start_time)} –{' '}
                              {formatTime12h(sess.end_time)}
                            </span>
                            <span>·</span>
                            <span>{formatDaysShort(days)}</span>
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isTempSess || busyKey === `session-${sess.id}`}
                          onClick={() => void handleToggleSession(sess)}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {sess.is_active ? (
                            <>
                              <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                              Pause
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                              Go Live
                            </>
                          )}
                        </button>
                      </div>

                      {/* Capacity Metrics */}
                      <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-center">
                        <div>
                          <p className="font-mono-token text-xs font-bold text-slate-900">
                            {formatTokenCode(prefix, 1)}–
                            {formatTokenCode(prefix, sess.token_limit)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Token Range
                          </p>
                        </div>
                        <div>
                          {walkinBuffer > 0 ? (
                            <>
                              <p className="font-mono-token text-xs font-bold text-slate-900">
                                {Math.max(0, sess.token_limit - walkinBuffer)} +{' '}
                                {walkinBuffer}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Online + Walk-in
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="font-mono-token text-xs font-bold text-slate-900">
                                {enabledDatesCount} Open
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Open Dates
                              </p>
                            </>
                          )}
                        </div>
                        <div>
                          <p className="font-mono-token text-xs font-bold text-teal-700">
                            {avgMins}m
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Per Patient
                          </p>
                        </div>
                      </div>

                      {/* Utilization Bar */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                          <span className="text-slate-600 font-medium flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            Today&apos;s Bookings
                          </span>
                          <span className="font-mono-token font-bold text-slate-900">
                            {todayBooked} / {todayLimit} ({utilPct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{ width: `${utilPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Capacity Advisory */}
                      {overCap && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                          <span>
                            Max tokens ({sess.token_limit}) exceed optimal
                            window capacity (~{optimal} slots).
                          </span>
                        </div>
                      )}

                      {/* Bookable Dates (Live Supabase session_dates) */}
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Bookable Dates
                          </p>
                          {!todayDateRow && !isTempSess && (
                            <button
                              type="button"
                              disabled={busyKey === `date-add-${sess.id}`}
                              onClick={() => void handleAddDate(sess, todayIso)}
                              className="text-xs font-bold text-teal-700 hover:text-teal-800 cursor-pointer disabled:opacity-50"
                            >
                              + Enable Today
                            </button>
                          )}
                        </div>
                        {dates.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            {isTempSess
                              ? 'Generating upcoming bookable dates...'
                              : 'No dates yet — add a bookable date below for patient bookings.'}
                          </p>
                        ) : (
                          <ul className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                            {dates.map((date) => {
                              const isTempDate = date.id.startsWith('temp-');
                              return (
                                <li
                                  key={date.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                                >
                                  <span className="font-semibold text-slate-800">
                                    {date.session_date}
                                    <span className="text-slate-500 font-normal">
                                      {' '}
                                      · {bookedOnDate(date.id)}/{date.token_limit} booked
                                    </span>
                                  </span>
                                  <span className="inline-flex flex-wrap items-center gap-3 pointer-coarse:[&_button]:min-h-10 pointer-coarse:[&_button]:px-1">
                                    <Badge
                                      variant={
                                        isTempDate
                                          ? 'sky'
                                          : date.is_enabled
                                          ? 'emerald'
                                          : 'slate'
                                      }
                                    >
                                      {isTempDate
                                        ? 'Saving...'
                                        : date.is_enabled
                                        ? 'Enabled'
                                        : 'Disabled'}
                                    </Badge>
                                    <button
                                      type="button"
                                      disabled={
                                        isTempDate || busyKey === `date-${date.id}`
                                      }
                                      onClick={() => void handleToggleDate(date.id)}
                                      className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer disabled:opacity-50"
                                    >
                                      {date.is_enabled ? 'Disable' : 'Enable'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        isTempDate || busyKey === `date-${date.id}`
                                      }
                                      onClick={() => void handleDeleteDate(date.id)}
                                      className="font-semibold text-rose-600 hover:text-rose-700 cursor-pointer disabled:opacity-50"
                                    >
                                      Delete
                                    </button>
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        <div className="flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-2 pt-1">
                          <input
                            type="date"
                            aria-label={`New date for ${sess.session_name}`}
                            disabled={isTempSess}
                            value={newDateBySession[sess.id] ?? todayIso}
                            onChange={(e) =>
                              setNewDateBySession((prev) => ({
                                ...prev,
                                [sess.id]: e.target.value,
                              }))
                            }
                            className="h-11 min-w-0 sm:h-10 rounded-lg border border-slate-200 bg-white px-2.5 text-base sm:text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none disabled:opacity-50"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full min-[380px]:w-auto"
                            disabled={isTempSess || busyKey === `date-add-${sess.id}`}
                            onClick={() => void handleAddDate(sess)}
                          >
                            + Add Date
                          </Button>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isTempSess}
                          leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => handleOpenEdit(sess)}
                        >
                          Edit Schedule
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          disabled={isTempSess || busyKey === `session-${sess.id}`}
                          onClick={() => void handleDeleteSession(sess)}
                        >
                          Delete
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {activeDoctor && (
        <SessionFormModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          doctorId={activeDoctor.id}
          editingSession={editingSession}
        />
      )}
    </div>
  );
}

export default function SessionsClientPage() {
  return (
    <Suspense fallback={<DashboardPageSkeleton />}>
      <SessionConfigContent />
    </Suspense>
  );
}
