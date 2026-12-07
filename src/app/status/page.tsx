'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  Bell,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { TODAY_DATE_ISO } from '@/data/mock-data';
import { SESSION_STATUS_META, TOKEN_STATUS_META } from '@/lib/constants';
import {
  estimateWaitMinutes,
  formatTime12h,
  maskPatientName,
} from '@/lib/utils';
import type { TokenStatus } from '@/types/database';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

const PROGRESS_STAGES: { key: TokenStatus[]; label: string }[] = [
  { key: ['waiting', 'checked_in', 'called', 'in_consultation', 'completed'], label: 'Booked' },
  { key: ['checked_in', 'called', 'in_consultation', 'completed'], label: 'Checked In' },
  { key: ['called', 'in_consultation', 'completed'], label: 'Called' },
  { key: ['in_consultation', 'completed'], label: 'In Cabin' },
  { key: ['completed'], label: 'Done' },
];

function PatientStatusContent() {
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token');

  const {
    clinics,
    doctors,
    sessions,
    tokens,
    callNextToken,
    updateTokenStatus,
  } = useAppState();
  const { showToast } = useToast();

  const [lookupInput, setLookupInput] = useState(tokenParam ?? 'A-014');
  const [overrideTokenCode, setOverrideTokenCode] = useState<string | null>(
    null
  );
  const [smsNotify, setSmsNotify] = useState(true);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  const activeTokenCode = overrideTokenCode ?? tokenParam ?? 'A-014';

  const demoQuickTokens = useMemo(
    () =>
      tokens
        .filter((t) => t.booking_date === TODAY_DATE_ISO && t.status !== 'cancelled')
        .slice(0, 6),
    [tokens]
  );

  const trackedToken = useMemo(() => {
    const q = activeTokenCode.trim().toLowerCase();
    if (!q) return null;
    return (
      tokens.find((t) => t.token_code.toLowerCase() === q) ??
      tokens.find((t) =>
        t.patient_phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))
      ) ??
      null
    );
  }, [tokens, activeTokenCode]);

  const doctor = doctors.find((d) => d.id === trackedToken?.doctor_id);
  const clinic = clinics.find((c) => c.id === trackedToken?.clinic_id);
  const session = sessions.find((s) => s.id === trackedToken?.session_id);

  const sessionQueue = useMemo(() => {
    if (!trackedToken) return [];
    return tokens
      .filter(
        (t) =>
          t.session_id === trackedToken.session_id &&
          t.booking_date === trackedToken.booking_date &&
          t.status !== 'cancelled'
      )
      .sort((a, b) => a.token_number - b.token_number);
  }, [tokens, trackedToken]);

  const nowServing =
    sessionQueue.find((t) => t.status === 'in_consultation') ??
    sessionQueue.find((t) => t.status === 'called') ??
    null;

  const patientsAhead = useMemo(() => {
    if (!trackedToken) return 0;
    if (
      ['in_consultation', 'called', 'completed', 'cancelled', 'skipped'].includes(
        trackedToken.status
      )
    ) {
      return 0;
    }
    return sessionQueue.filter(
      (t) =>
        t.token_number < trackedToken.token_number &&
        ['waiting', 'checked_in', 'called', 'in_consultation'].includes(
          t.status
        )
    ).length;
  }, [sessionQueue, trackedToken]);

  const estWaitMins = estimateWaitMinutes(
    patientsAhead,
    session?.avg_minutes_per_patient ?? doctor?.avg_consultation_minutes ?? 12
  );

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    setOverrideTokenCode(lookupInput.trim());
  };

  const handleSimulateAdvance = () => {
    if (!doctor || !session) return;
    const { calledToken } = callNextToken(doctor.id, session.id);
    if (calledToken) {
      showToast({
        variant: 'info',
        title: `Live Queue Advanced → ${calledToken.token_code}`,
        description: `${maskPatientName(calledToken.patient_name)} is now in ${doctor.room_number}.`,
      });
    } else {
      showToast({
        variant: 'warning',
        title: 'End of Active Queue',
        description: 'All patients in this session have been served.',
      });
    }
  };

  const handleCopyShareLink = () => {
    if (!trackedToken) return;
    const url = `${window.location.origin}/status?token=${trackedToken.token_code}`;
    navigator.clipboard?.writeText(url);
    showToast({
      variant: 'info',
      title: 'Live Tracking Link Copied',
      description: url,
    });
  };

  const handleConfirmCancel = () => {
    if (!trackedToken) return;
    updateTokenStatus(trackedToken.id, 'cancelled');
    setCancelModalOpen(false);
    showToast({
      variant: 'warning',
      title: `Token ${trackedToken.token_code} Cancelled`,
      description: 'Your slot has been released back to the clinic queue.',
    });
  };

  const bannerTheme = useMemo(() => {
    if (!trackedToken) return null;
    if (trackedToken.status === 'in_consultation' || trackedToken.status === 'called') {
      return {
        bg: 'bg-emerald-950',
        accent: 'text-emerald-300',
        headline: `It's your turn! Proceed to ${doctor?.room_number ?? 'Cabin'}`,
      };
    }
    if (trackedToken.status === 'completed') {
      return {
        bg: 'bg-slate-900',
        accent: 'text-slate-300',
        headline: 'Consultation Completed — Thank you for visiting',
      };
    }
    if (trackedToken.status === 'cancelled') {
      return {
        bg: 'bg-rose-950',
        accent: 'text-rose-300',
        headline: 'Token Cancelled',
      };
    }
    if (session?.status === 'paused') {
      return {
        bg: 'bg-amber-950',
        accent: 'text-amber-300',
        headline: 'Doctor Session Temporarily Paused',
      };
    }
    return {
      bg: 'bg-slate-950',
      accent: 'text-teal-300',
      headline:
        patientsAhead === 0
          ? 'You are next in line — Please stay near waiting lobby'
          : `${patientsAhead} patient${patientsAhead > 1 ? 's' : ''} ahead of you`,
    };
  }, [trackedToken, doctor, session, patientsAhead]);

  return (
    <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      {/* Top Lookup Bar */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="emerald" dot pulse>
                Real-Time OPD Queue
              </Badge>
              <span className="text-xs text-slate-500">
                Public Patient Tracker
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold text-slate-900 tracking-tight">
              Live Token Status & Queue Board
            </h1>
          </div>

          <form
            onSubmit={handleLookup}
            className="flex items-center gap-2 w-full md:w-auto"
          >
            <div className="relative flex-1 md:w-64">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Token (e.g. A-014) or phone..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>
            <Button type="submit" size="md">
              Track
            </Button>
          </form>
        </div>

        {/* Quick Demo Token Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 border-t border-slate-100">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
            Quick Demo Tokens:
          </span>
          {demoQuickTokens.map((tok) => {
            const isSelected =
              tok.token_code.toLowerCase() === activeTokenCode.toLowerCase();
            return (
              <button
                key={tok.id}
                type="button"
                onClick={() => {
                  setLookupInput(tok.token_code);
                  setOverrideTokenCode(tok.token_code);
                }}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-mono-token font-bold transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tok.token_code} · {TOKEN_STATUS_META[tok.status].label}
              </button>
            );
          })}
        </div>
      </div>

      {!trackedToken || !doctor || !clinic || !bannerTheme ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <Activity className="h-9 w-9 text-slate-400 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">
              No token found for &ldquo;{activeTokenCode}&rdquo;
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Double-check your token code (e.g. A-014, B-008) or book a fresh
              outpatient token online.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLookupInput('A-014');
                  setOverrideTokenCode('A-014');
                }}
              >
                View Sample A-014
              </Button>
              <Link href="/book">
                <Button size="sm">Book New Token</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Hero Token Card (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm">
              {/* Status Hero */}
              <div className={`${bannerTheme.bg} p-6 sm:p-7 text-white`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${bannerTheme.accent}`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    {TOKEN_STATUS_META[trackedToken.status].label}
                  </span>
                  {session && (
                    <Badge variant={SESSION_STATUS_META[session.status].variant}>
                      {SESSION_STATUS_META[session.status].label}
                    </Badge>
                  )}
                </div>

                <h2 className="mt-2 text-lg sm:text-xl font-bold text-white">
                  {bannerTheme.headline}
                </h2>

                {/* Split Monospace Showcase */}
                <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-white/10 p-4 border border-white/10">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      Your Token
                    </p>
                    <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-white mt-1">
                      {trackedToken.token_code}
                    </p>
                    <p className="text-xs text-slate-300 mt-1">
                      {trackedToken.patient_name}
                    </p>
                  </div>
                  <div className="border-l border-white/15 pl-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                      Now Serving
                    </p>
                    <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-teal-300 mt-1">
                      {nowServing?.token_code ?? '—'}
                    </p>
                    <p className="text-xs text-slate-300 mt-1">
                      {doctor.room_number}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3 Key Metrics */}
              <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 text-center">
                <div className="p-4">
                  <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                    {patientsAhead}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                    Ahead of You
                  </p>
                </div>
                <div className="p-4">
                  <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-teal-700">
                    {trackedToken.status === 'in_consultation'
                      ? 'Now'
                      : `~${estWaitMins}m`}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                    Est. Wait
                  </p>
                </div>
                <div className="p-4">
                  <p className="font-mono-token text-sm sm:text-base font-extrabold text-slate-900 pt-1">
                    {doctor.room_number}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-1">
                    Cabin
                  </p>
                </div>
              </div>

              {/* 5-Stage Progress */}
              <div className="p-5 sm:p-6 space-y-5">
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Visit Progress
                  </p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PROGRESS_STAGES.map((stage) => {
                      const reached = stage.key.includes(trackedToken.status);
                      return (
                        <div key={stage.label} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full transition-colors ${
                              reached ? 'bg-teal-600' : 'bg-slate-100'
                            }`}
                          />
                          <p
                            className={`text-[11px] font-semibold text-center ${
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

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleSimulateAdvance}
                    leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                  >
                    Simulate Next Patient
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      showToast({
                        variant: 'info',
                        title: 'Queue Refreshed',
                        description: `Current serving: ${
                          nowServing?.token_code ?? 'None'
                        }`,
                      })
                    }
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
                  <button
                    type="button"
                    onClick={() => {
                      setSmsNotify((v) => !v);
                      showToast({
                        variant: 'info',
                        title: !smsNotify
                          ? '2-Tokens-Away SMS Enabled'
                          : 'SMS Reminder Paused',
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 h-8 text-xs font-semibold cursor-pointer ${
                      smsNotify
                        ? 'border-teal-200 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <Bell className="h-3.5 w-3.5" />
                    {smsNotify ? 'Alerts On' : 'Alerts Off'}
                  </button>

                  {['waiting', 'checked_in'].includes(trackedToken.status) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 ml-auto"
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
                <div className="flex items-center gap-3.5">
                  <span
                    className={`h-12 w-12 rounded-2xl text-white text-sm font-bold flex items-center justify-center shrink-0 ${doctor.avatar_color}`}
                  >
                    {doctor.avatar_initials}
                  </span>
                  <div>
                    <p className="text-base font-bold text-slate-900">
                      {doctor.full_name}
                    </p>
                    <p className="text-xs font-semibold text-teal-700 flex items-center gap-1">
                      <Stethoscope className="h-3.5 w-3.5" />
                      {doctor.specialty} · {doctor.qualification}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {clinic.name}, {clinic.city}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right text-xs text-slate-500">
                  <p className="font-semibold text-slate-800">
                    {session?.name ?? 'OPD Session'}
                  </p>
                  {session && (
                    <p className="flex sm:justify-end items-center gap-1 mt-0.5">
                      <Clock className="h-3.5 w-3.5" />
                      {formatTime12h(session.start_time)} –{' '}
                      {formatTime12h(session.end_time)}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right: Anonymized Live Queue Board (5 cols) */}
          <div className="lg:col-span-5">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Live Session Queue</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Names masked for patient privacy
                  </p>
                </div>
                <Badge variant="teal">
                  {sessionQueue.filter((t) => t.status !== 'completed').length}{' '}
                  remaining
                </Badge>
              </CardHeader>

              <CardContent className="p-3 space-y-2 max-h-[520px] overflow-y-auto">
                {sessionQueue.map((tok) => {
                  const isYours = tok.id === trackedToken.id;
                  const isServing = tok.status === 'in_consultation';
                  const statusMeta = TOKEN_STATUS_META[tok.status];

                  return (
                    <div
                      key={tok.id}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-xs transition-all ${
                        isYours
                          ? 'border-teal-500 bg-teal-50/80 ring-1 ring-teal-500/20'
                          : isServing
                          ? 'border-emerald-200 bg-emerald-50/60'
                          : tok.status === 'completed'
                          ? 'border-slate-100 bg-slate-50/50 opacity-60'
                          : 'border-slate-100 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`font-mono-token font-bold rounded-lg px-2 py-1 ${
                            isYours
                              ? 'bg-teal-600 text-white'
                              : isServing
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {tok.token_code}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">
                            {isYours
                              ? `${tok.patient_name} (You)`
                              : maskPatientName(tok.patient_name)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Est. {formatTime12h(tok.estimated_time)}
                          </p>
                        </div>
                      </div>

                      <Badge
                        variant={statusMeta.variant}
                        dot={isServing}
                        pulse={isServing}
                      >
                        {statusMeta.label}
                      </Badge>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      <Modal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="Cancel OPD Token?"
        description="This releases your slot so another waiting patient can be seen."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Are you sure you want to cancel token{' '}
            <strong className="font-mono-token text-slate-900">
              {trackedToken?.token_code}
            </strong>{' '}
            with {doctor?.full_name}?
          </p>
          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              onClick={() => setCancelModalOpen(false)}
            >
              Keep Token
            </Button>
            <Button
              variant="danger"
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleConfirmCancel}
            >
              Confirm Cancellation
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}

export default function PatientStatusPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar />
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center p-12 text-sm text-slate-500">
            Loading live queue status...
          </div>
        }
      >
        <PatientStatusContent />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
