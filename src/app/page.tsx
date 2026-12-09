'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  MapPin,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  Users,
  Zap,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { TODAY_DATE_ISO } from '@/data/mock-data';
import {
  fetchPublicBookingDirectory,
  type PublicBookingDirectory,
} from '@/lib/bookings/public-directory';
import { resolvePostOtpRedirect } from '@/lib/auth/redirect';
import { getRegisterClinicHref } from '@/lib/clinics/clinic-approval';
import { dataService } from '@/lib/services/dataService';
import { isDashboardRole } from '@/types/database';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { LiveQueueHeroWidget } from '@/components/landing/LiveQueueHeroWidget';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatTime12h } from '@/lib/utils';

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
      'Configure morning/evening shifts, token prefixes, average consult duration, and reserved walk-in buffers.',
    accent: 'text-sky-600 bg-sky-50',
  },
  {
    icon: Smartphone,
    title: 'Passwordless OTP Access',
    description:
      'Frictionless 6-digit phone or email OTP login for clinic staff and patients — backed by Supabase Auth.',
    accent: 'text-emerald-600 bg-emerald-50',
  },
  {
    icon: Stethoscope,
    title: 'Multi-Doctor Queue Routing',
    description:
      'Track availability per doctor (Available, In Consultation, On Break) with isolated token prefixes.',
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
      'Browse verified clinics, view live doctor availability, room number, and consultation fees.',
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
      'Set doctor profiles, cabin numbers, weekday schedules, token prefixes, and walk-in buffers.',
  },
  {
    step: '03',
    title: 'Run Live OPD Queues',
    description:
      'Advance patients with one click ("Complete & Call Next") while online and walk-in queues stay in sync.',
  },
];

