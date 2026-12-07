'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DEMO_OTP_CODE } from '@/lib/constants';
import { dataService } from '@/lib/services/dataService';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { OtpInput } from '@/components/auth/OtpInput';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/ToastProvider';
import type { UserRole } from '@/types/database';

function LoginOtpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { clinics, loginUser } = useAppState();
  const { showToast } = useToast();

  const initialRole: UserRole =
    searchParams.get('role') === 'patient' ? 'patient' : 'clinic_admin';

  const [role, setRole] = useState<'clinic_admin' | 'patient'>(
    initialRole === 'patient' ? 'patient' : 'clinic_admin'
  );
  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('9845011223');
  const [emailInput, setEmailInput] = useState('rajesh.menon@apexheart.in');

  const [step, setStep] = useState<'identifier' | 'otp'>('identifier');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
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

  const destination =
    channel === 'phone'
      ? `${countryCode} ${phoneInput.trim()}`
      : emailInput.trim();

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (channel === 'phone' && phoneInput.replace(/\D/g, '').length < 10) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (channel === 'email' && !emailInput.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    setIsSending(true);
    await dataService.sendOtp({ channel, destination });
    setIsSending(false);
    setOtp('');
    setStep('otp');
    setResendSeconds(30);

    showToast({
      variant: 'info',
      title: 'OTP Dispatched',
      description: `Verification code sent to ${destination}. Demo code: ${DEMO_OTP_CODE}`,
    });
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (otp.trim().length !== 6) {
      setError('Please enter all 6 digits of your OTP.');
      return;
    }

    setIsVerifying(true);
    const res = await dataService.verifyOtp({
      channel,
      destination,
      token: otp,
    });
    setIsVerifying(false);

    if (!res.verified) {
      setError('Invalid verification code. Try 123456 in demo mode.');
      return;
    }

    const defaultClinic = clinics[0];
    loginUser({
      id: `prof-${Date.now().toString(36)}`,
      full_name:
        role === 'clinic_admin' ? 'Dr. Rajesh Menon' : 'Manoj Subramanian',
      phone: channel === 'phone' ? destination : '+91 98455 88901',
      email: channel === 'email' ? destination : 'rajesh.menon@apexheart.in',
      role,
      clinic_id: role === 'clinic_admin' ? defaultClinic?.id ?? null : null,
      created_at: new Date().toISOString(),
    });

    showToast({
      variant: 'success',
      title: 'OTP Verified',
      description:
        role === 'clinic_admin'
          ? 'Welcome back to your Clinic Admin workspace.'
          : 'Redirecting to your live token status.',
    });

    router.push(role === 'clinic_admin' ? '/dashboard' : '/status?token=A-014');
  };

  const fillDemoCredentials = () => {
    if (role === 'clinic_admin') {
      setPhoneInput('9845011223');
      setEmailInput('rajesh.menon@apexheart.in');
    } else {
      setPhoneInput('9845588901');
      setEmailInput('manoj.s@patientmail.in');
    }
    setError('');
  };

  return (
    <main className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
        {/* Left Clinical Architectural Panel */}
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
              Instant, passwordless OTP access for clinic teams & patients.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with your verified mobile number or work email. No
              passwords to remember at busy OPD counters.
            </p>
          </div>

          <div className="space-y-3 relative z-10">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-400">
                <ShieldCheck className="h-4 w-4" />
                Role-Aware Routing
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Clinic Admins land directly on the Live Queue Dashboard; Patients
                jump straight to their token tracker.
              </p>
            </div>
            <p className="text-[11px] text-slate-500">
              Demo OTP hint: Use <strong className="text-slate-300">123456</strong>{' '}
              (or any 6 digits) while backend SMS gateway is in mock mode.
            </p>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-7 p-6 sm:p-10">
          {/* Role Switcher */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5 mb-6">
            <button
              type="button"
              onClick={() => {
                setRole('clinic_admin');
                setStep('identifier');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                role === 'clinic_admin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="h-4 w-4 text-teal-600" />
              Clinic Admin / Staff
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('patient');
                setStep('identifier');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                role === 'patient'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="h-4 w-4 text-sky-600" />
              Patient Access
            </button>
          </div>

          {step === 'identifier' ? (
            <form onSubmit={handleSendOtp} className="space-y-5 animate-fade-in-up">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    {role === 'clinic_admin'
                      ? 'Sign in to Clinic Desk'
                      : 'Verify to Track Tokens'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Receive a one-time 6-digit verification code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fillDemoCredentials}
                  className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Fill Demo
                </button>
              </div>

              {/* Channel Toggle */}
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

              {channel === 'phone' ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Mobile Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex gap-2">
                    <select
                      aria-label="Country code"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="h-10 w-24 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-sm font-semibold text-slate-800 focus:border-teal-600 focus:outline-none"
                    >
                      <option value="+91">+91 IN</option>
                      <option value="+1">+1 US</option>
                      <option value="+44">+44 UK</option>
                      <option value="+971">+971 AE</option>
                    </select>
                    <Input
                      type="tel"
                      placeholder="98450 11223"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      error={error}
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
                  error={error}
                />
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
                  href="/register-clinic"
                  className="font-bold text-teal-700 hover:text-teal-800"
                >
                  Register your clinic →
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
                  Sent to <strong className="text-slate-800">{destination}</strong>
                </p>
              </div>

              <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-teal-900">
                <span>
                  Demo Mode: Enter <strong className="font-mono-token">{DEMO_OTP_CODE}</strong>{' '}
                  to verify instantly.
                </span>
                <button
                  type="button"
                  onClick={() => setOtp(DEMO_OTP_CODE)}
                  className="font-bold underline hover:text-teal-700 shrink-0 cursor-pointer"
                >
                  Auto-fill
                </button>
              </div>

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
                  <p className="text-xs font-semibold text-rose-600">{error}</p>
                )}
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={isVerifying}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Verify & Continue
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
                    onClick={() => {
                      setResendSeconds(30);
                      showToast({
                        variant: 'info',
                        title: 'OTP Resent',
                        description: `New code sent to ${destination}.`,
                      });
                    }}
                    className="font-bold text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    Resend OTP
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

export default function LoginPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar />
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center p-12 text-sm text-slate-500">
            Loading authentication screen...
          </div>
        }
      >
        <LoginOtpContent />
      </Suspense>
    </div>
  );
}
