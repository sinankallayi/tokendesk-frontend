'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutDashboard,
  ListOrdered,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  X,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  activateApprovedClinicRequest,
  claimApprovedGuestApplicationRequest,
  fetchManagedClinics,
  fetchMyClinicApplications,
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
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';
import { cn, getInitials } from '@/lib/utils';

const SIDEBAR_STORAGE_KEY = 'tokendesk_sidebar_collapsed_v1';

const NAV_ICONS = {
  clinic_portal: LayoutDashboard,
  queue: ListOrdered,
  doctors: Stethoscope,
  sessions: CalendarClock,
} as const;

function RailTooltip({
  label,
  show,
}: {
  label: string;
  show: boolean;
}) {
  if (!show) return null;
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 z-50 whitespace-nowrap rounded-lg bg-slate-900 border border-slate-700/80 px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg opacity-0 translate-x-1 group-hover/item:opacity-100 group-hover/item:translate-x-0 transition-all duration-150"
    >
      {label}
    </span>
  );
}

export function DashboardShell({
  children,
  initialUser = null,
  initialClinics = [],
}: {
  children: React.ReactNode;
  initialUser?: Profile | null;
  initialClinics?: BackendClinicRecord[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    activeClinic,
    activeClinicId,
    setActiveClinicId,
    currentUser,
    loginUser,
    refreshCurrentProfile,
    logoutUser,
    resetDemoData,
  } = useAppState();
  const { showToast } = useToast();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [prefsHydrated, setPrefsHydrated] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [backendClinics, setBackendClinics] =
    useState<BackendClinicRecord[]>(initialClinics);
  const [clinicsLoaded, setClinicsLoaded] = useState(initialClinics.length > 0);
  const [refreshingClinics, setRefreshingClinics] = useState(false);
  const autoActivationAttemptedRef = useRef(false);
  const initialLoadTriggeredForUserRef = useRef<string>('');
  const activeClinicIdRef = useRef<string>(activeClinicId);
  const hydratedInitialUserRef = useRef(false);
  const hydratedInitialClinicRef = useRef(false);
  const loggingOutRef = useRef(false);

  useEffect(() => {
    activeClinicIdRef.current = activeClinicId;
  }, [activeClinicId]);

  const isMockMode = dataService.isMockMode();
  const activeUser = loggingOut ? initialUser : currentUser ?? initialUser;
  const activeUserId = activeUser?.id ?? '';
  const viewerKind = resolveNavViewerKind(activeUser);
  const sidebarNavItems = getDashboardSidebarItems(viewerKind);

  // Hydrate collapsed sidebar preference safely after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
        if (saved === 'true') {
          setDesktopCollapsed(true);
        }
      } catch {
        // Ignore storage errors
      } finally {
        setPrefsHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!prefsHydrated) return;
    try {
      window.localStorage.setItem(
        SIDEBAR_STORAGE_KEY,
        String(desktopCollapsed)
      );
    } catch {
      // Ignore storage errors
    }
  }, [desktopCollapsed, prefsHydrated]);

  const toggleDesktopSidebar = useCallback(() => {
    setDesktopCollapsed((prev) => !prev);
  }, []);

  // Keyboard shortcuts: Ctrl+B / Cmd+B toggles desktop sidebar; Escape closes mobile drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        e.preventDefault();
        setDesktopCollapsed((prev) => !prev);
      } else if (e.key === 'Escape' && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileDrawerOpen]);

  // Lock body scroll while mobile drawer is open
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileDrawerOpen]);

  const loadBackendClinics = useCallback(
    async (isRefresh = false) => {
      if (loggingOutRef.current) return;
      if (isMockMode || !activeUserId) {
        setClinicsLoaded(true);
        return;
      }
      if (isRefresh) {
        setRefreshingClinics(true);
        autoActivationAttemptedRef.current = false;
      }
      try {
        let list: BackendClinicRecord[] = [];
        try {
          list = await fetchManagedClinics();
        } catch {
          list = [];
        }
        if (loggingOutRef.current) return;

        const needsActivationCheck =
          !autoActivationAttemptedRef.current &&
          (list.length === 0 ||
            list.some((item) => isClinicAwaitingOtpActivation(item)));

        let apps: BackendClinicRecord[] = [];
        if (needsActivationCheck || list.length === 0) {
          try {
            apps = await fetchMyClinicApplications();
          } catch {
            apps = [];
          }
        }
        if (loggingOutRef.current) return;

        if (needsActivationCheck) {
          autoActivationAttemptedRef.current = true;
          try {
            const unclaimedApproved = apps.find(
              (item) =>
                item.record_type === 'application' &&
                item.approval_status === 'approved' &&
                !item.claimed_clinic_id
            );
            const awaitingClinic =
              apps.find(
                (item) =>
                  item.record_type !== 'application' &&
                  isClinicAwaitingOtpActivation(item)
              ) ?? list.find((item) => isClinicAwaitingOtpActivation(item));

            let activated = false;
            if (unclaimedApproved) {
              await claimApprovedGuestApplicationRequest(unclaimedApproved.id);
              activated = true;
            } else if (awaitingClinic) {
              await activateApprovedClinicRequest(awaitingClinic.id);
              activated = true;
            }

            if (activated && !loggingOutRef.current) {
              list = await fetchManagedClinics();
              await refreshCurrentProfile();
            }
          } catch {
            // Keep existing clinics list if auto-activation cannot complete yet
          }
        }

        if (loggingOutRef.current) return;

        if (list.length === 0 && apps.length > 0) {
          list = apps;
        }

        setBackendClinics(list);
        if (list.length > 0 && !list.some((item) => item.id === activeClinicIdRef.current)) {
          setActiveClinicId(list[0].id);
        }
      } catch {
        // Keep empty list when clinics cannot be queried
      } finally {
        if (!loggingOutRef.current) {
          setClinicsLoaded(true);
          setRefreshingClinics(false);
        }
      }
    },
    [isMockMode, activeUserId, setActiveClinicId, refreshCurrentProfile]
  );

  useEffect(() => {
    if (loggingOutRef.current) return;
    const timer = window.setTimeout(() => {
      if (loggingOutRef.current) return;
      if (!isMockMode && initialUser && !hydratedInitialUserRef.current) {
        hydratedInitialUserRef.current = true;
        if (!currentUser) {
          loginUser(initialUser);
        }
      }
      if (
        !isMockMode &&
        initialClinics.length > 0 &&
        !hydratedInitialClinicRef.current
      ) {
        hydratedInitialClinicRef.current = true;
        if (!activeClinicIdRef.current) {
          setActiveClinicId(initialClinics[0].id);
        }
      }
      const hasPreloadedActiveClinic = initialClinics.some((item) =>
        isClinicApproved(item)
      );
      if (
        !loggingOutRef.current &&
        !hasPreloadedActiveClinic &&
        activeUserId &&
        initialLoadTriggeredForUserRef.current !== activeUserId
      ) {
        initialLoadTriggeredForUserRef.current = activeUserId;
        void loadBackendClinics(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    isMockMode,
    initialUser,
    currentUser,
    loginUser,
    initialClinics,
    activeUserId,
    setActiveClinicId,
    loadBackendClinics,
  ]);

  const selectedBackendClinic = useMemo(() => {
    if (isMockMode || backendClinics.length === 0) return null;
    return backendClinics.find((c) => c.id === activeClinicId) ?? backendClinics[0];
  }, [isMockMode, backendClinics, activeClinicId]);

  const isApprovalsRoute = pathname.startsWith('/clinicdashboard/approvals');
  const isApplicantUser = viewerKind === 'patient';
  const isWaitingApprovalCheck =
    !loggingOut &&
    !isMockMode &&
    !isApprovalsRoute &&
    !clinicsLoaded &&
    (viewerKind === 'clinic_owner' || isApplicantUser);
  const managementLocked =
    !loggingOut &&
    !isMockMode &&
    !isApprovalsRoute &&
    ((isApplicantUser &&
      (!clinicsLoaded ||
        !selectedBackendClinic ||
        !isClinicApproved(selectedBackendClinic))) ||
      (viewerKind === 'clinic_owner' &&
        (!clinicsLoaded ||
          isClinicManagementLocked(activeUser?.role, selectedBackendClinic))) ||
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
      ? (() => {
          const location = [
            selectedBackendClinic.city,
            selectedBackendClinic.state,
          ]
            .filter(Boolean)
            .join(', ');
          if (selectedBackendClinic.registration_number) {
            return `${location ? `${location} · ` : ''}Reg: ${
              selectedBackendClinic.registration_number
            }`;
          }
          return location || selectedBackendClinic.phone_number;
        })()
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
    if (loggingOutRef.current || loggingOut) return;
    loggingOutRef.current = true;
    setLoggingOut(true);
    setMobileDrawerOpen(false);
    logoutUser();
    try {
      await dataService.signOut();
    } catch {
      // Proceed to Home page even if network sign-out fails
    }
    logoutUser();
    showToast({
      variant: 'info',
      title: 'Signed Out',
      description: 'You have been signed out cleanly.',
    });
    router.replace('/');
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (window.location.pathname !== '/') {
          window.location.replace('/');
        }
      }, 600);
    }
  };

  const userInitials = getInitials(activeUser?.full_name ?? 'Authenticated User');

  const renderSidebarContent = (isCollapsed: boolean, isMobile: boolean) => (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200 select-none">
      {/* Drawer Header */}
      <div
        className={cn(
          'flex h-16 items-center border-b border-slate-800/80 shrink-0 transition-all',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <BrandMark href="/clinicdashboard" size="sm" inverted compact={isCollapsed} />

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          !isCollapsed && (
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              title="Collapse sidebar (Ctrl+B)"
              aria-label="Collapse sidebar"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        )}
      </div>

      {/* Primary & Portal Nav */}
      <div
        className={cn(
          'flex-1 py-4 space-y-6',
          isCollapsed ? 'px-2.5 overflow-visible' : 'px-3 overflow-y-auto'
        )}
      >
        <div>
          {!isCollapsed && (
            <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
              Clinic Workspace
            </p>
          )}
          <nav className="space-y-1.5" aria-label="Clinic workspace navigation">
            {visibleSidebarNavItems.map((item) => {
              const Icon =
                NAV_ICONS[item.id as keyof typeof NAV_ICONS] ?? LayoutDashboard;
              const isActive =
                item.href === '/clinicdashboard'
                  ? pathname === item.href
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => isMobile && setMobileDrawerOpen(false)}
                  aria-label={item.label}
                  className={cn(
                    'group/item relative flex items-center rounded-xl text-sm font-semibold transition-all',
                    isCollapsed
                      ? 'h-10 w-10 mx-auto justify-center'
                      : 'gap-3 px-3 py-2.5',
                    isActive
                      ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                  <RailTooltip label={item.label} show={isCollapsed} />
                </Link>
              );
            })}

            {viewerKind === 'super_admin' && (
              <Link
                href="/super-admin"
                onClick={() => isMobile && setMobileDrawerOpen(false)}
                aria-label="Super Admin Console"
                className={cn(
                  'group/item relative flex items-center rounded-xl text-sm font-semibold transition-all',
                  isCollapsed
                    ? 'h-10 w-10 mx-auto justify-center'
                    : 'gap-3 px-3 py-2.5',
                  pathname.startsWith('/super-admin')
                    ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                )}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                {!isCollapsed && <span className="truncate">Super Admin Console</span>}
                <RailTooltip label="Super Admin Console" show={isCollapsed} />
              </Link>
            )}
          </nav>
        </div>
      </div>

      {/* Footer / Profile & Logout */}
      <div
        className={cn(
          'border-t border-slate-800/80 space-y-2.5 shrink-0',
          isCollapsed ? 'p-2.5' : 'p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]'
        )}
      >
        {isMockMode && (
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset Demo Data"
            className={cn(
              'group/item relative flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer',
              isCollapsed ? 'h-10 w-10 mx-auto' : 'w-full gap-2 px-3 py-2'
            )}
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            {!isCollapsed && <span>Reset Demo Data</span>}
            <RailTooltip label="Reset Demo Data" show={isCollapsed} />
          </button>
        )}

        {isCollapsed ? (
          <div className="space-y-2">
            <div
              className="group/item relative flex h-10 w-10 mx-auto items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-teal-300"
              aria-label={activeUser?.full_name ?? 'Authenticated User'}
            >
              {userInitials}
              <RailTooltip
                label={`${activeUser?.full_name ?? 'Authenticated User'} · ${formatRoleLabel(activeUser?.role)}`}
                show={isCollapsed}
              />
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Logout"
              className="group/item relative flex h-10 w-10 mx-auto items-center justify-center rounded-xl text-slate-400 hover:bg-slate-900 hover:text-white cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <RailTooltip label="Logout" show={isCollapsed} />
            </button>
          </div>
        ) : (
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
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Dashboard sidebar"
        className={cn(
          'hidden lg:block shrink-0 fixed inset-y-0 left-0 z-30 h-dvh transition-[width] duration-200 ease-out',
          desktopCollapsed ? 'w-[76px]' : 'w-68'
        )}
      >
        {renderSidebarContent(desktopCollapsed, false)}

        {/* Edge Collapse / Expand Handle */}
        <button
          type="button"
          onClick={toggleDesktopSidebar}
          aria-expanded={!desktopCollapsed}
          aria-label={
            desktopCollapsed ? 'Expand menu drawer' : 'Collapse menu drawer'
          }
          title={
            desktopCollapsed
              ? 'Expand menu drawer (Ctrl+B)'
              : 'Collapse menu drawer (Ctrl+B)'
          }
          className="hidden lg:flex absolute -right-3.5 top-20 z-40 h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md hover:border-teal-400 hover:text-teal-700 transition-colors cursor-pointer"
        >
          {desktopCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <div
        className={cn(
          'fixed inset-0 z-50 lg:hidden transition-opacity duration-200',
          mobileDrawerOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        )}
        aria-hidden={!mobileDrawerOpen}
      >
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setMobileDrawerOpen(false)}
        />
        <div
          className={cn(
            'relative z-10 w-72 max-w-[85vw] h-dvh shadow-2xl transition-transform duration-200 ease-out',
            mobileDrawerOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          {renderSidebarContent(false, true)}
        </div>
      </div>

      {/* Main Content */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out',
          desktopCollapsed ? 'lg:pl-[76px]' : 'lg:pl-68'
        )}
      >
        <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex flex-1 items-center gap-2.5 sm:gap-3 min-w-0">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-expanded={mobileDrawerOpen}
              aria-label="Open navigation"
              className="lg:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Desktop Collapse / Expand Trigger */}
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              aria-expanded={!desktopCollapsed}
              aria-label={
                desktopCollapsed
                  ? 'Expand navigation drawer'
                  : 'Collapse navigation drawer'
              }
              title={
                desktopCollapsed
                  ? 'Expand menu (Ctrl+B)'
                  : 'Collapse menu (Ctrl+B)'
              }
              className="hidden lg:inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50/80 p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              {desktopCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-teal-700" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="min-w-0">
              {!isMockMode && !selectedBackendClinic && !clinicsLoaded ? (
                <div className="space-y-1.5" role="status" aria-label="Loading clinic">
                  <Skeleton className="h-4 w-44 max-w-full" />
                  <Skeleton className="h-3 w-32 max-w-full" />
                  <span className="sr-only">Loading clinic</span>
                </div>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>

          {!managementLocked && (
            <div className="flex items-center gap-2 shrink-0">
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
          {loggingOut ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-sm">
              <Clock className="h-8 w-8 text-teal-600 mx-auto animate-spin" />
              <p className="text-sm font-semibold text-slate-700">
                Signing you out cleanly...
              </p>
            </div>
          ) : isWaitingApprovalCheck ? (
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
                      : selectedBackendClinic?.approval_status === 'rejected'
                      ? 'You can access these only after admin accepts your request. Update your clinic details and submit again for Super Admin review.'
                      : 'You can access these only after admin accepts your request. Doctor management, OPD session config, and live token controls unlock once a Super Admin approves your clinic application.'}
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
                {!selectedBackendClinic && (
                  <Link href="/register-clinic">
                    <Button size="md" rightIcon={<ArrowRight className="h-4 w-4" />}>
                      Register Clinic
                    </Button>
                  </Link>
                )}
                {isClinicAwaitingOtpActivation(selectedBackendClinic) ? (
                  <Button
                    size="md"
                    isLoading={refreshingClinics}
                    onClick={() => void loadBackendClinics(true)}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Activate Clinic Now
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="md"
                    isLoading={refreshingClinics}
                    onClick={() => void loadBackendClinics(true)}
                    leftIcon={<RefreshCw className="h-4 w-4" />}
                  >
                    Check Status
                  </Button>
                )}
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
