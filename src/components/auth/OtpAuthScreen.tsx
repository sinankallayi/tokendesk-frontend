'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DEMO_OTP_CODE } from '@/lib/constants';
import { normalizeMobileNumber, validateOtpCode } from '@/lib/auth/phone';
import { resolvePostOtpRedirect, sanitizeNextPath } from '@/lib/auth/redirect';
import { REGISTER_CLINIC_PATH } from '@/lib/clinics/clinic-approval';
import { dataService, type OtpAuthFlow } from '@/lib/services/dataService';
import { OtpInput } from '@/components/auth/OtpInput';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/ToastProvider';

function isPortalTarget(target: string): boolean {
  return (
    target === '/clinicdashboard' ||
    target.startsWith('/clinicdashboard/') ||
    target === '/super-admin' ||
    target.startsWith('/super-admin/')
  );
}

export function OtpAuthScreen({ defaultNextPath = null }: { defaultNextPath?: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { clinics, currentUser, isHydrated, loginUser } = useAppState();
  const { showToast } = useToast();

  const isMockMode = dataService.isMockMode();
  const nextPath = sanitizeNextPath(searchParams.get('next')) ?? defaultNextPath;

  const [mockRole, setMockRole] = useState<'clinic_admin' | 'patient'>(
    searchParams.get('role') === 'patient' ? 'patient' : 'clinic_admin'
  );
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedDestination, setNormalizedDestination] = useState('');

  const [step, setStep] = useState<'identifier' | 'otp'>('identifier');
  const [otpAuthFlow, setOtpAuthFlow] = useState<OtpAuthFlow>('supabase_otp');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [redirectingTarget, setRedirectingTarget] = useState<string | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const redirectStartedRef = useRef(false);
  const navigationFallbackTimerRef = useRef<number | null>(null);

  const navigateWithFailsafe = useCallback(
    (target: string) => {
      if (redirectStartedRef.current) return;
      redirectStartedRef.current = true;
      setRedirectingTarget(target);
      if (isPortalTarget(target) && typeof window !== 'undefined') {
        window.location.replace(target);
        return;
      }
      router.replace(target);
      if (typeof window !== 'undefined') {
        if (navigationFallbackTimerRef.current !== null) {
          window.clearTimeout(navigationFallbackTimerRef.current);
        }
        navigationFallbackTimerRef.current = window.setTimeout(() => {
          const pathNow = window.location.pathname;
          if (pathNow === '/login' || pathNow === '/register') {
            window.location.replace(target);
          }
        }, 600);
      }
    },
    [router]
  );

  useEffect(() => {
    return () => {
      if (navigationFallbackTimerRef.current !== null) {
        window.clearTimeout(navigationFallbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isMockMode || !isHydrated || !currentUser || isVerifying) return;
    const target = resolvePostOtpRedirect(currentUser.role, nextPath);
    if (target && target !== '/login' && target !== '/register') {
      const timer = window.setTimeout(() => {
        navigateWithFailsafe(target);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [isMockMode, isHydrated, currentUser, isVerifying, nextPath, navigateWithFailsafe]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  const dispatchOtp = async (targetDestination: string) => {
    setIsSending(true);
    try {
      const res = await dataService.sendOtp({
        channel: 'phone',
        destination: targetDestination,
        shouldCreateUser: true,
      });

      if (!res.sent) {
        setError(res.error ?? 'Failed to dispatch OTP. Please try again.');
        return false;
      }

      setNormalizedDestination(targetDestination);
      setOtpAuthFlow(res.authFlow ?? 'supabase_otp');
      setOtp('');
      setStep('otp');
      setResendSeconds(60);

      showToast({
        variant: 'info',
        title: 'OTP Dispatched',
        description:
          res.mode === 'mock'
            ? `Mock code sent to ${targetDestination}. Demo code: ${DEMO_OTP_CODE}`
            : res.authFlow === 'applicant_test_otp'
            ? `Test OTP active for clinic application ${targetDestination}. Enter 123456 to continue.`
            : `Verification code sent to ${targetDestination}.`,
      });

      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to send OTP right now. Please try again.'
      );
      return false;
    } finally {
      setIsSending(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const check = normalizeMobileNumber(phoneInput, countryCode);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    await dispatchOtp(check.e164);
  };

  const handleResendOtp = async () => {
    if (resendSeconds > 0 || isSending || !normalizedDestination) return;
    setError('');
    await dispatchOtp(normalizedDestination);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const otpCheck = validateOtpCode(otp);
    if (!otpCheck.ok) {
      setError(otpCheck.error);
      return;
    }

    setIsVerifying(true);
    try {
      const res = await dataService.verifyOtp({
        channel: 'phone',
        destination: normalizedDestination,
        token: otpCheck.token,
        authFlow: otpAuthFlow,
      });

      if (!res.verified) {
        setIsVerifying(false);
        setError(
          res.error ?? 'Invalid or expired OTP code. Please double-check and try again.'
        );
        return;
      }

      if (res.mode === 'supabase' && res.profile) {
        const target = resolvePostOtpRedirect(res.profile.role, nextPath, {
          hasClinicApplication: res.hasClinicApplication,
        });

        if (!isPortalTarget(target)) {
          loginUser(res.profile);
          showToast({
            variant: 'success',
            title: 'OTP Verified',
            description: 'Signed in with mobile OTP. Welcome to TokenDesk.',
          });
        }

        navigateWithFailsafe(target);
        return;
      }

      const defaultClinic = clinics[0];
      loginUser({
        id: `prof-${Date.now().toString(36)}`,
        full_name:
          mockRole === 'clinic_admin' ? 'Dr. Rajesh Menon' : 'Manoj Subramanian',
        phone: normalizedDestination,
        email: 'rajesh.menon@apexheart.in',
        role: mockRole,
        clinic_id: mockRole === 'clinic_admin' ? defaultClinic?.id ?? null : null,
        created_at: new Date().toISOString(),
      });

      setIsVerifying(false);
      router.replace(resolvePostOtpRedirect(mockRole, nextPath));
    } catch (err) {
      setIsVerifying(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to verify OTP right now. Please try again.'
      );
    }
  };

  const fillDemoCredentials = () => {
    setPhoneInput(mockRole === 'clinic_admin' ? '9845011223' : '9845588901');
    setError('');
  };

  const autoRedirectTarget =
    redirectingTarget ??
    (!isMockMode && isHydrated && currentUser && !isVerifying
      ? resolvePostOtpRedirect(currentUser.role, nextPath)
      : null);

  if (
    autoRedirectTarget &&
    autoRedirectTarget !== '/login' &&
    autoRedirectTarget !== '/register'
  ) {
    const destinationLabel =
      autoRedirectTarget.startsWith('/super-admin')
        ? 'Opening Super Admin Portal...'
        : autoRedirectTarget.startsWith('/clinicdashboard')
        ? 'Opening your Clinic Dashboard...'
        : 'Opening TokenDesk...';

    return (
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg shadow-slate-900/5 space-y-3">
          <Loader2 className="h-8 w-8 text-teal-600 mx-auto animate-spin" />
          <h1 className="text-lg font-extrabold text-slate-900">
            {destinationLabel}
          </h1>
          <p className="text-xs text-slate-500">
            Redirecting securely to your workspace.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 flex items-start sm:items-center justify-center px-3 sm:px-6 lg:px-8 py-5 sm:py-14">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
        <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-slate-950 p-8 text-white relative overflow-hidden">
          <div className="absolute -bottom-24 -right-24 h-64 w-64 rounded-full bg-teal-600/20 blur-3xl pointer-events-none" />
          <div className="space-y-4 relative z-10">
            <Badge
              variant="teal"
              className="bg-teal-950 text-teal-300 border-teal-800"
            >
              Supabase Passwordless Auth
            </Badge>
            <h1 className="text-2xl font-extrabold tracking-tight leading-snug">
              One-tap mobile OTP login for every TokenDesk role.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with your phone number and 6-digit OTP. Your workspace is
              routed automatically based on your assigned account role.
            </p>
          </div>

          <div className="space-y-3 relative z-10">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-400">
                <ShieldCheck className="h-4 w-4" />
                Role-Based Routing
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Super Admins route to the Super Admin Portal, Clinic Admins and
                Doctors route to the Clinic Dashboard, and Patients go directly to
                their booking history and live queue on TokenDesk.
              </p>
            </div>
            {isMockMode && (
              <p className="text-[11px] text-slate-500">
                Mock mode active: Demo OTP <strong className="text-slate-300">123456</strong>.
              </p>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 p-5 sm:p-10">
          {step === 'identifier' ? (
            <form onSubmit={handleSendOtp} className="space-y-5 animate-fade-in-up">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 mb-3">
                    <Phone className="h-5 w-5" />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    Sign in with Mobile OTP
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Enter your mobile number to receive a 6-digit verification
                    code.
                  </p>
                </div>
                {isMockMode && (
                  <button
                    type="button"
                    onClick={fillDemoCredentials}
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Fill Demo
                  </button>
                )}
              </div>

              {isMockMode && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMockRole('clinic_admin')}
                    className={`flex-1 rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                      mockRole === 'clinic_admin'
                        ? 'border-teal-600 bg-teal-50/70 text-teal-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Demo: Clinic Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => setMockRole('patient')}
                    className={`flex-1 rounded-xl border py-2 text-xs font-bold cursor-pointer ${
                      mockRole === 'patient'
                        ? 'border-teal-600 bg-teal-50/70 text-teal-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Demo: Normal User
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="flex flex-col min-[380px]:flex-row gap-2">
                  <select
                    aria-label="Country code"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="h-11 sm:h-10 w-full min-[380px]:w-28 shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-base sm:text-sm font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                  >
                    <option value="+91">+91 IN</option>
                    <option value="+1">+1 US</option>
                    <option value="+44">+44 UK</option>
                    <option value="+971">+971 AE</option>
                  </select>
                  <Input
                    type="tel"
                    placeholder="9876543210"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                >
                  <p>{error}</p>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={isSending}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Send 6-Digit OTP
              </Button>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>New clinic on TokenDesk?</span>
                <Link
                  href={REGISTER_CLINIC_PATH}
                  className="font-bold text-teal-700 hover:text-teal-800"
                >
                  Register your clinic &rarr;
                </Link>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-5 animate-fade-in-up">
              <button
                type="button"
                onClick={() => {
                  setStep('identifier');
                  setError('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change number
              </button>

              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 mb-3">
                  <KeyRound className="h-5 w-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Enter 6-digit verification code
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Sent to{' '}
                  <strong className="text-slate-800">{normalizedDestination}</strong>
                </p>
              </div>

              {isMockMode && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-teal-900">
                  <span>
                    Demo Mode: Enter{' '}
                    <strong className="font-mono-token">{DEMO_OTP_CODE}</strong> to
                    verify instantly.
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtp(DEMO_OTP_CODE)}
                    className="font-bold underline hover:text-teal-700 shrink-0 cursor-pointer"
                  >
                    Auto-fill
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <OtpInput
                  value={otp}
                  onChange={(val) => {
                    setOtp(val);
                    if (error) setError('');
                  }}
                  hasError={Boolean(error)}
                />
                {error && (
                  <p role="alert" className="text-xs font-semibold text-rose-600">
                    {error}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={isVerifying}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Verify &amp; Continue
              </Button>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>Didn&apos;t receive the code?</span>
                {resendSeconds > 0 ? (
                  <span className="font-mono-token font-semibold text-slate-500">
                    Resend in {resendSeconds}s
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={handleResendOtp}
                    className="font-bold text-teal-700 hover:text-teal-800 cursor-pointer disabled:opacity-50"
                  >
                    {isSending ? 'Sending...' : 'Resend OTP'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
