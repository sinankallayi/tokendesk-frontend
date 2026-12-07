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
import { TODAY_DATE_ISO } from '@/data/mock-data';
import { DAYS_OF_WEEK, SESSION_STATUS_META } from '@/lib/constants';
import {
  computeOptimalCapacity,
  formatDaysShort,
  formatTime12h,
  formatTokenCode,
} from '@/lib/utils';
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
    tokens,
    toggleSessionStatus,
    deleteSession,
  } = useAppState();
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

  const activeDoctor =
    (manualDoctorId
      ? clinicDoctors.find((d) => d.id === manualDoctorId)
      : undefined) ??
    (doctorParam
      ? clinicDoctors.find((d) => d.id === doctorParam)
      : undefined) ??
    clinicDoctors[0];

  const doctorSessions = useMemo(
    () => sessions.filter((s) => s.doctor_id === activeDoctor?.id),
    [sessions, activeDoctor]
  );

  const filteredSessions = useMemo(() => {
    if (dayFilter === 'all') return doctorSessions;
    return doctorSessions.filter((s) => s.days_of_week.includes(dayFilter));
  }, [doctorSessions, dayFilter]);

  const handleOpenCreate = () => {
    setEditingSession(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (sess: DoctorSession) => {
    setEditingSession(sess);
    setModalOpen(true);
  };

  const handleDelete = (sess: DoctorSession) => {
    deleteSession(sess.id);
    showToast({
      variant: 'warning',
      title: 'Session Removed',
      description: `${sess.name} has been deleted.`,
    });
  };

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
          disabled={!activeDoctor}
        >
          Configure Session
        </Button>
      </div>

      {/* Doctor Selector Strip */}
      {clinicDoctors.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Add a doctor to this clinic before configuring OPD sessions.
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
                  <span
                    className={`h-8 w-8 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${doc.avatar_color}`}
                  >
                    {doc.avatar_initials}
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
                      {doc.specialty} · {count} sessions
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Weekly Day Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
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
                s.days_of_week.includes(day.value)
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
                <Button size="sm" onClick={handleOpenCreate}>
                  + Configure Session
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredSessions.map((sess) => {
                const statusMeta = SESSION_STATUS_META[sess.status];
                const bookedToday = tokens.filter(
                  (t) =>
                    t.session_id === sess.id &&
                    t.booking_date === TODAY_DATE_ISO &&
                    t.status !== 'cancelled'
                ).length;
                const optimal = computeOptimalCapacity(
                  sess.start_time,
                  sess.end_time,
                  sess.avg_minutes_per_patient
                );
                const overCap = optimal > 0 && sess.max_tokens > optimal;
                const utilPct = Math.min(
                  100,
                  Math.round((bookedToday / Math.max(1, sess.max_tokens)) * 100)
                );

                return (
                  <Card key={sess.id}>
                    <CardContent className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono-token rounded-lg bg-slate-900 text-white px-2 py-0.5 text-xs font-bold">
                              {sess.token_prefix}-Series
                            </span>
                            <Badge
                              variant={statusMeta.variant}
                              dot={sess.status === 'live'}
                              pulse={sess.status === 'live'}
                            >
                              {statusMeta.label}
                            </Badge>
                          </div>
                          <h3 className="mt-2 text-lg font-bold text-slate-900">
                            {sess.name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-teal-600" />
                              {formatTime12h(sess.start_time)} –{' '}
                              {formatTime12h(sess.end_time)}
                            </span>
                            <span>·</span>
                            <span>{formatDaysShort(sess.days_of_week)}</span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            toggleSessionStatus(sess.id);
                            showToast({
                              variant: 'info',
                              title:
                                sess.status === 'live'
                                  ? 'Session Paused'
                                  : 'Session Set Live',
                              description: sess.name,
                            });
                          }}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          {sess.status === 'live' ? (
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
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-center">
                        <div>
                          <p className="font-mono-token text-xs font-bold text-slate-900">
                            {formatTokenCode(sess.token_prefix, 1)}–
                            {formatTokenCode(sess.token_prefix, sess.max_tokens)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Token Range
                          </p>
                        </div>
                        <div>
                          <p className="font-mono-token text-xs font-bold text-slate-900">
                            {sess.max_tokens - sess.walkin_buffer_tokens} +{' '}
                            {sess.walkin_buffer_tokens}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Online + Walk-in
                          </p>
                        </div>
                        <div>
                          <p className="font-mono-token text-xs font-bold text-teal-700">
                            {sess.avg_minutes_per_patient}m
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Per Patient
                          </p>
                        </div>
                      </div>

                      {/* Utilization Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 font-medium flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            Today&apos;s Bookings
                          </span>
                          <span className="font-mono-token font-bold text-slate-900">
                            {bookedToday} / {sess.max_tokens} ({utilPct}%)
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
                            Max tokens ({sess.max_tokens}) exceed optimal
                            window capacity (~{optimal} slots).
                          </span>
                        </div>
                      )}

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
                          onClick={() => handleDelete(sess)}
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
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading session configuration...
        </div>
      }
    >
      <SessionConfigContent />
    </Suspense>
  );
}
