'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  PauseCircle,
  PlayCircle,
  Plus,
  Radio,
  Search,
  SkipForward,
  Stethoscope,
  Ticket,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { TODAY_DATE_ISO } from '@/data/mock-data';
import {
  DOCTOR_STATUS_META,
  SESSION_STATUS_META,
  TOKEN_STATUS_META,
  VISIT_TYPE_META,
} from '@/lib/constants';
import { formatTime12h } from '@/lib/utils';
import type { DoctorStatus, TokenStatus } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';

type QueueFilter =
  | 'all'
  | 'waiting'
  | 'checked_in'
  | 'in_consultation'
  | 'completed'
  | 'skipped';

export default function ClinicAdminDashboardPage() {
  const {
    activeClinicId,
    doctors,
    sessions,
    tokens,
    callNextToken,
    updateTokenStatus,
    updateDoctorStatus,
    toggleSessionStatus,
  } = useAppState();
  const { showToast } = useToast();

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId && d.is_active),
    [doctors, activeClinicId]
  );

  const clinicSessions = useMemo(
    () => sessions.filter((s) => s.clinic_id === activeClinicId && s.is_active),
    [sessions, activeClinicId]
  );

  const todayTokens = useMemo(
    () =>
      tokens.filter(
        (t) =>
          t.clinic_id === activeClinicId && t.booking_date === TODAY_DATE_ISO
      ),
    [tokens, activeClinicId]
  );

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);

  const activeDoctor =
    clinicDoctors.find((d) => d.id === selectedDoctorId) ?? clinicDoctors[0];

  const activeDoctorSessions = useMemo(
    () => clinicSessions.filter((s) => s.doctor_id === activeDoctor?.id),
    [clinicSessions, activeDoctor]
  );

  const activeLiveSession =
    activeDoctorSessions.find((s) => s.status === 'live') ??
    activeDoctorSessions[0];

  const doctorQueue = useMemo(() => {
    return todayTokens
      .filter((t) => t.doctor_id === activeDoctor?.id)
      .sort((a, b) => a.token_number - b.token_number);
  }, [todayTokens, activeDoctor]);

  const nowServingToken =
    doctorQueue.find((t) => t.status === 'in_consultation') ??
    doctorQueue.find((t) => t.status === 'called') ??
    null;

  const nextWaitingToken =
    doctorQueue.find((t) => t.status === 'checked_in') ??
    doctorQueue.find((t) => t.status === 'waiting') ??
    null;

  const filteredQueue = useMemo(() => {
    return doctorQueue.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.token_code.toLowerCase().includes(q) ||
          t.patient_name.toLowerCase().includes(q) ||
          t.patient_phone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [doctorQueue, statusFilter, searchQuery]);

  // KPI metrics
  const totalIssuedToday = todayTokens.filter(
    (t) => t.status !== 'cancelled'
  ).length;
  const waitingInQueue = todayTokens.filter((t) =>
    ['waiting', 'checked_in', 'called'].includes(t.status)
  ).length;
  const completedToday = todayTokens.filter(
    (t) => t.status === 'completed'
  ).length;
  const liveSessionsCount = clinicSessions.filter(
    (s) => s.status === 'live'
  ).length;

  const handleCallNext = () => {
    if (!activeDoctor) return;
    const { completedToken, calledToken } = callNextToken(
      activeDoctor.id,
      activeLiveSession?.id
    );
    if (calledToken) {
      showToast({
        variant: 'success',
        title: `Calling Token ${calledToken.token_code}`,
        description: `${calledToken.patient_name} → ${activeDoctor.room_number}${
          completedToken ? ` (${completedToken.token_code} marked completed)` : ''
        }`,
      });
    } else if (completedToken) {
      showToast({
        variant: 'info',
        title: `Completed ${completedToken.token_code}`,
        description: 'No more waiting patients in this doctor’s queue.',
      });
    } else {
      showToast({
        variant: 'warning',
        title: 'Queue Empty',
        description: 'No waiting or checked-in patients for this doctor.',
      });
    }
  };

  const handleNotifyPatient = () => {
    if (!nowServingToken) return;
    showToast({
      variant: 'info',
      title: `Alert Sent to ${nowServingToken.token_code}`,
      description: `SMS & display chime triggered for ${nowServingToken.patient_name}.`,
    });
  };

  const handleStatusChange = (tokenId: string, nextStatus: TokenStatus, code: string) => {
    updateTokenStatus(tokenId, nextStatus);
    showToast({
      variant: nextStatus === 'cancelled' ? 'warning' : 'success',
      title: `Token ${code} → ${TOKEN_STATUS_META[nextStatus].label}`,
    });
  };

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

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/dashboard/doctors">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Stethoscope className="h-4 w-4" />}
            >
              Doctors ({clinicDoctors.length})
            </Button>
          </Link>
          <Link href="/dashboard/sessions">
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

      {/* KPI Strip */}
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
            <p className="text-xs text-slate-500 mt-1">Online + Walk-in combined</p>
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
                Live OPD Sessions
              </span>
              <span className="rounded-xl bg-amber-50 p-2 text-amber-700">
                <Activity className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {liveSessionsCount}
              <span className="text-sm font-semibold text-slate-400">
                /{clinicSessions.length}
              </span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {clinicDoctors.length} active doctors
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Queue Control (8 cols) */}
        <div className="xl:col-span-8 space-y-5">
          {/* Doctor Selector Tabs */}
          {clinicDoctors.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-base font-bold text-slate-900">
                  No doctors configured for this clinic yet
                </p>
                <p className="text-sm text-slate-500">
                  Add your first doctor and OPD session to begin managing live
                  tokens.
                </p>
                <Link href="/dashboard/doctors" className="inline-block">
                  <Button leftIcon={<Plus className="h-4 w-4" />}>
                    Add Doctor
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {clinicDoctors.map((doc) => {
                  const isSelected = doc.id === activeDoctor?.id;
                  const docWait = todayTokens.filter(
                    (t) =>
                      t.doctor_id === doc.id &&
                      ['waiting', 'checked_in', 'called', 'in_consultation'].includes(
                        t.status
                      )
                  ).length;

                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDoctorId(doc.id)}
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
                          {doc.specialty} · {docWait} active
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Now Serving Spotlight */}
              {activeDoctor && (
                <div className="rounded-3xl bg-slate-950 p-5 sm:p-6 text-white shadow-lg">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <Badge
                        variant="emerald"
                        dot
                        pulse
                        className="bg-emerald-950 text-emerald-300 border-emerald-800"
                      >
                        {activeLiveSession
                          ? activeLiveSession.name
                          : 'OPD Queue'}
                      </Badge>
                      <span className="text-xs text-slate-400">
                        {activeDoctor.room_number}
                      </span>
                    </div>

                    {activeLiveSession && (
                      <button
                        type="button"
                        onClick={() => {
                          toggleSessionStatus(activeLiveSession.id);
                          showToast({
                            variant: 'info',
                            title:
                              activeLiveSession.status === 'live'
                                ? 'Session Paused'
                                : 'Session Resumed',
                            description: activeLiveSession.name,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 self-start sm:self-auto cursor-pointer"
                      >
                        {activeLiveSession.status === 'live' ? (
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
                        Now Serving in {activeDoctor.room_number}
                      </p>

                      {nowServingToken ? (
                        <>
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="font-mono-token text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                              {nowServingToken.token_code}
                            </span>
                            <div>
                              <p className="text-base font-bold text-white">
                                {nowServingToken.patient_name}
                              </p>
                              <p className="text-xs text-slate-300">
                                {nowServingToken.patient_age} yrs ·{' '}
                                {nowServingToken.patient_gender} ·{' '}
                                {
                                  VISIT_TYPE_META[nowServingToken.visit_type]
                                    .label
                                }
                              </p>
                            </div>
                          </div>
                          {nowServingToken.notes && (
                            <p className="text-xs text-slate-300 bg-slate-900 rounded-xl px-3 py-2 border border-slate-800">
                              Note: {nowServingToken.notes}
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="py-2">
                          <p className="text-xl font-bold text-slate-200">
                            No patient currently inside cabin
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {nextWaitingToken
                              ? `Next up: ${nextWaitingToken.token_code} (${nextWaitingToken.patient_name})`
                              : 'Waiting for new online or walk-in tokens.'}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-5 flex flex-col gap-2.5">
                      <Button
                        size="lg"
                        className="w-full"
                        onClick={handleCallNext}
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        {nowServingToken
                          ? 'Complete & Call Next'
                          : 'Call Next Patient'}
                      </Button>

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!nowServingToken}
                          onClick={handleNotifyPatient}
                          className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600"
                          leftIcon={<BellRing className="h-3.5 w-3.5 text-teal-400" />}
                        >
                          Notify
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!nowServingToken}
                          onClick={() =>
                            nowServingToken &&
                            handleStatusChange(
                              nowServingToken.id,
                              'skipped',
                              nowServingToken.token_code
                            )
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
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                </CardHeader>

                {/* Status Filter Pills */}
                <div className="px-5 py-3 border-b border-slate-100 flex gap-1.5 overflow-x-auto">
                  {(
                    [
                      { key: 'all', label: 'All' },
                      { key: 'in_consultation', label: 'In Consult' },
                      { key: 'checked_in', label: 'Checked In' },
                      { key: 'waiting', label: 'Waiting' },
                      { key: 'completed', label: 'Completed' },
                      { key: 'skipped', label: 'Skipped' },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setStatusFilter(pill.key)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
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
                        <th className="px-4 py-3">Est. Turn</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredQueue.map((tok) => {
                        const statusMeta = TOKEN_STATUS_META[tok.status];
                        const visitMeta = VISIT_TYPE_META[tok.visit_type];
                        return (
                          <tr
                            key={tok.id}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="px-5 py-3.5">
                              <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                                {tok.token_code}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-slate-900">
                                {tok.patient_name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {tok.patient_age}y · {tok.patient_phone}
                              </p>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-1.5">
                                <Badge variant={visitMeta.variant}>
                                  {visitMeta.label}
                                </Badge>
                                <span className="text-[11px] text-slate-500 capitalize">
                                  {tok.source.replace('_', '-')}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-xs font-medium text-slate-600">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-slate-400" />
                                {formatTime12h(tok.estimated_time)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <Badge
                                variant={statusMeta.variant}
                                dot={tok.status === 'in_consultation'}
                                pulse={tok.status === 'in_consultation'}
                              >
                                {statusMeta.label}
                              </Badge>
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {tok.status === 'waiting' && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      handleStatusChange(
                                        tok.id,
                                        'checked_in',
                                        tok.token_code
                                      )
                                    }
                                    leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                                  >
                                    Check In
                                  </Button>
                                )}
                                {(tok.status === 'checked_in' ||
                                  tok.status === 'waiting') && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      handleStatusChange(
                                        tok.id,
                                        'in_consultation',
                                        tok.token_code
                                      )
                                    }
                                  >
                                    Call In
                                  </Button>
                                )}
                                {tok.status === 'in_consultation' && (
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      handleStatusChange(
                                        tok.id,
                                        'completed',
                                        tok.token_code
                                      )
                                    }
                                  >
                                    Complete
                                  </Button>
                                )}
                                {tok.status === 'skipped' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      handleStatusChange(
                                        tok.id,
                                        'checked_in',
                                        tok.token_code
                                      )
                                    }
                                  >
                                    Re-queue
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
                  {filteredQueue.map((tok) => {
                    const statusMeta = TOKEN_STATUS_META[tok.status];
                    return (
                      <div key={tok.id} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                              {tok.token_code}
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {tok.patient_name}
                            </span>
                          </div>
                          <Badge variant={statusMeta.variant}>
                            {statusMeta.label}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>
                            {tok.patient_age}y · {tok.patient_phone}
                          </span>
                          <span>Est. {formatTime12h(tok.estimated_time)}</span>
                        </div>
                        <div className="flex gap-2 pt-1">
                          {tok.status === 'waiting' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                handleStatusChange(
                                  tok.id,
                                  'checked_in',
                                  tok.token_code
                                )
                              }
                            >
                              Check In
                            </Button>
                          )}
                          {(tok.status === 'checked_in' ||
                            tok.status === 'waiting') && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleStatusChange(
                                  tok.id,
                                  'in_consultation',
                                  tok.token_code
                                )
                              }
                            >
                              Call In
                            </Button>
                          )}
                          {tok.status === 'in_consultation' && (
                            <Button
                              size="sm"
                              onClick={() =>
                                handleStatusChange(
                                  tok.id,
                                  'completed',
                                  tok.token_code
                                )
                              }
                            >
                              Complete
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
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
                href="/dashboard/doctors"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Manage →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {clinicDoctors.map((doc) => {
                const statusMeta = DOCTOR_STATUS_META[doc.status];
                return (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-8 w-8 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${doc.avatar_color}`}
                        >
                          {doc.avatar_initials}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {doc.full_name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {doc.specialty} · {doc.room_number}
                          </p>
                        </div>
                      </div>
                      <Badge variant={statusMeta.variant}>
                        {statusMeta.label}
                      </Badge>
                    </div>

                    <select
                      aria-label={`Set status for ${doc.full_name}`}
                      value={doc.status}
                      onChange={(e) => {
                        const next = e.target.value as DoctorStatus;
                        updateDoctorStatus(doc.id, next);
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
            </CardContent>
          </Card>

          {/* Session Utilization */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Session Utilization</CardTitle>
              <Link
                href="/dashboard/sessions"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Configure →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {clinicSessions.slice(0, 5).map((sess) => {
                const bookedCount = todayTokens.filter(
                  (t) => t.session_id === sess.id && t.status !== 'cancelled'
                ).length;
                const pct = Math.min(
                  100,
                  Math.round((bookedCount / Math.max(1, sess.max_tokens)) * 100)
                );
                const sessMeta = SESSION_STATUS_META[sess.status];

                return (
                  <div key={sess.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        {sess.name}
                      </span>
                      <Badge variant={sessMeta.variant}>{sessMeta.label}</Badge>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Prefix {sess.token_prefix} ·{' '}
                        {formatTime12h(sess.start_time)}
                      </span>
                      <span className="font-mono-token font-semibold text-slate-700">
                        {bookedCount}/{sess.max_tokens} tokens
                      </span>
                    </div>
                  </div>
                );
              })}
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
