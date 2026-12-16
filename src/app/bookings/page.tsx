'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { User } from '@supabase/supabase-js';
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  Clock,
  LogIn,
  MapPin,
  RefreshCw,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { dataService } from '@/lib/services/dataService';
import { useAppState } from '@/context/AppStateContext';
import {
  confirmedPatientPhone,
  createEmptyPatientHistory,
  ensureAuthenticatedProfile,
  isPatientAccountRole,
  mergeGuestBookings,
  syncGuestBrowserProfileData,
  type PatientHistory,
} from '@/lib/bookings/patient-history';
import {
  ApiRequestError,
  cancelMyBookingRequest,
  fetchMyBookings,
  formatTokenNumber,
  LIVE_BOOKING_STATUS_META,
  loadGuestBookingPassesLocal,
  selectActiveBookings,
  selectPastBookings,
  type PatientBookingSummary,
} from '@/lib/bookings/patient-queue';
import { formatTime12h } from '@/lib/utils';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/ToastProvider';
import { BookingListSkeleton } from '@/components/ui/Skeleton';

export default function MyBookingsPage() {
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

  const signedIn = isMockMode ? Boolean(currentUser) : Boolean(user);
  const isPatientUser = Boolean(
    signedIn && effectiveProfile && isPatientAccountRole(effectiveProfile.role)
  );
  const nonPatientPortalHref =
    effectiveProfile?.role === 'super_admin' ? '/super-admin' : '/clinicdashboard';

  // A change of account must discard the previous history, including in-flight loads.
  return (
    <BookingHistory
      key={`${user?.id ?? currentUser?.id}:${confirmedPhone}:${isPatientUser}`}
      signedIn={signedIn}
      isPatientUser={isPatientUser}
      nonPatientPortalHref={nonPatientPortalHref}
      authChecking={authChecking || !isHydrated}
      confirmedPhone={confirmedPhone}
    />
  );
}