export default function LandingPage() {
  const { clinics, doctors, sessions, bookings, currentUser, isHydrated } = useAppState();
  const registerClinicHref = getRegisterClinicHref(Boolean(currentUser));
  const [flowMode, setFlowMode] = useState<'patients' | 'clinics'>('patients');
  const isMockMode = dataService.isMockMode();
  const [directory, setDirectory] = useState<PublicBookingDirectory | null>(null);

  const shouldRedirectToPortal =
    !isMockMode &&
    isHydrated &&
    Boolean(currentUser && isDashboardRole(currentUser.role));

  useEffect(() => {
    if (!shouldRedirectToPortal || !currentUser) return;
    const target = resolvePostOtpRedirect(currentUser.role, null);
    if (typeof window !== 'undefined') {
      window.location.replace(target);
    }
  }, [shouldRedirectToPortal, currentUser]);

  useEffect(() => {
    if (isMockMode) return;
    let active = true;
    fetchPublicBookingDirectory()
      .then((result) => {
        if (active) setDirectory(result);
      })
      .catch(() => {
        if (active) setDirectory(null);
      });
    return () => {
      active = false;
    };
  }, [isMockMode]);

  const steps = flowMode === 'patients' ? PATIENT_STEPS : CLINIC_STEPS;

  const clinicCount = isMockMode ? clinics.length : (directory?.clinics.length ?? 0);
  const doctorCount = isMockMode ? doctors.length : (directory?.doctors.length ?? 0);

  const featuredClinics = useMemo(() => {
    if (!isMockMode && directory) {
      return directory.clinics.slice(0, 3).map((clinic) => {
        const clinicDoctors = directory.doctors.filter(
          (d) => d.clinic_id === clinic.id
        );
        const clinicSessions = directory.sessions.filter((s) =>
          clinicDoctors.some((d) => d.id === s.doctor_id)
        );
        const nextDate = directory.dates.find((d) =>
          clinicSessions.some((s) => s.id === d.session_id)
        );
        return {
          id: clinic.id,
          name: clinic.name,
          typeLabel: 'Verified Clinic',
          addressLabel: [clinic.address, clinic.city].filter(Boolean).join(', '),
          hoursLabel: '',
          docCount: clinicDoctors.length,
          badgeLabel:
            clinicSessions.length > 0
              ? `${clinicSessions.length} Live OPD`
              : 'Open',
          queueLabel: nextDate?.next_token
            ? `#${nextDate.next_token}`
            : '—',
          queueCaption: 'Next Token',
          avgLabel: clinic.city ?? '—',
          avgCaption: 'City',
          href: `/book?clinic=${clinic.id}`,
        };
      });
    }
    return clinics.slice(0, 3).map((clinic) => {
      const clinicDoctorIds = doctors
        .filter((d) => d.clinic_id === clinic.id && d.is_active)
        .map((d) => d.id);
      const liveSessCount = sessions.filter(
        (s) => clinicDoctorIds.includes(s.doctor_id) && s.is_active
      ).length;
      const waitingCount = bookings.filter(
        (b) =>
          clinicDoctorIds.includes(b.doctor_id ?? '') &&
          b.session_date === TODAY_DATE_ISO &&
          ['waiting', 'booked'].includes(b.booking_status)
      ).length;
      return {
        id: clinic.id,
        name: clinic.name,
        typeLabel: clinic.type,
        addressLabel: `${clinic.address}, ${clinic.city}`,
        hoursLabel: `${formatTime12h(clinic.opening_time)} – ${formatTime12h(clinic.closing_time)}`,
        docCount: clinicDoctorIds.length,
        badgeLabel: liveSessCount > 0 ? `${liveSessCount} Live OPD` : 'Open',
        queueLabel: String(waitingCount),
        queueCaption: 'In Queue',
        avgLabel: `${clinic.avg_consultation_minutes}m`,
        avgCaption: 'Avg Turn',
        href: `/book?clinic=${clinic.slug}`,
      };
    });
  }, [isMockMode, directory, clinics, doctors, sessions, bookings]);

  if (shouldRedirectToPortal) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] px-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-center shadow-sm space-y-2">
          <div className="h-6 w-6 mx-auto rounded-full border-2 border-teal-600 border-t-transparent animate-spin" />
          <p className="text-sm font-semibold text-slate-700">Opening your portal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-slate-200/80 bg-white">
          <div className="absolute inset-0 bg-clinical-grid opacity-35 pointer-events-none" />
          <div className="absolute -top-32 right-0 h-96 w-96 rounded-full bg-teal-100/50 blur-3xl pointer-events-none" />

          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Copy */}
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50/90 px-3.5 py-1.5 text-xs font-bold text-teal-800">
                  <Zap className="h-3.5 w-3.5 text-teal-600" />
                  Zero-Crowding Clinic OPD Platform
                </div>

                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
                  Calm waiting rooms.{' '}
                  <span className="text-teal-600">
                    Predictable doctor tokens.
                  </span>
                </h1>

                <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  TokenDesk connects patients and outpatient clinics with
                  real-time token booking, doctor session capacity controls, and
                  live queue tracking — powered by Next.js and Supabase
                  PostgreSQL.
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                  <Link href="/book">
                    <Button
                      size="lg"
                      className="w-full sm:w-auto"
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                    >
                      Book a Token
                    </Button>
                  </Link>
                  <Link href={registerClinicHref}>
                    <Button
                      variant="outline"
                      size="lg"
                      className="w-full sm:w-auto"
                      leftIcon={<Building2 className="h-4 w-4" />}
                    >
                      Register Your Clinic
                    </Button>
                  </Link>
                </div>

                <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100 max-w-lg">
                  <div>
                    <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                      {clinicCount > 0 ? `${clinicCount}+` : 'Live'}
                    </p>
                    <p className="text-xs text-slate-500 font-medium">
                      Active Clinics
                    </p>
                  </div>
                  <div>
                    <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-slate-900">
                      {doctorCount > 0 ? doctorCount : 'Multi'}
                    </p>
                    <p className="text-xs text-slate-500 font-medium">
                      OPD Specialists
                    </p>
                  </div>
                  <div>
                    <p className="font-mono-token text-xl sm:text-2xl font-extrabold text-teal-600">
                      ~12 min
                    </p>
                    <p className="text-xs text-slate-500 font-medium">
                      Avg Lobby Wait
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Interactive Live Queue Preview */}
              <div className="lg:col-span-6">
                <LiveQueueHeroWidget />
              </div>
            </div>
          </div>
        </section>

        {/* Quick Access to All Modules */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 -mt-6 relative z-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                href: '/book',
                title: 'Patient Token Booking',
                desc: 'Book doctor slots in 4 steps',
                icon: CalendarPlus,
                badge: 'Patient',
              },
              {
                href: '/status',
                title: 'Live Token Status',
                desc: 'Real-time queue & turn timer',
                icon: Activity,
                badge: 'Live Feed',
              },
              {
                href: registerClinicHref,
                title: 'Clinic Registration',
                desc: 'Onboard clinic in 3 steps',
                icon: Building2,
                badge: 'Onboarding',
              },
              {
                href: '/clinicdashboard',
                title: 'Clinic Admin Console',
                desc: 'Manage queues, doctors & OPD',
                icon: LayoutDashboard,
                badge: 'Admin',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.href}
                  href={card.href}
                  className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300 hover:shadow-md transition-all flex items-start gap-3.5"
                >
                  <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700 group-hover:bg-teal-600 group-hover:text-white transition-colors shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                        {card.badge}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{card.desc}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Feature Bento Grid */}
        <section
          id="features"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20"
        >
          <div className="text-center max-w-2xl mx-auto mb-12">
            <Badge variant="teal">Built for Outpatient Precision</Badge>
            <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Everything clinics & patients need for effortless OPD flow
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              Designed cleanly around Supabase profiles, clinics, doctors, and
              session capacity rules.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs hover:shadow-md hover:border-slate-300 transition-all"
                >
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${feat.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Interactive How It Works */}
        <section className="bg-white border-y border-slate-200/80 py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <Badge variant="sky">Workflows</Badge>
                <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                  How TokenDesk works
                </h2>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 self-start">
                <button
                  type="button"
                  onClick={() => setFlowMode('patients')}
                  className={`rounded-lg px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    flowMode === 'patients'
                      ? 'bg-white text-slate-900 shadow-xs'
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
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  For Clinics
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {steps.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6"
                >
                  <span className="font-mono-token text-xs font-extrabold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-4 text-lg font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Featured Live Clinics */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Clinics accepting tokens today
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Pick a clinic to view live doctor sessions and reserve your spot.
              </p>
            </div>
            <Link href="/book">
              <Button variant="outline" size="sm">
                View All Clinics
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {featuredClinics.map((clinic) => (
              <div
                key={clinic.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="emerald" dot pulse>
                      {clinic.badgeLabel}
                    </Badge>
                    <span className="text-xs font-medium text-slate-500">
                      {clinic.typeLabel}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-900">
                    {clinic.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                    {clinic.addressLabel}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center border border-slate-100">
                    <div>
                      <p className="font-mono-token text-sm font-bold text-slate-900">
                        {clinic.docCount}
                      </p>
                      <p className="text-[11px] text-slate-500">Doctors</p>
                    </div>
                    <div>
                      <p className="font-mono-token text-sm font-bold text-slate-900">
                        {clinic.queueLabel}
                      </p>
                      <p className="text-[11px] text-slate-500">{clinic.queueCaption}</p>
                    </div>
                    <div>
                      <p className="font-mono-token text-sm font-bold text-teal-700">
                        {clinic.avgLabel}
                      </p>
                      <p className="text-[11px] text-slate-500">{clinic.avgCaption}</p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-500">{clinic.hoursLabel}</span>
                  <Link href={clinic.href}>
                    <Button
                      size="sm"
                      rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                    >
                      Book Token
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
            {featuredClinics.length === 0 && (
              <p className="text-sm text-slate-500 md:col-span-3">
                No verified clinics are accepting tokens right now. Check back soon or register your clinic.
              </p>
            )}
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-16">
          <div className="rounded-3xl bg-slate-950 px-6 py-10 sm:px-12 sm:py-12 text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-400">
                <ShieldCheck className="h-4 w-4" />
                Ready for Supabase PostgreSQL Sync
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Launch your clinic&apos;s digital token desk today.
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Register your clinic profile, configure doctor OPD sessions, and
                start issuing online & walk-in tokens in under three minutes.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link href={registerClinicHref}>
                <Button size="lg">Register Clinic</Button>
              </Link>
              <Link href="/clinicdashboard">
                <Button
                  variant="outline"
                  size="lg"
                  className="bg-slate-900 border-slate-700 text-white hover:bg-slate-800 hover:border-slate-600"
                  leftIcon={<CheckCircle2 className="h-4 w-4 text-teal-400" />}
                >
                  Explore Admin Demo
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
