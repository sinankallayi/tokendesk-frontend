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
  MapPin,
  ShieldCheck,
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
import { formatTime12h } from '@/lib/utils';
import type { Clinic, Profile } from '@/types/database';

const STEPS = [
  { id: 1, title: 'Clinic Details', icon: Building2 },
  { id: 2, title: 'Location & Hours', icon: MapPin },
  { id: 3, title: 'Admin & Review', icon: UserCheck },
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

  // Step 1
  const [name, setName] = useState('');
  const [type, setType] = useState<string>(CLINIC_TYPES[0]);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91 ');

  // Step 2
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00');
  const [closingTime, setClosingTime] = useState('20:00');
  const [avgConsultMins, setAvgConsultMins] = useState('12');
  const [walkinEnabled, setWalkinEnabled] = useState(true);

  // Step 3
  const [adminName, setAdminName] = useState(() => initialUser?.full_name ?? '');
  const [adminPhone, setAdminPhone] = useState('+91 ');
  const [adminEmail, setAdminEmail] = useState(() => initialUser?.email ?? '');
  const [agreedTerms, setAgreedTerms] = useState(true);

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

    if (targetStep === 2) {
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
    }

    if (targetStep === 3) {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

  return (
    <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Onboarding Info Panel */}
        <div className="lg:col-span-5 rounded-3xl bg-slate-950 p-7 sm:p-8 text-white space-y-6">
          <Badge
            variant="teal"
            className="bg-teal-950 text-teal-300 border-teal-800"
          >
            Clinic Onboarding
          </Badge>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              Bring your clinic&apos;s OPD queue online in 3 quick steps.
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Register your clinic record, define operating hours, and assign
              your administrator account. Mapped cleanly to Supabase{' '}
              <code className="text-teal-300">clinics</code> &amp;{' '}
              <code className="text-teal-300">profiles</code> tables.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isDone = submittedResult !== null || step > s.id;
              const isCurrent = submittedResult === null && step === s.id;
              return (
                <div
                  key={s.id}
                  className={`flex items-center gap-3.5 rounded-2xl border px-4 py-3 transition-all ${
                    isCurrent
                      ? 'border-teal-500 bg-slate-900'
                      : isDone
                      ? 'border-emerald-800/70 bg-slate-900/60'
                      : 'border-slate-800 bg-slate-900/30 opacity-70'
                  }`}
                >
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isDone
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : isCurrent
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <Icon className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Step 0{s.id}
                    </p>
                    <p className="text-sm font-bold text-white">{s.title}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs text-slate-300 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-teal-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {isMobileLocked ? (
                <>
                  You&apos;re signed in with{' '}
                  <strong className="text-white font-mono-token">
                    {verifiedMobile}
                  </strong>
                  . Your admin mobile number is automatically locked to your
                  verified account.
                </>
              ) : (
                <>
                  Fill out your clinic &amp; admin mobile number below to submit
                  for review. Once approved by Super Admin, sign in with OTP on
                  that mobile number to unlock your clinic portal.
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right Form Card / Success Screen */}
        <div className="lg:col-span-7">
          {submittedResult ? (
            <div className="rounded-3xl border border-emerald-200 bg-white p-6 sm:p-8 shadow-sm space-y-6 animate-fade-in-up">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <Badge
                    variant={
                      submittedResult.isLiveApprovalFlow ? 'amber' : 'emerald'
                    }
                  >
                    {submittedResult.isLiveApprovalFlow
                      ? 'Pending Super Admin Approval'
                      : 'Active Clinic Workspace'}
                  </Badge>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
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
              className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Step {step} of 3
                  </p>
                  <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
                    {STEPS[step - 1].title}
                  </h2>
                </div>
                <span className="text-xs font-semibold text-slate-500">
                  {Math.round((step / 3) * 100)}% Complete
                </span>
              </div>

              {step === 1 && (
                <div className="space-y-4 animate-fade-in-up">
                  <Input
                    label="Clinic / Hospital Name"
                    placeholder="e.g. Horizon Multi-Specialty Clinic"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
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
                      onChange={(e) => setEmail(e.target.value)}
                      error={errors.email}
                    />

                    <Input
                      label="Reception Phone"
                      placeholder="+91 80 4092 1100"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      error={errors.phone}
                    />
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4 animate-fade-in-up">
                  <Input
                    label="Street Address"
                    placeholder="Building, Street, Landmark"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    error={errors.address}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Input
                      label="City"
                      placeholder="Bengaluru"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      error={errors.city}
                    />
                    <Input
                      label="State"
                      placeholder="Karnataka"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      error={errors.stateName}
                    />
                    <Input
                      label="PIN / Postal Code"
                      placeholder="560038"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      error={errors.postalCode}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                    <Input
                      label="Opening Time"
                      type="time"
                      value={openingTime}
                      onChange={(e) => setOpeningTime(e.target.value)}
                    />
                    <Input
                      label="Closing Time"
                      type="time"
                      value={closingTime}
                      onChange={(e) => setClosingTime(e.target.value)}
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

                  <label className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 cursor-pointer">
                    <div className="flex items-center gap-3">
                      <Clock className="h-4 w-4 text-teal-600" />
                      <div>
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
                      className="h-4 w-4 accent-teal-600 rounded"
                    />
                  </label>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4 animate-fade-in-up">
                  <Input
                    label="Primary Admin Full Name"
                    placeholder="e.g. Dr. Rajesh Menon"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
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
                        placeholder="+91 98450 11223"
                        value={effectiveAdminMobile}
                        onChange={
                          isMobileLocked
                            ? undefined
                            : (e) => setAdminPhone(e.target.value)
                        }
                        readOnly={isMobileLocked}
                        className={
                          isMobileLocked
                            ? 'bg-slate-50 text-slate-600 cursor-not-allowed'
                            : undefined
                        }
                        error={errors.adminPhone}
                        helperText={
                          isMobileLocked
                            ? 'Locked to your signed-in TokenDesk number.'
                            : 'Enter the mobile number for clinic admin OTP sign-in.'
                        }
                      />
                    </div>

                    <Input
                      label="Admin Email"
                      type="email"
                      placeholder="admin@horizonclinic.in"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      error={errors.adminEmail}
                    />
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                    <p className="font-bold uppercase tracking-wider text-slate-500">
                      Registration Summary
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-slate-700">
                      <div>
                        <span className="text-slate-500">Clinic:</span>{' '}
                        <strong className="text-slate-900">
                          {name.trim() || 'New Clinic'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">License:</span>{' '}
                        <strong className="font-mono-token text-slate-900">
                          {registrationNumber.trim() || '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Location:</span>{' '}
                        <strong className="text-slate-900">
                          {[city.trim(), stateName.trim()]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </strong>
                      </div>
                      <div>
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
                      onChange={(e) => setAgreedTerms(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-teal-600 rounded"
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

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
                {step > 1 ? (
                  <Button
                    variant="outline"
                    onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                    leftIcon={<ArrowLeft className="h-4 w-4" />}
                  >
                    Back
                  </Button>
                ) : (
                  <Link
                    href="/login"
                    className="text-xs font-semibold text-slate-500 hover:text-teal-700"
                  >
                    Already registered? Sign in →
                  </Link>
                )}

                {step < 3 ? (
                  <Button
                    onClick={handleNext}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Continue
                  </Button>
                ) : (
                  <Button
                    type="submit"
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
