'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { normalizeMobileNumber } from '@/lib/auth/phone';
import {
  buildClinicApplicationPayload,
  submitClinicApplicationRequest,
  type GuestClinicApplicationReceipt,
} from '@/lib/clinics/clinic-approval';
import {
  clearClinicOnboardingDraft,
  loadClinicOnboardingDraft,
  saveClinicOnboardingDraft,
  type ClinicOnboardingDraft,
} from '@/lib/clinics/onboarding-draft';
import { dataService } from '@/lib/services/dataService';
import { CLINIC_TYPES } from '@/lib/constants';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/ToastProvider';
import { cn, formatTime12h } from '@/lib/utils';
import type { Clinic, Profile } from '@/types/database';

const STEPS = [
  {
    id: 1,
    title: 'Admin Account',
    subtitle: 'Primary admin identity & OTP mobile',
    icon: UserCheck,
  },
  {
    id: 2,
    title: 'Clinic Details',
    subtitle: 'Facility name, category & reception desk',
    icon: Building2,
  },
  {
    id: 3,
    title: 'Location & Hours',
    subtitle: 'Address, OPD schedule & final review',
    icon: MapPin,
  },
] as const;

interface SubmissionSuccess {
  id: string;
  clinicName: string;
  registrationNumber: string;
  adminMobile: string;
  openingTime: string;
  closingTime: string;
  city: string;
  stateName: string;
  slug?: string;
  isLiveApprovalFlow: boolean;
}

