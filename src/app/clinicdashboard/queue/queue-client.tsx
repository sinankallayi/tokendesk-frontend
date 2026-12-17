'use client';

import React, { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  LayoutGrid,
  List,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SkipForward,
  Stethoscope,
  Ticket,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  BOOKING_STATUS_META,
  BOOKING_TYPE_META,
} from '@/lib/constants';
import {
  fetchClinicBookings,
  isUuidLike,
  todayLocalIso,
} from '@/lib/clinics/clinic-team';
import {
  getDoctorAvatarColor,
  usePortalUiMeta,
} from '@/lib/clinics/portal-ui-meta';
import { formatTime12h, getInitials } from '@/lib/utils';
import type { BookingStatus, ClinicBooking, Doctor } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';

type DateScopeMode = 'upcoming' | 'today' | 'all' | 'custom';
type StatusFilter = 'all' | BookingStatus;
type ViewMode = 'grouped' | 'table';

interface EnrichedBooking {
  booking: ClinicBooking;
  doctorId: string;
  doctorName: string;
  doctorSpecialization: string;
  doctorRoom?: string;
  sessionId: string;
  sessionName: string;
  sessionTimeRange: string;
  sessionDateIso: string;
}

function formatTokenNum(num: number): string {
  return `#${String(num).padStart(3, '0')}`;
}

function bookedTimeLabel(booking: ClinicBooking): string {
  if (!booking.booked_at) return '—';
  const time = booking.booked_at.slice(11, 16);
  return time ? formatTime12h(time) : '—';
}

function formatDateChipLabel(isoDate: string, todayIso: string): string {
  if (isoDate === todayIso) return `${isoDate} (Today)`;
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const shortLabel = dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `${shortLabel} · ${isoDate}`;
}

