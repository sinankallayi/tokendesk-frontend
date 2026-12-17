'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileCheck2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
  Trash2,
  Power,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  fetchAdminClinicApprovalsWithCounts,
  isClinicApproved,
  isClinicAwaitingOtpActivation,
  reviewClinicApprovalRequest,
  archiveApprovedClinicRequest,
  deactivateApprovedClinicRequest,
  type AdminApprovalCounts,
  type ApprovalStatus,
  type BackendClinicRecord,
} from '@/lib/clinics/clinic-approval';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';

type FilterStatus = ApprovalStatus | 'all';

const FILTER_TABS: ReadonlyArray<{ value: FilterStatus; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All Applications' },
];

function getStatusBadge(clinic: BackendClinicRecord) {
  if (clinic.approval_status === 'rejected') {
    return { variant: 'rose' as const, label: 'REJECTED' };
  }
  if (clinic.approval_status === 'pending') {
    return { variant: 'amber' as const, label: 'PENDING REVIEW' };
  }
  if (isClinicApproved(clinic)) {
    return { variant: 'emerald' as const, label: 'APPROVED · ACTIVE' };
  }
  if (isClinicAwaitingOtpActivation(clinic)) {
    return { variant: 'sky' as const, label: 'APPROVED · AWAITING OTP' };
  }
  return { variant: 'emerald' as const, label: 'APPROVED' };
}

