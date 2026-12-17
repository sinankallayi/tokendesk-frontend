'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarPlus,
  Clock,
  LayoutDashboard,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  Users,
  Zap,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  fetchPublicBookingDirectory,
  type PublicBookingDirectory,
} from '@/lib/bookings/public-directory';
import { resolvePostOtpRedirect } from '@/lib/auth/redirect';
import { isLiveAuthEnabled } from '@/lib/supabase/config';
import { getRegisterClinicHref } from '@/lib/clinics/clinic-approval';
import { isDashboardRole } from '@/types/database';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { LiveQueueHeroWidget } from '@/components/landing/LiveQueueHeroWidget';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';

function formatSmartTitleCase(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word !== word.toLowerCase()) return word;
      return word.replace(/[a-z]/i, (ch) => ch.toUpperCase());
    })
    .join(' ');
}

const FEATURES = [
  {
    icon: Activity,
    title: 'Real-Time Token Board',
    description:
      'Syncs live waiting room positions across patient phones, reception desks, and clinic TV displays.',
    accent: 'text-teal-600 bg-teal-50',
  },
  {
    icon: CalendarClock,
    title: 'Smart OPD Session Caps',
    description:
      'Configure morning and evening shifts, daily token limits, active consultation dates, and seamless walk-in issuance.',
    accent: 'text-sky-600 bg-sky-50',
  },
  {
    icon: Smartphone,
    title: 'Passwordless OTP Access',
    description:
      'Fast 6-digit mobile OTP verification for clinic administrators and staff — secure, password-free sign-in in seconds.',
    accent: 'text-emerald-600 bg-emerald-50',
  },
  {
    icon: Stethoscope,
    title: 'Multi-Doctor Queue Routing',
    description:
      'Track live duty status per doctor (Available, In Consultation, On Break) with dedicated OPD queues.',
    accent: 'text-indigo-600 bg-indigo-50',
  },
  {
    icon: Users,
    title: 'Unified Walk-In & Online Desk',
    description:
      'Front-desk staff can issue walk-in tokens in one click and advance consultations with zero queue collision.',
    accent: 'text-amber-600 bg-amber-50',
  },
  {
    icon: Clock,
    title: 'Accurate Wait Predictions',
    description:
      'Patients see exact tokens ahead and estimated turn time so waiting rooms stay calm and uncrowded.',
    accent: 'text-rose-600 bg-rose-50',
  },
];

const PATIENT_STEPS = [
  {
    step: '01',
    title: 'Pick Clinic & Specialist',
    description:
      'Browse verified clinics, check live doctor schedules, shift timings, and remaining token slots.',
  },
  {
    step: '02',
    title: 'Reserve Your OPD Token',
    description:
      'Choose today or an upcoming session and receive an instant digital token pass with QR code.',
  },
  {
    step: '03',
    title: 'Arrive Right on Time',
    description:
      'Watch live queue progress from home and walk into the cabin only when your token is called.',
  },
];

const CLINIC_STEPS = [
  {
    step: '01',
    title: 'Register Clinic in 2 Minutes',
    description:
      'Enter clinic credentials, operating hours, and admin contact to activate your dedicated workspace.',
  },
  {
    step: '02',
    title: 'Add Doctors & Sessions',
    description:
      'Add doctors, set daily OPD shifts, configure token limits, and enable upcoming consultation dates.',
  },
  {
    step: '03',
    title: 'Run Live OPD Queues',
    description:
      'Advance patients with one click ("Complete & Call Next") while online and walk-in queues stay in sync.',
  },
];

