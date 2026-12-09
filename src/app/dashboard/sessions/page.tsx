'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { DashboardPageSkeleton } from '@/components/ui/Skeleton';
import {
  CalendarClock,
  Clock,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { todayLocalIso } from '@/lib/clinics/clinic-team';
import { formatTime12h, getInitials } from '@/lib/utils';
import type { DoctorSession } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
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
    teamError,
    refreshTeamData,
  } = useAppState();
  const { showToast } = useToast();

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId),
    [doctors, activeClinicId]
  );

  const [manualDoctorId, setManualDoctorId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<DoctorSession | null>(null);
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
        title: sess.is_active ? 'Session Paused' : 'Session Activated',
        description: sess.session_name,
      });
    } catch (err) {
      toastError(err);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddDate = async (session: DoctorSession) => {
    const dateValue = newDateBySession[session.id] || todayLocalIso();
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Doctor Session Configuration
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Define OPD shifts, per-day token limits, and the bookable dates patients can reserve.
          </p>
        </div>
        <Button
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={handleOpenCreate}
          disabled={!activeDoctor}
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

      {clinicDoctors.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {teamLoading
                ? 'Loading clinic doctors…'
                : 'Add a doctor to this clinic before configuring OPD sessions.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {clinicDoctors.map((doc) => {
              const isSelected = doc.id === activeDoctor?.id;
              const count = sessions.filter((s) => s.doctor_id === doc.id).length;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setManualDoctorId(doc.id)}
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

          {doctorSessions.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center space-y-3">
                <CalendarClock className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-base font-bold text-slate-900">
                  No OPD sessions configured yet
                </p>
                <p className="text-sm text-slate-500">
                  Create a morning, afternoon, or evening session for{' '}
                  {activeDoctor?.full_name}, then add bookable dates.
                </p>
                <Button size="sm" onClick={handleOpenCreate}>
                  + Configure Session
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {doctorSessions.map((sess) => {
                const dates = sessionDates
                  .filter((d) => d.session_id === sess.id)
                  .sort((a, b) => a.session_date.localeCompare(b.session_date));
                const bookedOnDate = (sessionDateId: string) =>
                  bookings.filter(
                    (b) =>
                      b.session_date_id === sessionDateId &&
                      b.booking_status !== 'cancelled'
                  ).length;
                return (
                  <Card key={sess.id}>
                    <CardContent className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant={sess.is_active ? 'emerald' : 'slate'} dot={sess.is_active}>
                              {sess.is_active ? 'Active' : 'Paused'}
                            </Badge>
                          </div>
                          <h3 className="mt-2 text-lg font-bold text-slate-900">
                            {sess.session_name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-teal-600" />
                            {formatTime12h(sess.start_time)} – {formatTime12h(sess.end_time)}
                            <span>·</span>
                            <span>{sess.token_limit} tokens / date</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey === `session-${sess.id}`}
                          onClick={() => void handleToggleSession(sess)}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {sess.is_active ? (
                            <>
                              <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> Pause
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3.5 w-3.5 text-emerald-600" /> Activate
                            </>
                          )}
                        </button>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Bookable dates
                        </p>
                        {dates.length === 0 ? (
                          <p className="text-xs text-slate-500">
                            No dates yet — patients cannot book this session until a date is enabled below.
                          </p>
                        ) : (
                          <ul className="space-y-1.5">
                            {dates.map((date) => (
                              <li
                                key={date.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                              >
                                <span className="font-semibold text-slate-800">
                                  {date.session_date}
                                  <span className="text-slate-500 font-normal">
                                    {' '}
                                    · {bookedOnDate(date.id)}/{date.token_limit} booked
                                  </span>
                                </span>
                                <span className="inline-flex items-center gap-2">
                                  <Badge variant={date.is_enabled ? 'emerald' : 'slate'}>
                                    {date.is_enabled ? 'Enabled' : 'Disabled'}
                                  </Badge>
                                  <button
                                    type="button"
                                    disabled={busyKey === `date-${date.id}`}
                                    onClick={() => void handleToggleDate(date.id)}
                                    className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer disabled:opacity-50"
                                  >
                                    {date.is_enabled ? 'Disable' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyKey === `date-${date.id}`}
                                    onClick={() => void handleDeleteDate(date.id)}
                                    className="font-semibold text-rose-600 hover:text-rose-700 cursor-pointer disabled:opacity-50"
                                  >
                                    Delete
                                  </button>
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="date"
                            aria-label={`New date for ${sess.session_name}`}
                            value={newDateBySession[sess.id] ?? todayLocalIso()}
                            onChange={(e) =>
                              setNewDateBySession((prev) => ({
                                ...prev,
                                [sess.id]: e.target.value,
                              }))
                            }
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyKey === `date-add-${sess.id}`}
                            onClick={() => void handleAddDate(sess)}
                          >
                            + Add date
                          </Button>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                        <Button
                          variant="outline"
                          size="sm"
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
                          disabled={busyKey === `session-${sess.id}`}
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

export default function DoctorSessionsPage() {
  return (
    <Suspense fallback={<DashboardPageSkeleton />}>
      <SessionConfigContent />
    </Suspense>
  );
}