export function SuperAdminDashboardClient() {
  const { currentUser, isHydrated } = useAppState();
  const { showToast } = useToast();

  const [filterStatus, setFilterStatus] = useState<FilterStatus>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [clinics, setClinics] = useState<BackendClinicRecord[]>([]);
  const [serverCounts, setServerCounts] = useState<AdminApprovalCounts>({
    pending: 0,
    approved: 0,
    rejected: 0,
    all: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyClinicId, setBusyClinicId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [selectedApplication, setSelectedApplication] =
    useState<BackendClinicRecord | null>(null);
  const [clinicToDelete, setClinicToDelete] = useState<BackendClinicRecord | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');

  // SuperAdminLayout already enforces super_admin on the server, so start fetching
  // immediately without waiting for client AppState hydration.
  const isSuperAdmin = currentUser ? currentUser.role === 'super_admin' : true;

  const loadApprovals = useCallback(
    async (background = false) => {
      if (!isSuperAdmin) {
        setIsLoading(false);
        return;
      }
      if (background) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      try {
        // Fetch all statuses once so switching tabs filters instantaneously in memory.
        const res = await fetchAdminClinicApprovalsWithCounts('all');
        setClinics(res.clinics);
        setServerCounts(res.counts);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load clinic approvals.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isSuperAdmin]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadApprovals(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadApprovals]);

  const counts = useMemo<AdminApprovalCounts>(() => {
    if (isLoading && clinics.length === 0) return serverCounts;
    const derived: AdminApprovalCounts = {
      pending: 0,
      approved: 0,
      rejected: 0,
      all: clinics.length,
    };
    for (const c of clinics) {
      if (c.approval_status === 'pending') derived.pending += 1;
      else if (c.approval_status === 'approved') derived.approved += 1;
      else if (c.approval_status === 'rejected') derived.rejected += 1;
    }
    return derived;
  }, [clinics, isLoading, serverCounts]);

  const countsLoading = isLoading && clinics.length === 0;

  const filteredClinics = useMemo(() => {
    const statusFiltered =
      filterStatus === 'all'
        ? clinics
        : clinics.filter((c) => c.approval_status === filterStatus);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return statusFiltered;
    return statusFiltered.filter((c) => {
      const fields = [
        c.clinic_name,
        c.clinic_type,
        c.registration_number,
        c.admin_full_name,
        c.owner?.full_name,
        c.admin_mobile_number,
        c.phone_number,
        c.email,
        c.clinic_email,
        c.admin_email,
        c.city,
        c.state,
      ];
      return fields.some((f) => typeof f === 'string' && f.toLowerCase().includes(q));
    });
  }, [clinics, filterStatus, searchQuery]);

  const handleApprove = async (clinic: BackendClinicRecord) => {
    setBusyClinicId(clinic.id);
    try {
      const updated = await reviewClinicApprovalRequest(clinic.id, {
        action: 'approve',
        record_type: clinic.record_type,
      });
      setClinics((prev) =>
        prev.map((item) => (item.id === clinic.id ? updated : item))
      );
      if (selectedApplication?.id === clinic.id) {
        setSelectedApplication(updated);
      }
      showToast({
        variant: 'success',
        title: 'Application Approved',
        description: `${updated.clinic_name} approved. Admin mobile OTP verification can now activate the clinic.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Approval Failed',
        description: err instanceof Error ? err.message : 'Could not approve clinic application.',
      });
    } finally {
      setBusyClinicId(null);
    }
  };

  const handleReject = async (clinic: BackendClinicRecord) => {
    const reason = (rejectionReasons[clinic.id] ?? '').trim();
    if (reason.length < 3) {
      showToast({
        variant: 'error',
        title: 'Rejection Reason Required',
        description: 'Enter a clear reason (at least 3 characters) so the clinic can resubmit.',
      });
      return;
    }

    setBusyClinicId(clinic.id);
    try {
      const updated = await reviewClinicApprovalRequest(clinic.id, {
        action: 'reject',
        rejection_reason: reason,
        record_type: clinic.record_type,
      });
      setClinics((prev) =>
        prev.map((item) => (item.id === clinic.id ? updated : item))
      );
      if (selectedApplication?.id === clinic.id) {
        setSelectedApplication(updated);
      }
      showToast({
        variant: 'info',
        title: 'Application Rejected',
        description: `${updated.clinic_name} marked rejected with feedback.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Rejection Failed',
        description: err instanceof Error ? err.message : 'Could not reject clinic application.',
      });
    } finally {
      setBusyClinicId(null);
    }
  };

  const handleDeactivate = async (clinic: BackendClinicRecord) => {
    setBusyClinicId(clinic.id);
    try {
      await deactivateApprovedClinicRequest(clinic);
      setClinics((prev) => prev.map((item) => item.id === clinic.id ? { ...item, is_active: false } : item));
      showToast({ variant: 'success', title: 'Clinic Deactivated', description: `${clinic.clinic_name} is now inactive.` });
    } catch (err) {
      showToast({ variant: 'error', title: 'Deactivation Failed', description: err instanceof Error ? err.message : 'Could not deactivate clinic.' });
    } finally { setBusyClinicId(null); }
  };

  const handleArchive = async () => {
    if (!clinicToDelete || deleteConfirmation.trim().toLowerCase() !== clinicToDelete.clinic_name.trim().toLowerCase()) return;
    const clinic = clinicToDelete;
    setBusyClinicId(clinic.id);
    try {
      await archiveApprovedClinicRequest(clinic, deleteConfirmation.trim());
      setClinics((prev) => prev.filter((item) => item.id !== clinic.id));
      if (selectedApplication?.id === clinic.id) setSelectedApplication(null);
      setClinicToDelete(null);
      setDeleteConfirmation('');
      showToast({ variant: 'success', title: 'Clinic Archived', description: `${clinic.clinic_name} was deactivated and archived. Clinical history was retained.` });
    } catch (err) {
      showToast({ variant: 'error', title: 'Archive Failed', description: err instanceof Error ? err.message : 'Could not archive clinic.' });
    } finally { setBusyClinicId(null); }
  };

  if (isHydrated && !isSuperAdmin) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-white p-8 text-center space-y-4">
        <ShieldAlert className="h-10 w-10 text-rose-500 mx-auto" />
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Super Admin Access Only</h1>
          <p className="text-sm text-slate-600 mt-1">
            Only authenticated Super Admins can review, approve, or reject clinic applications.
          </p>
        </div>
        <Link href="/login">
          <Button variant="secondary" size="md">
            Return to Sign In
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Badge variant="teal">Super Admin Dashboard</Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1.5">
            Clinic Onboarding Governance
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Inspect clinic applications, verify facility details, and approve or reject onboarding requests.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          className="w-full sm:w-auto"
          onClick={() => void loadApprovals(clinics.length > 0)}
          isLoading={isLoading || isRefreshing}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh List
        </Button>
      </div>

      {/* Status Summary Cards */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
            Pending Review
          </p>
          {countsLoading ? <Skeleton className="mt-1.5 h-8 w-12" /> : <p className="text-2xl font-extrabold text-slate-900 mt-1">{counts.pending}</p>}
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
            Approved
          </p>
          {countsLoading ? <Skeleton className="mt-1.5 h-8 w-12" /> : <p className="text-2xl font-extrabold text-slate-900 mt-1">{counts.approved}</p>}
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-rose-800">
            Rejected
          </p>
          {countsLoading ? <Skeleton className="mt-1.5 h-8 w-12" /> : <p className="text-2xl font-extrabold text-slate-900 mt-1">{counts.rejected}</p>}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Total Applications
          </p>
          {countsLoading ? <Skeleton className="mt-1.5 h-8 w-12" /> : <p className="text-2xl font-extrabold text-slate-900 mt-1">{counts.all}</p>}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pb-1 sm:pb-0">
          {FILTER_TABS.map((tab) => {
            const active = filterStatus === tab.value;
            const tabCount = counts[tab.value];
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setFilterStatus(tab.value)}
                className={`shrink-0 inline-flex items-center gap-2 rounded-xl border px-3.5 sm:px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tabCount}
                </span>
              </button>
            );
          })}
        </div>

        <div className="w-full md:w-72">
          <Input
            placeholder="Search clinic, admin, city, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-sm text-rose-800">
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
          <p>{error}</p>
        </div>
      )}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading clinic applications"
          className="space-y-4"
        >
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-2 flex-1">
                  <Skeleton className="h-5 w-56 max-w-full" />
                  <Skeleton className="h-3.5 w-72 max-w-full" />
                </div>
                <Skeleton className="h-6 w-28 rounded-full" />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-9 w-28 rounded-xl" />
                <Skeleton className="h-9 w-28 rounded-xl" />
              </div>
            </div>
          ))}
          <span className="sr-only">Loading clinic applications</span>
        </div>
      ) : filteredClinics.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
          <h2 className="text-base font-bold text-slate-900">
            No {filterStatus === 'all' ? '' : filterStatus} clinic applications found
          </h2>
          <p className="text-sm text-slate-500">
            {searchQuery.trim()
              ? 'Try clearing your search query or switching status tabs.'
              : 'Submitted clinic applications will appear here for Super Admin review.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredClinics.map((clinic) => {
            const isBusy = busyClinicId === clinic.id;
            const statusMeta = getStatusBadge(clinic);

            return (
              <div
                key={clinic.id}
                className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-teal-600" />
                        {clinic.clinic_name}
                      </h2>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                      {clinic.clinic_type && (
                        <Badge variant="slate">{clinic.clinic_type}</Badge>
                      )}
                      {clinic.record_type === 'application' && (
                        <Badge variant="slate">Guest Application</Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Submitted {new Date(clinic.submitted_at || clinic.created_at).toLocaleString()}
                      {clinic.registration_number ? ` · Reg: ${clinic.registration_number}` : ''}
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full sm:w-auto"
                    onClick={() => setSelectedApplication(clinic)}
                    leftIcon={<Eye className="h-4 w-4" />}
                  >
                    View Details
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-500 flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5" /> Primary Admin
                    </span>
                    <p className="font-bold text-slate-900 mt-0.5">
                      {clinic.admin_full_name || clinic.owner?.full_name || 'Clinic Applicant'}
                    </p>
                    <p className="text-slate-500 font-mono-token">
                      {clinic.admin_mobile_number || clinic.owner?.mobile_number || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500 flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5" /> Reception / OTP Status
                    </span>
                    <p className="font-bold text-slate-900 mt-0.5 font-mono-token">
                      {clinic.phone_number}
                    </p>
                    <p className="text-slate-500">
                      OTP: {clinic.admin_otp_verified ? 'Verified & Claimed' : 'Pending post-approval'}
                    </p>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500 flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> Contact Email
                    </span>
                    <p className="font-semibold text-slate-900 mt-0.5 break-all">
                      {clinic.clinic_email || clinic.email || clinic.admin_email || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> Location
                    </span>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {[clinic.address, clinic.city, clinic.state].filter(Boolean).join(', ') || '—'}
                    </p>
                  </div>
                </div>

                {clinic.rejection_reason && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    <strong>Rejection reason:</strong> {clinic.rejection_reason}
                  </div>
                )}

                {clinic.approval_status === 'pending' && (
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex-1">
                      <Input
                        label="Rejection Reason (required if rejecting)"
                        placeholder="e.g. Please provide valid medical registration number and full street address"
                        value={rejectionReasons[clinic.id] ?? ''}
                        onChange={(e) =>
                          setRejectionReasons((prev) => ({
                            ...prev,
                            [clinic.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="flex flex-col min-[420px]:flex-row gap-2.5 shrink-0 w-full lg:w-auto">
                      <Button
                        variant="outline"
                        size="md"
                        className="w-full min-[420px]:w-auto"
                        isLoading={isBusy}
                        onClick={() => void handleReject(clinic)}
                        leftIcon={<XCircle className="h-4 w-4 text-rose-600" />}
                      >
                        Reject
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        className="w-full min-[420px]:w-auto"
                        isLoading={isBusy}
                        onClick={() => void handleApprove(clinic)}
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      >
                        Approve Application
                      </Button>
                    </div>
                  </div>
                )}
                {clinic.approval_status === 'approved' && (
                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                    {clinic.is_active && (clinic.record_type !== 'application' || Boolean(clinic.claimed_clinic_id)) && (
                      <Button variant="outline" size="sm" isLoading={isBusy} onClick={() => void handleDeactivate(clinic)} leftIcon={<Power className="h-4 w-4" />}>Deactivate</Button>
                    )}
                    <Button variant="outline" size="sm" isLoading={isBusy} onClick={() => { setClinicToDelete(clinic); setDeleteConfirmation(''); }} leftIcon={<Trash2 className="h-4 w-4 text-rose-600" />}>Delete</Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Full Application Details Modal */}
      <Modal
        open={Boolean(selectedApplication)}
        onClose={() => setSelectedApplication(null)}
        title={selectedApplication?.clinic_name ?? 'Application Details'}
        description={
          selectedApplication
            ? `Application ID: ${selectedApplication.id}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedApplication && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={getStatusBadge(selectedApplication).variant}>
                {getStatusBadge(selectedApplication).label}
              </Badge>
              {selectedApplication.clinic_type && (
                <Badge variant="slate">{selectedApplication.clinic_type}</Badge>
              )}
              <Badge variant="slate">
                {selectedApplication.record_type === 'application'
                  ? 'Guest Application Table'
                  : 'Clinic Record'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="space-y-2">
                <p className="font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-teal-600" /> Clinic Details
                </p>
                <p>
                  <span className="text-slate-500">Name:</span>{' '}
                  <strong className="text-slate-900">{selectedApplication.clinic_name}</strong>
                </p>
                <p>
                  <span className="text-slate-500">Category:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.clinic_type || '—'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Registration No:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.registration_number || 'Not provided'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Reception Phone:</span>{' '}
                  <strong className="text-slate-900 font-mono-token">
                    {selectedApplication.phone_number}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Clinic Email:</span>{' '}
                  <strong className="text-slate-900 break-all">
                    {selectedApplication.clinic_email || selectedApplication.email || '—'}
                  </strong>
                </p>
              </div>

              <div className="space-y-2">
                <p className="font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600" /> Admin &amp; Verification
                </p>
                <p>
                  <span className="text-slate-500">Primary Admin:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.admin_full_name ||
                      selectedApplication.owner?.full_name ||
                      '—'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Admin Mobile:</span>{' '}
                  <strong className="text-slate-900 font-mono-token">
                    {selectedApplication.admin_mobile_number || '—'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Admin Email:</span>{' '}
                  <strong className="text-slate-900 break-all">
                    {selectedApplication.admin_email || '—'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Admin OTP Verified:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.admin_otp_verified ? 'Yes (Clinic Activated)' : 'Pending post-approval'}
                  </strong>
                </p>
                {selectedApplication.claimed_clinic_id && (
                  <p>
                    <span className="text-slate-500">Activated Clinic ID:</span>{' '}
                    <strong className="text-slate-900 font-mono-token">
                      {selectedApplication.claimed_clinic_id}
                    </strong>
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <p className="font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" /> Address
                </p>
                <p className="text-slate-900 font-semibold">
                  {selectedApplication.address || '—'}
                </p>
                <p className="text-slate-700">
                  {[
                    selectedApplication.city,
                    selectedApplication.state,
                    selectedApplication.postal_code,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </p>
              </div>

              <div className="space-y-2">
                <p className="font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5 text-teal-600" /> OPD Configuration &amp; Audit
                </p>
                <p>
                  <span className="text-slate-500">OPD Hours:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.opening_time && selectedApplication.closing_time
                      ? `${selectedApplication.opening_time} – ${selectedApplication.closing_time}`
                      : '—'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Avg Consultation:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.avg_consultation_minutes
                      ? `${selectedApplication.avg_consultation_minutes} mins`
                      : '—'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Walk-in Queue:</span>{' '}
                  <strong className="text-slate-900">
                    {selectedApplication.walkin_enabled === false ? 'Disabled' : 'Enabled'}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Submitted:</span>{' '}
                  <strong className="text-slate-900">
                    {new Date(
                      selectedApplication.submitted_at || selectedApplication.created_at
                    ).toLocaleString()}
                  </strong>
                </p>
                {selectedApplication.reviewed_at && (
                  <p>
                    <span className="text-slate-500">Reviewed:</span>{' '}
                    <strong className="text-slate-900">
                      {new Date(selectedApplication.reviewed_at).toLocaleString()}
                    </strong>
                  </p>
                )}
              </div>
            </div>

            {selectedApplication.rejection_reason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2">
                <FileCheck2 className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <div>
                  <strong>Rejection Reason:</strong> {selectedApplication.rejection_reason}
                </div>
              </div>
            )}

            {selectedApplication.approval_status === 'pending' && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <Input
                  label="Rejection Reason (required if rejecting)"
                  placeholder="Enter specific reason for applicant feedback..."
                  value={rejectionReasons[selectedApplication.id] ?? ''}
                  onChange={(e) =>
                    setRejectionReasons((prev) => ({
                      ...prev,
                      [selectedApplication.id]: e.target.value,
                    }))
                  }
                />
                <div className="flex flex-wrap justify-end gap-2.5">
                  <Button
                    variant="outline"
                    size="md"
                    isLoading={busyClinicId === selectedApplication.id}
                    onClick={() => void handleReject(selectedApplication)}
                    leftIcon={<XCircle className="h-4 w-4 text-rose-600" />}
                  >
                    Reject
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    isLoading={busyClinicId === selectedApplication.id}
                    onClick={() => void handleApprove(selectedApplication)}
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    Approve Application
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
      <Modal
        open={Boolean(clinicToDelete)}
        onClose={() => { if (!busyClinicId) { setClinicToDelete(null); setDeleteConfirmation(''); } }}
        title="Delete approved clinic?"
        description={clinicToDelete?.clinic_name}
        maxWidthClass="max-w-lg"
      >
        {clinicToDelete && <div className="space-y-4">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <strong>{clinicToDelete.clinic_name}</strong> will be deactivated and archived. Doctors, sessions, bookings, patient records, and the application history will be retained. This action is recorded in the admin audit log.
          </div>
          <Input label={`Type “${clinicToDelete.clinic_name}” to confirm`} value={deleteConfirmation} onChange={(e) => setDeleteConfirmation(e.target.value)} autoComplete="off" />
          <div className="flex flex-col-reverse min-[400px]:flex-row justify-end gap-2">
            <Button variant="outline" className="w-full min-[400px]:w-auto" onClick={() => { setClinicToDelete(null); setDeleteConfirmation(''); }} disabled={busyClinicId === clinicToDelete.id}>Cancel</Button>
            <Button variant="danger" className="w-full min-[400px]:w-auto" isLoading={busyClinicId === clinicToDelete.id} disabled={deleteConfirmation.trim().toLowerCase() !== clinicToDelete.clinic_name.trim().toLowerCase()} onClick={() => void handleArchive()} leftIcon={<Trash2 className="h-4 w-4" />}>Confirm Delete</Button>
          </div>
        </div>}
      </Modal>
    </div>
  );
}
