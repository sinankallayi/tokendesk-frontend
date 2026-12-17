'use client';

import { useHeaderMenu } from './useHeaderMenu';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  getAccountNavItems,
  getUserMobileDisplay,
  isClinicPortalViewer,
  type NavViewerKind,
} from '@/lib/navigation/nav-config';
import { cn, getInitials } from '@/lib/utils';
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
  const { open, setOpen, containerRef, toggleRef } = useHeaderMenu<HTMLDivElement>();

  const mobileDisplay = getUserMobileDisplay(user);
  const initials = getInitials(user.full_name || mobileDisplay || 'U');

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={toggleRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Account menu for ${user.full_name || mobileDisplay}`}
        aria-expanded={open}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-left text-sm shadow-2xs hover:bg-slate-50 transition-colors cursor-pointer"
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
          className="absolute right-0 mt-2 w-72 max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10 z-50 animate-fade-in-up"
        >
          <AccountPanel user={user} viewerKind={viewerKind} onSelect={() => setOpen(false)} />

          <div className="pt-1.5 border-t border-slate-100">
            <button
              type="button"
              disabled={loggingOut}
              onClick={async () => {
                setOpen(false);
                await onLogout();
              }}
              className="w-full min-h-11 flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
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

const accountIcons = {
  status: Activity,
  bookings: CalendarDays,
  profile: User,
  clinic_portal: LayoutDashboard,
  super_admin: LayoutDashboard,
};

export function AccountPanel({
  user, viewerKind, onSelect,
}: Pick<ProfileDropdownProps, 'user' | 'viewerKind'> & { onSelect: () => void }) {
  const pathname = usePathname();
  const isClinicUser = isClinicPortalViewer(viewerKind);
  const links = getAccountNavItems(viewerKind);

  return (
    <>
      <div className="rounded-xl bg-slate-50 px-3 py-3">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">
            {user.full_name || 'Account'}
          </p>
          <Badge variant={isClinicUser ? 'teal' : 'sky'} className="shrink-0">
            {formatRoleLabel(user.role)}
          </Badge>
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 font-mono-token [overflow-wrap:anywhere]">
          <Phone className="h-3.5 w-3.5 shrink-0 text-teal-700" />
          {getUserMobileDisplay(user)}
        </p>
      </div>
      <nav aria-label="Account" className="space-y-0.5 py-1.5">
        {links.map(({ id, href, label }) => {
          const Icon = accountIcons[id];
          return (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              onClick={onSelect}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors',
                pathname === href ? 'bg-teal-50 text-teal-900' : 'text-slate-700 hover:bg-slate-50'
              )}
            >
              <Icon className="h-4 w-4 shrink-0 text-teal-700" />
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
