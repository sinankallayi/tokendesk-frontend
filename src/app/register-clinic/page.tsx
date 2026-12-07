'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { CLINIC_TYPES } from '@/lib/constants';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/ToastProvider';
import { formatTime12h } from '@/lib/utils';
import type { Clinic } from '@/types/database';

const STEPS = [
  { id: 1, title: 'Clinic Details', icon: Building2 },
  { id: 2, title: 'Location & Hours', icon: MapPin },
  { id: 3, title: 'Admin & Review', icon: UserCheck },
] as const;

export default function RegisterClinicPage() {
  const { registerClinic } = useAppState();
  const { showToast } = useToast();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [createdClinic, setCreatedClinic] = useState<Clinic | null>(null);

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
  const [adminName, setAdminName] = useState('');
  const [adminPhone, setAdminPhone] = useState('+91 ');
  const [adminEmail, setAdminEmail] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);

  const validateStep = (targetStep: 1 | 2 | 3): boolean => {
    const nextErrors: Record<string, string> = {};

    if (targetStep === 1) {
      if (name.trim().length < 3) {
        nextErrors.name = 'Enter your clinic or hospital name (min 3 chars).';
      }
      if (registrationNumber.trim().length < 4) {
        nextErrors.registrationNumber = 'Enter medical registration / license ID.';
      }
      if (!email.includes('@')) {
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
      if (closingTime <= openingTime) {
        nextErrors.closingTime = 'Closing time must be after opening time.';
      }
    }

    if (targetStep === 3) {
      if (adminName.trim().length < 2) {
        nextErrors.adminName = 'Enter primary administrator name.';
      }
      if (adminPhone.replace(/\D/g, '').length < 10) {
        nextErrors.adminPhone = 'Enter valid admin mobile for OTP sign-in.';
      }
      if (!adminEmail.includes('@')) {
        nextErrors.adminEmail = 'Enter valid admin email.';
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(3)) return;

    const { clinic } = registerClinic(
      {
        name: name.trim(),
        type,
        registration_number: registrationNumber.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim(),
        postal_code: postalCode.trim(),
        opening_time: openingTime,
        closing_time: closingTime,
        avg_consultation_minutes: Number(avgConsultMins) || 12,
        walkin_enabled: walkinEnabled,
      },
      {
        full_name: adminName.trim(),
        phone: adminPhone.trim(),
        email: adminEmail.trim(),
      }
    );

    setCreatedClinic(clinic);
    showToast({
      variant: 'success',
      title: 'Clinic Registered Successfully',
      description: `${clinic.name} is live and ready for doctor setup.`,
    });
  };

  const copyBookingLink = () => {
    if (!createdClinic) return;
    const url = `${window.location.origin}/book?clinic=${createdClinic.slug}`;
    navigator.clipboard?.writeText(url);
    showToast({
      variant: 'info',
      title: 'Booking Link Copied',
      description: url,
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar />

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
                <code className="text-teal-300">clinics</code> &{' '}
                <code className="text-teal-300">profiles</code> tables.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              {STEPS.map((s) => {
                const Icon = s.icon;
                const isDone = createdClinic !== null || step > s.id;
                const isCurrent = !createdClinic && step === s.id;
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
                Once registered, you can immediately add doctors, configure
                morning/evening token sessions, and share your booking URL with
                patients.
              </p>
            </div>
          </div>

          {/* Right Form Card / Success Screen */}
          <div className="lg:col-span-7">
            {createdClinic ? (
              <div className="rounded-3xl border border-emerald-200 bg-white p-6 sm:p-8 shadow-sm space-y-6 animate-fade-in-up">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <Badge variant="emerald">Active Clinic Workspace</Badge>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
                      {createdClinic.name} is registered!
                    </h2>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Clinic ID
                    </p>
                    <p className="font-mono-token font-bold text-slate-900 mt-0.5">
                      {createdClinic.id}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Registration Number
                    </p>
                    <p className="font-mono-token font-bold text-slate-900 mt-0.5">
                      {createdClinic.registration_number}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      OPD Hours
                    </p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {formatTime12h(createdClinic.opening_time)} –{' '}
                      {formatTime12h(createdClinic.closing_time)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Location
                    </p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {createdClinic.city}, {createdClinic.state}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                      Patient Booking Link
                    </p>
                    <p className="font-mono-token text-xs text-teal-900 truncate mt-0.5">
                      /book?clinic={createdClinic.slug}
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

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Link href="/dashboard/doctors" className="flex-1">
                    <Button
                      className="w-full"
                      size="lg"
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                    >
                      Add Doctors & Launch Dashboard
                    </Button>
                  </Link>
                  <Link href="/login">
                    <Button variant="outline" size="lg" className="w-full sm:w-auto">
                      OTP Login Screen
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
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
                      required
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
                        label="Registration / License ID"
                        required
                        placeholder="e.g. KA-BLR-MED-9042"
                        value={registrationNumber}
                        onChange={(e) => setRegistrationNumber(e.target.value)}
                        error={errors.registrationNumber}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label="Official Clinic Email"
                        type="email"
                        required
                        placeholder="desk@horizonclinic.in"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        error={errors.email}
                      />

                      <Input
                        label="Reception Phone"
                        required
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
                      required
                      placeholder="Building, Street, Landmark"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      error={errors.address}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <Input
                        label="City"
                        required
                        placeholder="Bengaluru"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        error={errors.city}
                      />
                      <Input
                        label="State"
                        required
                        placeholder="Karnataka"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        error={errors.stateName}
                      />
                      <Input
                        label="PIN / Postal Code"
                        required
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
                        required
                        value={openingTime}
                        onChange={(e) => setOpeningTime(e.target.value)}
                      />
                      <Input
                        label="Closing Time"
                        type="time"
                        required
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
                            Receptionists can issue walk-in tokens alongside online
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
                      required
                      placeholder="e.g. Dr. Rajesh Menon"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      error={errors.adminName}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label="Admin Mobile (for OTP)"
                        required
                        placeholder="+91 98450 11223"
                        value={adminPhone}
                        onChange={(e) => setAdminPhone(e.target.value)}
                        error={errors.adminPhone}
                      />
                      <Input
                        label="Admin Email"
                        type="email"
                        required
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
                          <strong className="text-slate-900">{name}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">License:</span>{' '}
                          <strong className="font-mono-token text-slate-900">
                            {registrationNumber}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Location:</span>{' '}
                          <strong className="text-slate-900">
                            {city}, {stateName}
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

      <PublicFooter />
    </div>
  );
}
