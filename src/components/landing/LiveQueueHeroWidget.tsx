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
} from '@/lib/bookings/public-directory';
import { dataService } from '@/lib/services/dataService';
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

const FALLBACK_PREVIEW_DOCTORS = [
  {
    id: 'preview-cardio',
    label: 'Dr. Ananya Sharma · Cardiology',
    room: 'Room 104',
    nowServing: 'A-011',
    nowServingSub: 'R******** K*******',
    nextToken: 'A-015',
    waitingCount: 4,
    estWaitMins: 48,
    sessionTime: '9:00 AM',
    rows: [
      { id: 'r1', tokenLabel: 'A-012', patientLabel: 'N****** H****', estTime: '11:12 AM' },
      { id: 'r2', tokenLabel: 'A-013', patientLabel: 'D***** V****', estTime: '11:24 AM' },
      { id: 'r3', tokenLabel: 'A-014', patientLabel: 'M**** S**********', estTime: '11:36 AM' },
    ],
  },
  {
    id: 'preview-gen',
    label: 'Dr. Vikram Nair · General Medicine',
    room: 'Room 101',
    nowServing: 'B-007',
    nowServingSub: 'S******** J****',
    nextToken: 'B-010',
    waitingCount: 2,
    estWaitMins: 20,
    sessionTime: '8:30 AM',
    rows: [
      { id: 'r4', tokenLabel: 'B-008', patientLabel: 'L****** N********', estTime: '9:50 AM' },
      { id: 'r5', tokenLabel: 'B-009', patientLabel: 'V**** K*****', estTime: '10:00 AM' },
    ],
  },
  {
    id: 'preview-ortho',
    label: 'Dr. Arjun Deshmukh · Orthopedics',
    room: 'Room 108',
    nowServing: 'D-003',
    nowServingSub: 'P****** G****',
    nextToken: 'D-005',
    waitingCount: 1,
    estWaitMins: 15,
    sessionTime: '9:30 AM',
    rows: [
      { id: 'r6', tokenLabel: 'D-004', patientLabel: 'S***** B***', estTime: '10:30 AM' },
    ],
  },
];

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

  const liveClinic = directory?.clinics[0];
  const liveDoctors = useMemo(
    () =>
      liveClinic
        ? (directory?.doctors ?? []).filter((d) => d.clinic_id === liveClinic.id)
        : [],
    [directory, liveClinic]
  );

  const preview: HeroPreviewData = useMemo(() => {
    // 1. Live mode with approved clinic directory in Supabase
    if (!isMockMode && liveClinic && liveDoctors.length > 0) {
      const activeDoc =
        liveDoctors.find((d) => d.id === selectedDoctorId) ?? liveDoctors[0];
      const docSession = (directory?.sessions ?? []).find(
        (s) => s.doctor_id === activeDoc.id
      );
      const docDate = docSession
        ? (directory?.dates ?? []).find((d) => d.session_id === docSession.id)
        : undefined;
      const nextTokenNum = docDate?.next_token ?? 1;
      const currentNum = Math.max(1, nextTokenNum - 1);
      const remaining = docDate
        ? Math.max(0, docDate.token_limit - nextTokenNum + 1)
        : 0;
      const upcomingCount = Math.min(3, remaining);
      const upcomingRows: PreviewQueueRow[] = Array.from(
        { length: upcomingCount },
        (_, i) => ({
          id: `live-slot-${i}`,
          tokenLabel: `#${nextTokenNum + i}`,
          patientLabel: i === 0 ? 'Next available slot' : 'Open OPD slot',
          estTime: docSession
            ? formatTime12h(docSession.start_time)
            : 'Today',
        })
      );

      return {
        feedStatus: 'Updated live',
        clinicName: liveClinic.name,
        locationLabel:
          [liveClinic.city, liveClinic.state].filter(Boolean).join(', ') ||
          'Verified Clinic',
        fullBoardHref: '/status',
        doctors: liveDoctors.slice(0, 3).map((d) => ({
          id: d.id,
          label: `${d.full_name} · ${d.specialization ?? 'General'}`,
        })),
        activeDoctorId: activeDoc.id,
        nowServingLabel: `#${currentNum}`,
        nowServingSub: activeDoc.full_name,
        nextTokenLabel: `#${nextTokenNum}`,
        waitingCount: Math.max(0, nextTokenNum - 1),
        estWaitMins: Math.max(0, (nextTokenNum - 1) * 10),
        sessionTimeLabel: docSession
          ? formatTime12h(docSession.start_time)
          : 'OPD Active',
        upcomingRows,
        bookHref: `/book?clinic=${liveClinic.id}`,
        bookButtonLabel: `Book Token #${nextTokenNum}`,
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

    // 3. Live mode before first clinic is approved: show interactive OPD preview
    const activePreviewDoc =
      FALLBACK_PREVIEW_DOCTORS.find((d) => d.id === selectedDoctorId) ??
      FALLBACK_PREVIEW_DOCTORS[0];

    return {
      feedStatus: 'Live Preview',
      clinicName: 'Apex Heart & Multi-Specialty Clinic',
      locationLabel: `Bengaluru · ${activePreviewDoc.room}`,
      fullBoardHref: '/status',
      doctors: FALLBACK_PREVIEW_DOCTORS.map((d) => ({
        id: d.id,
        label: d.label,
      })),
      activeDoctorId: activePreviewDoc.id,
      nowServingLabel: activePreviewDoc.nowServing,
      nowServingSub: activePreviewDoc.nowServingSub,
      nextTokenLabel: activePreviewDoc.nextToken,
      waitingCount: activePreviewDoc.waitingCount,
      estWaitMins: activePreviewDoc.estWaitMins,
      sessionTimeLabel: activePreviewDoc.sessionTime,
      upcomingRows: activePreviewDoc.rows,
      bookHref: '/book',
      bookButtonLabel: `Book Token ${activePreviewDoc.nextToken}`,
      secondaryHref: '/status',
      secondaryLabel: 'Track Queue',
    };
  }, [
    isMockMode,
    liveClinic,
    liveDoctors,
    directory,
    selectedDoctorId,
    clinics,
    doctors,
    sessions,
    bookings,
  ]);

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
              {preview.feedStatus}
            </span>
          </div>
          <h3 className="mt-2 text-base font-bold text-slate-900">
            {preview.clinicName}
          </h3>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
            <MapPin className="h-3.5 w-3.5 text-teal-600" />
            {preview.locationLabel}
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
            className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <span className="font-mono-token font-bold text-slate-900 bg-white border border-slate-200 rounded-lg px-2 py-0.5">
                {row.tokenLabel}
              </span>
              <span className="font-medium text-slate-700">
                {row.patientLabel}
              </span>
            </div>
            <div className="flex items-center gap-2">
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

      <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
        <Link href={preview.bookHref} className="flex-1">
          <Button
            className="w-full"
            size="md"
            leftIcon={<Sparkles className="h-4 w-4" />}
          >
            {preview.bookButtonLabel}
          </Button>
        </Link>
        <Link href={preview.secondaryHref}>
          <Button variant="outline" size="md">
            {preview.secondaryLabel}
          </Button>
        </Link>
      </div>
    </div>
  );
}
