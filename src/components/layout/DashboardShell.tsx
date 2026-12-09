'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  Clock,
  Home,
  ExternalLink,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  fetchManagedClinics,
  getClinicApplicationHeadline,
  isClinicApproved,
  isClinicAwaitingOtpActivation,
  isClinicManagementLocked,
  type BackendClinicRecord,
} from '@/lib/clinics/clinic-approval';
import {
  getDashboardSidebarItems,
  resolveNavViewerKind,
} from '@/lib/navigation/nav-config';
import { dataService } from '@/lib/services/dataService';
import { formatRoleLabel, type Profile } from '@/types/database';
import { BrandMark } from './BrandMark';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';
import { cn } from '@/lib/utils';

const NAV_ICONS = {
  clinic_portal: LayoutDashboard,
  doctors: Stethoscope,
  sessions: CalendarClock,
} as const;

export function DashboardShell({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: Profile | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    clinics,
    activeClinic,
    activeClinicId,
    setActiveClinicId,
    currentUser,
    logoutUser,
    resetDemoData,
  } = useAppState();
  const { showToast } = useToast();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [backendClinics, setBackendClinics] = useState<BackendClinicRecord[]>([]);
  const [clinicsLoaded, setClinicsLoaded] = useState(false);
  const [refreshingClinics, setRefreshingClinics] = useState(false);

  const isMockMode = dataService.isMockMode();
  const activeUser = currentUser ?? initialUser;
  const viewerKind = resolveNavViewerKind(activeUser);
  const sidebarNavItems = getDashboardSidebarItems(viewerKind);
  const canManageClinics =
    viewerKind === 'clinic_owner' || viewerKind === 'super_admin';

  const loadBackendClinics = useCallback(
    async (isRefresh = false) => {
      if (isMockMode || !activeUser) {
        setClinicsLoaded(true);
        return;
      }
      if (isRefresh) {
        setRefreshingClinics(true);
      }
      try {
        const list = await fetchManagedClinics();
        setBackendClinics(list);
        if (list.length > 0 && !list.some((item) => item.id === activeClinicId)) {
          setActiveClinicId(list[0].id);
        }
      } catch {
        // Keep empty list when clinics cannot be queried
      } finally {
        setClinicsLoaded(true);
        setRefreshingClinics(false);
      }
    },
    [isMockMode, activeUser, activeClinicId, setActiveClinicId]
  );

  useEffect(() => {
    void loadBackendClinics(false);
  }, [loadBackendClinics]);

  const selectedBackendClinic = useMemo(() => {
    if (isMockMode || backendClinics.length === 0) return null;
    return backendClinics.find((c) => c.id === activeClinicId) ?? backendClinics[0];
  }, [isMockMode, backendClinics, activeClinicId]);

  const isApprovalsRoute = pathname.startsWith('/dashboard/approvals');
  const isWaitingApprovalCheck =
    !isMockMode && !isApprovalsRoute && !clinicsLoaded && viewerKind === 'clinic_owner';
  const managementLocked =
    !isMockMode &&
    !isApprovalsRoute &&
    ((viewerKind === 'clinic_owner' &&
      (!clinicsLoaded || isClinicManagementLocked(activeUser?.role, selectedBackendClinic))) ||
      (viewerKind === 'doctor' &&
        clinicsLoaded &&
        Boolean(selectedBackendClinic) &&
        isClinicManagementLocked(activeUser?.role, selectedBackendClinic)));

  const visibleSidebarNavItems = managementLocked
    ? sidebarNavItems.filter((item) => item.id === 'clinic_portal')
    : sidebarNavItems;

  const displayClinicName = !isMockMode
    ? selectedBackendClinic?.clinic_name ??
      (clinicsLoaded ? 'No Approved Clinic Yet' : 'Loading Clinic...')
    : activeClinic.name;

  const displayClinicSubtext = !isMockMode
    ? selectedBackendClinic
      ? [selectedBackendClinic.city, selectedBackendClinic.state].filter(Boolean).join(', ') ||
        selectedBackendClinic.phone_number
      : 'Submit a clinic application or await approval'
    : `${activeClinic.city}, ${activeClinic.state} · Reg: ${activeClinic.registration_number}`;

  const handleReset = () => {
    resetDemoData();
    showToast({
      variant: 'info',
      title: 'Demo Data Restored',
      description: 'Clinics, doctors, sessions, and live tokens reset cleanly.',
    });
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await dataService.signOut();
      await fetch('/auth/signout', { method: 'POST' });
      logoutUser();
      showToast({
        variant: 'info',
        title: 'Signed Out',
        description: 'Your session has been terminated.',
      });
      router.replace('/login');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800/80">
        <BrandMark href="/" size="sm" inverted />
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Clinic Switcher */}
      <div className="px-4 py-4 border-b border-slate-800/80">
        <label
          htmlFor="clinic-switcher"
          className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2"
        >
          <Building2 className="h-3.5 w-3.5 text-teal-400" />
          Active Clinic
        </label>
        <select
          id="clinic-switcher"
          value={!isMockMode ? selectedBackendClinic?.id ?? '' : activeClinicId}
          onChange={(e) => setActiveClinicId(e.target.value)}
          disabled={!isMockMode && backendClinics.length === 0}
          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-white focus:border-teal-500 focus:outline-none disabled:opacity-60"
        >
          {!isMockMode ? (
            backendClinics.length > 0 ? (
              backendClinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.clinic_name} ({c.approval_status})
                </option>
              ))
            ) : (
              <option value="">No clinics submitted</option>
            )
          ) : (
            clinics.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.city})
              </option>
            ))
          )}
        </select>
      </div>

      {/* Primary Nav */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Clinic Workspace
          </p>
          <nav className="space-y-1">
            {visibleSidebarNavItems.map((item) => {
              const Icon =
                NAV_ICONS[item.id as keyof typeof NAV_ICONS] ?? LayoutDashboard;
              const isActive =
                item.href === '/dashboard'
                  ? pathname === item.href
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                    isActive
                      ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            {viewerKind === 'clinic_owner' && (
              <Link
                href="/clinic-status"
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                  pathname === '/clinic-status'
                    ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                )}
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span>Application Status</span>
              </Link>
            )}
            {viewerKind === 'super_admin' && (
              <Link
                href="/super-admin"
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                  pathname.startsWith('/super-admin')
                    ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                )}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Super Admin Console</span>
              </Link>
            )}
          </nav>
        </div>

        <div>
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Navigation
          </p>
          <div className="space-y-1">
            <Link
              href="/"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Home className="h-4 w-4 text-teal-400" />
                Home
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
            </Link>
            <Link
              href="/status"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Activity className="h-4 w-4 text-emerald-400" />
                Live Queue Display
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
            </Link>
            {canManageClinics && (
              <Link
                href="/register-clinic"
                onClick={() => setSidebarOpen(false)}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Building2 className="h-4 w-4 text-sky-400" />
                  Add Another Clinic
                </span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Footer / Profile & Logout */}
      <div className="p-3.5 border-t border-slate-800/80 space-y-2.5">
        {isMockMode && (
          <button
            type="button"
            onClick={handleReset}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>
        )}

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">
              {activeUser?.full_name ?? 'Authenticated User'}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {activeUser?.mobile_number ||
                activeUser?.phone ||
                activeUser?.email ||
                'Verified Session'}{' '}
              · {formatRoleLabel(activeUser?.role)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            title="Logout"
            aria-label="Logout"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm sm:text-base font-bold text-slate-900">
                  {displayClinicName}
                </span>
                {isMockMode || isClinicApproved(selectedBackendClinic) ? (
                  <Badge variant="emerald" dot pulse className="hidden sm:inline-flex">
                    OPD Live
                  </Badge>
                ) : isClinicAwaitingOtpActivation(selectedBackendClinic) ? (
                  <Badge variant="teal" className="hidden sm:inline-flex">
                    Awaiting OTP
                  </Badge>
                ) : selectedBackendClinic?.approval_status === 'rejected' ? (
                  <Badge variant="rose" className="hidden sm:inline-flex">
                    Rejected
                  </Badge>
                ) : (
                  <Badge variant="amber" className="hidden sm:inline-flex">
                    Pending Approval
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate">
                {displayClinicSubtext}
              </p>
            </div>
          </div>

          {!managementLocked && (
            <div className="flex items-center gap-2 shrink-0">
              <Link href="/status" className="hidden sm:inline-flex">
                <Button variant="outline" size="sm">
                  Public Queue
                </Button>
              </Link>
              <Button
                size="sm"
                className="whitespace-nowrap"
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => setWalkInOpen(true)}
              >
                <span className="sm:hidden">Walk-In</span>
                <span className="hidden sm:inline">Walk-In Token</span>
              </Button>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {isWaitingApprovalCheck ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-sm">
              <Clock className="h-8 w-8 text-teal-600 mx-auto animate-spin" />
              <p className="text-sm font-semibold text-slate-700">
                Verifying clinic approval status...
              </p>
            </div>
          ) : managementLocked ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 max-w-2xl mx-auto shadow-sm space-y-5">
              <div className="flex items-start gap-3.5">
                <div
                  className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                    selectedBackendClinic?.approval_status === 'rejected'
                      ? 'bg-rose-50 text-rose-600 border-rose-200'
                      : 'bg-amber-50 text-amber-600 border-amber-200'
                  }`}
                >
                  {selectedBackendClinic?.approval_status === 'rejected' ? (
                    <AlertTriangle className="h-6 w-6" />
                  ) : (
                    <Lock className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <Badge
                    variant={
                      selectedBackendClinic?.approval_status === 'rejected' ? 'rose' : 'amber'
                    }
                  >
                    {selectedBackendClinic
                      ? isClinicAwaitingOtpActivation(selectedBackendClinic)
                        ? 'APPROVED — OTP REQUIRED'
                        : selectedBackendClinic.approval_status.toUpperCase()
                      : 'APPROVAL REQUIRED'}
                  </Badge>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1.5">
                    {selectedBackendClinic
                      ? getClinicApplicationHeadline(selectedBackendClinic)
                      : 'Waiting for Super Admin Approval'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    {isClinicAwaitingOtpActivation(selectedBackendClinic)
                      ? 'Your clinic was approved by Super Admin. Complete admin mobile OTP verification to activate your clinic workspace.'
                      : selectedBackendClinic
                      ? 'Adding doctors, configuring OPD sessions, accepting tokens, and publishing a booking URL are locked until Super Admin approves your clinic and you complete admin OTP verification.'
                      : 'Register your clinic and receive Super Admin approval + admin OTP verification to unlock doctor management, OPD sessions, and patient bookings.'}
                  </p>
                </div>
              </div>

              {selectedBackendClinic?.approval_status === 'rejected' && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
                  <p className="text-xs font-bold uppercase tracking-wider text-rose-800 mb-1">
                    Rejection Reason
                  </p>
                  <p>
                    {selectedBackendClinic.rejection_reason ||
                      'No detailed reason provided. Review your details and resubmit.'}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-1">
                <Link href={selectedBackendClinic ? `/clinic-status?clinic=${encodeURIComponent(selectedBackendClinic.id)}` : '/register-clinic'}>
                  <Button size="md" rightIcon={<ArrowRight className="h-4 w-4" />}>
                    {selectedBackendClinic ? 'View Application Status' : 'Register Clinic'}
                  </Button>
                </Link>
                <Button
                  variant="secondary"
                  size="md"
                  isLoading={refreshingClinics}
                  onClick={() => void loadBackendClinics(true)}
                  leftIcon={<RefreshCw className="h-4 w-4" />}
                >
                  Check Status
                </Button>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      <WalkInTokenModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
      />
    </div>
  );
}
