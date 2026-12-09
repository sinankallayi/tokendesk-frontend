'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  Edit3,
  Link2,
  Plus,
  Search,
  Stethoscope,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { getInitials } from '@/lib/utils';
import type { Doctor } from '@/types/database';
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
    toggleDoctorActive,
    teamLoading,
    teamError,
    refreshTeamData,
  } = useAppState();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const clinicDoctors = useMemo(
    () => doctors.filter((d) => d.clinic_id === activeClinicId),
    [doctors, activeClinicId]
  );

  const specialties = useMemo(
    () =>
      Array.from(
        new Set(
          clinicDoctors
            .map((d) => d.specialization?.trim())
            .filter((v): v is string => Boolean(v))
        )
      ).sort(),
    [clinicDoctors]
  );

  const filteredDoctors = useMemo(() => {
    return clinicDoctors.filter((d) => {
      if (specialtyFilter !== 'all' && d.specialization !== specialtyFilter) return false;
      if (activeFilter === 'active' && !d.is_active) return false;
      if (activeFilter === 'inactive' && d.is_active) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          d.full_name.toLowerCase().includes(q) ||
          (d.specialization ?? '').toLowerCase().includes(q) ||
          (d.phone_number ?? '').toLowerCase().includes(q) ||
          (d.email ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [clinicDoctors, specialtyFilter, activeFilter, search]);

  const activeCount = clinicDoctors.filter((d) => d.is_active).length;
  const linkedCount = clinicDoctors.filter((d) => d.profile_id).length;
  const queueManagerCount = clinicDoctors.filter(
    (d) => d.is_active && d.can_manage_queue
  ).length;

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Doctor Management
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage this clinic’s doctor roster, linked logins and queue permissions.
          </p>
        </div>
        <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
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
              Active
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-emerald-600 mt-1">
              {activeCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Linked Logins
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-teal-600 mt-1">
              {linkedCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Queue Managers
            </p>
            <p className="font-mono-token text-2xl font-extrabold text-slate-900 mt-1">
              {queueManagerCount}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-3 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, or email..."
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
              {specialties.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by active status"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All Doctors</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {teamLoading ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-slate-500">
            Loading doctors…
          </CardContent>
        </Card>
      ) : filteredDoctors.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <Stethoscope className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-base font-bold text-slate-900">No doctors found</p>
            <p className="text-sm text-slate-500">
              Adjust your filters or add a doctor to this clinic.
            </p>
            <Button size="sm" onClick={openCreate}>
              + Add Doctor
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredDoctors.map((doc) => {
            const sessionCount = sessions.filter(
              (s) => s.doctor_id === doc.id && s.is_active
            ).length;
            return (
              <Card key={doc.id} className={!doc.is_active ? 'opacity-65' : undefined}>
                <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-12 w-12 rounded-2xl bg-teal-600 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                          {getInitials(doc.full_name)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {doc.full_name}
                          </h3>
                          <p className="text-xs font-semibold text-teal-700">
                            {doc.specialization ?? 'General'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {doc.phone_number ?? doc.email ?? 'No contact on file'}
                          </p>
                        </div>
                      </div>
                      <Badge variant={doc.is_active ? 'emerald' : 'slate'} dot={doc.is_active}>
                        {doc.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {doc.profile_id ? (
                        <Badge variant="teal">
                          <Link2 className="h-3 w-3 mr-1" /> Login linked
                        </Badge>
                      ) : (
                        <Badge variant="amber">No login linked</Badge>
                      )}
                      {doc.can_manage_queue ? (
                        <Badge variant="sky">Can manage queue</Badge>
                      ) : (
                        <Badge variant="slate">Queue view only</Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs pt-1">
                      <span className="text-slate-500">
                        {sessionCount} active session{sessionCount === 1 ? '' : 's'}
                      </span>
                      <button
                        type="button"
                        disabled={busyId === doc.id}
                        onClick={() => void handleToggleActive(doc)}
                        className={`font-semibold cursor-pointer disabled:opacity-50 ${
                          doc.is_active
                            ? 'text-emerald-700 hover:text-emerald-800'
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {busyId === doc.id
                          ? 'Saving…'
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
      )}

      <DoctorFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingDoctor={editingDoctor}
      />
    </div>
  );
}
