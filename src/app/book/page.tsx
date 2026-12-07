'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Search,
  Stethoscope,
  TicketCheck,
  User,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { TODAY_DATE_ISO } from '@/data/mock-data';
import { DOCTOR_STATUS_META, SESSION_STATUS_META } from '@/lib/constants';
import {
  estimateWaitMinutes,
  formatCurrencyINR,
  formatTime12h,
  formatTokenCode,
  getUpcomingDates,
} from '@/lib/utils';
import type { PatientGender, TokenBooking, VisitType } from '@/types/database';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { QrCodeVisual } from '@/components/ui/QrCodeVisual';
import { useToast } from '@/components/ui/ToastProvider';

const BOOKING_STEPS = [
  { id: 1, label: 'Clinic', icon: Building2 },
  { id: 2, label: 'Doctor', icon: Stethoscope },
  { id: 3, label: 'Session', icon: Calendar },
  { id: 4, label: 'Details', icon: User },
] as const;

function PatientBookingContent() {
  const searchParams = useSearchParams();
  const clinicSlugParam = searchParams.get('clinic');

  const { clinics, doctors, sessions, tokens, bookToken } = useAppState();
  const { showToast } = useToast();

  const dateOptions = useMemo(() => getUpcomingDates(5, TODAY_DATE_ISO), []);
  const matchedSlugClinic = clinicSlugParam
    ? clinics.find((c) => c.slug === clinicSlugParam)
    : undefined;

  const [step, setStep] = useState<1 | 2 | 3 | 4>(() =>
    matchedSlugClinic ? 2 : 1
  );
  const [clinicSearch, setClinicSearch] = useState('');
  const [selectedClinicId, setSelectedClinicId] = useState<string>(
    () => matchedSlugClinic?.id ?? clinics[0]?.id ?? ''
  );
  const [specialtyFilter, setSpecialtyFilter] = useState('all');
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(TODAY_DATE_ISO);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  // Patient form
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('+91 ');
  const [patientAge, setPatientAge] = useState('32');
  const [patientGender, setPatientGender] = useState<PatientGender>('Female');
  const [visitType, setVisitType] = useState<VisitType>('new');
  const [notes, setNotes] = useState('');
  const [smsAlerts, setSmsAlerts] = useState(true);
  const [formError, setFormError] = useState('');
  const [confirmedToken, setConfirmedToken] = useState<TokenBooking | null>(
    null
  );

  const filteredClinics = useMemo(() => {
    if (!clinicSearch.trim()) return clinics;
    const q = clinicSearch.toLowerCase();
    return clinics.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q)
    );
  }, [clinics, clinicSearch]);

  const selectedClinic = clinics.find((c) => c.id === selectedClinicId);

  const clinicDoctors = useMemo(
    () =>
      doctors.filter((d) => d.clinic_id === selectedClinicId && d.is_active),
    [doctors, selectedClinicId]
  );

  const clinicSpecialties = useMemo(() => {
    return Array.from(new Set(clinicDoctors.map((d) => d.specialty)));
  }, [clinicDoctors]);

  const filteredDoctors = useMemo(() => {
    if (specialtyFilter === 'all') return clinicDoctors;
    return clinicDoctors.filter((d) => d.specialty === specialtyFilter);
  }, [clinicDoctors, specialtyFilter]);

  const selectedDoctor = doctors.find((d) => d.id === selectedDoctorId);

  const selectedDateObj =
    dateOptions.find((d) => d.iso === selectedDate) ?? dateOptions[0];

  const doctorSessionsForDay = useMemo(() => {
    return sessions.filter(
      (s) =>
        s.doctor_id === selectedDoctorId &&
        s.is_active &&
        s.days_of_week.includes(selectedDateObj.dayOfWeek)
    );
  }, [sessions, selectedDoctorId, selectedDateObj]);

  const selectedSession = sessions.find((s) => s.id === selectedSessionId);

  const getSessionBookingMeta = (sessionId: string, prefix: string, max: number, avgMins: number) => {
    const sessTokens = tokens.filter(
      (t) =>
        t.session_id === sessionId &&
        t.booking_date === selectedDate &&
        t.status !== 'cancelled'
    );
    const maxNum = sessTokens.reduce(
      (m, t) => Math.max(m, t.token_number),
      0
    );
    const activeAhead = sessTokens.filter((t) =>
      ['waiting', 'checked_in', 'called', 'in_consultation'].includes(t.status)
    ).length;
    const nextCode = formatTokenCode(prefix, maxNum + 1);
    const remaining = Math.max(0, max - sessTokens.length);
    const estWait = estimateWaitMinutes(activeAhead, avgMins);
    return {
      bookedCount: sessTokens.length,
      remaining,
      nextCode,
      activeAhead,
      estWait,
    };
  };

  const handleSelectClinic = (clinicId: string) => {
    setSelectedClinicId(clinicId);
    setSelectedDoctorId('');
    setSelectedSessionId('');
    setSpecialtyFilter('all');
    setStep(2);
  };

  const handleSelectDoctor = (doctorId: string) => {
    setSelectedDoctorId(doctorId);
    setSelectedSessionId('');
    setStep(3);
  };

  const handleSelectSession = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setStep(4);
  };

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedClinicId || !selectedDoctorId || !selectedSessionId) {
      setFormError('Please complete clinic, doctor, and session selection.');
      return;
    }
    if (patientName.trim().length < 2) {
      setFormError('Enter patient full name.');
      return;
    }
    if (patientPhone.replace(/\D/g, '').length < 10) {
      setFormError('Enter a valid 10-digit mobile number for token alerts.');
      return;
    }
    const ageNum = Number(patientAge);
    if (!ageNum || ageNum < 1 || ageNum > 120) {
      setFormError('Enter a valid age between 1 and 120.');
      return;
    }

    const created = bookToken({
      clinic_id: selectedClinicId,
      doctor_id: selectedDoctorId,
      session_id: selectedSessionId,
      patient_name: patientName,
      patient_phone: patientPhone,
      patient_age: ageNum,
      patient_gender: patientGender,
      visit_type: visitType,
      notes,
      booking_date: selectedDate,
      source: 'online',
    });

    setConfirmedToken(created);
    showToast({
      variant: 'success',
      title: `Token ${created.token_code} Confirmed!`,
      description: `Booked with ${selectedDoctor?.full_name} at ${selectedClinic?.name}.`,
    });
  };

  const handleCopyToken = () => {
    if (!confirmedToken) return;
    navigator.clipboard?.writeText(confirmedToken.token_code);
    showToast({
      variant: 'info',
      title: `Copied ${confirmedToken.token_code}`,
    });
  };

  const resetBooking = () => {
    setConfirmedToken(null);
    setPatientName('');
    setNotes('');
    setStep(2);
  };

  return (
    <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {confirmedToken && selectedClinic && selectedDoctor && selectedSession ? (
        /* Confirmed Digital Token Pass */
        <div className="max-w-xl mx-auto animate-fade-in-up">
          <div className="rounded-3xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            {/* Pass Top */}
            <div className="bg-slate-950 p-6 sm:p-8 text-white text-center space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 px-3 py-1 text-xs font-bold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                OPD Token Confirmed
              </div>
              <p className="text-xs text-slate-400 pt-1">
                {selectedClinic.name} · {selectedClinic.city}
              </p>
              <p className="font-mono-token text-5xl sm:text-6xl font-extrabold tracking-tight text-white pt-1">
                #{confirmedToken.token_code}
              </p>
              <p className="text-sm font-semibold text-teal-300">
                Estimated Turn: {formatTime12h(confirmedToken.estimated_time)} ·{' '}
                {selectedDoctor.room_number}
              </p>
            </div>

            {/* Perforated Ticket Divider */}
            <div className="relative flex items-center justify-between px-4 bg-white">
              <span className="-ml-7 h-6 w-6 rounded-full bg-[#F8FAFC] border border-slate-200" />
              <div className="flex-1 border-t-2 border-dashed border-slate-200 mx-2" />
              <span className="-mr-7 h-6 w-6 rounded-full bg-[#F8FAFC] border border-slate-200" />
            </div>

            {/* Pass Body */}
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-5">
                <div className="space-y-2.5 text-sm flex-1 w-full">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Patient
                    </p>
                    <p className="font-bold text-slate-900">
                      {confirmedToken.patient_name} ({confirmedToken.patient_age}y,{' '}
                      {confirmedToken.patient_gender})
                    </p>
                    <p className="text-xs text-slate-500">
                      {confirmedToken.patient_phone}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Consulting Doctor
                    </p>
                    <p className="font-bold text-slate-900">
                      {selectedDoctor.full_name}
                    </p>
                    <p className="text-xs text-teal-700 font-semibold">
                      {selectedDoctor.specialty} · {selectedSession.name}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Visit Date
                    </p>
                    <p className="font-semibold text-slate-800">
                      {confirmedToken.booking_date} (
                      {formatTime12h(selectedSession.start_time)} –{' '}
                      {formatTime12h(selectedSession.end_time)})
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center gap-1.5">
                  <QrCodeVisual
                    value={`${confirmedToken.token_code}|${selectedClinic.slug}|${confirmedToken.booking_date}`}
                    size={112}
                  />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Scan at Desk
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link
                  href={`/status?token=${confirmedToken.token_code}`}
                  className="flex-1"
                >
                  <Button
                    size="lg"
                    className="w-full"
                    leftIcon={<Activity className="h-4 w-4" />}
                  >
                    Track Live Queue Status
                  </Button>
                </Link>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={handleCopyToken}
                  leftIcon={<Copy className="h-4 w-4" />}
                >
                  Copy Code
                </Button>
              </div>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={resetBooking}
                  className="text-xs font-semibold text-slate-500 hover:text-teal-700 cursor-pointer"
                >
                  + Book another token
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header & Step Progress */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <Badge variant="teal">Online OPD Reservation</Badge>
              <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Book Your Doctor Token
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Reserve an instant queue token and skip crowded waiting rooms.
              </p>
            </div>

            {/* Stepper Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {BOOKING_STEPS.map((s) => {
                const Icon = s.icon;
                const isActive = step === s.id;
                const isDone = step > s.id;
                const clickable = s.id < step;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && setStep(s.id)}
                    className={`shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border transition-all ${
                      isActive
                        ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                        : isDone
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-pointer hover:bg-emerald-100'
                        : 'bg-white text-slate-400 border-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>
                      {s.id}. {s.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Step Content (8 cols) */}
            <div className="lg:col-span-8 space-y-5">
              {/* STEP 1: Select Clinic */}
              {step === 1 && (
                <div className="space-y-4 animate-fade-in-up">
                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={clinicSearch}
                      onChange={(e) => setClinicSearch(e.target.value)}
                      placeholder="Search clinics by name, city, or specialty..."
                      className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none shadow-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {filteredClinics.map((clinic) => {
                      const docCount = doctors.filter(
                        (d) => d.clinic_id === clinic.id && d.is_active
                      ).length;
                      const isSelected = clinic.id === selectedClinicId;

                      return (
                        <button
                          key={clinic.id}
                          type="button"
                          onClick={() => handleSelectClinic(clinic.id)}
                          className={`text-left rounded-2xl border p-5 transition-all cursor-pointer bg-white hover:border-teal-400 hover:shadow-md ${
                            isSelected
                              ? 'border-teal-600 ring-2 ring-teal-500/20'
                              : 'border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="emerald" dot pulse>
                              Open Today
                            </Badge>
                            <span className="text-xs font-medium text-slate-500">
                              {clinic.type}
                            </span>
                          </div>
                          <h3 className="mt-3 text-base font-bold text-slate-900">
                            {clinic.name}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                            {clinic.address}, {clinic.city}
                          </p>
                          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-600">
                            <span>{docCount} specialists</span>
                            <span className="text-teal-700 inline-flex items-center gap-1">
                              Select Clinic <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 2: Select Doctor */}
              {step === 2 && (
                <div className="space-y-4 animate-fade-in-up">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Change Clinic
                    </button>
                    <span className="text-xs font-semibold text-slate-500">
                      {selectedClinic?.name}
                    </span>
                  </div>

                  {/* Specialty Chips */}
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setSpecialtyFilter('all')}
                      className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold border cursor-pointer ${
                        specialtyFilter === 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      All Specialties
                    </button>
                    {clinicSpecialties.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSpecialtyFilter(sp)}
                        className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold border cursor-pointer ${
                          specialtyFilter === sp
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {filteredDoctors.map((doc) => {
                      const docStatus = DOCTOR_STATUS_META[doc.status];
                      const waitingCount = tokens.filter(
                        (t) =>
                          t.doctor_id === doc.id &&
                          t.booking_date === TODAY_DATE_ISO &&
                          ['waiting', 'checked_in', 'called'].includes(t.status)
                      ).length;
                      const estWait = estimateWaitMinutes(
                        waitingCount,
                        doc.avg_consultation_minutes
                      );

                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handleSelectDoctor(doc.id)}
                          className="text-left rounded-2xl border border-slate-200 bg-white p-5 hover:border-teal-400 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-3">
                                <span
                                  className={`h-11 w-11 rounded-2xl text-white text-sm font-bold flex items-center justify-center shrink-0 ${doc.avatar_color}`}
                                >
                                  {doc.avatar_initials}
                                </span>
                                <div>
                                  <h3 className="text-base font-bold text-slate-900">
                                    {doc.full_name}
                                  </h3>
                                  <p className="text-xs font-semibold text-teal-700">
                                    {doc.specialty}
                                  </p>
                                </div>
                              </div>
                              <Badge variant={docStatus.variant}>
                                {docStatus.label}
                              </Badge>
                            </div>

                            <p className="text-xs text-slate-500">
                              {doc.qualification} · {doc.experience_years} yrs exp
                              · {doc.room_number}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                            <div>
                              <span className="font-bold text-slate-900">
                                {formatCurrencyINR(doc.consultation_fee)}
                              </span>
                              <span className="text-slate-500">
                                {' '}
                                · ~{estWait} min wait
                              </span>
                            </div>
                            <span className="font-bold text-teal-700 inline-flex items-center gap-1">
                              Select <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 3: Choose Date & Session */}
              {step === 3 && (
                <div className="space-y-5 animate-fade-in-up">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Change Doctor
                    </button>
                    <span className="text-xs font-bold text-slate-700">
                      {selectedDoctor?.full_name} ({selectedDoctor?.specialty})
                    </span>
                  </div>

                  {/* Date Picker Strip */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Select Visit Date
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {dateOptions.map((dt) => {
                        const active = dt.iso === selectedDate;
                        return (
                          <button
                            key={dt.iso}
                            type="button"
                            onClick={() => setSelectedDate(dt.iso)}
                            className={`rounded-2xl border py-2.5 px-2 text-center transition-all cursor-pointer ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <p className="text-xs font-bold">{dt.label}</p>
                            <p
                              className={`text-[11px] mt-0.5 ${
                                active ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              {dt.sublabel}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sessions List */}
                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Available OPD Sessions
                    </p>
                    {doctorSessionsForDay.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                        No OPD sessions scheduled for {selectedDateObj.label}.
                        Try another date.
                      </div>
                    ) : (
                      doctorSessionsForDay.map((sess) => {
                        const meta = getSessionBookingMeta(
                          sess.id,
                          sess.token_prefix,
                          sess.max_tokens,
                          sess.avg_minutes_per_patient
                        );
                        const sessBadge = SESSION_STATUS_META[sess.status];
                        const disabled =
                          sess.status === 'paused' ||
                          sess.status === 'completed' ||
                          meta.remaining === 0;

                        return (
                          <div
                            key={sess.id}
                            className={`rounded-2xl border bg-white p-5 transition-all ${
                              disabled
                                ? 'border-slate-200 opacity-60'
                                : 'border-slate-200 hover:border-teal-400 hover:shadow-md'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <Badge
                                    variant={sessBadge.variant}
                                    dot={sess.status === 'live'}
                                    pulse={sess.status === 'live'}
                                  >
                                    {sessBadge.label}
                                  </Badge>
                                  <span className="font-mono-token text-xs font-bold text-slate-600">
                                    Prefix {sess.token_prefix}
                                  </span>
                                </div>
                                <h3 className="text-base font-bold text-slate-900">
                                  {sess.name}
                                </h3>
                                <p className="text-xs text-slate-500 flex items-center gap-2">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3.5 w-3.5 text-teal-600" />
                                    {formatTime12h(sess.start_time)} –{' '}
                                    {formatTime12h(sess.end_time)}
                                  </span>
                                  <span>·</span>
                                  <span>
                                    {meta.remaining} tokens left of{' '}
                                    {sess.max_tokens}
                                  </span>
                                </p>
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                                <div className="text-left sm:text-right">
                                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                    Next Token
                                  </p>
                                  <p className="font-mono-token text-xl font-extrabold text-teal-700">
                                    {meta.nextCode}
                                  </p>
                                </div>

                                <Button
                                  size="sm"
                                  disabled={disabled}
                                  onClick={() => handleSelectSession(sess.id)}
                                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                                >
                                  {disabled ? 'Unavailable' : 'Book This Slot'}
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* STEP 4: Patient Details */}
              {step === 4 && (
                <form
                  onSubmit={handleConfirmBooking}
                  className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7 shadow-xs space-y-5 animate-fade-in-up"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Change Session
                    </button>
                    <Badge variant="teal">Final Step</Badge>
                  </div>

                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">
                      Patient Details & Confirmation
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Enter details for the person visiting {selectedDoctor?.full_name}.
                    </p>
                  </div>

                  {formError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                      {formError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Patient Full Name"
                      required
                      placeholder="e.g. Priya Nair"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                    />
                    <Input
                      label="Mobile Number (for SMS alerts)"
                      required
                      placeholder="+91 98450 00123"
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Input
                      label="Age"
                      type="number"
                      min={1}
                      max={120}
                      required
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                    />
                    <Select
                      label="Gender"
                      value={patientGender}
                      onChange={(e) =>
                        setPatientGender(e.target.value as PatientGender)
                      }
                    >
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </Select>
                    <Select
                      label="Visit Type"
                      value={visitType}
                      onChange={(e) =>
                        setVisitType(e.target.value as VisitType)
                      }
                    >
                      <option value="new">New Consultation</option>
                      <option value="follow_up">Follow-up Review</option>
                      <option value="priority">Senior / Priority</option>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Brief Symptoms / Reason (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Follow-up blood pressure check or fever since 2 days"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                  </div>

                  <label className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Live Queue SMS / WhatsApp Reminder
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Get notified automatically when 2 patients remain ahead of
                        you.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={smsAlerts}
                      onChange={(e) => setSmsAlerts(e.target.checked)}
                      className="h-4 w-4 accent-teal-600 rounded"
                    />
                  </label>

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    leftIcon={<TicketCheck className="h-4 w-4" />}
                  >
                    Confirm & Generate Token
                  </Button>
                </form>
              )}
            </div>

            {/* Sticky Booking Summary Rail (4 cols) */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                  Booking Summary
                </h3>

                <div className="space-y-3 text-sm divide-y divide-slate-100">
                  <div className="pt-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Clinic
                    </p>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {selectedClinic?.name ?? 'Select a clinic'}
                    </p>
                    {selectedClinic && (
                      <p className="text-xs text-slate-500">
                        {selectedClinic.city}
                      </p>
                    )}
                  </div>

                  <div className="pt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Doctor
                    </p>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {selectedDoctor?.full_name ?? 'Not selected yet'}
                    </p>
                    {selectedDoctor && (
                      <p className="text-xs text-teal-700 font-semibold">
                        {selectedDoctor.specialty} · {selectedDoctor.room_number}
                      </p>
                    )}
                  </div>

                  <div className="pt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      OPD Session & Date
                    </p>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {selectedSession?.name ?? 'Choose a session'}
                    </p>
                    {selectedSession && (
                      <p className="text-xs text-slate-500">
                        {selectedDate} ·{' '}
                        {formatTime12h(selectedSession.start_time)} –{' '}
                        {formatTime12h(selectedSession.end_time)}
                      </p>
                    )}
                  </div>

                  {selectedDoctor && (
                    <div className="pt-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">
                        Consultation Fee (Pay at Clinic)
                      </span>
                      <span className="font-mono-token text-base font-extrabold text-slate-900">
                        {formatCurrencyINR(selectedDoctor.consultation_fee)}
                      </span>
                    </div>
                  )}
                </div>

                {selectedSession && (
                  <div className="rounded-2xl bg-teal-50 border border-teal-200 p-3.5 text-center">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                      Assigned Next Token Preview
                    </p>
                    <p className="font-mono-token text-2xl font-extrabold text-teal-700 mt-0.5">
                      {
                        getSessionBookingMeta(
                          selectedSession.id,
                          selectedSession.token_prefix,
                          selectedSession.max_tokens,
                          selectedSession.avg_minutes_per_patient
                        ).nextCode
                      }
                    </p>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}
    </main>
  );
}

export default function PatientBookingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar />
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center p-12 text-sm text-slate-500">
            Loading booking portal...
          </div>
        }
      >
        <PatientBookingContent />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
