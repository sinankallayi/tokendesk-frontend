'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { validateOtpCode } from '@/lib/auth/phone';
import {
  activateApprovedClinicRequest,
  claimApprovedGuestApplicationRequest,
  fetchMyClinicApplications,
  getClinicApplicationHeadline,
  getRegisterClinicHref,
  isClinicApproved,
  isClinicAwaitingOtpActivation,
  resubmitGuestClinicApplicationRequest,
  resubmitRejectedClinicRequest,
  type BackendClinicRecord,
} from '@/lib/clinics/clinic-approval';
import { dataService } from '@/lib/services/dataService';
import { isDashboardRole } from '@/types/database';
import { OtpInput } from '@/components/auth/OtpInput';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { PublicPageSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/ToastProvider';

function phonesMatchDigits(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = (left ?? '').replace(/\D/g, '');
  const b = (right ?? '').replace(/\D/g, '');
  if (!a || !b) return false;
  return a === b || (a.length === 10 && b === `91${a}`) || (b.length === 10 && a === `91${b}`);
}

function ClinicStatusContent() {
  const searchParams = useSearchParams();
  // Legacy guest links may still carry ?application=&token=; they are never
  // used for authorization anymore — scrubbed from the URL below and ignored.
  const legacyApplicationId = searchParams.get('application');
  const legacyToken = searchParams.get('token');
  const requestedClinicId = searchParams.get('clinic');
  const { currentUser, isHydrated, refreshCurrentProfile } = useAppState();
  const { showToast } = useToast();

  const [clinics, setClinics] = useState<BackendClinicRecord[]>([]);
  const [selectedClinicId, setSelectedClinicId] = useState<string | null>(
    requestedClinicId
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Post-approval OTP activation state
  const [otpSent, setOtpSent] = useState(false);
  const [otpChannelType, setOtpChannelType] = useState<'sms' | 'phone_change'>('sms');
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isActivatingOtp, setIsActivatingOtp] = useState(false);

  // Resubmission fields (no HTML required constraints)
  const [clinicName, setClinicName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminMobileNumber, setAdminMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [isResubmitting, setIsResubmitting] = useState(false);
  const [resubmitError, setResubmitError] = useState<string | null>(null);

  // Scrub legacy guest-token parameters from the URL (login-first flow no
  // longer uses tracking tokens; never persist or act on them).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!legacyToken && !legacyApplicationId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('token');
    url.searchParams.delete('application');
    const scrubbed = `${url.pathname}${url.search ? `?${url.search}` : ''}${url.hash}`;
    window.history.replaceState({}, '', scrubbed);
  }, [legacyToken, legacyApplicationId]);

  useEffect(() => {
    if (
      !dataService.isMockMode() &&
      isHydrated &&
      currentUser &&
      isDashboardRole(currentUser.role) &&
      typeof window !== 'undefined'
    ) {
      window.location.replace(
        currentUser.role === 'super_admin' ? '/super-admin' : '/clinicdashboard'
      );
    }
  }, [isHydrated, currentUser]);

  const loadApplications = useCallback(
    async (refresh = false) => {
      if (refresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setLoadError(null);

      try {
        // Login-first: only the signed-in user's own applications (or all
        // of them for a Super Admin) are ever loaded — no guest token path.
        if (!currentUser) {
          setClinics([]);
          return;
        }

        const list = await fetchMyClinicApplications();
        setClinics(list);
        if (list.length > 0) {
          const match =
            (requestedClinicId && list.find((item) => item.id === requestedClinicId)) ||
            (selectedClinicId && list.find((item) => item.id === selectedClinicId)) ||
            list[0];
          setSelectedClinicId(match.id);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to check clinic application status.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [requestedClinicId, currentUser, selectedClinicId]
  );

  useEffect(() => {
    if (!isHydrated) return;
    const timer = window.setTimeout(() => {
      void loadApplications(false);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, currentUser?.id, currentUser?.role]);

  const selectedClinic = useMemo(() => {
    if (clinics.length === 0) return null;
    if (selectedClinicId) {
      const found = clinics.find((c) => c.id === selectedClinicId);
      if (found) return found;
    }
    return clinics[0];
  }, [clinics, selectedClinicId]);

  useEffect(() => {
    if (!selectedClinic) return;
    const timer = window.setTimeout(() => {
      setClinicName(selectedClinic.clinic_name ?? '');
      setPhoneNumber(selectedClinic.phone_number ?? '');
      setAdminFullName(selectedClinic.owner?.full_name ?? '');
      setAdminMobileNumber(
        selectedClinic.admin_mobile_number ?? selectedClinic.phone_number ?? ''
      );
      setEmail(selectedClinic.email ?? '');
      setAddress(selectedClinic.address ?? '');
      setCity(selectedClinic.city ?? '');
      setStateName(selectedClinic.state ?? '');
      setResubmitError(null);
      setOtpSent(false);
      setOtpCode('');
      setOtpError(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedClinic]);

  const handleSendActivationOtp = async () => {
    if (!selectedClinic) return;
    const targetPhone =
      selectedClinic.admin_mobile_number?.trim() || selectedClinic.phone_number;
    if (!targetPhone) {
      setOtpError('No clinic admin mobile number is on file for this application.');
      return;
    }

    setIsSendingOtp(true);
    setOtpError(null);
    try {
      if (selectedClinic.record_type === 'application') {
        const res = await dataService.sendGuestClinicApplicationOtp({
          adminMobile: targetPhone,
          adminFullName: selectedClinic.owner?.full_name ?? undefined,
        });
        if (!res.sent) {
          setOtpError(res.error ?? 'Failed to dispatch verification OTP.');
          return;
        }
        setOtpChannelType('sms');
        setOtpSent(true);
        setOtpCode('');
        showToast({
          variant: 'info',
          title: 'Verification OTP Sent',
          description: `Enter the 6-digit code sent to ${res.normalizedPhone ?? targetPhone}.`,
        });
        return;
      }

      const res = await dataService.sendClinicAdminActivationOtp(targetPhone);
      if (!res.sent) {
        setOtpError(res.error ?? 'Failed to dispatch verification OTP.');
        return;
      }
      setOtpChannelType(res.channelType ?? 'phone_change');
      setOtpSent(true);
      setOtpCode('');
      showToast({
        variant: 'info',
        title: 'Verification OTP Sent',
        description: `Enter the 6-digit code sent to ${res.normalizedPhone ?? targetPhone}.`,
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyAndActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClinic) return;
    const targetPhone =
      selectedClinic.admin_mobile_number?.trim() || selectedClinic.phone_number;
    const codeCheck = validateOtpCode(otpCode);
    if (!codeCheck.ok) {
      setOtpError(codeCheck.error);
      return;
    }

    setIsActivatingOtp(true);
    setOtpError(null);
    try {
      if (selectedClinic.record_type === 'application') {
        const otpRes = await dataService.verifyGuestClinicApplicationOtp({
          adminMobile: targetPhone,
          token: codeCheck.token,
        });
        if (!otpRes.verified) {
          setOtpError(otpRes.error ?? 'Invalid or expired OTP code.');
          return;
        }

        const activatedClinic = await claimApprovedGuestApplicationRequest(selectedClinic.id);
        await refreshCurrentProfile();
        setClinics([
          {
            ...activatedClinic,
            record_type: 'clinic',
            claimed_clinic_id: activatedClinic.id,
          },
        ]);
        setSelectedClinicId(activatedClinic.id);
        showToast({
          variant: 'success',
          title: 'Clinic Activated!',
          description: `${activatedClinic.clinic_name} is now live and your Clinic Owner workspace is unlocked.`,
        });
        if (typeof window !== 'undefined') {
          window.location.replace('/clinicdashboard');
        }
        return;
      }

      const otpRes = await dataService.verifyClinicAdminActivationOtp({
        adminMobile: targetPhone,
        token: codeCheck.token,
        channelType: otpChannelType,
      });

      if (!otpRes.verified) {
        setOtpError(otpRes.error ?? 'Invalid or expired OTP code.');
        return;
      }

      const activatedClinic = await activateApprovedClinicRequest(selectedClinic.id);
      await refreshCurrentProfile();
      setClinics((prev) =>
        prev.map((c) => (c.id === activatedClinic.id ? activatedClinic : c))
      );
      showToast({
        variant: 'success',
        title: 'Clinic Activated!',
        description: `${activatedClinic.clinic_name} is now live and your Clinic Owner workspace is unlocked.`,
      });
      if (typeof window !== 'undefined') {
        window.location.replace('/clinicdashboard');
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to complete OTP activation for this clinic.';
      setOtpError(message);
      showToast({
        variant: 'error',
        title: 'Activation Failed',
        description: message,
      });
    } finally {
      setIsActivatingOtp(false);
    }
  };

  const handleCopyBookingLink = () => {
    if (!selectedClinic || !isClinicApproved(selectedClinic)) return;
    const bookingClinicId = selectedClinic.claimed_clinic_id ?? selectedClinic.id;
    const url = `${window.location.origin}/book?clinic=${bookingClinicId}`;
    navigator.clipboard?.writeText(url);
    showToast({
      variant: 'info',
      title: 'Patient Booking URL Copied',
      description: url,
    });
  };

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClinic) return;

    setIsResubmitting(true);
    setResubmitError(null);

    try {
      if (selectedClinic.record_type === 'application') {
        // Authenticated resubmission: the RPC authorizes via the session
        // (applicant / verified admin mobile / super admin) — no token.
        await resubmitGuestClinicApplicationRequest(selectedClinic.id, {
          clinic_name: clinicName.trim() || selectedClinic.clinic_name,
          phone_number: phoneNumber.trim() || selectedClinic.phone_number,
          admin_full_name:
            adminFullName.trim() || selectedClinic.owner?.full_name || 'Clinic Administrator',
          admin_mobile_number:
            adminMobileNumber.trim() ||
            selectedClinic.admin_mobile_number ||
            selectedClinic.phone_number,
          clinic_email: email.trim() || selectedClinic.email,
          address: address.trim() || selectedClinic.address,
          city: city.trim() || selectedClinic.city,
          state: stateName.trim() || selectedClinic.state,
        });
        const refreshed = await fetchMyClinicApplications();
        setClinics(refreshed);
        setSelectedClinicId(
          refreshed.find((item) => item.id === selectedClinic.id)?.id ??
            refreshed[0]?.id ??
            selectedClinic.id
        );
        showToast({
          variant: 'success',
          title: 'Application Resubmitted',
          description: 'Your clinic application is back under Super Admin review.',
        });
        return;
      }

      const updated = await resubmitRejectedClinicRequest(selectedClinic.id, {
        clinic_name: clinicName.trim() || selectedClinic.clinic_name,
        phone_number: phoneNumber.trim() || selectedClinic.phone_number,
        admin_mobile_number:
          adminMobileNumber.trim() ||
          selectedClinic.admin_mobile_number ||
          selectedClinic.phone_number,
        email: email.trim() || selectedClinic.email,
        address: address.trim() || selectedClinic.address,
        city: city.trim() || selectedClinic.city,
        state: stateName.trim() || selectedClinic.state,
      });

      setClinics((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showToast({
        variant: 'success',
        title: 'Application Resubmitted',
        description: 'Your clinic application is back under Super Admin review.',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to resubmit clinic application.';
      setResubmitError(message);
      showToast({
        variant: 'error',
        title: 'Resubmission Failed',
        description: message,
      });
    } finally {
      setIsResubmitting(false);
    }
  };

  const approved = isClinicApproved(selectedClinic);
  const awaitingOtp = isClinicAwaitingOtpActivation(selectedClinic);
  const bookingTargetId = selectedClinic
    ? selectedClinic.claimed_clinic_id ?? selectedClinic.id
    : '';

  const handleClaimWithActiveSession = async () => {
    if (!selectedClinic || selectedClinic.record_type !== 'application') return;
    setIsActivatingOtp(true);
    setOtpError(null);
    try {
      const activatedClinic = await claimApprovedGuestApplicationRequest(selectedClinic.id);
      await refreshCurrentProfile();
      setClinics([
        {
          ...activatedClinic,
          record_type: 'clinic',
          claimed_clinic_id: activatedClinic.id,
        },
      ]);
      setSelectedClinicId(activatedClinic.id);
      showToast({
        variant: 'success',
        title: 'Clinic Activated!',
        description: `${activatedClinic.clinic_name} is now live and your Clinic Owner workspace is unlocked.`,
      });
      if (typeof window !== 'undefined') {
        window.location.replace('/clinicdashboard');
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to activate clinic with current session. Please verify OTP below.';
      setOtpError(message);
    } finally {
      setIsActivatingOtp(false);
    }
  };

  const sessionMatchesAdminMobile = Boolean(
    currentUser &&
      selectedClinic?.record_type === 'application' &&
      phonesMatchDigits(
        currentUser.mobile_number || currentUser.phone,
        selectedClinic.admin_mobile_number || selectedClinic.phone_number
      )
  );

  return (
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">

      <main className="flex-1 mx-auto max-w-4xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Badge variant="teal">Clinic Onboarding Review</Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              Clinic Application Status
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Track Super Admin verification and verify your admin mobile OTP after approval to activate.
            </p>
          </div>

          {currentUser && (
            <Button
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => void loadApplications(true)}
              isLoading={isRefreshing}
              leftIcon={<RefreshCw className="h-4 w-4" />}
            >
              Check Status
            </Button>
          )}
        </div>

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading clinic application status"
            className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-2 flex-1">
                <Skeleton className="h-6 w-60 max-w-full" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              <Skeleton className="h-7 w-32 rounded-full" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
            <span className="sr-only">Checking your clinic application status</span>
          </div>
        ) : loadError ? (
          <div className="rounded-3xl border border-rose-200 bg-white p-6 sm:p-8 space-y-4 shadow-sm">
            <div className="flex items-start gap-3 text-rose-700">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold">Could not load clinic application</h2>
                <p className="text-sm text-rose-600 mt-1">{loadError}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadApplications(true)}
                isLoading={isRefreshing}
              >
                Try Again
              </Button>
              <Link href={getRegisterClinicHref(Boolean(currentUser))}>
                <Button variant="outline" size="sm">
                  Submit New Application
                </Button>
              </Link>
            </div>
          </div>
        ) : !selectedClinic ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <Building2 className="h-10 w-10 text-slate-400 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900">
                No clinic application found
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Submit your clinic registration form or sign in with your verified mobile OTP to
                manage an activated clinic.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Link href={getRegisterClinicHref(Boolean(currentUser))}>
                <Button size="md" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  Register Clinic Now
                </Button>
              </Link>
              {!currentUser && (
                <Link href="/login?next=/clinic-status">
                  <Button variant="outline" size="md">
                    Sign In
                  </Button>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {clinics.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {clinics.map((clinic) => {
                  const active = clinic.id === selectedClinic.id;
                  return (
                    <button
                      key={clinic.id}
                      type="button"
                      onClick={() => setSelectedClinicId(clinic.id)}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-all ${
                        active
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {clinic.clinic_name} ({clinic.approval_status})
                    </button>
                  );
                })}
              </div>
            )}

            {/* Status Hero Card */}
            <div
              className={`rounded-3xl border bg-white p-6 sm:p-8 shadow-sm space-y-5 ${
                approved
                  ? 'border-emerald-200'
                  : awaitingOtp
                  ? 'border-teal-200'
                  : selectedClinic.approval_status === 'rejected'
                  ? 'border-rose-200'
                  : 'border-amber-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                      approved
                        ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                        : awaitingOtp
                        ? 'bg-teal-50 text-teal-600 border-teal-200'
                        : selectedClinic.approval_status === 'rejected'
                        ? 'bg-rose-50 text-rose-600 border-rose-200'
                        : 'bg-amber-50 text-amber-600 border-amber-200'
                    }`}
                  >
                    {approved ? (
                      <CheckCircle2 className="h-6 w-6" />
                    ) : awaitingOtp ? (
                      <KeyRound className="h-6 w-6" />
                    ) : selectedClinic.approval_status === 'rejected' ? (
                      <AlertTriangle className="h-6 w-6" />
                    ) : (
                      <Clock className="h-6 w-6" />
                    )}
                  </div>
                  <div>
                    <Badge
                      variant={
                        approved
                          ? 'emerald'
                          : awaitingOtp
                          ? 'teal'
                          : selectedClinic.approval_status === 'rejected'
                          ? 'rose'
                          : 'amber'
                      }
                    >
                      {awaitingOtp
                        ? 'APPROVED — OTP REQUIRED'
                        : selectedClinic.approval_status.toUpperCase()}
                    </Badge>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1.5">
                      {getClinicApplicationHeadline(selectedClinic)}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">
                      {approved
                        ? 'Your clinic has been approved by a Super Admin, verified via OTP, and is now active for doctor setup, sessions, and online token bookings.'
                        : awaitingOtp
                        ? 'Super Admin approved your application. Complete OTP verification of your registered clinic admin mobile number below to create your clinic workspace and assign the Clinic Owner role.'
                        : selectedClinic.approval_status === 'rejected'
                        ? 'Review the Super Admin feedback below, update any details if needed, and resubmit your application.'
                        : 'Your application is queued for Super Admin verification. Clinic creation, role assignment, and patient bookings remain locked until approval and admin OTP verification.'}
                    </p>
                  </div>
                </div>
              </div>

              {selectedClinic.approval_status === 'pending' && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3 text-xs text-amber-900">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <p className="leading-relaxed">
                    <strong>Locked until approval &amp; OTP verification:</strong> Adding
                    doctors, configuring OPD sessions, accepting bookings, and publishing a
                    public booking URL remain disabled while your application status is{' '}
                    <code>pending</code>.
                  </p>
                </div>
              )}

              {awaitingOtp && (
                <form
                  onSubmit={handleVerifyAndActivate}
                  className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                        Step 2: Admin Mobile OTP Verification
                      </p>
                      <p className="text-sm font-semibold text-slate-900 mt-0.5">
                        Registered Admin Mobile:{' '}
                        <span className="font-mono-token text-teal-900">
                          {selectedClinic.admin_mobile_number || selectedClinic.phone_number}
                        </span>
                      </p>
                    </div>
                      <Button
                        type="button"
                        variant={otpSent ? 'outline' : 'primary'}
                        size="sm"
                        isLoading={isSendingOtp}
                        onClick={() => void handleSendActivationOtp()}
                      >
                        {otpSent ? 'Resend OTP' : 'Send Verification OTP'}
                      </Button>
                    </div>

                    {sessionMatchesAdminMobile && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-emerald-900">
                          Your active OTP session matches the registered admin mobile{' '}
                          <strong className="font-mono-token">
                            {selectedClinic.admin_mobile_number || selectedClinic.phone_number}
                          </strong>
                          . You can activate your workspace right away.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          isLoading={isActivatingOtp}
                          onClick={() => void handleClaimWithActiveSession()}
                          leftIcon={<ShieldCheck className="h-4 w-4" />}
                          className="shrink-0"
                        >
                          Activate Clinic Workspace
                        </Button>
                      </div>
                    )}

                  {otpError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                      {otpError}
                    </div>
                  )}

                  {otpSent && (
                    <div className="space-y-4 pt-1 border-t border-teal-200/70">
                      <div>
                        <p className="text-xs font-semibold text-slate-700 mb-2">
                          Enter the 6-digit OTP sent to{' '}
                          <span className="font-mono-token">
                            {selectedClinic.admin_mobile_number || selectedClinic.phone_number}
                          </span>
                        </p>
                        <OtpInput
                          value={otpCode}
                          onChange={setOtpCode}
                          disabled={isActivatingOtp}
                        />
                      </div>

                      <Button
                        type="submit"
                        size="md"
                        isLoading={isActivatingOtp}
                        leftIcon={<ShieldCheck className="h-4 w-4" />}
                      >
                        Verify OTP &amp; Activate Clinic
                      </Button>
                    </div>
                  )}
                </form>
              )}

              {selectedClinic.approval_status === 'rejected' && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-rose-800">
                    Super Admin Rejection Reason
                  </p>
                  <p className="text-sm font-medium text-rose-900">
                    {selectedClinic.rejection_reason ||
                      'No detailed rejection reason was provided.'}
                  </p>
                </div>
              )}

              {/* Submitted Clinic & Admin Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" /> Clinic Name
                  </p>
                  <p className="font-bold text-slate-900 mt-0.5">{selectedClinic.clinic_name}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" /> Clinic / Admin Mobile
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {selectedClinic.admin_mobile_number || selectedClinic.phone_number}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5 break-all">
                    {selectedClinic.email || 'Not provided'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" /> Location
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {[selectedClinic.address, selectedClinic.city, selectedClinic.state]
                      .filter(Boolean)
                      .join(', ') || 'Not provided'}
                  </p>
                </div>
              </div>

              {approved && (
                <div className="space-y-4 pt-1">
                  <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                        Public Patient Booking URL
                      </p>
                      <p className="font-mono-token text-xs text-teal-900 mt-0.5 break-all">
                        /book?clinic={bookingTargetId}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleCopyBookingLink}
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                    >
                      Copy Booking URL
                    </Button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <Link href="/clinicdashboard/doctors" className="flex-1">
                      <Button
                        size="lg"
                        className="w-full"
                        leftIcon={<Stethoscope className="h-4 w-4" />}
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        Manage Doctors & Sessions
                      </Button>
                    </Link>
                    <Link href="/clinicdashboard">
                      <Button variant="outline" size="lg" className="w-full sm:w-auto">
                        Open Clinic Dashboard
                      </Button>
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Resubmission Form when Rejected */}
            {selectedClinic.approval_status === 'rejected' && (
              <form
                onSubmit={handleResubmit}
                noValidate
                className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5"
              >
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Update & Resubmit Application
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Adjust any details requested by the Super Admin and send your application back
                    for approval.
                  </p>
                </div>

                {resubmitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {resubmitError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Clinic Name"
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    placeholder="Clinic Name"
                  />
                  <Input
                    label="Admin Full Name"
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="Primary Admin Full Name"
                  />
                  <Input
                    label="Reception Phone"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                  <Input
                    label="Admin Mobile (OTP)"
                    value={adminMobileNumber}
                    onChange={(e) => setAdminMobileNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@clinic.com"
                  />
                  <Input
                    label="Street Address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Address"
                  />
                  <Input
                    label="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                  />
                  <Input
                    label="State"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="State"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <p className="text-xs text-slate-500">
                    Resubmitting resets your application status to <strong>Pending</strong>.
                  </p>
                  <Button
                    type="submit"
                    size="md"
                    isLoading={isResubmitting}
                    leftIcon={<Send className="h-4 w-4" />}
                  >
                    Resubmit for Approval
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}

export default function ClinicStatusPage() {
  return (
    <Suspense fallback={<PublicPageSkeleton cards={1} />}>
      <ClinicStatusContent />
    </Suspense>
  );
}
