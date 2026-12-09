'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, MapPin, Radio, Sparkles } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  fetchPublicBookingDirectory,
  type PublicBookingDirectory,
} from '@/lib/bookings/public-directory';
import { dataService } from '@/lib/services/dataService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { formatTime12h, maskPatientName } from '@/lib/utils';

export function LiveQueueHeroWidget() {
  const { clinics, doctors, sessions, bookings } = useAppState();
  const isMockMode = dataService.isMockMode();
  const [directory, setDirectory] = useState<PublicBookingDirectory | null>(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');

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

  // ---- Live mode: real approved-clinic directory (no patient PII) ----
  const liveClinic = directory?.clinics[0];
  const liveDoctors = useMemo(
    () =>
      liveClinic
        ? (directory?.doctors ?? []).filter((d) => d.clinic_id === liveClinic.id)
        : [],
    [directory, liveClinic]
  );
  const liveDoctor =
    liveDoctors.find((d) => d.id === selectedDoctorId) ?? liveDoctors[0];
  const liveSession = liveDoctor
    ? (directory?.sessions ?? []).find((s) => s.doctor_id === liveDoctor.id)
    : undefined;
  const liveDate = liveSession
    ? (directory?.dates ?? []).find((d) => d.session_id === liveSession.id)
    : undefined;

  if (!isMockMode && liveClinic && liveDoctor) {
    const nextToken = liveDate?.next_token ?? 1;
    return (
      <div className="relative rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xl shadow-slate-900/6">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="emerald" dot pulse>
                Live OPD Feed
              </Badge>
              <span className="text-xs font-medium text-slate-500">Updated live</span>
            </div>
            <h3 className="mt-2 text-base font-bold text-slate-900">{liveClinic.name}</h3>
            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
              <MapPin className="h-3.5 w-3.5 text-teal-600" />
              {[liveClinic.city, liveClinic.state].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Link
            href="/book"
            className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 shrink-0"
          >
            Full Board <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {liveDoctors.slice(0, 3).map((doc) => {
            const isSelected = doc.id === liveDoctor.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setSelectedDoctorId(doc.id)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-teal-600 text-teal-700 border-teal-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {doc.full_name} · {doc.specialization ?? 'General'}
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-2xl bg-slate-950 p-4 sm:p-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5" /> Next Token
              </p>
              <span className="font-mono-token text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                #{nextToken}
              </span>
              <p className="text-xs text-slate-300 mt-1">
                {liveDoctor.full_name}
                {liveSession ? ` · ${liveSession.name} ${formatTime12h(liveSession.start_time)}` : ''}
              </p>
            </div>
            <div className="text-right">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                Next Available
              </span>
              <p className="font-mono-token text-lg font-bold text-teal-300 mt-0.5">
                #{nextToken}
              </p>
            </div>
          </div>
          {liveDate && (
            <p className="text-xs text-slate-400 mt-3">
              {liveDate.date} · {Math.max(0, liveDate.token_limit - nextToken + 1)} tokens remaining today
            </p>
          )}
        </div>

        <div className="mt-4">
          <Link href={`/book?clinic=${liveClinic.id}`} className="block">
            <Button className="w-full" size="md" leftIcon={<Sparkles className="h-4 w-4" />}>
              Book Token #{nextToken}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  // ---- Mock mode: local demo datasets (DB-shaped) ----
  const primaryClinic = clinics[0];
  const clinicDoctors = doctors.filter(
    (d) => d.clinic_id === primaryClinic?.id && d.is_active
  );
  const activeDoctor =
    clinicDoctors.find((d) => d.id === selectedDoctorId) ?? clinicDoctors[0];
  const doctorSession = sessions.find((s) => s.doctor_id === activeDoctor?.id);
  const doctorBookings = bookings
    .filter((b) => b.doctor_id === activeDoctor?.id && b.booking_status !== 'cancelled')
    .sort((a, b) => a.token_number - b.token_number);
  const nowServing = doctorBookings.find((b) => b.booking_status === 'consulting');
  const waitingList = doctorBookings.filter((b) =>
    ['waiting', 'booked'].includes(b.booking_status)
  );
  const nextTokenNum = (doctorBookings[doctorBookings.length - 1]?.token_number ?? 0) + 1;

  if (!primaryClinic || !activeDoctor) return null;

  return (
    <div className="relative rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xl shadow-slate-900/6">
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="emerald" dot pulse>
              Live OPD Feed
            </Badge>
            <span className="text-xs font-medium text-slate-500">Demo preview</span>
          </div>
          <h3 className="mt-2 text-base font-bold text-slate-900">{primaryClinic.name}</h3>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
            <MapPin className="h-3.5 w-3.5 text-teal-600" />
            {primaryClinic.city}
          </p>
        </div>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {clinicDoctors.slice(0, 3).map((doc) => {
          const isSelected = doc.id === activeDoctor.id;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => setSelectedDoctorId(doc.id)}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {doc.full_name} · {doc.specialization ?? 'General'}
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-2xl bg-slate-950 p-4 sm:p-5 text-white">
        <p className="text-[11px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1.5">
          <Radio className="h-3.5 w-3.5" /> Now Serving
        </p>
        <div className="mt-1 flex items-baseline gap-3">
          <span className="font-mono-token text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            #{nowServing?.token_number ?? nextTokenNum}
          </span>
          <span className="text-xs text-slate-300">
            {nowServing?.patient_name
              ? maskPatientName(nowServing.patient_name)
              : 'Ready for next patient'}
          </span>
        </div>
        <p className="text-xs text-slate-400 mt-3">
          {waitingList.length} waiting
          {doctorSession ? ` · ${doctorSession.session_name} ${formatTime12h(doctorSession.start_time)}` : ''}
        </p>
      </div>

      <div className="mt-4">
        <Link href="/book" className="block">
          <Button className="w-full" size="md" leftIcon={<Sparkles className="h-4 w-4" />}>
            Book Token #{nextTokenNum}
          </Button>
        </Link>
      </div>
    </div>
  );
}
