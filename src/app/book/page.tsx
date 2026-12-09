'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  Stethoscope,
  User,
} from 'lucide-react';
import { fetchPublicBookingDirectory, createOnlineBooking } from '@/lib/bookings/public-directory';
import type {
  PublicBookingDirectory,
  PublicClinic,
  PublicDoctor,
  PublicSessionDate,
} from '@/lib/bookings/public-directory';
import { getSupabaseClient } from '@/lib/supabase/client';
import { formatTime12h, slugify } from '@/lib/utils';
import type { PatientGender } from '@/types/database';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Skeleton } from '@/components/ui/Skeleton';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/ToastProvider';

const BOOKING_STEPS = [
  { id: 1, label: 'Clinic', icon: Building2 },
  { id: 2, label: 'Doctor', icon: Stethoscope },
  { id: 3, label: 'Session', icon: Calendar },
  { id: 4, label: 'Details', icon: User },
] as const;

type BookingConfirmation = {
  bookingId: string;
  tokenNumber: number;
};

function formatBookingDate(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00`);
  return date.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function PatientBookingContent() {
  const searchParams = useSearchParams();
  const clinicParam = searchParams.get('clinic');
  const { showToast } = useToast();

  const [directory, setDirectory] = useState<PublicBookingDirectory | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [clinicSearch, setClinicSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('all');
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedSessionDateId, setSelectedSessionDateId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientGender, setPatientGender] = useState<PatientGender>('Female');
  const [bookingError, setBookingError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPublicBookingDirectory()
      .then((result) => {
        if (!active) return;
        setDirectory(result);
        const matchingClinic = clinicParam
          ? result.clinics.find(
              (clinic) =>
                clinic.id === clinicParam || slugify(clinic.name) === clinicParam
            )
          : undefined;
        if (matchingClinic) {
          setSelectedClinicId(matchingClinic.id);
          setStep(2);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Could not load clinics and available sessions.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase.auth.getUser().then(({ data: { user } }) => {
        if (!active || !user) return;
        setPatientName(
          typeof user.user_metadata?.full_name === 'string'
            ? user.user_metadata.full_name
            : ''
        );
        setPatientPhone(user.phone ?? '');
      }).catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [clinicParam]);

  const clinics = directory?.clinics ?? [];
  const doctors = directory?.doctors ?? [];
  const sessions = directory?.sessions ?? [];
  const dates = directory?.dates ?? [];

  const filteredClinics = useMemo(() => {
    const search = clinicSearch.trim().toLocaleLowerCase();
    if (!search) return clinics;
    return clinics.filter((clinic) =>
      [clinic.name, clinic.city, clinic.state, clinic.address]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(search))
    );
  }, [clinics, clinicSearch]);

  const selectedClinic = clinics.find((clinic) => clinic.id === selectedClinicId);
  const clinicDoctors = doctors.filter(
    (doctor) => doctor.clinic_id === selectedClinicId
  );
  const specialties = Array.from(
    new Set(
      clinicDoctors
        .map((doctor) => doctor.specialization?.trim())
        .filter((value): value is string => Boolean(value))
    )
  );
  const filteredDoctors = clinicDoctors.filter(
    (doctor) =>
      specialtyFilter === 'all' || doctor.specialization === specialtyFilter
  );
  const selectedDoctor = doctors.find((doctor) => doctor.id === selectedDoctorId);
  const doctorSessions = sessions.filter(
    (session) => session.doctor_id === selectedDoctorId
  );
  const doctorSessionIds = new Set(doctorSessions.map((session) => session.id));
  const availableDates = dates.filter((date) => doctorSessionIds.has(date.session_id));
  const selectedSessionDate = dates.find(
    (date) => date.id === selectedSessionDateId
  );
  const selectedSession = sessions.find(
    (session) => session.id === selectedSessionDate?.session_id
  );

  const handleSelectClinic = (clinicId: string) => {
    setSelectedClinicId(clinicId);
    setSelectedDoctorId('');
    setSelectedSessionDateId('');
    setSpecialtyFilter('all');
    setStep(2);
  };

  const handleSelectDoctor = (doctorId: string) => {
    setSelectedDoctorId(doctorId);
    setSelectedSessionDateId('');
    setStep(3);
  };

  const handleSelectSession = (sessionDate: PublicSessionDate) => {
    setSelectedSessionDateId(sessionDate.id);
    setBookingError('');
    setStep(4);
  };

  const handleConfirmBooking = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBookingError('');
    if (!selectedSessionDate || !selectedClinic || !selectedDoctor || !selectedSession) {
      setBookingError('Choose a clinic, doctor, and available session first.');
      return;
    }
    if (patientName.trim().length < 2) {
      setBookingError('Enter the patient’s full name.');
      return;
    }
    const normalizedPhone = patientPhone.replace(/[\s().-]/g, '');
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setBookingError('Enter a valid mobile number with country code.');
      return;
    }

    setSubmitting(true);
    try {
      const booking = await createOnlineBooking({
        sessionDateId: selectedSessionDate.id,
        patientName: patientName.trim(),
        patientPhone: normalizedPhone,
        patientGender,
      });
      setConfirmation({ bookingId: booking.bookingId, tokenNumber: booking.tokenNumber });
      showToast({
        variant: 'success',
        title: 'Token confirmed',
        description: `Your booking at ${selectedClinic.name} is confirmed.`,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Your booking could not be completed.';
      setBookingError(message);
      if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('verify your mobile')) {
        showToast({ variant: 'warning', title: 'Mobile verification required', description: message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetBooking = () => {
    setConfirmation(null);
    setPatientName('');
    setStep(2);
  };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
      {confirmation && selectedClinic && selectedDoctor && selectedSession && selectedSessionDate ? (
        <section className="mx-auto max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
          <div className="space-y-3 bg-slate-950 p-6 text-center text-white sm:p-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> Booking confirmed
            </div>
            <p className="font-mono-token text-5xl font-extrabold tracking-tight">
              #{String(confirmation.tokenNumber).padStart(3, '0')}
            </p>
            <p className="text-sm text-slate-300">Your queue token number</p>
          </div>
          <div className="space-y-5 p-6 sm:p-8">
            <div className="space-y-3 text-sm">
              <InfoRow label="Patient" value={`${patientName} · ${patientPhone}`} />
              <InfoRow label="Clinic" value={selectedClinic.name} />
              <InfoRow label="Doctor" value={`${selectedDoctor.full_name}${selectedDoctor.specialization ? ` · ${selectedDoctor.specialization}` : ''}`} />
              <InfoRow label="Session" value={`${formatBookingDate(selectedSessionDate.date)} · ${selectedSession.name} · ${formatTime12h(selectedSession.start_time)}–${formatTime12h(selectedSession.end_time)}`} />
              <InfoRow label="Booking reference" value={confirmation.bookingId} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href={`/status?booking=${encodeURIComponent(confirmation.bookingId)}`} className="flex-1">
                <Button className="w-full">Track live queue</Button>
              </Link>
              <Button variant="outline" onClick={resetBooking}>Book another token</Button>
            </div>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <Badge variant="teal">Online OPD Reservation</Badge>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Book a doctor token
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Choose a clinic and an available date from its live schedule.
              </p>
            </div>
            <nav aria-label="Booking steps" className="flex items-center gap-2 overflow-x-auto pb-1">
              {BOOKING_STEPS.map(({ id, label, icon: Icon }) => (
                <div key={id} className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold ${step === id ? 'bg-teal-600 text-white' : step > id ? 'bg-teal-50 text-teal-800' : 'bg-white text-slate-400'}`}>
                  <Icon className="h-3.5 w-3.5" /> {label}
                </div>
              ))}
            </nav>
          </header>

          {loadError && (
            <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="flex-1">
                <p className="font-bold">Could not load live booking options</p>
                <p className="mt-1">{loadError}</p>
                <Button className="mt-3" size="sm" variant="outline" onClick={() => window.location.reload()}>Try again</Button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-label="Loading live booking options">
              <Skeleton className="h-[34rem] rounded-3xl" />
              <Skeleton className="h-72 rounded-3xl" />
            </div>
          ) : !loadError && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <section className="min-w-0">
                {step === 1 && (
                  <div className="space-y-4">
                    <label className="relative block">
                      <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <Input aria-label="Search clinics" placeholder="Search by clinic, city, or area" value={clinicSearch} onChange={(event) => setClinicSearch(event.target.value)} className="pl-10" />
                    </label>
                    {filteredClinics.length === 0 ? (
                      <EmptyState title="No active clinics found" detail="Clinics accepting online bookings will appear here when their live directory is available." />
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {filteredClinics.map((clinic) => (
                          <ClinicCard key={clinic.id} clinic={clinic} doctorCount={doctors.filter((doctor) => doctor.clinic_id === clinic.id).length} onSelect={() => handleSelectClinic(clinic.id)} />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-4">
                    <BackButton onClick={() => setStep(1)} label="Change clinic" selected={selectedClinic?.name} />
                    {clinicDoctors.length === 0 ? (
                      <EmptyState title="No active doctors listed" detail="This clinic has no doctors available for online booking right now." />
                    ) : (
                      <>
                        <div className="flex gap-2 overflow-x-auto pb-1">
                          <FilterChip active={specialtyFilter === 'all'} onClick={() => setSpecialtyFilter('all')}>All specialties</FilterChip>
                          {specialties.map((specialty) => (
                            <FilterChip key={specialty} active={specialtyFilter === specialty} onClick={() => setSpecialtyFilter(specialty)}>{specialty}</FilterChip>
                          ))}
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                          {filteredDoctors.map((doctor) => (
                            <DoctorCard key={doctor.id} doctor={doctor} onSelect={() => handleSelectDoctor(doctor.id)} />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-4">
                    <BackButton onClick={() => setStep(2)} label="Change doctor" selected={selectedDoctor?.full_name} />
                    {availableDates.length === 0 ? (
                      <EmptyState title="No upcoming sessions available" detail="This doctor has no enabled booking dates in the next 30 days." />
                    ) : (
                      <div className="space-y-3">
                        {availableDates.map((sessionDate) => {
                          const session = sessions.find((item) => item.id === sessionDate.session_id);
                          if (!session) return null;
                          const remaining = sessionDate.next_token === null
                            ? null
                            : Math.max(0, sessionDate.token_limit - sessionDate.next_token + 1);
                          const available = remaining !== null && remaining > 0;
                          return (
                            <article key={sessionDate.id} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge variant={available ? 'emerald' : remaining === null ? 'amber' : 'slate'} dot>{available ? 'Available' : remaining === null ? 'Availability unknown' : 'Full'}</Badge>
                                  <span className="text-xs font-bold text-slate-600">{formatBookingDate(sessionDate.date)}</span>
                                </div>
                                <h2 className="font-bold text-slate-900">{session.name}</h2>
                                <p className="flex items-center gap-2 text-xs text-slate-500">
                                  <Clock className="h-3.5 w-3.5 text-teal-600" />
                                  {formatTime12h(session.start_time)}–{formatTime12h(session.end_time)}
                                  <span>·</span>{remaining === null ? 'Availability could not be verified' : `${remaining} token${remaining === 1 ? '' : 's'} remaining`}
                                </p>
                              </div>
                              <Button size="sm" disabled={!available} onClick={() => handleSelectSession(sessionDate)} rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                                {available ? 'Choose session' : remaining === null ? 'Unavailable' : 'Fully booked'}
                              </Button>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {step === 4 && selectedClinic && selectedDoctor && selectedSession && selectedSessionDate && (
                  <form onSubmit={handleConfirmBooking} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
                    <BackButton onClick={() => setStep(3)} label="Change session" selected={`${formatBookingDate(selectedSessionDate.date)} · ${selectedSession.name}`} />
                    <div>
                      <h2 className="text-xl font-extrabold text-slate-900">Patient details</h2>
                      <p className="mt-1 text-xs text-slate-500">Online booking requires a verified mobile OTP account.</p>
                    </div>
                    {bookingError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">{bookingError}</div>}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input label="Patient full name" required minLength={2} value={patientName} onChange={(event) => setPatientName(event.target.value)} />
                      <Input label="Mobile number" type="tel" required placeholder="+919876543210" value={patientPhone} onChange={(event) => setPatientPhone(event.target.value)} />
                    </div>
                    <Select label="Gender" value={patientGender} onChange={(event) => setPatientGender(event.target.value as PatientGender)}>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </Select>
                    <p className="text-xs leading-relaxed text-slate-500">Your patient name, mobile number, and gender are saved to your patient profile. Token assignment is handled atomically by the clinic booking system.</p>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Button type="submit" className="flex-1" isLoading={submitting}>Confirm booking</Button>
                      <Link href="/login?next=%2Fbook" className="text-center text-xs font-semibold text-teal-700 hover:text-teal-900 sm:self-center">Sign in / verify mobile</Link>
                    </div>
                  </form>
                )}
              </section>

              <aside className="h-fit rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:sticky lg:top-24">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">Booking summary</h2>
                <div className="mt-4 divide-y divide-slate-100 text-sm">
                  <InfoRow label="Clinic" value={selectedClinic?.name ?? 'Select a clinic'} />
                  <InfoRow label="Doctor" value={selectedDoctor?.full_name ?? 'Select a doctor'} />
                  <InfoRow label="Session" value={selectedSession ? `${selectedSession.name} · ${formatTime12h(selectedSession.start_time)}–${formatTime12h(selectedSession.end_time)}` : 'Choose an available session'} />
                  <InfoRow label="Date" value={selectedSessionDate ? formatBookingDate(selectedSessionDate.date) : 'Not selected'} />
                </div>
                {selectedClinic?.address && <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-500"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />{[selectedClinic.address, selectedClinic.city, selectedClinic.state].filter(Boolean).join(', ')}</p>}
              </aside>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-0.5 break-words font-semibold text-slate-800">{value}</p>
    </div>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <p className="font-bold text-slate-800">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{detail}</p>
    </div>
  );
}

function BackButton({ onClick, label, selected }: { onClick: () => void; label: string; selected?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-3.5 w-3.5" /> {label}
      </button>
      {selected && <span className="truncate text-xs font-semibold text-slate-500">{selected}</span>}
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`shrink-0 rounded-xl border px-3.5 py-1.5 text-xs font-bold ${active ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
      {children}
    </button>
  );
}

function ClinicCard({ clinic, doctorCount, onSelect }: { clinic: PublicClinic; doctorCount: number; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect} className="rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-teal-400 hover:shadow-md">
      <Badge variant="emerald" dot>Active clinic</Badge>
      <h2 className="mt-3 font-bold text-slate-900">{clinic.name}</h2>
      {(clinic.address || clinic.city || clinic.state) && <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />{[clinic.address, clinic.city, clinic.state].filter(Boolean).join(', ')}</p>}
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold">
        <span className="text-slate-500">{doctorCount} active doctor{doctorCount === 1 ? '' : 's'}</span>
        <span className="inline-flex items-center gap-1 text-teal-700">Choose <ArrowRight className="h-3.5 w-3.5" /></span>
      </div>
    </button>
  );
}

function DoctorCard({ doctor, onSelect }: { doctor: PublicDoctor; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-teal-400 hover:shadow-md">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700"><Stethoscope className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="truncate font-bold text-slate-900">{doctor.full_name}</h2>
          <p className="mt-1 text-xs font-semibold text-teal-700">{doctor.specialization || 'Doctor'}</p>
        </div>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-teal-700" />
    </button>
  );
}

export default function PatientBookingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      <PublicNavbar />
      <Suspense fallback={<main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-12"><Skeleton className="h-24 rounded-3xl" /><div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"><Skeleton className="h-[32rem] rounded-3xl" /><Skeleton className="h-72 rounded-3xl" /></div><span className="sr-only" role="status">Loading booking options</span></main>}>
        <PatientBookingContent />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