export default function LandingPage() {
  const { currentUser, isHydrated } = useAppState();
  const registerClinicHref = getRegisterClinicHref(Boolean(currentUser));
  const [flowMode, setFlowMode] = useState<'patients' | 'clinics'>('patients');
  const [directory, setDirectory] = useState<PublicBookingDirectory | null>(
    null
  );
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [directoryError, setDirectoryError] = useState(false);
  const directoryLoading = !directory && !directoryError;

  const shouldRedirectToPortal =
    isLiveAuthEnabled && isHydrated && Boolean(currentUser && isDashboardRole(currentUser.role));

  useEffect(() => {
    if (!shouldRedirectToPortal || !currentUser) return;
    const target = resolvePostOtpRedirect(currentUser.role, null);
    if (typeof window !== 'undefined') {
      window.location.replace(target);
    }
  }, [shouldRedirectToPortal, currentUser]);

  const retryDirectory = () => {
    setDirectoryError(false);
    setDirectoryAttempt((attempt) => attempt + 1);
  };

  useEffect(() => {
    let active = true;
    fetchPublicBookingDirectory()
      .then((result) => {
        if (active) setDirectory(result);
      })
      .catch(() => {
        if (active) setDirectoryError(true);
      });
    return () => {
      active = false;
    };
  }, [directoryAttempt]);

  const steps = flowMode === 'patients' ? PATIENT_STEPS : CLINIC_STEPS;

  const clinicCount = directory?.clinics.length ?? '—';
  const doctorCount = directory?.doctors.length ?? '—';
  const sessionCount = directory?.sessions.length ?? '—';

  const featuredClinics = useMemo(() => {
    if (!directory) return [];

    const mapped = directory.clinics.map((clinic) => {
      const clinicDoctors = directory.doctors.filter(
        (d) => d.clinic_id === clinic.id
      );
      const clinicSessions = directory.sessions.filter((s) =>
        clinicDoctors.some((d) => d.id === s.doctor_id)
      );
      const nextDate = directory.dates.find((d) =>
        clinicSessions.some((s) => s.id === d.session_id)
      );
      const formattedCity = formatSmartTitleCase(clinic.city);
      const formattedAddress = [
        formatSmartTitleCase(clinic.address),
        formattedCity,
      ]
        .filter(Boolean)
        .join(', ');

      return {
        id: clinic.id,
        name: formatSmartTitleCase(clinic.name) || clinic.name,
        typeLabel: 'Verified Clinic',
        addressLabel: formattedAddress || 'Verified OPD Facility',
        docCount: clinicDoctors.length,
        sessionCount: clinicSessions.length,
        isLiveOpd: clinicSessions.length > 0,
        badgeLabel:
          clinicSessions.length > 0
            ? `${clinicSessions.length} Live OPD`
            : 'Open',
        queueLabel: nextDate?.next_token ? `#${nextDate.next_token}` : '—',
        queueCaption: 'Next Token',
        avgLabel: formattedCity || '—',
        avgCaption: 'City',
        href: `/book?clinic=${encodeURIComponent(clinic.id)}`,
        statusHref: `/status?clinic=${encodeURIComponent(clinic.id)}`,
      };
    });

    // Prioritize clinics with live doctors & active OPD sessions first
    return mapped
      .sort((a, b) => {
        if (a.sessionCount !== b.sessionCount) {
          return b.sessionCount - a.sessionCount;
        }
        if (a.docCount !== b.docCount) {
          return b.docCount - a.docCount;
        }
        return a.name.localeCompare(b.name);
      })
      .slice(0, 3);
  }, [directory]);

  if (shouldRedirectToPortal) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EEF2F6] px-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-center shadow-sm space-y-2">
          <div className="h-6 w-6 mx-auto rounded-full border-2 border-teal-600 border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-slate-700">
            Opening your portal...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">

      <main className="flex-1">
        {/* Hero Section on soft clinical mist gradient */}
        <section className="relative overflow-hidden border-b border-slate-200/90 bg-gradient-to-b from-[#E7F3F2] via-[#F0F5F8] to-[#EEF2F6]">
          <div className="absolute inset-0 bg-clinical-grid opacity-40 pointer-events-none" />
          <div className="absolute -top-32 right-0 h-96 w-96 rounded-full bg-teal-200/35 blur-3xl pointer-events-none" />

          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-5 pb-12 sm:pt-7 sm:pb-16 lg:pt-8 lg:pb-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-12 items-center">
              {/* Left Copy */}
              <div className="lg:col-span-6 space-y-5 sm:space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white/90 px-3.5 py-1.5 text-xs font-bold text-teal-800 shadow-2xs">
                  <Zap className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                  Zero-Crowding Clinic OPD Platform
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
                  Calm waiting rooms.{' '}
                  <span className="text-teal-700">
                    Predictable doctor tokens.
                  </span>
                </h1>

                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  TokenDesk connects patients and outpatient clinics with instant
                  online token booking, smart doctor session limits, and live
                  queue tracking — keeping every waiting room calm and
                  organized.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                  <Link href="/book" className="w-full sm:w-auto">
                    <Button
                      size="lg"
                      className="w-full sm:w-auto"
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                    >
                      Book a Token
                    </Button>
                  </Link>
                  <Link href={registerClinicHref} className="w-full sm:w-auto">
                    <Button
                      variant="outline"
                      size="lg"
                      className="w-full sm:w-auto bg-white"
                      leftIcon={<Building2 className="h-4 w-4" />}
                    >
                      Register Your Clinic
                    </Button>
                  </Link>
                </div>

                <div className="grid grid-cols-3 gap-3 sm:gap-6 pt-5 border-t border-slate-300/60 max-w-lg">
                  <div className="min-w-0">
                    {directoryLoading ? (
                      <Skeleton className="h-7 w-12 mb-1" />
                    ) : (
                      <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                        {clinicCount}
                      </p>
                    )}
                    <p className="text-[11px] sm:text-xs text-slate-600 font-medium text-balance">
                      Active Clinics
                    </p>
                  </div>
                  <div className="min-w-0">
                    {directoryLoading ? (
                      <Skeleton className="h-7 w-12 mb-1" />
                    ) : (
                      <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                        {doctorCount}
                      </p>
                    )}
                    <p className="text-[11px] sm:text-xs text-slate-600 font-medium text-balance">
                      OPD Specialists
                    </p>
                  </div>
                  <div className="min-w-0">
                    {directoryLoading ? (
                      <Skeleton className="h-7 w-12 mb-1" />
                    ) : (
                      <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-teal-700">
                        {sessionCount}
                      </p>
                    )}
                    <p className="text-[11px] sm:text-xs text-slate-600 font-medium text-balance">
                      Live OPD Sessions
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Interactive Live Queue Preview */}
              <div className="lg:col-span-6 min-w-0">
                <LiveQueueHeroWidget
                  directory={directory}
                  isLoading={directoryLoading}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Quick Access Strip — clean floating white cards over #EEF2F6 */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 lg:pt-0 lg:-mt-8 relative z-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {[
              {
                href: '/book',
                title: 'Patient Token Booking',
                desc: 'Book doctor slots in 4 steps',
                icon: CalendarPlus,
                badge: 'Patient',
                prefetch: undefined,
              },
              {
                href: '/status',
                title: 'Live Token Status',
                desc: 'Real-time queue & turn timer',
                icon: Activity,
                badge: 'Live Feed',
                prefetch: undefined,
              },
              {
                href: registerClinicHref,
                title: 'Clinic Registration',
                desc: 'Onboard clinic in 3 steps',
                icon: Building2,
                badge: 'Onboarding',
                prefetch: undefined,
              },
              {
                href: '/clinicdashboard',
                title: 'Clinic Admin Console',
                desc: 'Manage queues, doctors & OPD',
                icon: LayoutDashboard,
                badge: 'Admin',
                prefetch: false as const,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.href}
                  href={card.href}
                  prefetch={card.prefetch}
                  className="group h-full rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm shadow-slate-900/[0.04] hover:border-teal-300 hover:shadow-md hover:-translate-y-0.5 transition-all flex items-start gap-3.5"
                >
                  <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700 group-hover:bg-teal-600 group-hover:text-white transition-colors shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                        {card.badge}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                      {card.desc}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Feature Bento Grid — crisp white cards on cool #EEF2F6 */}
        <section
          id="features"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16 lg:py-20"
        >
          <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12">
            <Badge variant="teal">Built for Outpatient Precision</Badge>
            <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Everything clinics &amp; patients need for effortless OPD flow
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              Purpose-built for modern outpatient clinics to manage doctors,
              daily shift capacities, walk-ins, and live patient flow
              effortlessly.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="h-full flex flex-col rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs ring-1 ring-slate-900/[0.02] hover:shadow-md hover:border-slate-300 transition-all"
                >
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl shrink-0 ${feat.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed flex-1">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Interactive How It Works — recessed slate-mist band */}
        <section className="bg-[#E3EBF0]/80 border-y border-slate-200/90 py-14 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
              <div>
                <Badge variant="sky">Workflows</Badge>
                <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                  How TokenDesk works
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl bg-white/90 p-1 border border-slate-200/90 shadow-2xs self-start">
                <button
                  type="button"
                  onClick={() => setFlowMode('patients')}
                  className={`rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    flowMode === 'patients'
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  For Patients
                </button>
                <button
                  type="button"
                  onClick={() => setFlowMode('clinics')}
                  className={`rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    flowMode === 'clinics'
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  For Clinics
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {steps.map((item) => (
                <div
                  key={item.step}
                  className="h-full flex flex-col rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-xs"
                >
                  <span className="font-mono-token text-xs font-extrabold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1 self-start">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-4 text-lg font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed flex-1">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Featured Live Clinics — crisp white cards over #EEF2F6 */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16 lg:py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Clinics accepting tokens today
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Pick a clinic to view live doctor sessions and reserve your spot.
              </p>
            </div>
            <Link href="/book" className="self-start sm:self-auto">
              <Button
                variant="outline"
                size="sm"
                className="bg-white"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                View All Clinics
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {directoryLoading ? (
              Array.from({ length: 3 }, (_, idx) => (
                <div
                  key={idx}
                  role="status"
                  aria-label="Loading clinic"
                  className="h-full rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-6 w-24 rounded-full" />
                      <Skeleton className="h-4 w-20" />
                    </div>
                    <Skeleton className="h-5 w-48 max-w-full" />
                    <Skeleton className="h-3.5 w-36 max-w-full" />
                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F4F7FA] p-3 border border-slate-200/70">
                      <Skeleton className="h-9 w-full" />
                      <Skeleton className="h-9 w-full" />
                      <Skeleton className="h-9 w-full" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-9 w-28 rounded-xl" />
                  </div>
                </div>
              ))
            ) : directoryError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-8 text-center sm:col-span-2 lg:col-span-3 space-y-3">
                <p className="text-sm font-semibold text-rose-800">
                  We couldn’t load the clinic directory. Please try again.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={retryDirectory}
                >
                  Retry
                </Button>
              </div>
            ) : featuredClinics.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center sm:col-span-2 lg:col-span-3">
                <p className="text-sm text-slate-500">
                  No verified clinics are accepting tokens right now. Check back
                  soon or register your clinic.
                </p>
              </div>
            ) : (
              featuredClinics.map((clinic) => (
                <div
                  key={clinic.id}
                  className="h-full rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs hover:shadow-md hover:border-teal-300/80 transition-all flex flex-col justify-between gap-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={clinic.isLiveOpd ? 'emerald' : 'teal'}
                        dot={clinic.isLiveOpd}
                        pulse={clinic.isLiveOpd}
                      >
                        {clinic.badgeLabel}
                      </Badge>
                      <span className="text-xs font-medium text-slate-500 truncate">
                        {clinic.typeLabel}
                      </span>
                    </div>

                    <h3 className="mt-3.5 text-base font-bold text-slate-900 text-pretty">
                      {clinic.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 flex items-center gap-1 min-w-0">
                      <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                      <span className="line-clamp-2">{clinic.addressLabel}</span>
                    </p>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F4F7FA] p-3 text-center border border-slate-200/70">
                      <div className="min-w-0">
                        <p className="font-mono-token text-sm font-bold text-slate-900">
                          {clinic.docCount}
                        </p>
                        <p className="text-[11px] text-slate-500">Doctors</p>
                      </div>
                      <div className="min-w-0 border-x border-slate-200/80 px-1">
                        <p className="font-mono-token text-sm font-bold text-slate-900">
                          {clinic.queueLabel}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {clinic.queueCaption}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="font-mono-token text-sm font-bold text-teal-700 truncate">
                          {clinic.avgLabel}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {clinic.avgCaption}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <Link
                      href={clinic.statusHref}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
                    >
                      My Queue
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                    <Link href={clinic.href} className="shrink-0">
                      <Button
                        size="sm"
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                      >
                        Book Token
                      </Button>
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-14 sm:pb-16 lg:pb-20">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-[#0B2D2C] px-6 py-9 sm:px-10 sm:py-12 lg:px-12 text-white shadow-xl shadow-slate-900/15 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2.5 relative z-10">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-400">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Built for Modern Outpatient Clinics
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Launch your clinic&apos;s digital token desk today.
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Register your clinic profile, configure doctor OPD sessions, and
                start issuing online &amp; walk-in tokens in under three
                minutes.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto shrink-0 relative z-10">
              <Link href={registerClinicHref} className="w-full sm:w-auto">
                <Button size="lg" className="w-full sm:w-auto">
                  Register Clinic
                </Button>
              </Link>
              <Link
                href="/clinicdashboard"
                prefetch={false}
                className="w-full sm:w-auto"
              >
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto bg-slate-900/90 border-slate-700 text-white hover:bg-slate-800 hover:border-slate-600"
                  leftIcon={<LayoutDashboard className="h-4 w-4 text-teal-400" />}
                >
                  Clinic Portal
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
