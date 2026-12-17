'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  Edit3,
  LayoutGrid,
  Link2,
  List,
  Plus,
  Search,
  Stethoscope,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  DOCTOR_STATUS_META,
  MEDICAL_SPECIALTIES,
  type DoctorDutyStatus,
} from '@/lib/constants';
import {
  getDoctorAvatarColor,
  resolveDoctorDutyStatus,
  usePortalUiMeta,
} from '@/lib/clinics/portal-ui-meta';
import { formatCurrencyINR, getInitials } from '@/lib/utils';
import type { Doctor } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { DoctorFormModal } from '@/components/dashboard/DoctorFormModal';

type DutyFilter = 'all' | DoctorDutyStatus | 'inactive';

export default function DoctorsClientPage() {
  const {
    activeClinicId,
    doctors,
    sessions,
    bookings,
    toggleDoctorActive,
    teamLoading,
    teamInitialLoading,
    teamError,
    refreshTeamData,
  } = useAppState();
  const { doctorMeta, updateDoctorDutyStatus } = usePortalUiMeta();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<DutyFilter>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId),
    [doctors, activeClinicId]
  );

  const specialties = useMemo(() => {
    const merged = new Set<string>(MEDICAL_SPECIALTIES);
    for (const doc of clinicDoctors) {
      const sp = doc.specialization?.trim();
      if (sp) merged.add(sp);
    }
    return Array.from(merged);
  }, [clinicDoctors]);

  const consultingByDoctor = useMemo(() => {
    const set = new Set<string>();
    for (const b of bookings) {
      if (b.doctor_id && b.booking_status === 'consulting') {
        set.add(b.doctor_id);
      }
    }
    return set;
  }, [bookings]);

  const filteredDoctors = useMemo(() => {
    return clinicDoctors.filter((d) => {
      const meta = doctorMeta[d.id];
      const dutyStatus = resolveDoctorDutyStatus(
        d,
        meta,
        consultingByDoctor.has(d.id)
      );

      if (specialtyFilter !== 'all' && d.specialization !== specialtyFilter) {
        return false;
      }
      if (statusFilter === 'inactive') {
        if (d.is_active) return false;
      } else if (statusFilter !== 'all' && dutyStatus !== statusFilter) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.full_name.toLowerCase().includes(q) ||
          (d.specialization ?? '').toLowerCase().includes(q) ||
          (d.phone_number ?? '').toLowerCase().includes(q) ||
          (d.email ?? '').toLowerCase().includes(q) ||
          (meta?.room_number ?? '').toLowerCase().includes(q) ||
          (meta?.registration_number ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    clinicDoctors,
    doctorMeta,
    consultingByDoctor,
    specialtyFilter,
    statusFilter,
    search,
  ]);

  const availableCount = clinicDoctors.filter((d) => {
    if (!d.is_active) return false;
    return (
      resolveDoctorDutyStatus(
        d,
        doctorMeta[d.id],
        consultingByDoctor.has(d.id)
      ) === 'available'
    );
  }).length;

  const consultingCount = clinicDoctors.filter((d) => {
    if (!d.is_active) return false;
    return (
      resolveDoctorDutyStatus(
        d,
        doctorMeta[d.id],
        consultingByDoctor.has(d.id)
      ) === 'in_consultation'
    );
  }).length;

  const avgMins =
    clinicDoctors.length > 0
      ? Math.round(
          clinicDoctors.reduce(
            (sum, d) =>
              sum + (doctorMeta[d.id]?.avg_consultation_minutes ?? 12),
            0
          ) / clinicDoctors.length
        )
      : 0;

  const openCreate = () => {
    setEditingDoctor(null);
    setModalOpen(true);
  };

  const openEdit = (doc: Doctor) => {
    setEditingDoctor(doc);
    setModalOpen(true);
  };

  const handleToggleActive = async (doc: Doctor) => {
    setBusyId(doc.id);
    try {
      await toggleDoctorActive(doc.id);
      showToast({
        variant: 'info',
        title: doc.is_active
          ? `${doc.full_name} deactivated`
          : `${doc.full_name} activated`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not update doctor',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Doctor Management
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage specialists, consultation fees, cabin rooms, and live duty
            status.
          </p>
        </div>

        <Button
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={openCreate}
          className="w-full sm:w-auto"
        >
          Add Doctor
        </Button>
      </div>

      {teamError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-3">
          <span>Could not load doctors: {teamError}</span>
          <Button size="sm" variant="outline" onClick={() => void refreshTeamData()}>
            Retry
          </Button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Doctors
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-slate-900 mt-1">
              {clinicDoctors.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Available Now
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-emerald-600 mt-1">
              {availableCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              In Consultation
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-teal-600 mt-1">
              {consultingCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Avg Consult Time
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-slate-900 mt-1">
              {avgMins} min
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col sm:flex-row gap-3 flex-1 [&>select]:min-w-0">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, room, or license..."
                className="h-11 sm:h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by specialty"
              value={specialtyFilter}
              onChange={(e) => setSpecialtyFilter(e.target.value)}
              className="h-11 sm:h-10 rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Specialties</option>
              {specialties.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by duty status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as DutyFilter)}
              className="h-11 sm:h-10 rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Duty States</option>
              <option value="available">Available</option>
              <option value="in_consultation">In Consultation</option>
              <option value="on_break">On Break</option>
              <option value="off_duty">Off Duty</option>
              <option value="inactive">Hidden / Inactive</option>
            </select>
          </div>

          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Doctor List */}
      {(teamInitialLoading || teamLoading) && clinicDoctors.length === 0 ? (
        <div
          role="status"
          aria-label="Loading doctors"
          className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5"
        >
          {[0, 1, 2].map((item) => (
            <Card key={item}>
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-12 w-12 rounded-2xl shrink-0" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-36 max-w-full" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
                <Skeleton className="h-16 w-full rounded-xl" />
                <div className="flex gap-2">
                  <Skeleton className="h-9 flex-1 rounded-xl" />
                  <Skeleton className="h-9 w-24 rounded-xl" />
                </div>
              </CardContent>
            </Card>
          ))}
          <span className="sr-only">Loading doctors</span>
        </div>
      ) : filteredDoctors.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <Stethoscope className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-base font-bold text-slate-900">
              No doctors found
            </p>
            <p className="text-sm text-slate-500">
              Adjust your search filters or add a new specialist to this clinic.
            </p>
            <Button size="sm" onClick={openCreate}>
              + Add Doctor
            </Button>
          </CardContent>
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-5">
          {filteredDoctors.map((doc, idx) => {
            const isTemp = doc.id.startsWith('temp-');
            const meta = doctorMeta[doc.id];
            const dutyStatus = resolveDoctorDutyStatus(
              doc,
              meta,
              consultingByDoctor.has(doc.id)
            );
            const statusMeta = DOCTOR_STATUS_META[dutyStatus];
            const sessionCount = sessions.filter(
              (s) => s.doctor_id === doc.id && s.is_active
            ).length;
            const avatarBg = getDoctorAvatarColor(doc.id, idx, meta);

            const col1Value = meta?.room_number?.trim() || String(sessionCount);
            const col1Label = meta?.room_number?.trim() ? 'Cabin' : 'Sessions';

            const hasFee =
              typeof meta?.consultation_fee === 'number' &&
              meta.consultation_fee > 0;
            const col2Value = hasFee
              ? formatCurrencyINR(meta.consultation_fee!)
              : doc.can_manage_queue
              ? 'Manage'
              : 'View';
            const col2Label = hasFee ? 'Fee' : 'Queue';

            const hasAvg =
              typeof meta?.avg_consultation_minutes === 'number' &&
              meta.avg_consultation_minutes > 0;
            const col3Value = hasAvg
              ? `${meta.avg_consultation_minutes}m`
              : doc.profile_id
              ? 'Linked'
              : 'Unlinked';
            const col3Label = hasAvg ? 'Avg Visit' : 'Login';

            const subtitle =
              meta?.qualification?.trim() ||
              doc.phone_number ||
              doc.email ||
              'OPD Specialist';

            return (
              <Card
                key={doc.id}
                className={!doc.is_active ? 'opacity-65' : undefined}
              >
                <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                  <div className="space-y-4">
                    <div className="flex flex-col min-[420px]:flex-row items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-12 w-12 rounded-2xl text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs ${avatarBg}`}
                        >
                          {getInitials(doc.full_name)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900">
                            {doc.full_name}
                          </h3>
                          <p className="text-xs font-semibold text-teal-700">
                            {doc.specialization ?? 'General'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {subtitle}
                          </p>
                        </div>
                      </div>

                      {isTemp ? (
                        <Badge variant="sky">Saving...</Badge>
                      ) : (
                        <Badge
                          variant={statusMeta.variant}
                          dot={dutyStatus === 'in_consultation'}
                          pulse={dutyStatus === 'in_consultation'}
                        >
                          {statusMeta.label}
                        </Badge>
                      )}
                    </div>

                    {meta?.bio?.trim() && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {meta.bio}
                      </p>
                    )}

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-center">
                      <div>
                        <p className="font-mono-token text-xs font-bold text-slate-900 truncate">
                          {col1Value}
                        </p>
                        <p className="text-[11px] text-slate-500">{col1Label}</p>
                      </div>
                      <div>
                        <p className="font-mono-token text-xs font-bold text-slate-900 truncate">
                          {col2Value}
                        </p>
                        <p className="text-[11px] text-slate-500">{col2Label}</p>
                      </div>
                      <div>
                        <p className="font-mono-token text-xs font-bold text-teal-700 truncate">
                          {col3Value}
                        </p>
                        <p className="text-[11px] text-slate-500">{col3Label}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 truncate">
                        {meta?.registration_number?.trim() ? (
                          <>
                            Reg:{' '}
                            <strong className="font-mono-token text-slate-700">
                              {meta.registration_number}
                            </strong>
                          </>
                        ) : doc.profile_id ? (
                          <span className="inline-flex items-center gap-1 text-teal-700 font-semibold">
                            <Link2 className="h-3.5 w-3.5" /> Account linked
                          </span>
                        ) : (
                          'No login linked'
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={isTemp || busyId === doc.id}
                        onClick={() => void handleToggleActive(doc)}
                        className={`font-semibold cursor-pointer shrink-0 disabled:opacity-50 ${
                          doc.is_active
                            ? 'text-emerald-700 hover:text-emerald-800'
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {isTemp || busyId === doc.id
                          ? 'Saving...'
                          : doc.is_active
                          ? '● Active in Booking'
                          : '○ Hidden'}
                      </button>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isTemp}
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEdit(doc)}
                    >
                      Edit
                    </Button>

                    {isTemp ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled
                        leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                      >
                        Sessions ({sessionCount})
                      </Button>
                    ) : (
                      <Link href={`/clinicdashboard/sessions?doctor=${doc.id}`}>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                        >
                          Sessions ({sessionCount})
                        </Button>
                      </Link>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100">
            {filteredDoctors.map((doc, idx) => {
              const isTemp = doc.id.startsWith('temp-');
              const meta = doctorMeta[doc.id];
              const dutyStatus = resolveDoctorDutyStatus(
                doc,
                meta,
                consultingByDoctor.has(doc.id)
              );
              const sessionCount = sessions.filter(
                (s) => s.doctor_id === doc.id && s.is_active
              ).length;
              const avatarBg = getDoctorAvatarColor(doc.id, idx, meta);
              return (
                <div key={doc.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-9 w-9 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${avatarBg}`}
                      >
                        {getInitials(doc.full_name)}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">
                          {doc.full_name}
                        </p>
                        <p className="text-xs font-semibold text-teal-700 truncate">
                          {doc.specialization ?? 'General'}
                        </p>
                      </div>
                    </div>
                    <Badge variant={DOCTOR_STATUS_META[dutyStatus].variant}>
                      {DOCTOR_STATUS_META[dutyStatus].label}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {meta?.room_number?.trim() || `${sessionCount} sessions`}
                    </span>
                    <span className="font-mono-token">
                      {typeof meta?.consultation_fee === 'number' &&
                      meta.consultation_fee > 0
                        ? formatCurrencyINR(meta.consultation_fee)
                        : doc.can_manage_queue
                        ? 'Can manage queue'
                        : 'View only'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isTemp}
                      className="flex-1"
                      onClick={() => openEdit(doc)}
                    >
                      Edit
                    </Button>
                    {!isTemp && (
                      <Link
                        href={`/clinicdashboard/sessions?doctor=${doc.id}`}
                        className="flex-1"
                      >
                        <Button size="sm" variant="secondary" className="w-full">
                          Sessions ({sessionCount})
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Doctor</th>
                  <th className="px-4 py-3">Specialty &amp; Contact</th>
                  <th className="px-4 py-3">Cabin / Sessions</th>
                  <th className="px-4 py-3">Queue / Fee</th>
                  <th className="px-4 py-3">Duty Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDoctors.map((doc, idx) => {
                  const isTemp = doc.id.startsWith('temp-');
                  const meta = doctorMeta[doc.id];
                  const dutyStatus = resolveDoctorDutyStatus(
                    doc,
                    meta,
                    consultingByDoctor.has(doc.id)
                  );
                  const sessionCount = sessions.filter(
                    (s) => s.doctor_id === doc.id && s.is_active
                  ).length;
                  const avatarBg = getDoctorAvatarColor(doc.id, idx, meta);

                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span
                            className={`h-9 w-9 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${avatarBg}`}
                          >
                            {getInitials(doc.full_name)}
                          </span>
                          <div>
                            <p className="font-bold text-slate-900">
                              {doc.full_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {meta?.qualification?.trim() ||
                                `${sessionCount} active session${
                                  sessionCount === 1 ? '' : 's'
                                }`}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-teal-700">
                          {doc.specialization ?? 'General'}
                        </p>
                        <p className="font-mono-token text-xs text-slate-500">
                          {meta?.registration_number?.trim() ||
                            doc.phone_number ||
                            doc.email ||
                            '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono-token text-xs font-semibold text-slate-700">
                        {meta?.room_number?.trim() || `${sessionCount} sessions`}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className="font-semibold text-slate-900">
                          {typeof meta?.consultation_fee === 'number' &&
                          meta.consultation_fee > 0
                            ? formatCurrencyINR(meta.consultation_fee)
                            : doc.can_manage_queue
                            ? 'Can manage queue'
                            : 'View only'}
                        </span>
                        {typeof meta?.avg_consultation_minutes === 'number' &&
                          meta.avg_consultation_minutes > 0 && (
                            <span className="text-slate-500">
                              {' '}
                              / {meta.avg_consultation_minutes}m
                            </span>
                          )}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          aria-label={`Duty status for ${doc.full_name}`}
                          value={dutyStatus}
                          disabled={isTemp}
                          onChange={(e) => {
                            const next = e.target.value as DoctorDutyStatus;
                            updateDoctorDutyStatus(doc.id, next);
                            showToast({
                              variant: 'info',
                              title: `${doc.full_name} → ${DOCTOR_STATUS_META[next].label}`,
                            });
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 focus:border-teal-600 focus:outline-none disabled:opacity-50"
                        >
                          <option value="available">Available</option>
                          <option value="in_consultation">In Consultation</option>
                          <option value="on_break">On Break</option>
                          <option value="off_duty">Off Duty</option>
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isTemp}
                          onClick={() => openEdit(doc)}
                        >
                          Edit
                        </Button>
                        {isTemp ? (
                          <Button size="sm" variant="secondary" disabled>
                            Saving...
                          </Button>
                        ) : (
                          <Link href={`/clinicdashboard/sessions?doctor=${doc.id}`}>
                            <Button size="sm" variant="secondary">
                              Sessions
                            </Button>
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <DoctorFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingDoctor={editingDoctor}
      />
    </div>
  );
}