export default function ClinicQueueBookingsPage() {
  const {
    activeClinicId,
    doctors,
    sessions,
    sessionDates,
    bookings,
    callNextToken,
    updateBookingStatus,
    cancelBooking,
    teamLoading,
    teamInitialLoading,
    teamError,
    refreshTeamData,
  } = useAppState();
  const { doctorMeta } = usePortalUiMeta();
  const { showToast } = useToast();

  const [dateScope, setDateScope] = useState<DateScopeMode>('upcoming');
  const [customDate, setCustomDate] = useState<string>('');
  const [customDateBookings, setCustomDateBookings] = useState<
    Record<string, ClinicBooking[]>
  >({});
  const [loadingCustomDate, setLoadingCustomDate] = useState(false);

  const [selectedDoctorFilter, setSelectedDoctorFilter] =
    useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grouped');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const todayIso = todayLocalIso();

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId),
    [doctors, activeClinicId]
  );

  const doctorMap = useMemo(
    () => new Map(clinicDoctors.map((d, idx) => [d.id, { doctor: d, idx }])),
    [clinicDoctors]
  );

  const sessionMap = useMemo(
    () => new Map(sessions.map((s) => [s.id, s])),
    [sessions]
  );

  const sessionDateMap = useMemo(
    () => new Map(sessionDates.map((d) => [d.id, d])),
    [sessionDates]
  );

  // Merge context bookings with any on-demand date fetch so arbitrary past/future dates always work.
  const mergedBookings = useMemo(() => {
    if (
      dateScope !== 'custom' ||
      !customDate ||
      !customDateBookings[customDate]
    ) {
      return bookings;
    }
    const map = new Map<string, ClinicBooking>();
    for (const b of bookings) map.set(b.id, b);
    for (const b of customDateBookings[customDate]) map.set(b.id, b);
    return Array.from(map.values());
  }, [bookings, dateScope, customDate, customDateBookings]);

  const enrichedBookings = useMemo<EnrichedBooking[]>(() => {
    const rows: EnrichedBooking[] = [];
    for (const b of mergedBookings) {
      const sd = sessionDateMap.get(b.session_date_id);
      const sess =
        (b.session_id ? sessionMap.get(b.session_id) : undefined) ??
        (sd ? sessionMap.get(sd.session_id) : undefined);
      const doctorId = b.doctor_id ?? sess?.doctor_id ?? '';
      const docEntry = doctorMap.get(doctorId);
      const doctor: Doctor | undefined = docEntry?.doctor;
      const sessionDateIso = b.session_date ?? sd?.session_date ?? '';

      // Restrict strictly to doctors belonging to the active clinic when known.
      if (doctorId && doctorMap.size > 0 && !doctor) continue;

      rows.push({
        booking: b,
        doctorId,
        doctorName: b.doctor_name ?? doctor?.full_name ?? 'Assigned Doctor',
        doctorSpecialization:
          b.doctor_specialization ?? doctor?.specialization ?? 'General OPD',
        doctorRoom: doctorId
          ? doctorMeta[doctorId]?.room_number?.trim()
          : undefined,
        sessionId: b.session_id ?? sess?.id ?? '',
        sessionName: b.session_name ?? sess?.session_name ?? 'OPD Session',
        sessionTimeRange: sess
          ? `${formatTime12h(sess.start_time)} – ${formatTime12h(sess.end_time)}`
          : '',
        sessionDateIso,
      });
    }
    return rows.sort((a, b) => {
      const dateCmp = a.sessionDateIso.localeCompare(b.sessionDateIso);
      if (dateCmp !== 0) return dateCmp;
      const docCmp = a.doctorName.localeCompare(b.doctorName);
      if (docCmp !== 0) return docCmp;
      return a.booking.token_number - b.booking.token_number;
    });
  }, [mergedBookings, sessionDateMap, sessionMap, doctorMap, doctorMeta]);

  // Distinct upcoming / active booking dates for one-tap date filter pills.
  const quickDateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of enrichedBookings) {
      if (!row.sessionDateIso || row.booking.booking_status === 'cancelled') {
        continue;
      }
      counts.set(row.sessionDateIso, (counts.get(row.sessionDateIso) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateIso, count]) => ({ dateIso, count }));
  }, [enrichedBookings]);

  const dateScopedBookings = useMemo(() => {
    return enrichedBookings.filter((row) => {
      if (dateScope === 'today') {
        return row.sessionDateIso === todayIso;
      }
      if (dateScope === 'upcoming') {
        return !row.sessionDateIso || row.sessionDateIso >= todayIso;
      }
      if (dateScope === 'custom' && customDate) {
        return row.sessionDateIso === customDate;
      }
      return true;
    });
  }, [enrichedBookings, dateScope, todayIso, customDate]);

  const doctorCountsInScope = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of dateScopedBookings) {
      if (row.booking.booking_status === 'cancelled') continue;
      if (row.doctorId) {
        counts.set(row.doctorId, (counts.get(row.doctorId) ?? 0) + 1);
      }
    }
    return counts;
  }, [dateScopedBookings]);

  const doctorScopedBookings = useMemo(() => {
    if (selectedDoctorFilter === 'all') return dateScopedBookings;
    return dateScopedBookings.filter(
      (row) => row.doctorId === selectedDoctorFilter
    );
  }, [dateScopedBookings, selectedDoctorFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: doctorScopedBookings.length,
      consulting: 0,
      waiting: 0,
      booked: 0,
      completed: 0,
      skipped: 0,
      cancelled: 0,
    };
    for (const row of doctorScopedBookings) {
      counts[row.booking.booking_status] += 1;
    }
    return counts;
  }, [doctorScopedBookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doctorScopedBookings.filter((row) => {
      if (
        statusFilter !== 'all' &&
        row.booking.booking_status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(row.booking.token_number).includes(q) ||
        formatTokenNum(row.booking.token_number).toLowerCase().includes(q) ||
        (row.booking.patient_name ?? '').toLowerCase().includes(q) ||
        (row.booking.patient_phone ?? '').toLowerCase().includes(q) ||
        row.doctorName.toLowerCase().includes(q) ||
        row.sessionName.toLowerCase().includes(q) ||
        row.sessionDateIso.includes(q)
      );
    });
  }, [doctorScopedBookings, statusFilter, searchQuery]);

  // Group filtered bookings by doctor -> sessionDate for clean side-by-side operations.
  const groupedByDoctor = useMemo(() => {
    const groups = new Map<
      string,
      {
        doctorKey: string;
        doctorId: string;
        doctorName: string;
        doctorSpecialization: string;
        doctorRoom?: string;
        doctorIndex: number;
        sessionsByDate: Map<
          string,
          {
            key: string;
            sessionDateId: string;
            sessionDateIso: string;
            sessionName: string;
            sessionTimeRange: string;
            rows: EnrichedBooking[];
          }
        >;
      }
    >();

    for (const row of filteredBookings) {
      const doctorKey = row.doctorId || row.doctorName;
      let docGroup = groups.get(doctorKey);
      if (!docGroup) {
        docGroup = {
          doctorKey,
          doctorId: row.doctorId,
          doctorName: row.doctorName,
          doctorSpecialization: row.doctorSpecialization,
          doctorRoom: row.doctorRoom,
          doctorIndex: doctorMap.get(row.doctorId)?.idx ?? groups.size,
          sessionsByDate: new Map(),
        };
        groups.set(doctorKey, docGroup);
      }

      const sdKey = `${row.sessionDateIso}::${row.booking.session_date_id}`;
      let sessionGroup = docGroup.sessionsByDate.get(sdKey);
      if (!sessionGroup) {
        sessionGroup = {
          key: sdKey,
          sessionDateId: row.booking.session_date_id,
          sessionDateIso: row.sessionDateIso,
          sessionName: row.sessionName,
          sessionTimeRange: row.sessionTimeRange,
          rows: [],
        };
        docGroup.sessionsByDate.set(sdKey, sessionGroup);
      }
      sessionGroup.rows.push(row);
    }

    return Array.from(groups.values()).map((g) => ({
      ...g,
      sessions: Array.from(g.sessionsByDate.values()).sort((a, b) =>
        a.sessionDateIso.localeCompare(b.sessionDateIso)
      ),
    }));
  }, [filteredBookings, doctorMap]);

  const totalNonCancelled = doctorScopedBookings.filter(
    (r) => r.booking.booking_status !== 'cancelled'
  ).length;
  const onlineCount = doctorScopedBookings.filter(
    (r) =>
      r.booking.booking_status !== 'cancelled' &&
      r.booking.booking_type === 'online'
  ).length;
  const walkInCount = doctorScopedBookings.filter(
    (r) =>
      r.booking.booking_status !== 'cancelled' &&
      r.booking.booking_type !== 'online'
  ).length;
  const activeWaitingCount =
    statusCounts.waiting + statusCounts.booked;

  const handleSelectCustomDate = useCallback(
    async (isoDate: string) => {
      if (!isoDate) {
        setDateScope('upcoming');
        setCustomDate('');
        return;
      }
      setCustomDate(isoDate);
      setDateScope('custom');

      if (!activeClinicId || !isUuidLike(activeClinicId)) return;
      setLoadingCustomDate(true);
      try {
        const fetched = await fetchClinicBookings(activeClinicId, {
          date: isoDate,
        });
        setCustomDateBookings((prev) => ({
          ...prev,
          [isoDate]: fetched,
        }));
      } catch {
        // Fallback smoothly to already-loaded context bookings if network call fails
      } finally {
        setLoadingCustomDate(false);
      }
    },
    [activeClinicId]
  );

  const runBusy = async (key: string, action: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await action();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Operation failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCallNext = (sessionDateId: string, doctorName: string) =>
    runBusy(`call-next-${sessionDateId}`, async () => {
      await callNextToken(sessionDateId);
      showToast({
        variant: 'success',
        title: 'Queue Advanced',
        description: `Next patient called for ${doctorName}.`,
      });
    });

  const handleStatusChange = (booking: ClinicBooking, next: BookingStatus) =>
    runBusy(`booking-${booking.id}`, async () => {
      await updateBookingStatus(booking.id, next);
      showToast({
        variant: next === 'cancelled' ? 'warning' : 'success',
        title: `Token ${formatTokenNum(booking.token_number)} → ${
          BOOKING_STATUS_META[next].label
        }`,
      });
    });

  const handleCancel = (booking: ClinicBooking) =>
    runBusy(`booking-${booking.id}`, async () => {
      await cancelBooking(booking.id);
      showToast({
        variant: 'warning',
        title: `Token ${formatTokenNum(booking.token_number)} Cancelled`,
      });
    });

  const renderActionButtons = (booking: ClinicBooking) => {
    const busy = busyKey === `booking-${booking.id}`;
    return (
      <div className="inline-flex items-center gap-1.5 flex-wrap justify-start md:justify-end">
        {booking.booking_status === 'booked' && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void handleStatusChange(booking, 'waiting')}
            leftIcon={<UserCheck className="h-3.5 w-3.5" />}
          >
            Check In
          </Button>
        )}
        {(booking.booking_status === 'waiting' ||
          booking.booking_status === 'booked') && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleStatusChange(booking, 'consulting')}
          >
            Call In
          </Button>
        )}
        {booking.booking_status === 'consulting' && (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void handleStatusChange(booking, 'completed')}
            >
              Complete
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void handleStatusChange(booking, 'skipped')}
              leftIcon={<SkipForward className="h-3.5 w-3.5 text-amber-600" />}
            >
              Skip
            </Button>
          </>
        )}
        {booking.booking_status === 'skipped' && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleStatusChange(booking, 'waiting')}
          >
            Re-queue
          </Button>
        )}
        {(booking.booking_status === 'booked' ||
          booking.booking_status === 'waiting') && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            className="text-rose-600 hover:bg-rose-50"
            onClick={() => void handleCancel(booking)}
          >
            Cancel
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            All Doctors Queue &amp; Bookings
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            View and manage live patient tokens across all clinic doctors,
            OPD sessions, and upcoming dates in one place.
          </p>
        </div>

        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:gap-2.5 max-sm:[&_button]:w-full max-sm:[&>button:last-child]:col-span-2">
          <Button
            variant="outline"
            size="sm"
            isLoading={teamLoading || loadingCustomDate}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              void refreshTeamData();
              if (dateScope === 'custom' && customDate) {
                void handleSelectCustomDate(customDate);
              }
            }}
          >
            Refresh
          </Button>
          <Link href="/clinicdashboard/sessions">
            <Button variant="outline" size="sm">
              Session Config
            </Button>
          </Link>
          <Button
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setWalkInOpen(true)}
          >
            Issue Walk-In
          </Button>
        </div>
      </div>

      {teamError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-3">
          <span>Could not load queue bookings: {teamError}</span>
          <Button size="sm" variant="outline" onClick={() => void refreshTeamData()}>
            Retry
          </Button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Booked
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-teal-50 p-2 text-teal-700">
                <Ticket className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {totalNonCancelled}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {onlineCount} online · {walkInCount} walk-in
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                Waiting / Booked
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-sky-50 p-2 text-sky-700">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {activeWaitingCount}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {statusCounts.booked} booked · {statusCounts.waiting} waiting
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                In Consultation
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-amber-50 p-2 text-amber-700">
                <Radio className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {statusCounts.consulting}
            </p>
            <p className="text-xs text-slate-500 mt-1">Currently inside cabin</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 min-[380px]:p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] min-[380px]:text-xs font-semibold uppercase tracking-wide text-slate-500">
                Completed
              </span>
              <span className="max-[360px]:hidden rounded-xl bg-emerald-50 p-2 text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="font-mono-token text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              {statusCounts.completed}
            </p>
            <p className="text-xs text-slate-500 mt-1">Consultations finished</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters Card */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          {/* Row 1: Date Scope + Quick Date Chips + Date Picker */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 mr-1">
                <Calendar className="h-3.5 w-3.5" />
                Date:
              </span>
              {(
                [
                  { id: 'upcoming', label: 'Today & Upcoming' },
                  { id: 'today', label: `Today (${todayIso})` },
                  { id: 'all', label: 'All Dates' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDateScope(opt.id);
                    setCustomDate('');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                    dateScope === opt.id
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {quickDateCounts.slice(0, 6).map((item) => {
                const isSelected =
                  dateScope === 'custom' && customDate === item.dateIso;
                return (
                  <button
                    key={item.dateIso}
                    type="button"
                    onClick={() => void handleSelectCustomDate(item.dateIso)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{formatDateChipLabel(item.dateIso, todayIso)}</span>
                    <span
                      className={`font-mono-token rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isSelected
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col min-[380px]:flex-row min-[380px]:items-center gap-2 w-full sm:w-auto shrink-0">
              <label
                htmlFor="queue-custom-date"
                className="text-xs font-semibold text-slate-500 whitespace-nowrap"
              >
                Pick date:
              </label>
              <input
                id="queue-custom-date"
                type="date"
                value={dateScope === 'custom' ? customDate : ''}
                onChange={(e) => void handleSelectCustomDate(e.target.value)}
                className="h-10 sm:h-9 w-full sm:w-auto rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-xs font-semibold text-slate-800 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Row 2: Doctor Filter Pills */}
          <div className="flex max-h-44 flex-wrap items-center gap-2 overflow-y-auto pb-1 border-t border-slate-100 pt-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 shrink-0 mr-1">
              <Stethoscope className="h-3.5 w-3.5" />
              Doctor:
            </span>
            <button
              type="button"
              onClick={() => setSelectedDoctorFilter('all')}
              className={`shrink-0 pointer-coarse:min-h-10 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                selectedDoctorFilter === 'all'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Doctors ({dateScopedBookings.length})
            </button>

            {clinicDoctors.map((doc, idx) => {
              const selected = selectedDoctorFilter === doc.id;
              const count = doctorCountsInScope.get(doc.id) ?? 0;
              const avatarBg = getDoctorAvatarColor(
                doc.id,
                idx,
                doctorMeta[doc.id]
              );
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setSelectedDoctorFilter(doc.id)}
                  className={`max-w-full shrink-0 pointer-coarse:min-h-10 inline-flex text-left items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`h-5 w-5 shrink-0 rounded-md text-[10px] font-bold text-white flex items-center justify-center ${avatarBg}`}
                  >
                    {getInitials(doc.full_name)}
                  </span>
                  <span>{doc.full_name}</span>
                  <span
                    className={`font-mono-token rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      selected
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Row 3: Status Pills + Search + View Switch */}
          <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap gap-1.5 pb-1 md:pb-0">
              {(
                [
                  { key: 'all', label: 'All' },
                  { key: 'consulting', label: 'In Consult' },
                  { key: 'waiting', label: 'Waiting' },
                  { key: 'booked', label: 'Booked' },
                  { key: 'completed', label: 'Completed' },
                  { key: 'skipped', label: 'Skipped' },
                  { key: 'cancelled', label: 'Cancelled' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  className={`shrink-0 pointer-coarse:min-h-10 rounded-lg px-2.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                    statusFilter === pill.key
                      ? 'bg-teal-50 text-teal-800 border-teal-200'
                      : 'text-slate-600 hover:bg-slate-100 border-transparent'
                  }`}
                >
                  {pill.label} ({statusCounts[pill.key]})
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full 2xl:w-auto 2xl:shrink-0">
              <div className="relative flex-1 sm:w-64">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search patients or tokens..."
                  className="h-10 sm:h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grouped')}
                  className={`inline-flex pointer-coarse:min-h-10 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    viewMode === 'grouped'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  By Doctor
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex pointer-coarse:min-h-10 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  Master List
                </button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Content */}
      {teamInitialLoading || (teamLoading && bookings.length === 0) ? (
        <Card role="status" aria-label="Loading clinic bookings">
          <CardContent className="p-5 space-y-3">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 p-4"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Skeleton className="h-10 w-14 rounded-lg shrink-0" />
                  <div className="min-w-0 space-y-2 flex-1">
                    <Skeleton className="h-4 w-44 max-w-full" />
                    <Skeleton className="h-3 w-64 max-w-full" />
                  </div>
                </div>
                <Skeleton className="h-8 w-24 rounded-lg shrink-0" />
              </div>
            ))}
            <span className="sr-only">Loading clinic bookings</span>
          </CardContent>
        </Card>
      ) : filteredBookings.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-3">
            <p className="text-base font-bold text-slate-900">
              No bookings match your selected filters
            </p>
            <p className="text-sm text-slate-500">
              Try switching the date scope to &ldquo;Today &amp; Upcoming&rdquo;
              or &ldquo;All Dates&rdquo;, clearing the search box, or issuing a
              walk-in token.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {(dateScope !== 'upcoming' ||
                selectedDoctorFilter !== 'all' ||
                statusFilter !== 'all' ||
                searchQuery) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDateScope('upcoming');
                    setCustomDate('');
                    setSelectedDoctorFilter('all');
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                >
                  Reset Filters
                </Button>
              )}
              <Button
                size="sm"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setWalkInOpen(true)}
              >
                Issue Walk-In Token
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-6">
          {groupedByDoctor.map((group) => {
            const avatarBg = getDoctorAvatarColor(
              group.doctorId || group.doctorName,
              group.doctorIndex,
              group.doctorId ? doctorMeta[group.doctorId] : undefined
            );
            const totalForDoctor = group.sessions.reduce(
              (sum, s) => sum + s.rows.length,
              0
            );

            return (
              <Card key={group.doctorKey} className="overflow-hidden">
                <CardHeader className="bg-slate-50/70 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-10 w-10 rounded-xl text-white text-sm font-bold flex items-center justify-center shrink-0 ${avatarBg}`}
                    >
                      {getInitials(group.doctorName)}
                    </span>
                    <div className="min-w-0">
                      <CardTitle>
                        {group.doctorName}
                      </CardTitle>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {[group.doctorSpecialization, group.doctorRoom]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="teal">
                      {totalForDoctor}{' '}
                      {totalForDoctor === 1 ? 'token' : 'tokens'}
                    </Badge>
                    <Link href="/clinicdashboard">
                      <Button variant="outline" size="sm">
                        Open Spotlight
                      </Button>
                    </Link>
                  </div>
                </CardHeader>

                <div className="divide-y divide-slate-200">
                  {group.sessions.map((sessGroup) => {
                    const consulting = sessGroup.rows.find(
                      (r) => r.booking.booking_status === 'consulting'
                    );
                    const hasNext = sessGroup.rows.some(
                      (r) =>
                        r.booking.booking_status === 'waiting' ||
                        r.booking.booking_status === 'booked'
                    );
                    const canCallNext =
                      Boolean(sessGroup.sessionDateId) &&
                      (Boolean(consulting) || hasNext);

                    return (
                      <div key={sessGroup.key}>
                        <div className="px-4 sm:px-5 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                sessGroup.sessionDateIso === todayIso
                                  ? 'emerald'
                                  : 'slate'
                              }
                            >
                              {sessGroup.sessionDateIso
                                ? formatDateChipLabel(
                                    sessGroup.sessionDateIso,
                                    todayIso
                                  )
                                : 'Scheduled Session'}
                            </Badge>
                            <span className="text-xs font-bold text-slate-800">
                              {sessGroup.sessionName}
                            </span>
                            {sessGroup.sessionTimeRange && (
                              <span className="text-xs text-slate-500">
                                {sessGroup.sessionTimeRange}
                              </span>
                            )}
                            {consulting && (
                              <Badge variant="teal" dot pulse>
                                Now Serving{' '}
                                {formatTokenNum(consulting.booking.token_number)}
                              </Badge>
                            )}
                          </div>

                          {canCallNext && (
                            <Button
                              size="sm"
                              onClick={() =>
                                void handleCallNext(
                                  sessGroup.sessionDateId,
                                  group.doctorName
                                )
                              }
                              isLoading={
                                busyKey ===
                                `call-next-${sessGroup.sessionDateId}`
                              }
                              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                            >
                              {consulting
                                ? 'Complete & Call Next'
                                : 'Call Next Patient'}
                            </Button>
                          )}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-left text-sm">
                            <thead>
                              <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/50">
                                <th className="px-5 py-2.5">Token</th>
                                <th className="px-4 py-2.5">Patient</th>
                                <th className="px-4 py-2.5">Visit / Source</th>
                                <th className="px-4 py-2.5">Booked At</th>
                                <th className="px-4 py-2.5">Status</th>
                                <th className="px-5 py-2.5 text-right">
                                  Actions
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {sessGroup.rows.map(({ booking }) => {
                                const statusMeta =
                                  BOOKING_STATUS_META[booking.booking_status];
                                const typeMeta =
                                  BOOKING_TYPE_META[booking.booking_type];
                                return (
                                  <tr
                                    key={booking.id}
                                    className="hover:bg-slate-50/70 transition-colors"
                                  >
                                    <td className="px-5 py-3">
                                      <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                                        {formatTokenNum(booking.token_number)}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3">
                                      <p className="font-semibold text-slate-900">
                                        {booking.patient_name ?? 'Patient'}
                                      </p>
                                      <p className="text-xs text-slate-500 font-mono-token">
                                        {booking.patient_phone || '—'}
                                      </p>
                                    </td>
                                    <td className="px-4 py-3">
                                      <Badge variant={typeMeta.variant}>
                                        {typeMeta.label}
                                      </Badge>
                                    </td>
                                    <td className="px-4 py-3 text-xs font-medium text-slate-600">
                                      <span className="inline-flex items-center gap-1">
                                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                                        {bookedTimeLabel(booking)}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3">
                                      <Badge
                                        variant={statusMeta.variant}
                                        dot={
                                          booking.booking_status ===
                                          'consulting'
                                        }
                                        pulse={
                                          booking.booking_status ===
                                          'consulting'
                                        }
                                      >
                                        {statusMeta.label}
                                      </Badge>
                                    </td>
                                    <td className="px-5 py-3 text-right">
                                      {renderActionButtons(booking)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile Cards */}
                        <div className="md:hidden divide-y divide-slate-100">
                          {sessGroup.rows.map(({ booking }) => {
                            const statusMeta =
                              BOOKING_STATUS_META[booking.booking_status];
                            const typeMeta =
                              BOOKING_TYPE_META[booking.booking_type];
                            return (
                              <div key={booking.id} className="p-4 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs shrink-0">
                                      {formatTokenNum(booking.token_number)}
                                    </span>
                                    <span className="text-sm font-bold text-slate-900">
                                      {booking.patient_name ?? 'Patient'}
                                    </span>
                                  </div>
                                  <Badge variant={statusMeta.variant}>
                                    {statusMeta.label}
                                  </Badge>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                  <span className="font-mono-token">
                                    {booking.patient_phone || '—'}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <Badge variant={typeMeta.variant}>
                                      {typeMeta.label}
                                    </Badge>
                                    <span>
                                      {bookedTimeLabel(booking)}
                                    </span>
                                  </div>
                                </div>
                                <div className="pt-1">
                                  {renderActionButtons(booking)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                  <th className="px-5 py-3">Token</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Session &amp; Date</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBookings.map((row) => {
                  const statusMeta =
                    BOOKING_STATUS_META[row.booking.booking_status];
                  const typeMeta =
                    BOOKING_TYPE_META[row.booking.booking_type];
                  return (
                    <tr
                      key={row.booking.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs">
                          {formatTokenNum(row.booking.token_number)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {row.booking.patient_name ?? 'Patient'}
                        </p>
                        <p className="text-xs text-slate-500 font-mono-token">
                          {row.booking.patient_phone || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {row.doctorName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {row.doctorSpecialization}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-bold text-slate-800">
                          {row.sessionDateIso || '—'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {row.sessionName}
                          {row.sessionTimeRange
                            ? ` · ${row.sessionTimeRange}`
                            : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={typeMeta.variant}>
                          {typeMeta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={statusMeta.variant}
                          dot={row.booking.booking_status === 'consulting'}
                          pulse={row.booking.booking_status === 'consulting'}
                        >
                          {statusMeta.label}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {renderActionButtons(row.booking)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden divide-y divide-slate-100">
            {filteredBookings.map((row) => {
              const statusMeta =
                BOOKING_STATUS_META[row.booking.booking_status];
              return (
                <div key={row.booking.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-token font-bold text-slate-900 bg-slate-100 rounded-lg px-2.5 py-1 text-xs shrink-0">
                        {formatTokenNum(row.booking.token_number)}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {row.booking.patient_name ?? 'Patient'}
                      </span>
                    </div>
                    <Badge variant={statusMeta.variant}>
                      {statusMeta.label}
                    </Badge>
                  </div>
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {row.doctorName}
                    </span>{' '}
                    · {row.sessionName} · {row.sessionDateIso}
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono-token">
                      {row.booking.patient_phone || '—'}
                    </span>
                    <span>Booked {bookedTimeLabel(row.booking)}</span>
                  </div>
                  <div className="pt-1">{renderActionButtons(row.booking)}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <WalkInTokenModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        defaultDoctorId={
          selectedDoctorFilter !== 'all' ? selectedDoctorFilter : undefined
        }
      />
    </div>
  );
}
