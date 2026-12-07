'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  Edit3,
  LayoutGrid,
  List,
  Plus,
  Search,
  Stethoscope,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DOCTOR_STATUS_META, MEDICAL_SPECIALTIES } from '@/lib/constants';
import { formatCurrencyINR } from '@/lib/utils';
import type { Doctor, DoctorStatus } from '@/types/database';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { useToast } from '@/components/ui/ToastProvider';
import { DoctorFormModal } from '@/components/dashboard/DoctorFormModal';

export default function DoctorManagementPage() {
  const {
    activeClinicId,
    doctors,
    sessions,
    updateDoctorStatus,
    toggleDoctorActive,
  } = useAppState();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DoctorStatus>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId),
    [doctors, activeClinicId]
  );

  const filteredDoctors = useMemo(() => {
    return clinicDoctors.filter((d) => {
      if (specialtyFilter !== 'all' && d.specialty !== specialtyFilter) {
        return false;
      }
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.full_name.toLowerCase().includes(q) ||
          d.specialty.toLowerCase().includes(q) ||
          d.room_number.toLowerCase().includes(q) ||
          d.registration_number.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [clinicDoctors, specialtyFilter, statusFilter, search]);

  const availableCount = clinicDoctors.filter(
    (d) => d.is_active && d.status === 'available'
  ).length;
  const consultingCount = clinicDoctors.filter(
    (d) => d.is_active && d.status === 'in_consultation'
  ).length;
  const avgMins =
    clinicDoctors.length > 0
      ? Math.round(
          clinicDoctors.reduce(
            (sum, d) => sum + d.avg_consultation_minutes,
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

        <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
          Add Doctor
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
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
        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-3 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, room, or license..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by specialty"
              value={specialtyFilter}
              onChange={(e) => setSpecialtyFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Specialties</option>
              {MEDICAL_SPECIALTIES.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by duty status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | DoctorStatus)
              }
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Duty States</option>
              <option value="available">Available</option>
              <option value="in_consultation">In Consultation</option>
              <option value="on_break">On Break</option>
              <option value="off_duty">Off Duty</option>
            </select>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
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
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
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
      {filteredDoctors.length === 0 ? (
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredDoctors.map((doc) => {
            const statusMeta = DOCTOR_STATUS_META[doc.status];
            const sessionCount = sessions.filter(
              (s) => s.doctor_id === doc.id && s.is_active
            ).length;

            return (
              <Card
                key={doc.id}
                className={!doc.is_active ? 'opacity-65' : undefined}
              >
                <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-12 w-12 rounded-2xl text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs ${doc.avatar_color}`}
                        >
                          {doc.avatar_initials}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {doc.full_name}
                          </h3>
                          <p className="text-xs font-semibold text-teal-700">
                            {doc.specialty}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {doc.qualification}
                          </p>
                        </div>
                      </div>

                      <Badge
                        variant={statusMeta.variant}
                        dot={doc.status === 'in_consultation'}
                        pulse={doc.status === 'in_consultation'}
                      >
                        {statusMeta.label}
                      </Badge>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {doc.bio}
                    </p>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-100 p-3 text-center">
                      <div>
                        <p className="font-mono-token text-xs font-bold text-slate-900">
                          {doc.room_number}
                        </p>
                        <p className="text-[11px] text-slate-500">Cabin</p>
                      </div>
                      <div>
                        <p className="font-mono-token text-xs font-bold text-slate-900">
                          {formatCurrencyINR(doc.consultation_fee)}
                        </p>
                        <p className="text-[11px] text-slate-500">Fee</p>
                      </div>
                      <div>
                        <p className="font-mono-token text-xs font-bold text-teal-700">
                          {doc.avg_consultation_minutes}m
                        </p>
                        <p className="text-[11px] text-slate-500">Avg Visit</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500">
                        Reg:{' '}
                        <strong className="font-mono-token text-slate-700">
                          {doc.registration_number}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          toggleDoctorActive(doc.id);
                          showToast({
                            variant: 'info',
                            title: doc.is_active
                              ? `${doc.full_name} deactivated`
                              : `${doc.full_name} activated`,
                          });
                        }}
                        className={`font-semibold cursor-pointer ${
                          doc.is_active
                            ? 'text-emerald-700 hover:text-emerald-800'
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {doc.is_active ? '● Active in Booking' : '○ Hidden'}
                      </button>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEdit(doc)}
                    >
                      Edit
                    </Button>

                    <Link href={`/dashboard/sessions?doctor=${doc.id}`}>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                      >
                        Sessions ({sessionCount})
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Doctor</th>
                  <th className="px-4 py-3">Specialty & Reg</th>
                  <th className="px-4 py-3">Cabin</th>
                  <th className="px-4 py-3">Fee / Avg</th>
                  <th className="px-4 py-3">Duty Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDoctors.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          className={`h-9 w-9 rounded-xl text-white text-xs font-bold flex items-center justify-center shrink-0 ${doc.avatar_color}`}
                        >
                          {doc.avatar_initials}
                        </span>
                        <div>
                          <p className="font-bold text-slate-900">
                            {doc.full_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {doc.qualification}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-teal-700">
                        {doc.specialty}
                      </p>
                      <p className="font-mono-token text-xs text-slate-500">
                        {doc.registration_number}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono-token text-xs font-semibold text-slate-700">
                      {doc.room_number}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <span className="font-semibold text-slate-900">
                        {formatCurrencyINR(doc.consultation_fee)}
                      </span>{' '}
                      <span className="text-slate-500">
                        / {doc.avg_consultation_minutes}m
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        value={doc.status}
                        onChange={(e) =>
                          updateDoctorStatus(
                            doc.id,
                            e.target.value as DoctorStatus
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 focus:border-teal-600 focus:outline-none"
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
                        onClick={() => openEdit(doc)}
                      >
                        Edit
                      </Button>
                      <Link href={`/dashboard/sessions?doctor=${doc.id}`}>
                        <Button size="sm" variant="secondary">
                          Sessions
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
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
