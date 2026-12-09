'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Phone,
  User,
} from 'lucide-react';
import {
  getUserMobileDisplay,
  isClinicPortalViewer,
  type NavViewerKind,
} from '@/lib/navigation/nav-config';
import { getInitials } from '@/lib/utils';
import { formatRoleLabel, type Profile } from '@/types/database';
import { Badge } from '@/components/ui/Badge';

interface ProfileDropdownProps {
  user: Profile;
  viewerKind: NavViewerKind;
  onLogout: () => Promise<void> | void;
  loggingOut?: boolean;
}

export function ProfileDropdown({
  user,
  viewerKind,
  onLogout,
  loggingOut = false,
}: ProfileDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const mobileDisplay = getUserMobileDisplay(user);
  const initials = getInitials(user.full_name || mobileDisplay || 'U');
  const isClinicUser = isClinicPortalViewer(viewerKind);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left text-sm shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-xs font-bold text-white shrink-0">
          {initials}
        </span>
        <span className="hidden lg:flex flex-col min-w-0 leading-tight">
          <span className="truncate max-w-[120px] text-xs font-bold text-slate-900">
            {user.full_name || 'Account'}
          </span>
          <span className="truncate max-w-[120px] text-[11px] text-slate-500 font-mono-token">
            {mobileDisplay}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10 z-50 animate-fade-in-up"
        >
          <div className="px-3 py-2.5 border-b border-slate-100 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900 truncate">
                {user.full_name}
              </p>
              <Badge variant={isClinicUser ? 'teal' : 'sky'}>
                {formatRoleLabel(user.role)}
              </Badge>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 font-mono-token truncate">
              <Phone className="h-3.5 w-3.5 text-teal-600 shrink-0" />
              {mobileDisplay}
            </p>
          </div>

          <div className="py-1.5 space-y-0.5">
            {isClinicUser ? (
              <>
                {user.role === 'super_admin' ? (
                  <Link
                    href="/super-admin"
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <LayoutDashboard className="h-4 w-4 text-teal-600" />
                    Super Admin Dashboard
                  </Link>
                ) : (
                  <Link
                    href="/dashboard"
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <LayoutDashboard className="h-4 w-4 text-teal-600" />
                    Clinic Portal
                  </Link>
                )}
                {user.role !== 'doctor' && user.role !== 'super_admin' && (
                  <Link
                    href="/clinic-status"
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <Activity className="h-4 w-4 text-amber-600" />
                    Application Status
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link
                  href="/status"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                >
                  <Activity className="h-4 w-4 text-teal-600" />
                  My Queue
                </Link>
                <Link
                  href="/bookings"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                >
                  <CalendarDays className="h-4 w-4 text-teal-600" />
                  My Bookings
                </Link>
              </>
            )}

            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900"
            >
              <User className="h-4 w-4 text-slate-500" />
              Profile
            </Link>
          </div>

          <div className="pt-1.5 border-t border-slate-100">
            <button
              type="button"
              role="menuitem"
              disabled={loggingOut}
              onClick={async () => {
                setOpen(false);
                await onLogout();
              }}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              {loggingOut ? 'Signing out...' : 'Logout'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
