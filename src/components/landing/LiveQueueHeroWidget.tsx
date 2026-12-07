'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Clock,
  MapPin,
  Radio,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { TODAY_DATE_ISO } from '@/data/mock-data';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { estimateWaitMinutes, formatTime12h, maskPatientName } from '@/lib/utils';

export function LiveQueueHeroWidget() {
  const { clinics, doctors, sessions, tokens } = useAppState();
  const primaryClinic = clinics[0];

  const clinicDoctors = useMemo(
    () =>
      doctors.filter(
        (d) => d.clinic_id === primaryClinic?.id && d.is_active
      ),
    [doctors, primaryClinic]
  );

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    clinicDoctors[0]?.id ?? ''
  );

  const activeDoctor =
    clinicDoctors.find((d) => d.id === selectedDoctorId) ?? clinicDoctors[0];

  const doctorSession = useMemo(
    () =>
      sessions.find(
        (s) => s.doctor_id === activeDoctor?.id && s.status === 'live'
      ) ?? sessions.find((s) => s.doctor_id === activeDoctor?.id),
    [sessions, activeDoctor]
  );

  const doctorTokens = useMemo(
    () =>
      tokens
        .filter(
          (t) =>
            t.doctor_id === activeDoctor?.id &&
            t.booking_date === TODAY_DATE_ISO &&
            t.status !== 'cancelled'
        )
        .sort((a, b) => a.token_number - b.token_number),
    [tokens, activeDoctor]
  );

  const nowServing =
    doctorTokens.find((t) => t.status === 'in_consultation') ??
    doctorTokens.find((t) => t.status === 'called');

  const waitingList = doctorTokens.filter((t) =>
    ['checked_in', 'waiting'].includes(t.status)
  );

  const nextTokenNum =
    (doctorTokens[doctorTokens.length - 1]?.token_number ?? 0) + 1;
  const prefix = doctorSession?.token_prefix ?? 'A';
  const nextTokenCode = `${prefix}-${String(nextTokenNum).padStart(3, '0')}`;
  const estWait = estimateWaitMinutes(
    waitingList.length,
    activeDoctor?.avg_consultation_minutes ?? 12
  );

  if (!primaryClinic || !activeDoctor) return null;

  return (
    <div className="relative rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xl shadow-slate-900/6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="emerald" dot pulse>
              Live OPD Feed
            </Badge>
            <span className="text-xs font-medium text-slate-500">
              Updated live
            </span>
          </div>
          <h3 className="mt-2 text-base font-bold text-slate-900">
            {primaryClinic.name}
          </h3>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
            <MapPin className="h-3.5 w-3.5 text-teal-600" />
            {primaryClinic.city} · {activeDoctor.room_number}
          </p>
        </div>
        <Link
          href={`/status?token=${nowServing?.token_code ?? 'A-014'}`}
          className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 shrink-0"
        >
          Full Board <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Quick Doctor Switcher */}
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
              {doc.full_name} · {doc.specialty}
            </button>
          );
        })}
      </div>

      {/* Now Serving Spotlight */}
      <div className="mt-4 rounded-2xl bg-slate-950 p-4 sm:p-5 text-white">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5" />
              Now Serving
            </p>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-mono-token text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                {nowServing?.token_code ?? `${prefix}-001`}
              </span>
              <span className="text-xs text-slate-300">
                {nowServing
                  ? maskPatientName(nowServing.patient_name)
                  : 'Ready for next patient'}
              </span>
            </div>
          </div>

          <div className="text-right">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Next Available
            </span>
            <p className="font-mono-token text-lg font-bold text-teal-300 mt-0.5">
              {nextTokenCode}
            </p>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Users className="h-3.5 w-3.5 text-teal-400" />
            <span>{waitingList.length} waiting</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            <span>~{estWait} min wait</span>
          </div>
          <div className="text-right text-slate-400 truncate">
            {doctorSession
              ? `${formatTime12h(doctorSession.start_time)}`
              : 'OPD Active'}
          </div>
        </div>
      </div>

      {/* Up Next List */}
      <div className="mt-4 space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Next in Queue
        </p>
        {waitingList.slice(0, 3).map((tok, index) => (
          <div
            key={tok.id}
            className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <span className="font-mono-token font-bold text-slate-900 bg-white border border-slate-200 rounded-lg px-2 py-0.5">
                {tok.token_code}
              </span>
              <span className="font-medium text-slate-700">
                {maskPatientName(tok.patient_name)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">
                Est. {formatTime12h(tok.estimated_time)}
              </span>
              {index === 0 && <Badge variant="teal">Next Up</Badge>}
            </div>
          </div>
        ))}
        {waitingList.length === 0 && (
          <p className="text-xs text-slate-500 py-2">
            Zero wait time right now — walk right in!
          </p>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
        <Link
          href={`/book?clinic=${primaryClinic.slug}`}
          className="flex-1"
        >
          <Button className="w-full" size="md" leftIcon={<Sparkles className="h-4 w-4" />}>
            Book Token {nextTokenCode}
          </Button>
        </Link>
        <Link href="/status?token=A-014">
          <Button variant="outline" size="md">
            Track A-014
          </Button>
        </Link>
      </div>
    </div>
  );
}
