'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
import {
  fetchPublicBookingDirectory,
  type PublicBookingDirectory,
  type PublicClinic,
  type PublicDoctor,
  type PublicSession,
  type PublicSessionDate,
} from '@/lib/bookings/public-directory';
import { dataService } from '@/lib/services/dataService';
import { getSupabaseClient } from '@/lib/supabase/client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  estimateWaitMinutes,
  formatTime12h,
  maskPatientName,
} from '@/lib/utils';

interface PreviewQueueRow {
  id: string;
  tokenLabel: string;
  patientLabel: string;
  estTime: string;
}

interface HeroPreviewData {
  feedStatus: string;
  clinicName: string;
  locationLabel: string;
  fullBoardHref: string;
  doctors: { id: string; label: string }[];
  activeDoctorId: string;
  nowServingLabel: string;
  nowServingSub: string;
  nextTokenLabel: string;
  waitingCount: number;
  estWaitMins: number;
  sessionTimeLabel: string;
  upcomingRows: PreviewQueueRow[];
  bookHref: string;
  bookButtonLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
}

interface LiveDoctorEntry {
  doctor: PublicDoctor;
  clinic: PublicClinic;
  session: PublicSession | undefined;
  sessionDate: PublicSessionDate | undefined;
  isServing: boolean;
  isToday: boolean;
}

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

function formatDoctorDisplayName(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) return 'Doctor';
  const withoutPrefix = trimmed.replace(/^dr\.?\s+/i, '').trim();
  const formatted = formatSmartTitleCase(withoutPrefix);
  return formatted ? `Dr. ${formatted}` : 'Doctor';
}

function formatTokenNumber(tokenNumber: number | null | undefined): string {
  if (!tokenNumber || tokenNumber <= 0) return '—';
  return `#${String(tokenNumber).padStart(3, '0')}`;
}

