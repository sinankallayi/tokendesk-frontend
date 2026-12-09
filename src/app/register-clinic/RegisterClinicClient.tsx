'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  buildClinicApplicationPayload,
  REGISTER_CLINIC_LOGIN_HREF,
  submitClinicApplicationRequest,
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
import type { Profile } from '@/types/database';

const STEPS = [
  { id: 1, title: 'Clinic Details', icon: Building2 },
  { id: 2, title: 'Location & Hours', icon: MapPin },
  { id: 3, title: 'Admin & Review', icon: UserCheck },
] as const;

export default function RegisterClinicClient({
  initialUser = null,
}: {
  initialUser?: Profile | null;
}) {
  const router = useRouter();
  const { currentUser, isHydrated, loginUser, registerClinic } = useAppState();
  const { showToast } = useToast();

  const resolvedUser = currentUser ?? initialUser;
  const isMockMode = dataService.isMockMode();
  const draftHydratedRef = useRef(false);
  const prefilledForUserRef = useRef<string | null>(null);

  // The admin mobile is the caller's already-verified sign-in number.
  // It is derived server-side from the session at submission; the form
  // only displays it (read-only).
  const verifiedMobile =
    resolvedUser?.mobile_number?.trim() || resolvedUser?.phone?.trim() || '';

  // Login-first gate (client side; the server page gate runs first on
  // direct loads). Guests go to OTP login and return here via `next`.
  useEffect(() => {
    if (!isMockMode && isHydrated && !resolvedUser) {
      router.replace(REGISTER_CLINIC_LOGIN_HREF);
    }
  }, [isMockMode, isHydrated, resolvedUser, router]);

  // Prefill admin name from the authenticated profile (once per user).
  useEffect(() => {
    if (!resolvedUser) return;
    if (prefilledForUserRef.current === resolvedUser.id) return;
    prefilledForUserRef.current = resolvedUser.id;
    setAdminName((prev) => prev || resolvedUser.full_name || '');
  }, [resolvedUser]);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 1
  const [name, setName] = useState('');
  const [type, setType] = useState<string>(CLINIC_TYPES[0]);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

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
  const [adminName, setAdminName] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);

  // Sync SSR authenticated user into client context if context is not populated yet
  useEffect(() => {
    if (initialUser && !currentUser) {
      loginUser(initialUser);
    }
  }, [initialUser, currentUser, loginUser]);

  // Restore any saved onboarding draft after returning from OTP login
  useEffect(() => {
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
      if (typeof saved.phone === 'string') setPhone(saved.phone);
      if (typeof saved.address === 'string') setAddress(saved.address);
      if (typeof saved.city === 'string') setCity(saved.city);
      if (typeof saved.stateName === 'string') setStateName(saved.stateName);
      if (typeof saved.postalCode === 'string') setPostalCode(saved.postalCode);
      if (typeof saved.openingTime === 'string') setOpeningTime(saved.openingTime);
      if (typeof saved.closingTime === 'string') setClosingTime(saved.closingTime);
      if (typeof saved.avgConsultMins === 'string') setAvgConsultMins(saved.avgConsultMins);
      if (typeof saved.walkinEnabled === 'boolean') setWalkinEnabled(saved.walkinEnabled);
      if (typeof saved.adminName === 'string') setAdminName(saved.adminName);
      if (typeof saved.adminPhone === 'string') setAdminPhone(saved.adminPhone);
      if (typeof saved.adminEmail === 'string') setAdminEmail(saved.adminEmail);
      if (typeof saved.agreedTerms === 'boolean') setAgreedTerms(saved.agreedTerms);
    }
    draftHydratedRef.current = true;
  }, []);

  // Persist draft whenever form fields or step update
  useEffect(() => {
    if (!draftHydratedRef.current) return;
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

  const validateStep = (targetStep: 1 | 2 | 3): boolean => {
    const nextErrors: Record<string, string> = {};

    if (
      targetStep === 2 &&
      openingTime &&
      closingTime &&
      closingTime <= openingTime
    ) {
      nextErrors.closingTime = 'Closing time must be after opening time.';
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

    if (isMockMode) {
      const clinicTitle = name.trim() || 'New Clinic';
      const { clinic } = registerClinic(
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
          phone: verifiedMobile || adminPhone.trim(),
          email: adminEmail.trim(),
        }
      );

      clearClinicOnboardingDraft();
      showToast({
        variant: 'info',
        title: 'Application Submitted',
        description: `${clinic.name} is waiting for Super Admin approval.`,
      });
      router.push('/clinic-status');
      return;
    }

    if (!resolvedUser) {
      router.replace(REGISTER_CLINIC_LOGIN_HREF);
      return;
    }

    if (!verifiedMobile) {
      const message =
        'Your verified mobile number is missing from your signed-in profile. Sign in again with mobile OTP to continue.';
      setSubmitError(message);
      showToast({
        variant: 'error',
        title: 'Verified Mobile Required',
        description: message,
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
        // Clinic reception/contact phone stays a separate editable field;
        // the admin mobile is the verified sign-in number (read-only).
        phoneNumber: phone.trim() || verifiedMobile,
        address,
        city,
        state: stateName,
        postalCode,
        openingTime,
        closingTime,
        avgConsultationMinutes: Number(avgConsultMins) || 12,
        walkinEnabled,
        adminFullName: adminName || resolvedUser.full_name,
        adminMobile: verifiedMobile,
        adminEmail: adminEmail || resolvedUser?.email,
      });

      const receipt = await submitClinicApplicationRequest(payload);
      clearClinicOnboardingDraft();

      showToast({
        variant: 'success',
        title: 'Waiting for Super Admin Approval',
        description: `${receipt.clinic_name} application was submitted. Track it any time from Application Status.`,
      });
      router.push('/clinic-status');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to submit clinic registration.';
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

  // Live mode, signed out: redirect (effect above) plus an explicit prompt
  // so the form never renders for guests.
  if (!isMockMode && isHydrated && !resolvedUser) {
    return (
      <main className="flex-1 mx-auto max-w-xl w-full px-4 sm:px-6 lg:px-8 py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm space-y-4 text-center">
          <h2 className="text-xl font-extrabold text-slate-900">
            Sign in to register your clinic
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Clinic registration is tied to your verified mobile account so
            Super Admin approval and activation stay secure. You&apos;ll return
            to this form right after sign-in.
          </p>
          <Link href={REGISTER_CLINIC_LOGIN_HREF} className="inline-block">
            <Button size="lg">Continue to Mobile OTP Sign-In</Button>
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Onboarding Info Panel */}
        <div className="lg:col-span-5 rounded-3xl bg-slate-950 p-7 sm:p-8 text-white space-y-6">
          <Badge variant="teal" className="bg-teal-950 text-teal-300 border-teal-800">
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
              const isDone = step > s.id;
              const isCurrent = step === s.id;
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
              You&apos;re signed in with your verified mobile number, so no
              separate OTP is needed now. Once Super Admin approves your
              clinic, activate your workspace and we&apos;ll unlock doctor,
              session, and booking features.
            </p>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-7">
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
                    label="Medical Registration No. (Optional)"
                    placeholder="e.g. KA-BLR-88241"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Clinic Email"
                    type="email"
                    placeholder="care@horizonclinic.in"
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
                        Clinic owners can issue walk-in tokens alongside online
                        bookings.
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
                  <Input
                    label="Admin Mobile (your verified sign-in number)"
                    placeholder="Verified mobile"
                    value={verifiedMobile || adminPhone}
                    readOnly
                    error={errors.adminPhone}
                  />
                  <Input
                    label="Admin Email"
                    type="email"
                    placeholder="admin@horizonclinic.in"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    error={errors.adminEmail}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  This number comes from your verified TokenDesk sign-in and
                  can&apos;t be changed here. Use the separate Reception Phone
                  field (Step 1) for a different clinic contact number.
                </p>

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
                        {[city.trim(), stateName.trim()].filter(Boolean).join(', ') || '—'}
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
                  href="/clinic-status"
                  className="text-xs font-semibold text-slate-500 hover:text-teal-700"
                >
                  Check existing application →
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
                  Submit for Approval
                </Button>
              )}
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
