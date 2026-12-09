'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DEMO_OTP_CODE } from '@/lib/constants';
import { normalizeMobileNumber, validateOtpCode } from '@/lib/auth/phone';
import { resolvePostOtpRedirect, sanitizeNextPath } from '@/lib/auth/redirect';
import { REGISTER_CLINIC_LOGIN_HREF } from '@/lib/clinics/clinic-approval';
import { dataService } from '@/lib/services/dataService';
import { OtpInput } from '@/components/auth/OtpInput';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/ToastProvider';
import { isDashboardRole } from '@/types/database';

export function OtpAuthScreen({
  defaultMode = 'login',
}: {
  defaultMode?: 'login' | 'register';
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { clinics, loginUser } = useAppState();
  const { showToast } = useToast();

  const isMockMode = dataService.isMockMode();
  const initialMode =
    searchParams.get('mode') === 'register' ? 'register' : defaultMode;
  const nextPath = sanitizeNextPath(searchParams.get('next'));

  const [authMode, setAuthMode] = useState<'login' | 'register'>(initialMode);
  const [mockRole, setMockRole] = useState<'clinic_admin' | 'patient'>(
    searchParams.get('role') === 'patient' ? 'patient' : 'clinic_admin'
  );
  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [countryCode, setCountryCode] = useState('+91');
  const [fullName, setFullName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [normalizedDestination, setNormalizedDestination] = useState('');

  const [step, setStep] = useState<'identifier' | 'otp'>('identifier');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [showRegisterSuggestion, setShowRegisterSuggestion] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  const dispatchOtp = async (targetDestination: string) => {
    setIsSending(true);
    const res = await dataService.sendOtp({
      channel,
      destination: targetDestination,
      shouldCreateUser: authMode === 'register',
      fullName: authMode === 'register' ? fullName.trim() : undefined,
    });
    setIsSending(false);

    if (!res.sent) {
      setError(res.error ?? 'Failed to dispatch OTP. Please try again.');
      if (res.errorKind === 'user_not_found' && authMode === 'login') {
        setShowRegisterSuggestion(true);
      }
      return false;
    }

    setNormalizedDestination(targetDestination);
    setOtp('');
    setStep('otp');
    setResendSeconds(60);

    showToast({
      variant: 'info',
      title: 'OTP Dispatched',
      description:
        res.mode === 'mock'
          ? `Mock code sent to ${targetDestination}. Demo code: ${DEMO_OTP_CODE}`
          : `Verification code requested for ${targetDestination}.`,
    });

    return true;
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setShowRegisterSuggestion(false);

    if (authMode === 'register' && fullName.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }

    let destination = emailInput.trim();
    if (channel === 'phone') {
      const check = normalizeMobileNumber(phoneInput, countryCode);
      if (!check.ok) {
        setError(check.error);
        return;
      }
      destination = check.e164;
    } else if (!emailInput.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    await dispatchOtp(destination);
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
    const res = await dataService.verifyOtp({
      channel,
      destination: normalizedDestination,
      token: otpCheck.token,
    });
    setIsVerifying(false);

    if (!res.verified) {
      setError(
        res.error ?? 'Invalid or expired OTP code. Please double-check and try again.'
      );
      return;
    }

    if (res.mode === 'supabase' && res.profile) {
      loginUser(res.profile);
      const canAccessDashboard = isDashboardRole(res.profile.role);

      showToast({
        variant: 'success',
        title: 'OTP Verified',
        description: canAccessDashboard
          ? `Signed in as ${res.profile.full_name}.`
          : 'Mobile number verified. Welcome to TokenDesk.',
      });

      const target = resolvePostOtpRedirect(res.profile.role, nextPath);
      router.replace(target);
      router.refresh();
      return;
    }

    const defaultClinic = clinics[0];
    loginUser({
      id: `prof-${Date.now().toString(36)}`,
      full_name:
        fullName.trim() ||
        (mockRole === 'clinic_admin' ? 'Dr. Rajesh Menon' : 'Manoj Subramanian'),
      phone: normalizedDestination,
      email: channel === 'email' ? normalizedDestination : 'rajesh.menon@apexheart.in',
      role: mockRole,
      clinic_id: mockRole === 'clinic_admin' ? defaultClinic?.id ?? null : null,
      created_at: new Date().toISOString(),
    });

    router.push(mockRole === 'clinic_admin' ? '/dashboard' : '/status');
  };

  const fillDemoCredentials = () => {
    if (mockRole === 'clinic_admin') {
      setPhoneInput('9845011223');
      setEmailInput('rajesh.menon@apexheart.in');
    } else {
      setPhoneInput('9845588901');
      setEmailInput('manoj.s@patientmail.in');
    }
    setError('');
  };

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
              Instant, passwordless OTP access for clinic teams &amp; patients.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in or register with your verified mobile number. Roles and
              permissions are enforced server-side via PostgreSQL RLS.
            </p>
          </div>

          <div className="space-y-3 relative z-10">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-400">
                <ShieldCheck className="h-4 w-4" />
                Database-Enforced Roles
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                New registrations receive the Patient (user) role automatically.
                Clinic Owners, Doctors, and Super Admins route
                to the protected Clinic Dashboard.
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
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5 mb-6">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setStep('identifier');
                setError('');
                setShowRegisterSuggestion(false);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                authMode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Phone className="h-4 w-4 text-teal-600" />
              Existing User Login
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setStep('identifier');
                setError('');
                setShowRegisterSuggestion(false);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                authMode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="h-4 w-4 text-sky-600" />
              Patient Registration
            </button>
          </div>

          {step === 'identifier' ? (
            <form onSubmit={handleSendOtp} className="space-y-5 animate-fade-in-up">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    {authMode === 'register'
                      ? 'Register with Mobile OTP'
                      : 'Sign in with Mobile OTP'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {authMode === 'register'
                      ? 'Verify your mobile number to create your patient profile.'
                      : 'Receive a one-time 6-digit verification code.'}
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
                    Demo: Patient
                  </button>
                </div>
              )}

              {isMockMode && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setChannel('phone');
                      setError('');
                    }}
                    className={`flex-1 flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                      channel === 'phone'
                        ? 'border-teal-600 bg-teal-50/70 text-teal-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Phone className="h-3.5 w-3.5" />
                    Mobile OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChannel('email');
                      setError('');
                    }}
                    className={`flex-1 flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                      channel === 'email'
                        ? 'border-teal-600 bg-teal-50/70 text-teal-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email OTP
                  </button>
                </div>
              )}

              {authMode === 'register' && (
                <Input
                  label="Full Name"
                  type="text"
                  required
                  placeholder="e.g. Ananya Menon"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              )}

              {channel === 'phone' ? (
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
              ) : (
                <Input
                  label="Work / Personal Email"
                  type="email"
                  required
                  leftIcon={<Mail className="h-4 w-4" />}
                  placeholder="rajesh.menon@apexheart.in"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                />
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                >
                  <p>{error}</p>
                  {showRegisterSuggestion && (
                    <div className="mt-2 flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('register');
                          setError('');
                          setShowRegisterSuggestion(false);
                        }}
                        className="text-left font-bold underline text-rose-800 cursor-pointer"
                      >
                        Switch to Patient Registration &rarr;
                      </button>
                      <Link
                        href="/clinic-status"
                        className="font-semibold underline text-teal-800"
                      >
                        Approved clinic owner activating for the first time? Activate on Clinic Status &rarr;
                      </Link>
                    </div>
                  )}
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

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>New clinic on TokenDesk?</span>
                <Link
                  href={REGISTER_CLINIC_LOGIN_HREF}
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
                Change {channel === 'phone' ? 'number' : 'email'}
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
                {authMode === 'register' ? 'Verify & Create Account' : 'Verify & Sign In'}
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
