'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  LogIn,
  MapPin,
  Radio,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  ApiRequestError,
  cancelMyBookingRequest,
  estimateBookingWaitMinutes,
  fetchMyBookingLiveQueue,
  fetchMyBookings,
  formatTokenNumber,
  getQueueBannerMeta,
  LIVE_BOOKING_STATUS_META,
  pickSelectedActiveBooking,
  selectActiveBookings,
  selectPastBookings,
  type LiveBookingStatus,
  type PatientBookingSummary,
  type PatientLiveQueueEntry,
} from '@/lib/bookings/patient-queue';
import { formatTime12h } from '@/lib/utils';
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

function PatientStatusContent() {
  const searchParams = useSearchParams();
  const bookingParam = searchParams.get('booking');
  const { showToast } = useToast();

  const [authChecking, setAuthChecking] = useState(true);
  const [authenticatedUserId, setAuthenticatedUserId] = useState<string | null>(null);

  const [bookings, setBookings] = useState<PatientBookingSummary[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    bookingParam
  );
  const [liveQueue, setLiveQueue] = useState<PatientLiveQueueEntry | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);

  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const activeBookings = useMemo(() => selectActiveBookings(bookings), [bookings]);
  const pastBookings = useMemo(() => selectPastBookings(bookings), [bookings]);

  const activeSelection = useMemo(
    () => pickSelectedActiveBooking(activeBookings, selectedBookingId ?? bookingParam),
    [activeBookings, selectedBookingId, bookingParam]
  );

  const loadBookings = useCallback(async (showSpinner = true) => {
    if (showSpinner) setBookingsLoading(true);
    setBookingsError(null);
    try {
      const list = await fetchMyBookings();
      setBookings(list);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setAuthenticatedUserId(null);
        setBookings([]);
        setLiveQueue(null);
        return;
      }
      setBookingsError(
        err instanceof Error ? err.message : 'Could not load your bookings.'
      );
    } finally {
      if (showSpinner) setBookingsLoading(false);
    }
  }, []);

  const loadLiveQueue = useCallback(async (bookingId: string, showSpinner = true) => {
    if (showSpinner) setQueueLoading(true);
    setQueueError(null);
    try {
      const queue = await fetchMyBookingLiveQueue(bookingId);
      setLiveQueue(queue);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setAuthenticatedUserId(null);
        setLiveQueue(null);
        return;
      }
      setQueueError(
        err instanceof Error ? err.message : 'Unable to fetch live queue status.'
      );
    } finally {
      if (showSpinner) setQueueLoading(false);
    }
  }, []);

  // Verify authenticated session with Supabase and listen for sign-in / sign-out
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthChecking(false);
      setAuthenticatedUserId(null);
      return;
    }

    let active = true;

    const init = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        setAuthenticatedUserId(user?.id ?? null);
      } catch {
        if (!active) return;
        setAuthenticatedUserId(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    void init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const uid = session?.user?.id ?? null;
      setAuthenticatedUserId(uid);
      if (!uid) {
        setBookings([]);
        setLiveQueue(null);
        setBookingsError(null);
        setQueueError(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Fetch authenticated patient's bookings whenever auth state changes
  useEffect(() => {
    if (authChecking) return;
    if (!authenticatedUserId) return;
    void loadBookings(true);
  }, [authChecking, authenticatedUserId, loadBookings]);

  // Fetch /api/my/bookings/[bookingId]/queue whenever the selected active booking changes
  useEffect(() => {
    if (!authenticatedUserId || !activeSelection) {
      setLiveQueue(null);
      setQueueError(null);
      return;
    }
    void loadLiveQueue(activeSelection.booking_id, true);
  }, [authenticatedUserId, activeSelection, loadLiveQueue]);

  // Real-time queue_states & own booking updates via Supabase Realtime
  const activeBookingId = liveQueue?.booking_id ?? null;
  const activeSessionDateId = liveQueue?.session_date_id ?? null;

  useEffect(() => {
    if (!authenticatedUserId || !activeBookingId || !activeSessionDateId) {
      setRealtimeConnected(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`patient-live-queue-${activeBookingId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_states',
          filter: `session_date_id=eq.${activeSessionDateId}`,
        },
        () => {
          void loadLiveQueue(activeBookingId, false);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bookings',
          filter: `id=eq.${activeBookingId}`,
        },
        () => {
          void loadLiveQueue(activeBookingId, false);
          void loadBookings(false);
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      setRealtimeConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [
    authenticatedUserId,
    activeBookingId,
    activeSessionDateId,
    loadLiveQueue,
    loadBookings,
  ]);

  const handleRefresh = async () => {
    await loadBookings(false);
    if (activeSelection) {
      await loadLiveQueue(activeSelection.booking_id, false);
      showToast({
        variant: 'info',
        title: 'Queue Refreshed',
        description: liveQueue
          ? `Now serving ${formatTokenNumber(liveQueue.current_token)}`
          : 'Synced latest live queue status.',
      });
    }
  };

  const handleConfirmCancel = async () => {
    if (!liveQueue || cancelling) return;
    setCancelling(true);
    try {
      await cancelMyBookingRequest(liveQueue.booking_id);
      setCancelModalOpen(false);
      showToast({
        variant: 'warning',
        title: `Token ${formatTokenNumber(liveQueue.token_number)} Cancelled`,
        description: 'Your slot has been released back to the clinic queue.',
      });
      await loadBookings(false);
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

  const bannerTheme = useMemo(
    () => (liveQueue ? getQueueBannerMeta(liveQueue) : null),
    [liveQueue]
  );

  const estWaitMins = liveQueue
    ? estimateBookingWaitMinutes(liveQueue.patients_ahead, 10)
    : 0;

  return (
    <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
      {/* Top Header Bar */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={realtimeConnected ? 'emerald' : 'teal'} dot pulse={realtimeConnected}>
                {realtimeConnected ? 'Real-Time Live Feed' : 'Live OPD Queue'}
              </Badge>
              <span className="text-xs text-slate-500">
                Patient Queue Status
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold text-slate-900 tracking-tight">
              Your Live Token &amp; Queue Position
            </h1>
          </div>

          {authenticatedUserId && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRefresh}
                disabled={bookingsLoading || queueLoading}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Refresh
              </Button>
              <Link href="/book">
                <Button
                  size="sm"
                  leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
                >
                  Book Doctor Token
                </Button>
              </Link>
            </div>
          )}
        </div>

        {/* Selector when patient has multiple active family bookings */}
        {authenticatedUserId && activeBookings.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
              Active Bookings:
            </span>
            {activeBookings.map((b) => {
              const isSelected = activeSelection?.booking_id === b.booking_id;
              return (
                <button
                  key={b.booking_id}
                  type="button"
                  onClick={() => setSelectedBookingId(b.booking_id)}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-mono-token font-bold">
                    {formatTokenNumber(b.token_number)}
                  </span>{' '}
                  · {b.patient_name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 1. Loading State */}
      {(authChecking || bookingsLoading) && (
        <QueueStatusSkeleton />
      )}

      {/* 2. Unauthenticated State */}
      {!authChecking && !authenticatedUserId && (
        <Card>
          <CardContent className="p-8 sm:p-10 text-center space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 mx-auto">
              <LogIn className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-slate-900">
                Sign in to view your live token
              </h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Verify your mobile number via OTP to see your booked token, patients
                ahead, and real-time queue updates securely.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-1">
              <Link href="/login">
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
      )}

      {/* 3. Bookings Error State */}
      {!authChecking && authenticatedUserId && !bookingsLoading && bookingsError && (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <AlertTriangle className="h-9 w-9 text-amber-500 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">
              Unable to load your bookings
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {bookingsError}
            </p>
            <div className="pt-1">
              <Button onClick={() => void loadBookings(true)} size="sm">
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 4. Empty State (No Active Booking) */}
      {!authChecking &&
        authenticatedUserId &&
        !bookingsLoading &&
        !bookingsError &&
        activeBookings.length === 0 && (
          <div className="space-y-6">
            <Card>
              <CardContent className="p-8 sm:p-10 text-center space-y-4">
                <Activity className="h-9 w-9 text-teal-600 mx-auto" />
                <div className="space-y-1.5">
                  <h2 className="text-xl font-bold text-slate-900">
                    No active bookings right now
                  </h2>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    You don&apos;t have an active appointment token in the live queue.
                    Book a doctor token online to track your turn in real time.
                  </p>
                </div>
                <div className="pt-1">
                  <Link href="/book">
                    <Button leftIcon={<CalendarPlus className="h-4 w-4" />}>
                      Book Doctor Token
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>

            {pastBookings.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Your Recent Bookings</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-slate-100 p-0">
                  {pastBookings.slice(0, 5).map((b) => {
                    const meta = LIVE_BOOKING_STATUS_META[b.booking_status];
                    return (
                      <div
                        key={b.booking_id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono-token font-bold rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-800 shrink-0">
                            {formatTokenNumber(b.token_number)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {b.doctor_name ?? 'Doctor'} · {b.clinic_name ?? 'Clinic'}
                            </p>
                            <p className="text-xs text-slate-500 truncate">
                              {b.patient_name}
                              {b.session_date ? ` · ${b.session_date}` : ''}
                              {b.session_name ? ` · ${b.session_name}` : ''}
                            </p>
                          </div>
                        </div>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            )}
          </div>
        )}

      {/* 5. Active Booking & Live Queue Details */}
      {!authChecking &&
        authenticatedUserId &&
        !bookingsLoading &&
        !bookingsError &&
        activeSelection && (
          <>
            {queueLoading && !liveQueue ? (
              <QueueStatusSkeleton />
            ) : queueError && !liveQueue ? (
              <Card>
                <CardContent className="p-8 text-center space-y-3">
                  <AlertTriangle className="h-9 w-9 text-amber-500 mx-auto" />
                  <h2 className="text-lg font-bold text-slate-900">
                    Could not load live queue details
                  </h2>
                  <p className="text-sm text-slate-500 max-w-md mx-auto">
                    {queueError}
                  </p>
                  <Button
                    size="sm"
                    onClick={() => void loadLiveQueue(activeSelection.booking_id, true)}
                  >
                    Retry
                  </Button>
                </CardContent>
              </Card>
            ) : (
              liveQueue &&
              bannerTheme && (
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
                            {LIVE_BOOKING_STATUS_META[liveQueue.booking_status].label}
                          </span>
                          <Badge
                            variant={
                              LIVE_BOOKING_STATUS_META[liveQueue.booking_status].variant
                            }
                            dot={liveQueue.booking_status === 'consulting'}
                            pulse={liveQueue.booking_status === 'consulting'}
                          >
                            {liveQueue.session_date}
                          </Badge>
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
                            <p className="font-mono-token text-3xl sm:text-4xl font-extrabold text-teal-300 mt-1">
                              {formatTokenNumber(liveQueue.current_token)}
                            </p>
                            <p className="text-xs text-slate-300 mt-1 truncate">
                              {liveQueue.clinic_name}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* 3 Key Metrics */}
                      <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 text-center">
                        <div className="p-2.5 sm:p-4">
                          <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                            {liveQueue.patients_ahead}
                          </p>
                          <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                            Ahead of You
                          </p>
                        </div>
                        <div className="p-2.5 sm:p-4">
                          <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-teal-700">
                            {liveQueue.booking_status === 'consulting'
                              ? 'Now'
                              : `~${estWaitMins}m`}
                          </p>
                          <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                            Est. Wait
                          </p>
                        </div>
                        <div className="p-2.5 sm:p-4">
                          <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                            {formatTokenNumber(liveQueue.next_token)}
                          </p>
                          <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">
                            Next Token
                          </p>
                        </div>
                      </div>

                      {/* Visit Progress */}
                      <div className="p-5 sm:p-6 space-y-5">
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Visit Progress
                          </p>
                          <div className="grid grid-cols-4 gap-2">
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

                        {/* Action Row */}
                        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleRefresh}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                          >
                            Refresh Queue
                          </Button>
                          <Link href="/book">
                            <Button
                              size="sm"
                              variant="secondary"
                              leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
                            >
                              New Booking
                            </Button>
                          </Link>

                          {['booked', 'waiting'].includes(liveQueue.booking_status) && (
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
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="h-12 w-12 rounded-2xl bg-teal-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                            <Stethoscope className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-base font-bold text-slate-900 truncate">
                              {liveQueue.doctor_name ?? 'Doctor'}
                            </p>
                            {liveQueue.doctor_specialization && (
                              <p className="text-xs font-semibold text-teal-700 truncate">
                                {liveQueue.doctor_specialization}
                              </p>
                            )}
                            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                              {liveQueue.clinic_name ?? 'Clinic'}
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right text-xs text-slate-500 shrink-0">
                          <p className="font-semibold text-slate-800">
                            {liveQueue.session_name ?? 'OPD Session'}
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
                  </div>

                  {/* Right: Authenticated Patient Booking & Privacy-Safe Live Summary (5 cols) */}
                  <div className="lg:col-span-5">
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between gap-2">
                        <div>
                          <CardTitle>Booking &amp; Queue Summary</CardTitle>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Live counter from verified clinic queue
                          </p>
                        </div>
                        <Badge variant={realtimeConnected ? 'emerald' : 'slate'} dot>
                          {realtimeConnected ? 'Realtime' : 'Synced'}
                        </Badge>
                      </CardHeader>

                      <CardContent className="p-5 space-y-4">
                        <dl className="divide-y divide-slate-100 text-sm">
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Patient</dt>
                            <dd className="font-semibold text-slate-900 text-right">
                              {liveQueue.patient_name}
                            </dd>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Your Token</dt>
                            <dd className="font-mono-token font-bold text-slate-900">
                              {formatTokenNumber(liveQueue.token_number)}
                            </dd>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Booking Type</dt>
                            <dd className="capitalize font-medium text-slate-800">
                              {liveQueue.booking_type.replace('_', '-')}
                            </dd>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Session Date</dt>
                            <dd className="font-medium text-slate-800">
                              {liveQueue.session_date}
                            </dd>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Now Serving</dt>
                            <dd className="font-mono-token font-bold text-teal-700">
                              {formatTokenNumber(liveQueue.current_token)}
                            </dd>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Next Token Issued</dt>
                            <dd className="font-mono-token font-bold text-slate-900">
                              {formatTokenNumber(liveQueue.next_token)}
                            </dd>
                          </div>
                          <div className="py-2.5 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Active Ahead</dt>
                            <dd className="font-mono-token font-bold text-slate-900">
                              {liveQueue.patients_ahead}
                            </dd>
                          </div>
                        </dl>

                        <div className="rounded-2xl border border-teal-100 bg-teal-50/70 p-3.5 flex items-start gap-2.5 text-xs text-teal-900">
                          <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
                          <p className="leading-relaxed">
                            Only your own booking details and live queue position are
                            accessible here. Other patients&apos; names and contact
                            details remain private under PostgreSQL RLS.
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              )
            )}
          </>
        )}

      {/* Cancel Confirmation Modal */}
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
            with {liveQueue?.doctor_name ?? 'this doctor'}?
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

export default function PatientStatusClient() {
  return (
    <Suspense fallback={<QueueStatusSkeleton />}>
      <PatientStatusContent />
    </Suspense>
  );
}