function BookingHistory({
  signedIn,
  isPatientUser,
  nonPatientPortalHref,
  authChecking,
  confirmedPhone,
}: {
  signedIn: boolean;
  isPatientUser: boolean;
  nonPatientPortalHref: string;
  authChecking: boolean;
  confirmedPhone: string | null;
}) {
  const { showToast } = useToast();
  const [expired, setExpired] = useState(false);
  const authenticated = signedIn && isPatientUser && !expired;
  const [history, setHistory] = useState<PatientHistory>(() =>
    createEmptyPatientHistory()
  );
  const { bookings, guestIds, unavailableCount } = history;
  const [loading, setLoading] = useState(signedIn && isPatientUser);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const activeBookings = useMemo(() => selectActiveBookings(bookings), [bookings]);
  const pastBookings = useMemo(() => selectPastBookings(bookings), [bookings]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchMyBookings();
      const passes = confirmedPhone ? loadGuestBookingPassesLocal() : [];
      setHistory(await mergeGuestBookings(list, confirmedPhone, passes));
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setExpired(true);
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load your bookings.');
    } finally {
      setLoading(false);
    }
  }, [confirmedPhone]);

  useEffect(() => {
    if (authChecking || !authenticated) return;
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authChecking, authenticated, load]);

  const handleCancel = async (booking: PatientBookingSummary) => {
    if (cancellingId || guestIds.has(booking.booking_id)) return;
    setCancellingId(booking.booking_id);
    try {
      await cancelMyBookingRequest(booking.booking_id);
      showToast({
        variant: 'warning',
        title: `Token ${formatTokenNumber(booking.token_number)} Cancelled`,
        description: 'Your slot has been released back to the clinic.',
      });
      await load();
    } catch (err) {
      showToast({
        variant: 'warning',
        title: 'Cancellation Failed',
        description: err instanceof Error ? err.message : 'Could not cancel booking.',
      });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#EEF2F6]">
      <PublicNavbar />

      <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Badge variant="teal" dot>
              Authenticated Patient History
            </Badge>
            <h1 className="mt-1.5 text-2xl font-extrabold text-slate-900 tracking-tight">
              My Bookings
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              View your active and past OPD token reservations.
            </p>
          </div>

          {authenticated && (
            <div className="w-full sm:w-auto grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => void load()}
                disabled={loading}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Refresh
              </Button>
              <Link href="/book" className="w-full sm:w-auto">
                <Button size="sm" className="w-full sm:w-auto" leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}>
                  Book Doctor Token
                </Button>
              </Link>
            </div>
          )}
        </div>

        {(authChecking || loading) && (
          <BookingListSkeleton />
        )}

        {!authChecking && !signedIn && (
          <Card>
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <LogIn className="h-9 w-9 text-teal-600 mx-auto" />
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-slate-900">
                  Sign in to view your bookings
                </h2>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Authenticate with your mobile OTP to access your active and past
                  clinic tokens.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row justify-center gap-3">
                <Link href="/login?next=/bookings">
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

        {!authChecking && signedIn && !isPatientUser && (
          <Card>
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <CalendarDays className="h-9 w-9 text-teal-600 mx-auto" />
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-slate-900">
                  Patient account required
                </h2>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Personal booking history is only available when signed in with a
                  patient account.
                </p>
              </div>
              <div className="flex justify-center">
                <Link href={nonPatientPortalHref}>
                  <Button>Open Your Workspace</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {!authChecking && signedIn && isPatientUser && !authenticated && (
          <Card>
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <LogIn className="h-9 w-9 text-teal-600 mx-auto" />
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-slate-900">
                  Session expired — sign in again
                </h2>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Please verify your mobile OTP again to view your bookings.
                </p>
              </div>
              <div className="flex justify-center">
                <Link href="/login?next=/bookings">
                  <Button>Sign In with Mobile OTP</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {!authChecking && authenticated && !loading && error && (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <AlertTriangle className="h-9 w-9 text-amber-500 mx-auto" />
              <h2 className="text-lg font-bold text-slate-900">
                Unable to load bookings
              </h2>
              <p className="text-sm text-slate-500">{error}</p>
              <Button size="sm" onClick={() => void load()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {!authChecking && authenticated && !loading && !error && unavailableCount > 0 && (
          <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            Some guest bookings saved in this browser could not be verified. Refresh to try again.
          </p>
        )}

        {!authChecking && authenticated && !loading && !error && bookings.length === 0 && !unavailableCount && (
          <Card>
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <CalendarDays className="h-9 w-9 text-teal-600 mx-auto" />
              <div className="space-y-1.5">
                <h2 className="text-xl font-bold text-slate-900">No bookings yet</h2>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  You haven&apos;t reserved any clinic tokens yet. Book an appointment
                  to track your live queue turn.
                </p>
              </div>
              <Link href="/book">
                <Button leftIcon={<CalendarPlus className="h-4 w-4" />}>
                  Book Doctor Token
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {!authChecking && authenticated && !loading && !error && bookings.length > 0 && (
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Active Bookings ({activeBookings.length})</CardTitle>
                <Link href="/status">
                  <Button variant="ghost" size="sm" leftIcon={<Activity className="h-3.5 w-3.5" />}>
                    Open My Queue
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100 p-0">
                {activeBookings.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm text-slate-500">
                      No active bookings in the live queue right now.
                    </p>
                    <Link href="/book">
                      <Button size="sm">Book Doctor Token</Button>
                    </Link>
                  </div>
                ) : (
                  activeBookings.map((b) => {
                    const meta = LIVE_BOOKING_STATUS_META[b.booking_status];
                    return (
                      <div
                        key={b.booking_id}
                        className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-token font-extrabold rounded-lg bg-teal-600 text-white px-2.5 py-1 text-xs">
                              {formatTokenNumber(b.token_number)}
                            </span>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            {guestIds.has(b.booking_id) && <Badge>Guest · this browser</Badge>}
                            <span className="text-xs font-semibold text-slate-700">
                              {b.patient_name}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            <Stethoscope className="h-4 w-4 text-teal-600 shrink-0" />
                            <span>{b.doctor_name ?? 'Doctor'}</span>
                            {b.doctor_specialization && (
                              <span className="text-xs font-medium text-teal-700">
                                · {b.doctor_specialization}
                              </span>
                            )}
                          </p>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" />
                              {b.clinic_name ?? 'Clinic'}
                            </span>
                            {b.session_date && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-slate-400" />
                                {b.session_date}
                                {b.start_time && b.end_time
                                  ? ` · ${formatTime12h(b.start_time)} – ${formatTime12h(b.end_time)}`
                                  : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="w-full md:w-auto flex flex-wrap items-center gap-2 shrink-0">
                          <Link href={`/status?booking=${b.booking_id}`} className="flex-1 md:flex-initial">
                            <Button size="sm" className="w-full md:w-auto" leftIcon={<Activity className="h-3.5 w-3.5" />}>
                              Track Queue
                            </Button>
                          </Link>
                          {!guestIds.has(b.booking_id) && ['booked', 'waiting'].includes(b.booking_status) && (
                            <Button
                              size="sm"
                              variant="outline"
                              isLoading={cancellingId === b.booking_id}
                              onClick={() => void handleCancel(b)}
                              leftIcon={<XCircle className="h-3.5 w-3.5 text-rose-600" />}
                              className="flex-1 md:flex-initial text-rose-600 border-rose-200 hover:bg-rose-50"
                            >
                              Cancel
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {pastBookings.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Past Bookings ({pastBookings.length})</CardTitle>
                </CardHeader>
                <CardContent className="divide-y divide-slate-100 p-0">
                  {pastBookings.map((b) => {
                    const meta = LIVE_BOOKING_STATUS_META[b.booking_status];
                    return (
                      <div
                        key={b.booking_id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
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
                              {guestIds.has(b.booking_id) && ' · Guest on this browser'}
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
      </main>

      <PublicFooter />
    </div>
  );
}
