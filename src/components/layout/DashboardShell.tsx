'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Building2,
  CalendarClock,
  CalendarPlus,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  RotateCcw,
  Stethoscope,
  X,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { BrandMark } from './BrandMark';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';
import { WalkInTokenModal } from '@/components/dashboard/WalkInTokenModal';
import { cn } from '@/lib/utils';

const ADMIN_NAV = [
  {
    href: '/dashboard',
    label: 'Queue & Overview',
    icon: LayoutDashboard,
    exact: true,
  },
  {
    href: '/dashboard/doctors',
    label: 'Doctor Management',
    icon: Stethoscope,
    exact: false,
  },
  {
    href: '/dashboard/sessions',
    label: 'Session Config',
    icon: CalendarClock,
    exact: false,
  },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    clinics,
    activeClinic,
    activeClinicId,
    setActiveClinicId,
    currentUser,
    resetDemoData,
  } = useAppState();
  const { showToast } = useToast();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);

  const handleReset = () => {
    resetDemoData();
    showToast({
      variant: 'info',
      title: 'Demo Data Restored',
      description: 'Clinics, doctors, sessions, and live tokens reset cleanly.',
    });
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
          value={activeClinicId}
          onChange={(e) => setActiveClinicId(e.target.value)}
          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-white focus:border-teal-500 focus:outline-none"
        >
          {clinics.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.city})
            </option>
          ))}
        </select>
      </div>

      {/* Primary Nav */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Clinic Workspace
          </p>
          <nav className="space-y-1">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact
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
          </nav>
        </div>

        <div>
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Patient Portals
          </p>
          <div className="space-y-1">
            <Link
              href={`/book?clinic=${activeClinic.slug}`}
              className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <CalendarPlus className="h-4 w-4 text-teal-400" />
                Patient Booking Link
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
            </Link>
            <Link
              href="/status"
              className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Activity className="h-4 w-4 text-emerald-400" />
                Live Queue Display
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
            </Link>
            <Link
              href="/register-clinic"
              className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Building2 className="h-4 w-4 text-sky-400" />
                Add Another Clinic
              </span>
            </Link>
          </div>
        </div>
      </div>

      {/* Footer / Admin Profile */}
      <div className="p-3.5 border-t border-slate-800/80 space-y-2.5">
        <button
          type="button"
          onClick={handleReset}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Demo Data
        </button>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">
              {currentUser?.full_name ?? 'Clinic Admin'}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {currentUser?.email ?? 'admin@tokendesk.in'}
            </p>
          </div>
          <Link
            href="/login"
            title="Switch Account / OTP Login"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </Link>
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
                  {activeClinic.name}
                </span>
                <Badge variant="emerald" dot pulse className="hidden sm:inline-flex">
                  OPD Live
                </Badge>
              </div>
              <p className="text-xs text-slate-500 truncate">
                {activeClinic.city}, {activeClinic.state} · Reg:{' '}
                {activeClinic.registration_number}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link href="/status" className="hidden sm:inline-flex">
              <Button variant="outline" size="sm">
                Public Queue
              </Button>
            </Link>
            <Button
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setWalkInOpen(true)}
            >
              Walk-In Token
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      <WalkInTokenModal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
      />
    </div>
  );
}