export default function RegisterClinicClient({
  initialUser = null,
}: {
  initialUser?: Profile | null;
}) {
  const { currentUser, loginUser, registerClinic } = useAppState();
  const { showToast } = useToast();

  const resolvedUser = currentUser ?? initialUser;
  const isMockMode = dataService.isMockMode();
  const draftHydratedRef = useRef(false);

  // When a user is already signed in, their admin mobile is locked to their verified account.
  // When not signed in (guest), the admin mobile field is editable.
  const verifiedMobile =
    resolvedUser?.mobile_number?.trim() || resolvedUser?.phone?.trim() || '';
  const isMobileLocked = Boolean(verifiedMobile);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] =
    useState<SubmissionSuccess | null>(null);

  // Step 1: Primary Admin Account
  const [adminName, setAdminName] = useState(() => initialUser?.full_name ?? '');
  const [adminPhone, setAdminPhone] = useState('+91 ');
  const [adminEmail, setAdminEmail] = useState(() => initialUser?.email ?? '');

  // Step 2: Clinic Details
  const [name, setName] = useState('');
  const [type, setType] = useState<string>(CLINIC_TYPES[0]);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');

  // Step 3: Location, Hours & Review
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00');
  const [closingTime, setClosingTime] = useState('20:00');
  const [avgConsultMins, setAvgConsultMins] = useState('12');
  const [walkinEnabled, setWalkinEnabled] = useState(true);
  const [agreedTerms, setAgreedTerms] = useState(true);

  const clearFieldError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // Sync SSR authenticated user into client context if not populated yet
  useEffect(() => {
    if (initialUser && !currentUser) {
      loginUser(initialUser);
    }
  }, [initialUser, currentUser, loginUser]);

  // Prefill admin name/email once resolvedUser loads client-side
  useEffect(() => {
    if (!resolvedUser) return;
    const timer = window.setTimeout(() => {
      setAdminName((prev) => prev || resolvedUser.full_name || '');
      setAdminEmail((prev) => prev || resolvedUser.email || '');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [resolvedUser]);

  // Restore saved onboarding draft cleanly after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = loadClinicOnboardingDraft();
      if (saved) {
        if (saved.step === 1 || saved.step === 2 || saved.step === 3) {
          setStep(saved.step);
        }
        if (typeof saved.name === 'string') setName(saved.name);
        if (typeof saved.type === 'string') setType(saved.type);
        if (typeof saved.registrationNumber === 'string') {
          setRegistrationNumber(saved.registrationNumber);
        }
        if (typeof saved.email === 'string') setEmail(saved.email);
        if (typeof saved.phone === 'string' && saved.phone) setPhone(saved.phone);
        if (typeof saved.address === 'string') setAddress(saved.address);
        if (typeof saved.city === 'string') setCity(saved.city);
        if (typeof saved.stateName === 'string') setStateName(saved.stateName);
        if (typeof saved.postalCode === 'string') setPostalCode(saved.postalCode);
        if (typeof saved.openingTime === 'string') setOpeningTime(saved.openingTime);
        if (typeof saved.closingTime === 'string') setClosingTime(saved.closingTime);
        if (typeof saved.avgConsultMins === 'string') setAvgConsultMins(saved.avgConsultMins);
        if (typeof saved.walkinEnabled === 'boolean') setWalkinEnabled(saved.walkinEnabled);
        if (typeof saved.adminName === 'string' && saved.adminName) {
          setAdminName(saved.adminName);
        }
        if (typeof saved.adminPhone === 'string' && saved.adminPhone) {
          setAdminPhone(saved.adminPhone);
        }
        if (typeof saved.adminEmail === 'string' && saved.adminEmail) {
          setAdminEmail(saved.adminEmail);
        }
        if (typeof saved.agreedTerms === 'boolean') setAgreedTerms(saved.agreedTerms);
      }
      draftHydratedRef.current = true;
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist draft whenever form fields or step update
  useEffect(() => {
    if (!draftHydratedRef.current || submittedResult) return;
    const draft: ClinicOnboardingDraft = {
      step,
      name,
      type,
      registrationNumber,
      email,
      phone,
      address,
      city,
      stateName,
      postalCode,
      openingTime,
      closingTime,
      avgConsultMins,
      walkinEnabled,
      adminName,
      adminPhone,
      adminEmail,
      agreedTerms,
    };
    saveClinicOnboardingDraft(draft);
  }, [
    submittedResult,
    step,
    name,
    type,
    registrationNumber,
    email,
    phone,
    address,
    city,
    stateName,
    postalCode,
    openingTime,
    closingTime,
    avgConsultMins,
    walkinEnabled,
    adminName,
    adminPhone,
    adminEmail,
    agreedTerms,
  ]);

  const effectiveAdminMobile = isMobileLocked ? verifiedMobile : adminPhone;

  const validateStep = (targetStep: 1 | 2 | 3): boolean => {
    const nextErrors: Record<string, string> = {};

    if (targetStep === 1) {
      if (adminName.trim().length < 2) {
        nextErrors.adminName = 'Enter primary administrator name.';
      }
      const mobileCheck = normalizeMobileNumber(effectiveAdminMobile, '+91');
      if (!mobileCheck.ok) {
        nextErrors.adminPhone = mobileCheck.error;
      }
      if (adminEmail.trim() && !adminEmail.includes('@')) {
        nextErrors.adminEmail = 'Enter a valid admin email.';
      }
    }

    if (targetStep === 2) {
      if (name.trim().length < 3) {
        nextErrors.name = 'Enter your clinic or hospital name (min 3 chars).';
      }
      if (email.trim() && !email.includes('@')) {
        nextErrors.email = 'Enter a valid official clinic email.';
      }
      if (phone.replace(/\D/g, '').length < 10) {
        nextErrors.phone = 'Enter a valid 10-digit reception phone number.';
      }
    }

    if (targetStep === 3) {
      if (address.trim().length < 5) {
        nextErrors.address = 'Enter full street address.';
      }
      if (city.trim().length < 2) {
        nextErrors.city = 'City is required.';
      }
      if (stateName.trim().length < 2) {
        nextErrors.stateName = 'State is required.';
      }
      if (postalCode.trim().length < 4) {
        nextErrors.postalCode = 'Postal / PIN code is required.';
      }
      if (openingTime && closingTime && closingTime <= openingTime) {
        nextErrors.closingTime = 'Closing time must be after opening time.';
      }
      if (!agreedTerms) {
        nextErrors.agreedTerms = 'Please confirm clinic authorization.';
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep((prev) => (prev === 1 ? 2 : 3));
  };

  const handleStepSelect = (targetStep: 1 | 2 | 3) => {
    if (submittedResult !== null) return;
    if (targetStep === step) return;
    if (targetStep < step) {
      setStep(targetStep);
      return;
    }
    if (targetStep === 2 && validateStep(1)) {
      setStep(2);
      return;
    }
    if (targetStep === 3) {
      if (!validateStep(1)) {
        setStep(1);
        return;
      }
      if (!validateStep(2)) {
        setStep(2);
        return;
      }
      setStep(3);
    }
  };

  const handleCopyAdminToReceptionPhone = () => {
    const mobileCheck = normalizeMobileNumber(effectiveAdminMobile, '+91');
    const nextPhone = mobileCheck.ok ? mobileCheck.e164 : effectiveAdminMobile.trim();
    if (!nextPhone) return;
    setPhone(nextPhone);
    clearFieldError('phone');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(1)) {
      setStep(1);
      return;
    }
    if (!validateStep(2)) {
      setStep(2);
      return;
    }
    if (!validateStep(3)) return;
    setSubmitError(null);

    const mobileNormalized = normalizeMobileNumber(effectiveAdminMobile, '+91');
    const finalAdminMobile = mobileNormalized.ok
      ? mobileNormalized.e164
      : effectiveAdminMobile.trim();

    if (isMockMode) {
      const clinicTitle = name.trim() || 'New Clinic';
      const { clinic }: { clinic: Clinic } = registerClinic(
        {
          name: clinicTitle,
          type,
          registration_number: registrationNumber.trim() || '—',
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          city: city.trim(),
          state: stateName.trim(),
          postal_code: postalCode.trim(),
          opening_time: openingTime || '09:00',
          closing_time: closingTime || '20:00',
          avg_consultation_minutes: Number(avgConsultMins) || 12,
          walkin_enabled: walkinEnabled,
        },
        {
          full_name: adminName.trim() || 'Clinic Administrator',
          phone: finalAdminMobile,
          email: adminEmail.trim(),
        }
      );

      clearClinicOnboardingDraft();
      setSubmittedResult({
        id: clinic.id,
        clinicName: clinic.name,
        registrationNumber: clinic.registration_number,
        adminMobile: finalAdminMobile,
        openingTime: clinic.opening_time,
        closingTime: clinic.closing_time,
        city: clinic.city,
        stateName: clinic.state,
        slug: clinic.slug,
        isLiveApprovalFlow: false,
      });
      showToast({
        variant: 'success',
        title: 'Clinic Registered Successfully',
        description: `${clinic.name} is ready for doctor setup.`,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = buildClinicApplicationPayload({
        clinicName: name,
        clinicType: type,
        registrationNumber,
        clinicEmail: email,
        phoneNumber: phone.trim() || finalAdminMobile,
        address,
        city,
        state: stateName,
        postalCode,
        openingTime,
        closingTime,
        avgConsultationMinutes: Number(avgConsultMins) || 12,
        walkinEnabled,
        adminFullName: adminName.trim() || resolvedUser?.full_name || 'Clinic Administrator',
        adminMobile: finalAdminMobile,
        adminEmail: adminEmail.trim() || resolvedUser?.email,
      });

      const receipt: GuestClinicApplicationReceipt =
        await submitClinicApplicationRequest(payload);
      clearClinicOnboardingDraft();

      setSubmittedResult({
        id: receipt.id,
        clinicName: receipt.clinic_name,
        registrationNumber: registrationNumber.trim() || 'Pending Review',
        adminMobile: receipt.admin_mobile_number || finalAdminMobile,
        openingTime,
        closingTime,
        city: city.trim(),
        stateName: stateName.trim(),
        isLiveApprovalFlow: true,
      });

      showToast({
        variant: 'success',
        title: 'Clinic Application Submitted',
        description: `${receipt.clinic_name} is awaiting Super Admin approval.`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to submit clinic registration.';
      setSubmitError(message);
      showToast({
        variant: 'error',
        title: 'Submission Failed',
        description: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyBookingLink = () => {
    if (!submittedResult?.slug) return;
    const url = `${window.location.origin}/book?clinic=${submittedResult.slug}`;
    navigator.clipboard?.writeText(url);
    showToast({
      variant: 'info',
      title: 'Booking Link Copied',
      description: url,
    });
  };

  const completionPct = Math.round((step / 3) * 100);
  const canCopyAdminMobile = effectiveAdminMobile.replace(/\D/g, '').length >= 10;

  return (
    <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Onboarding Info Panel */}
        <div className="lg:col-span-5 lg:min-h-0 lg:[@media(min-height:48rem)]:sticky lg:top-24 relative overflow-hidden rounded-3xl bg-slate-950 p-5 sm:p-7 lg:p-8 text-white space-y-5 lg:space-y-6 shadow-xl shadow-slate-900/10">
          <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-teal-500/15 blur-3xl" />

          <div className="relative space-y-3">
            <Badge
              variant="teal"
              className="bg-teal-950 text-teal-300 border-teal-800"
            >
              Clinic Onboarding
            </Badge>

            <div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight leading-tight">
                Bring your clinic&apos;s OPD queue online in 3 quick steps.
              </h1>
              <p className="mt-2 sm:mt-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
                Start with your administrator account details, add your clinic
                profile, and set operating hours mapped cleanly to Supabase.
              </p>
            </div>
          </div>

          {/* Mobile Compact Stepper (< lg) */}
          <div className="relative lg:hidden grid grid-cols-3 gap-2 pt-1">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isDone = submittedResult !== null || step > s.id;
              const isCurrent = submittedResult === null && step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleStepSelect(s.id)}
                  className={cn(
                    'flex min-w-0 flex-col items-start gap-1.5 rounded-2xl border p-2 sm:p-2.5 text-left transition-all cursor-pointer',
                    isCurrent
                      ? 'border-teal-500 bg-slate-900'
                      : isDone
                      ? 'border-emerald-700/70 bg-slate-900/70'
                      : 'border-slate-800 bg-slate-900/40 opacity-70'
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      0{s.id}
                    </span>
                    {isDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Icon
                        className={cn(
                          'h-3.5 w-3.5',
                          isCurrent ? 'text-teal-400' : 'text-slate-500'
                        )}
                      />
                    )}
                  </div>
                  <p className="text-xs font-bold text-white leading-snug">
                    {s.title}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Desktop Detailed Stepper (lg+) */}
          <div className="relative hidden lg:block space-y-3 pt-1">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isDone = submittedResult !== null || step > s.id;
              const isCurrent = submittedResult === null && step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleStepSelect(s.id)}
                  className={cn(
                    'w-full flex items-center gap-3.5 rounded-2xl border px-4 py-3 text-left transition-all cursor-pointer',
                    isCurrent
                      ? 'border-teal-500 bg-slate-900 shadow-sm shadow-teal-500/10'
                      : isDone
                      ? 'border-emerald-800/70 bg-slate-900/60 hover:bg-slate-900'
                      : 'border-slate-800 bg-slate-900/30 opacity-75 hover:opacity-100'
                  )}
                >
                  <div
                    className={cn(
                      'h-9 w-9 rounded-xl flex items-center justify-center shrink-0 transition-colors',
                      isDone
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : isCurrent
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-800 text-slate-400'
                    )}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Step 0{s.id}
                    </p>
                    <p className="text-sm font-bold text-white truncate">
                      {s.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {s.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="relative rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 sm:p-4 text-xs text-slate-300 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {isMobileLocked ? (
                <>
                  Signed in with{' '}
                  <strong className="text-white font-mono-token">
                    {verifiedMobile}
                  </strong>
                  . Your admin mobile number is automatically locked to your
                  verified account.
                </>
              ) : (
                <>
                  Enter your primary admin mobile number first to submit for
                  review. Once approved by Super Admin, sign in with OTP on that
                  number to unlock your clinic portal.
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right Form Card / Success Screen */}
        <div className="lg:col-span-7 min-w-0">
          {submittedResult ? (
            <div className="rounded-3xl border border-emerald-200 bg-white p-5 sm:p-8 shadow-sm space-y-6 animate-fade-in-up">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200 shrink-0">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <Badge
                    variant={
                      submittedResult.isLiveApprovalFlow ? 'amber' : 'emerald'
                    }
                  >
                    {submittedResult.isLiveApprovalFlow
                      ? 'Pending Super Admin Approval'
                      : 'Active Clinic Workspace'}
                  </Badge>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 break-words">
                    {submittedResult.clinicName} is submitted!
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Application ID
                  </p>
                  <p className="font-mono-token font-bold text-slate-900 mt-0.5 truncate">
                    {submittedResult.id}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Admin Mobile
                  </p>
                  <p className="font-mono-token font-bold text-slate-900 mt-0.5">
                    {submittedResult.adminMobile}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    OPD Hours
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {formatTime12h(submittedResult.openingTime)} –{' '}
                    {formatTime12h(submittedResult.closingTime)}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Location
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {submittedResult.city}, {submittedResult.stateName}
                  </p>
                </div>
              </div>

              {submittedResult.slug && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                      Patient Booking Link
                    </p>
                    <p className="font-mono-token text-xs text-teal-900 truncate mt-0.5">
                      /book?clinic={submittedResult.slug}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={copyBookingLink}
                    leftIcon={<Copy className="h-3.5 w-3.5" />}
                  >
                    Copy URL
                  </Button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                {submittedResult.isLiveApprovalFlow ? (
                  <>
                    <Link
                      href={resolvedUser ? '/clinic-status' : '/login?next=%2Fclinic-status'}
                      className="flex-1"
                    >
                      <Button
                        className="w-full"
                        size="lg"
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        {resolvedUser
                          ? 'Track Application Status'
                          : 'Sign In to Track Status'}
                      </Button>
                    </Link>
                    <Link href="/">
                      <Button
                        variant="outline"
                        size="lg"
                        className="w-full sm:w-auto"
                      >
                        Back to Home
                      </Button>
                    </Link>
                  </>
                ) : (
                  <>
                    <Link href="/clinicdashboard/doctors" className="flex-1">
                      <Button
                        className="w-full"
                        size="lg"
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        Add Doctors &amp; Launch Dashboard
                      </Button>
                    </Link>
                    <Link href="/login">
                      <Button
                        variant="outline"
                        size="lg"
                        className="w-full sm:w-auto"
                      >
                        OTP Login Screen
                      </Button>
                    </Link>
                  </>
                )}
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm space-y-6"
            >
              {/* Form Header & Progress Bar */}
              <div className="space-y-3 border-b border-slate-100 pb-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                      Step {step} of 3
                    </p>
                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5">
                      {STEPS[step - 1].title}
                    </h2>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600 shrink-0">
                    {completionPct}% Complete
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all duration-300 ease-out"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              </div>

              {/* STEP 1: ADMIN ACCOUNT */}
              {step === 1 && (
                <div className="space-y-4 animate-fade-in-up">
                  <Input
                    label="Primary Admin Full Name"
                    placeholder="e.g. Dr. Rajesh Menon"
                    value={adminName}
                    onChange={(e) => {
                      setAdminName(e.target.value);
                      clearFieldError('adminName');
                    }}
                    leftIcon={<User className="h-4 w-4" />}
                    error={errors.adminName}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                          Admin Mobile (for OTP)
                        </span>
                        {isMobileLocked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2 py-0.5 text-[10px] font-bold text-teal-800">
                            <Lock className="h-2.5 w-2.5" />
                            Locked
                          </span>
                        )}
                      </div>
                      <Input
                        type="tel"
                        inputMode="tel"
                        placeholder="+919876543210"
                        value={effectiveAdminMobile}
                        onChange={
                          isMobileLocked
                            ? undefined
                            : (e) => {
                                setAdminPhone(e.target.value);
                                clearFieldError('adminPhone');
                              }
                        }
                        readOnly={isMobileLocked}
                        leftIcon={<Phone className="h-4 w-4" />}
                        className={
                          isMobileLocked
                            ? 'bg-slate-50 text-slate-600 cursor-not-allowed'
                            : undefined
                        }
                        error={errors.adminPhone}
                        helperText={
                          isMobileLocked
                            ? 'Locked to your signed-in TokenDesk number.'
                            : 'Mobile number must be valid E.164 format (e.g. +919876543210).'
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Admin Email
                      </span>
                      <Input
                        type="email"
                        placeholder="admin@horizonclinic.in"
                        value={adminEmail}
                        onChange={(e) => {
                          setAdminEmail(e.target.value);
                          clearFieldError('adminEmail');
                        }}
                        leftIcon={<Mail className="h-4 w-4" />}
                        error={errors.adminEmail}
                        helperText="Optional — used for approval notices."
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-3.5 text-xs text-teal-900 flex items-start gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      You will use <strong>Admin Mobile (for OTP)</strong> to
                      sign into the Clinic Portal and activate your clinic once
                      Super Admin reviews your application.
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 2: CLINIC DETAILS */}
              {step === 2 && (
                <div className="space-y-4 animate-fade-in-up">
                  <Input
                    label="Clinic / Hospital Name"
                    placeholder="e.g. Horizon Multi-Specialty Clinic"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      clearFieldError('name');
                    }}
                    leftIcon={<Building2 className="h-4 w-4" />}
                    error={errors.name}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Select
                      label="Clinic Category"
                      value={type}
                      onChange={(e) => setType(e.target.value)}
                    >
                      {CLINIC_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>

                    <Input
                      label="Registration / License ID (Optional)"
                      placeholder="e.g. KA-BLR-MED-9042"
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Official Clinic Email"
                      type="email"
                      placeholder="desk@horizonclinic.in"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      leftIcon={<Mail className="h-4 w-4" />}
                      error={errors.email}
                    />

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                          Reception Phone
                        </span>
                        {canCopyAdminMobile && (
                          <button
                            type="button"
                            onClick={handleCopyAdminToReceptionPhone}
                            className="text-[11px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                          >
                            Use admin mobile
                          </button>
                        )}
                      </div>
                      <Input
                        type="tel"
                        inputMode="tel"
                        placeholder="+91 80 4092 1100"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          clearFieldError('phone');
                        }}
                        leftIcon={<Phone className="h-4 w-4" />}
                        error={errors.phone}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: LOCATION, HOURS & FINAL REVIEW */}
              {step === 3 && (
                <div className="space-y-4 animate-fade-in-up">
                  <Input
                    label="Street Address"
                    placeholder="Building, Street, Landmark"
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      clearFieldError('address');
                    }}
                    leftIcon={<MapPin className="h-4 w-4" />}
                    error={errors.address}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Input
                      label="City"
                      placeholder="Bengaluru"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        clearFieldError('city');
                      }}
                      error={errors.city}
                    />
                    <Input
                      label="State"
                      placeholder="Karnataka"
                      value={stateName}
                      onChange={(e) => {
                        setStateName(e.target.value);
                        clearFieldError('stateName');
                      }}
                      error={errors.stateName}
                    />
                    <Input
                      label="PIN / Postal Code"
                      placeholder="560038"
                      value={postalCode}
                      onChange={(e) => {
                        setPostalCode(e.target.value);
                        clearFieldError('postalCode');
                      }}
                      error={errors.postalCode}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <Input
                      label="Opening Time"
                      type="time"
                      value={openingTime}
                      onChange={(e) => {
                        setOpeningTime(e.target.value);
                        clearFieldError('closingTime');
                      }}
                    />
                    <Input
                      label="Closing Time"
                      type="time"
                      value={closingTime}
                      onChange={(e) => {
                        setClosingTime(e.target.value);
                        clearFieldError('closingTime');
                      }}
                      error={errors.closingTime}
                    />
                    <Select
                      label="Default Consult Time"
                      value={avgConsultMins}
                      onChange={(e) => setAvgConsultMins(e.target.value)}
                    >
                      <option value="10">10 mins / patient</option>
                      <option value="12">12 mins / patient</option>
                      <option value="15">15 mins / patient</option>
                      <option value="20">20 mins / patient</option>
                      <option value="30">30 mins / patient</option>
                    </Select>
                  </div>

                  <label className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 cursor-pointer hover:border-slate-300 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="h-4 w-4 text-teal-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          Allow Walk-In Desk Tokens
                        </p>
                        <p className="text-xs text-slate-500">
                          Receptionists can issue walk-in tokens alongside
                          online bookings.
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={walkinEnabled}
                      onChange={(e) => setWalkinEnabled(e.target.checked)}
                      className="h-4 w-4 accent-teal-600 rounded shrink-0"
                    />
                  </label>

                  {/* Registration Summary */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-bold uppercase tracking-wider text-slate-500">
                        Registration Summary
                      </p>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        Edit Admin
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-slate-700">
                      <div className="truncate">
                        <span className="text-slate-500">Admin:</span>{' '}
                        <strong className="text-slate-900">
                          {adminName.trim() || 'Clinic Administrator'}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">OTP Mobile:</span>{' '}
                        <strong className="font-mono-token text-slate-900">
                          {effectiveAdminMobile.trim() || '—'}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">Clinic:</span>{' '}
                        <strong className="text-slate-900">
                          {name.trim() || 'New Clinic'}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">License:</span>{' '}
                        <strong className="font-mono-token text-slate-900">
                          {registrationNumber.trim() || '—'}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">Location:</span>{' '}
                        <strong className="text-slate-900">
                          {[city.trim(), stateName.trim()]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-500">OPD Hours:</span>{' '}
                        <strong className="text-slate-900">
                          {formatTime12h(openingTime)} –{' '}
                          {formatTime12h(closingTime)}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={agreedTerms}
                      onChange={(e) => {
                        setAgreedTerms(e.target.checked);
                        clearFieldError('agreedTerms');
                      }}
                      className="mt-0.5 h-4 w-4 accent-teal-600 rounded shrink-0"
                    />
                    <span>
                      I confirm that I am authorized to register this medical
                      facility and manage outpatient doctor queues on TokenDesk.
                    </span>
                  </label>
                  {errors.agreedTerms && (
                    <p className="text-xs font-medium text-rose-600">
                      {errors.agreedTerms}
                    </p>
                  )}
                </div>
              )}

              {step === 3 && submitError && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                {step > 1 ? (
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                    leftIcon={<ArrowLeft className="h-4 w-4" />}
                  >
                    Back
                  </Button>
                ) : (
                  <Link
                    href="/login"
                    className="text-center sm:text-left text-xs font-semibold text-slate-500 hover:text-teal-700 py-1"
                  >
                    Already registered? Sign in →
                  </Link>
                )}

                {step < 3 ? (
                  <Button
                    className="w-full sm:w-auto"
                    onClick={handleNext}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Continue
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    className="w-full sm:w-auto"
                    isLoading={isSubmitting}
                    rightIcon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    Complete Registration
                  </Button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