export function LiveQueueHeroWidget() {
  const { clinics, doctors, sessions, bookings } = useAppState();
  const isMockMode = dataService.isMockMode();
  const [directory, setDirectory] = useState<PublicBookingDirectory | null>(null);
  const [directoryLoaded, setDirectoryLoaded] = useState<boolean>(isMockMode);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [todayIso, setTodayIso] = useState<string>('');

  useEffect(() => {
    if (isMockMode) return;
    let active = true;

    const timer = window.setTimeout(() => {
      if (!active) return;
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      setTodayIso(`${yyyy}-${mm}-${dd}`);
    }, 0);

    fetchPublicBookingDirectory()
      .then((result) => {
        if (active) {
          setDirectory(result);
          setDirectoryLoaded(true);
        }
      })
      .catch(() => {
        if (active) {
          setDirectory(null);
          setDirectoryLoaded(true);
        }
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isMockMode]);

  useEffect(() => {
    if (isMockMode) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('home-hero-live-queue')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_states',
        },
        (payload) => {
          const nextRow = (payload.new ?? null) as {
            session_date_id?: string;
            current_token?: number | null;
            next_token?: number;
            updated_at?: string | null;
          } | null;

          if (!nextRow?.session_date_id) return;
          setDirectory((prev) =>
            prev
              ? {
                  ...prev,
                  dates: prev.dates.map((d) =>
                    d.id === nextRow.session_date_id
                      ? {
                          ...d,
                          current_token:
                            typeof nextRow.current_token === 'number'
                              ? nextRow.current_token
                              : d.current_token,
                          next_token:
                            typeof nextRow.next_token === 'number'
                              ? nextRow.next_token
                              : d.next_token,
                          queue_updated_at:
                            nextRow.updated_at ?? d.queue_updated_at,
                        }
                      : d
                  ),
                }
              : prev
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMockMode]);

  const liveDoctorEntries = useMemo<LiveDoctorEntry[]>(() => {
    if (!directory || directory.clinics.length === 0) return [];

    const clinicById = new Map(directory.clinics.map((c) => [c.id, c]));
    const sessionsByDoctor = new Map<string, PublicSession[]>();
    for (const s of directory.sessions) {
      const list = sessionsByDoctor.get(s.doctor_id) ?? [];
      list.push(s);
      sessionsByDoctor.set(s.doctor_id, list);
    }
    const datesBySession = new Map<string, PublicSessionDate[]>();
    for (const d of directory.dates) {
      const list = datesBySession.get(d.session_id) ?? [];
      list.push(d);
      datesBySession.set(d.session_id, list);
    }

    const entries: LiveDoctorEntry[] = [];

    for (const doc of directory.doctors) {
      const clinic = clinicById.get(doc.clinic_id);
      if (!clinic) continue;

      const docSessions = sessionsByDoctor.get(doc.id) ?? [];
      const candidates: Array<{
        session: PublicSession;
        sessionDate: PublicSessionDate;
        isServing: boolean;
        isToday: boolean;
      }> = [];

      for (const s of docSessions) {
        const sDates = datesBySession.get(s.id) ?? [];
        for (const sd of sDates) {
          if (todayIso && sd.date < todayIso) continue;
          candidates.push({
            session: s,
            sessionDate: sd,
            isServing: (sd.current_token ?? 0) > 0,
            isToday: Boolean(todayIso && sd.date === todayIso),
          });
        }
      }

      candidates.sort((a, b) => {
        if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
        if (a.isServing !== b.isServing) return a.isServing ? -1 : 1;
        const dateCmp = a.sessionDate.date.localeCompare(b.sessionDate.date);
        if (dateCmp !== 0) return dateCmp;
        return a.session.start_time.localeCompare(b.session.start_time);
      });

      const best = candidates[0];
      entries.push({
        doctor: doc,
        clinic,
        session: best?.session ?? docSessions[0],
        sessionDate: best?.sessionDate,
        isServing: best?.isServing ?? false,
        isToday: best?.isToday ?? false,
      });
    }

    return entries.sort((a, b) => {
      if (a.isServing !== b.isServing) return a.isServing ? -1 : 1;
      if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
      if (Boolean(a.sessionDate) !== Boolean(b.sessionDate)) {
        return a.sessionDate ? -1 : 1;
      }
      const clinicCmp = a.clinic.name.localeCompare(b.clinic.name);
      if (clinicCmp !== 0) return clinicCmp;
      return a.doctor.full_name.localeCompare(b.doctor.full_name);
    });
  }, [directory, todayIso]);

  const preview: HeroPreviewData | null = useMemo(() => {
    // 1. Live mode with approved clinic directory in Supabase (across ALL approved clinics)
    if (!isMockMode && liveDoctorEntries.length > 0) {
      const activeEntry =
        liveDoctorEntries.find((e) => e.doctor.id === selectedDoctorId) ??
        liveDoctorEntries[0];
      const activeDoc = activeEntry.doctor;
      const activeClinic = activeEntry.clinic;
      const docSession = activeEntry.session;
      const docDate = activeEntry.sessionDate;

      const currentTokenNum = docDate?.current_token ?? 0;
      const nextTokenNum = docDate?.next_token ?? 1;
      const issuedCount = Math.max(0, nextTokenNum - 1);
      const remaining = docDate
        ? Math.max(0, docDate.token_limit - issuedCount)
        : 0;
      const waitingCount = Math.max(0, issuedCount - currentTokenNum);
      const doctorDisplay = formatDoctorDisplayName(activeDoc.full_name);

      const upcomingCount = Math.min(3, remaining);
      const upcomingRows: PreviewQueueRow[] = Array.from(
        { length: upcomingCount },
        (_, i) => ({
          id: `live-slot-${i}`,
          tokenLabel: formatTokenNumber(nextTokenNum + i),
          patientLabel: i === 0 ? 'Next available slot' : 'Open OPD slot',
          estTime: docSession
            ? formatTime12h(docSession.start_time)
            : 'Today',
        })
      );

      const locationParts = [activeClinic.city, activeClinic.state]
        .filter(Boolean)
        .map((part) => formatSmartTitleCase(part));

      return {
        feedStatus: 'Updated live',
        clinicName: formatSmartTitleCase(activeClinic.name) || activeClinic.name,
        locationLabel: locationParts.join(', ') || 'Verified Clinic',
        fullBoardHref: docDate
          ? `/status?sessionDate=${encodeURIComponent(docDate.id)}`
          : '/status',
        doctors: liveDoctorEntries.slice(0, 6).map((entry) => ({
          id: entry.doctor.id,
          label: `${formatDoctorDisplayName(entry.doctor.full_name)} · ${
            entry.doctor.specialization
              ? formatSmartTitleCase(entry.doctor.specialization)
              : formatSmartTitleCase(entry.clinic.name)
          }`,
        })),
        activeDoctorId: activeDoc.id,
        nowServingLabel:
          currentTokenNum > 0 ? formatTokenNumber(currentTokenNum) : '—',
        nowServingSub:
          currentTokenNum > 0 ? doctorDisplay : 'Waiting for first call',
        nextTokenLabel:
          remaining > 0 ? formatTokenNumber(nextTokenNum) : 'Full',
        waitingCount,
        estWaitMins: waitingCount * 10,
        sessionTimeLabel: docSession
          ? formatTime12h(docSession.start_time)
          : 'OPD Active',
        upcomingRows,
        bookHref: `/book?clinic=${encodeURIComponent(activeClinic.id)}`,
        bookButtonLabel:
          remaining > 0
            ? `Book Token ${formatTokenNumber(nextTokenNum)}`
            : 'View Schedule',
        secondaryHref: '/status',
        secondaryLabel: 'Track Queue',
      };
    }

    // 2. Mock mode with local clinic datasets
    const primaryClinic = clinics[0];
    const clinicDoctors = doctors.filter(
      (d) => d.clinic_id === primaryClinic?.id && d.is_active
    );
    if (isMockMode && primaryClinic && clinicDoctors.length > 0) {
      const activeDoctor =
        clinicDoctors.find((d) => d.id === selectedDoctorId) ?? clinicDoctors[0];
      const doctorSession = sessions.find(
        (s) => s.doctor_id === activeDoctor.id
      );
      const doctorBookings = bookings
        .filter(
          (b) =>
            b.doctor_id === activeDoctor.id &&
            b.session_date === TODAY_DATE_ISO &&
            b.booking_status !== 'cancelled'
        )
        .sort((a, b) => a.token_number - b.token_number);

      const nowServing = doctorBookings.find(
        (b) => b.booking_status === 'consulting'
      );
      const waitingList = doctorBookings.filter((b) =>
        ['waiting', 'booked'].includes(b.booking_status)
      );
      const nextTokenNum =
        (doctorBookings[doctorBookings.length - 1]?.token_number ?? 0) + 1;

      return {
        feedStatus: 'Updated live',
        clinicName: primaryClinic.name,
        locationLabel: `${primaryClinic.city} · ${activeDoctor.specialization ?? 'OPD Specialist'}`,
        fullBoardHref: '/status',
        doctors: clinicDoctors.slice(0, 3).map((d) => ({
          id: d.id,
          label: `${d.full_name} · ${d.specialization ?? 'General'}`,
        })),
        activeDoctorId: activeDoctor.id,
        nowServingLabel: `#${nowServing?.token_number ?? nextTokenNum}`,
        nowServingSub: nowServing?.patient_name
          ? maskPatientName(nowServing.patient_name)
          : 'Ready for next patient',
        nextTokenLabel: `#${nextTokenNum}`,
        waitingCount: waitingList.length,
        estWaitMins: estimateWaitMinutes(
          waitingList.length,
          primaryClinic.avg_consultation_minutes ?? 12
        ),
        sessionTimeLabel: doctorSession
          ? formatTime12h(doctorSession.start_time)
          : 'OPD Active',
        upcomingRows: waitingList.slice(0, 3).map((b) => ({
          id: b.id,
          tokenLabel: `#${b.token_number}`,
          patientLabel: b.patient_name ? maskPatientName(b.patient_name) : 'Patient',
          estTime: doctorSession
            ? formatTime12h(doctorSession.start_time)
            : 'Today',
        })),
        bookHref: `/book?clinic=${primaryClinic.slug}`,
        bookButtonLabel: `Book Token #${nextTokenNum}`,
        secondaryHref: '/status',
        secondaryLabel: 'Track Queue',
      };
    }

    // 3. Live mode when no approved clinics have open sessions yet
    return null;
  }, [
    isMockMode,
    liveDoctorEntries,
    selectedDoctorId,
    clinics,
    doctors,
    sessions,
    bookings,
  ]);

  if (!isMockMode && !directoryLoaded) {
    return (
      <div className="relative rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-6 shadow-xl shadow-slate-900/[0.08] ring-1 ring-slate-900/[0.03] space-y-4">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-2 w-full">
            <Badge variant="emerald" dot pulse>
              Live OPD Feed
            </Badge>
            <div className="h-5 w-48 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-3.5 w-32 rounded-lg bg-slate-100 animate-pulse" />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="h-8 w-36 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-8 w-36 rounded-xl bg-slate-100 animate-pulse" />
        </div>
        <div className="rounded-2xl bg-slate-950 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <div className="h-3 w-24 rounded bg-slate-800 animate-pulse" />
              <div className="h-9 w-28 rounded-lg bg-slate-800 animate-pulse" />
            </div>
            <div className="space-y-2 text-right">
              <div className="h-3 w-20 rounded bg-slate-800 animate-pulse" />
              <div className="h-6 w-14 rounded bg-slate-800 animate-pulse ml-auto" />
            </div>
          </div>
          <div className="h-4 w-full rounded bg-slate-900 animate-pulse" />
        </div>
        <div className="space-y-2">
          <div className="h-10 w-full rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-10 w-full rounded-xl bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!preview) {
    return (
      <div className="relative rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xl shadow-slate-900/[0.08] ring-1 ring-slate-900/[0.03] space-y-4">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <Badge variant="teal">Live OPD Feed</Badge>
            <h3 className="mt-2 text-base font-bold text-slate-900">
              Real-Time Clinic Queue Board
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified clinic doctor sessions appear here automatically as soon
              as consultation dates open.
            </p>
          </div>
        </div>
        <div className="rounded-2xl bg-slate-950 p-5 text-white space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-400 flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5" />
            Waiting for Active Session
          </p>
          <p className="text-sm text-slate-300 leading-relaxed">
            No outpatient sessions are currently open for online tokens. Check
            the live board or register your clinic to start issuing tokens.
          </p>
        </div>
        <div className="pt-2 flex flex-col min-[380px]:flex-row gap-2.5">
          <Link href="/book" className="flex-1">
            <Button className="w-full" size="md">
              Browse Clinics
            </Button>
          </Link>
          <Link href="/status" className="min-[380px]:shrink-0">
            <Button variant="outline" size="md" className="w-full min-[380px]:w-auto">
              Live Queue
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-6 shadow-xl shadow-slate-900/[0.08] ring-1 ring-slate-900/[0.03]">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="emerald" dot pulse>
              Live OPD Feed
            </Badge>
            <span className="text-xs font-medium text-slate-500">
              {preview.feedStatus}
            </span>
          </div>
          <h3 className="mt-2 text-base font-bold text-slate-900 truncate">
            {preview.clinicName}
          </h3>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 min-w-0">
            <MapPin className="h-3.5 w-3.5 text-teal-600 shrink-0" />
            <span className="truncate">{preview.locationLabel}</span>
          </p>
        </div>
        <Link
          href={preview.fullBoardHref}
          className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 shrink-0"
        >
          Full Board <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Quick Doctor Switcher */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {preview.doctors.map((doc) => {
          const isSelected = doc.id === preview.activeDoctorId;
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
              {doc.label}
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
                {preview.nowServingLabel}
              </span>
              <span className="text-xs text-slate-300 truncate max-w-[160px] sm:max-w-none">
                {preview.nowServingSub}
              </span>
            </div>
          </div>

          <div className="text-right">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
              Next Available
            </span>
            <p className="font-mono-token text-lg font-bold text-teal-300 mt-0.5">
              {preview.nextTokenLabel}
            </p>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Users className="h-3.5 w-3.5 text-teal-400" />
            <span>{preview.waitingCount} waiting</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            <span>~{preview.estWaitMins} min wait</span>
          </div>
          <div className="text-right text-slate-400 truncate">
            {preview.sessionTimeLabel}
          </div>
        </div>
      </div>

      {/* Up Next List */}
      <div className="mt-4 space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Next in Queue
        </p>
        {preview.upcomingRows.map((row, index) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-[#F4F7FA] px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-mono-token font-bold text-slate-900 bg-white border border-slate-200 rounded-lg px-2 py-0.5 shrink-0">
                {row.tokenLabel}
              </span>
              <span className="font-medium text-slate-700 truncate">
                {row.patientLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-slate-500">Est. {row.estTime}</span>
              {index === 0 && <Badge variant="teal">Next Up</Badge>}
            </div>
          </div>
        ))}
        {preview.upcomingRows.length === 0 && (
          <p className="text-xs text-slate-500 py-2">
            Zero wait time right now — walk right in!
          </p>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center justify-between gap-2.5">
        <Link href={preview.bookHref} className="flex-1">
          <Button
            className="w-full"
            size="md"
            leftIcon={<Sparkles className="h-4 w-4" />}
          >
            {preview.bookButtonLabel}
          </Button>
        </Link>
        <Link href={preview.secondaryHref} className="min-[380px]:shrink-0">
          <Button variant="outline" size="md" className="w-full min-[380px]:w-auto">
            {preview.secondaryLabel}
          </Button>
        </Link>
      </div>
    </div>
  );
}
