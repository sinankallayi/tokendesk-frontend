'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Home,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { dataService } from '@/lib/services/dataService';
import { formatRoleLabel, type Profile } from '@/types/database';
import { BrandMark } from '@/components/layout/BrandMark';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';
import { cn } from '@/lib/utils';

export function SuperAdminShell({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: Profile | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, logoutUser } = useAppState();
  const { showToast } = useToast();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const activeUser = currentUser ?? initialUser;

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
        description: 'Super Admin session ended.',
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

      <div className="px-4 py-4 border-b border-slate-800/80 space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-teal-400 uppercase tracking-wider">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          Platform Governance
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Review pending clinic applications, inspect facility details, and control workspace activation.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div>
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Super Admin Console
          </p>
          <nav className="space-y-1">
            <Link
              href="/super-admin"
              onClick={() => setSidebarOpen(false)}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
                pathname === '/super-admin' || pathname.startsWith('/super-admin/')
                  ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/25'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Clinic Applications</span>
            </Link>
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
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <Home className="h-4 w-4 text-teal-400" />
              Home
            </Link>
            <Link
              href="/status"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-900 hover:text-white transition-colors"
            >
              <Activity className="h-4 w-4 text-emerald-400" />
              Live Queue Display
            </Link>
          </div>
        </div>
      </div>

      <div className="p-3 border-t border-slate-800/80 space-y-2">
        {activeUser && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/90 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">
                {activeUser.full_name}
              </p>
              <p className="truncate text-[11px] text-slate-400 font-mono-token">
                {activeUser.mobile_number || activeUser.phone || formatRoleLabel(activeUser.role)}
              </p>
            </div>
            <Badge variant="teal" className="shrink-0">
              {formatRoleLabel(activeUser.role)}
            </Badge>
          </div>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleLogout()}
          isLoading={loggingOut}
          leftIcon={<LogOut className="h-3.5 w-3.5" />}
          className="w-full justify-start border-slate-800 bg-slate-900/70 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      <aside className="hidden lg:block w-72 shrink-0 border-r border-slate-200 bg-slate-950">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm sm:text-base font-bold text-slate-900">
                  TokenDesk Super Admin
                </h2>
                <Badge variant="emerald">Protected Role</Badge>
              </div>
              <p className="hidden sm:block truncate text-xs text-slate-500">
                Server-verified platform governance &amp; clinic onboarding review
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleLogout()}
            isLoading={loggingOut}
            leftIcon={<LogOut className="h-4 w-4 text-rose-600" />}
            className="text-slate-600 hover:text-rose-700 hover:bg-rose-50"
          >
            Sign Out
          </Button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
