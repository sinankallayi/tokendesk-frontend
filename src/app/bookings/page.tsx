'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  LogIn,
  RefreshCw,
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
  loadGuestBookingPassesLocal,
  selectActiveBookings,
  selectPastBookings,
  type PatientBookingSummary,
} from '@/lib/bookings/patient-queue';
import { ActiveTicket, PastVisit } from './BookingTicket';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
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
  const [cancelTarget, setCancelTarget] = useState<PatientBookingSummary | null>(null);
  const cancelDialog = useRef<HTMLDialogElement>(null);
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
    cancelDialog.current?.close();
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
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-7 px-4 py-7 sm:px-6 sm:py-12 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">My Bookings</h1>
          {authenticated && (
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => void load()} disabled={loading || !!cancellingId || authChecking}
                leftIcon={<RefreshCw className={loading ? 'h-4 w-4 motion-safe:animate-spin' : 'h-4 w-4'} />}>
                Refresh
              </Button>
              <Link href="/book" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-bold text-white transition-colors hover:bg-teal-800 sm:min-h-10">
                <CalendarPlus className="h-4 w-4" /> Book token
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
                  For a guest booking, sign in on the same browser with the mobile number you used to book.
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

        {!authChecking && authenticated && !loading && !error && (
          <>
            {bookings.length === 0 && !unavailableCount && (
              <section className="rounded-3xl border border-slate-200 bg-white px-5 py-12 text-center shadow-sm shadow-slate-900/5">
                <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-teal-50 text-teal-700 ring-8 ring-teal-50/50">
                  <CalendarDays className="h-8 w-8" />
                </div>
                <h2 className="text-xl font-extrabold">No bookings on this account</h2>
                <p className="mt-2 text-sm text-slate-600">Your active tokens and past visits will appear here.</p>
              </section>
            )}

            {activeBookings.length > 0 && (
              <section className="space-y-4" aria-labelledby="active-visits">
                <h2 id="active-visits" className="flex items-center gap-2 text-lg font-extrabold">
                  Active bookings
                  <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-sm text-teal-900">{activeBookings.length}</span>
                </h2>
                {activeBookings.map((booking) => (
                  <ActiveTicket key={booking.booking_id} booking={booking}
                    guest={guestIds.has(booking.booking_id)}
                    cancelling={!!cancellingId}
                    onCancel={() => {
                      setCancelTarget(booking);
                      cancelDialog.current?.showModal();
                    }}
                  />
                ))}
              </section>
            )}

            {pastBookings.length > 0 && (
              <section className="space-y-4" aria-labelledby="past-visits">
                <h2 id="past-visits" className="flex items-center gap-2 text-lg font-extrabold">
                  Past bookings
                  <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-sm text-slate-700">{pastBookings.length}</span>
                </h2>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm shadow-slate-900/5">
                  {pastBookings.map((booking) => (
                    <PastVisit key={booking.booking_id} booking={booking} guest={guestIds.has(booking.booking_id)} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        <dialog ref={cancelDialog} aria-labelledby="cancel-title" onClose={() => setCancelTarget(null)}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50">
          <h2 id="cancel-title" className="text-xl font-extrabold">Cancel token {formatTokenNumber(cancelTarget?.token_number)}?</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            This will release the slot for {cancelTarget?.patient_name} at {cancelTarget?.clinic_name || 'the clinic'}. This cannot be undone.
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => cancelDialog.current?.close()}>Keep booking</Button>
            <Button variant="danger" disabled={!cancelTarget || loading || !authenticated}
              onClick={() => cancelTarget && void handleCancel(cancelTarget)}>Cancel booking</Button>
          </div>
        </dialog>
      </main>

      <PublicFooter />
    </div>
  );
}
