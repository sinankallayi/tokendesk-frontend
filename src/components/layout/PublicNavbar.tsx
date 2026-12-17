'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Building2,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  getPrimaryNavItems,
  isClinicPortalViewer,
  resolveNavViewerKind,
} from '@/lib/navigation/nav-config';
import { REGISTER_CLINIC_PATH } from '@/lib/clinics/clinic-approval';
import { dataService } from '@/lib/services/dataService';
import { useHeaderMenu } from './useHeaderMenu';
import { BrandMark } from './BrandMark';
import { AccountPanel, ProfileDropdown } from './ProfileDropdown';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';
import { cn, getInitials } from '@/lib/utils';

function isNavItemActive(href: string, pathname: string): boolean {
  if (href === '/') return pathname === '/';
  if (href.startsWith('/#')) return false;
  if (href === '/clinicdashboard') return pathname === '/clinicdashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

const publicPaths = new Set([
  '/', '/book', '/bookings', '/status', '/profile',
  '/login', '/register', '/clinic-status', '/register-clinic',
]);

export function PublicNavbar() {
  const pathname = usePathname();
  return publicPaths.has(pathname) ? <NavbarContent pathname={pathname} /> : null;
}

function NavbarContent({ pathname }: { pathname: string }) {
  const router = useRouter();
  const { currentUser, isHydrated, logoutUser } = useAppState();
  const { showToast } = useToast();

  const [loggingOut, setLoggingOut] = useState(false);
  const {
    open: mobileOpen,
    setOpen: setMobileOpen,
    containerRef: headerRef,
    toggleRef,
  } = useHeaderMenu<HTMLElement>();

  const isAuthRoute = pathname === '/login' || pathname === '/register';
  const activeUser = isAuthRoute ? null : currentUser;
  const authPending = !isAuthRoute && !isHydrated;
  const viewerKind = resolveNavViewerKind(activeUser);
  const navItems = getPrimaryNavItems(viewerKind);
  const isClinicUser = isClinicPortalViewer(viewerKind);
  const isClinicRole = viewerKind === 'clinic_owner' || viewerKind === 'doctor';
  const showRegisterClinic = viewerKind === 'guest' || viewerKind === 'patient';
  const portalHref =
    viewerKind === 'super_admin' ? '/super-admin' : '/clinicdashboard';
  const portalLabel = viewerKind === 'super_admin' ? 'Super Admin' : 'Clinic Portal';
  const loginHref =
    pathname && pathname !== '/' && pathname !== '/login' && pathname !== '/register'
      ? `/login?next=${encodeURIComponent(pathname)}`
      : '/login';

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await dataService.signOut();
      logoutUser();
      setMobileOpen(false);
      showToast({
        variant: 'info',
        title: 'Signed Out',
        description: 'You have been logged out.',
      });
      router.replace('/login');
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          if (window.location.pathname !== '/login') {
            window.location.replace('/login');
          }
        }, 1500);
      }
    } catch {
      if (typeof window !== 'undefined') {
        window.location.replace('/login');
      }
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header ref={headerRef} className="sticky top-0 z-40 shrink-0 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <div className="flex md:grid md:grid-cols-[1fr_auto_1fr] h-16 items-center justify-between gap-4">
          <div className="flex items-center justify-self-start">
            <BrandMark onClick={() => setMobileOpen(false)} href={isClinicRole ? '/clinicdashboard' : '/'} />
          </div>

          {navItems.length > 0 ? (
            <nav
              className="hidden md:flex items-center justify-self-center gap-0.5 lg:gap-1"
              aria-label="Main navigation"
            >
              {navItems.map((item) => {
                const active = isNavItemActive(item.href, pathname);
                return (
                  <Link
                    key={item.id}
                    aria-current={active ? 'page' : undefined}
                    href={item.href}
                    className={cn(
                      'px-2.5 lg:px-3.5 py-2 rounded-xl text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap',
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          ) : (
            <div className="hidden md:block" aria-hidden="true" />
          )}

          <div className="hidden md:flex items-center justify-self-end gap-2.5">
            {authPending ? null : activeUser ? (
              isClinicRole ? (
                <>
                  <Link href={portalHref}>
                    <Button size="sm">{portalLabel}</Button>
                  </Link>
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={loggingOut}
                    onClick={handleLogout}
                    leftIcon={<LogOut className="h-3.5 w-3.5" />}
                  >
                    Logout
                  </Button>
                </>
              ) : (
                <>
                  {showRegisterClinic && (
                    <Link href={REGISTER_CLINIC_PATH}>
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Building2 className="h-3.5 w-3.5" />}
                      >
                        Register Clinic
                      </Button>
                    </Link>
                  )}
                  {isClinicUser && (
                    <Link href={portalHref}>
                      <Button size="sm">{portalLabel}</Button>
                    </Link>
                  )}
                  <ProfileDropdown
                    user={activeUser}
                    viewerKind={viewerKind}
                    onLogout={handleLogout}
                    loggingOut={loggingOut}
                  />
                </>
              )
            ) : (
              <>
                <Link href={loginHref}>
                  <Button variant="ghost" size="sm">
                    Login
                  </Button>
                </Link>
                <Link href={REGISTER_CLINIC_PATH}>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Building2 className="h-3.5 w-3.5" />}
                  >
                    Register Clinic
                  </Button>
                </Link>
                <Link href="/book" className="hidden lg:inline-flex">
                  <Button size="sm">Book Token</Button>
                </Link>
              </>
            )}
          </div>

          <button
            ref={toggleRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls={mobileOpen ? 'mobile-navigation' : undefined}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-2 text-slate-700 hover:bg-slate-100 md:hidden cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {activeUser && !isClinicRole && (
              <span aria-hidden className="grid size-8 place-items-center rounded-xl bg-teal-700 text-xs font-bold text-white">
                {getInitials(activeUser.full_name || 'Account')}
              </span>
            )}
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-navigation"
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.1rem)] space-y-1 overflow-y-auto overscroll-contain rounded-b-2xl border-y border-slate-200 bg-white px-4 pt-3 pb-safe shadow-xl shadow-slate-900/10 md:hidden animate-fade-in-up"
        >
          {activeUser && !isClinicRole && (
            <div className="border-b border-slate-100">
              <AccountPanel user={activeUser} viewerKind={viewerKind} onSelect={() => setMobileOpen(false)} />
            </div>
          )}

          {navItems.filter((item) => item.id !== 'super_admin').map((item) => {
            const active = isNavItemActive(item.href, pathname);
            return (
              <Link
                key={item.id}
                aria-current={active ? 'page' : undefined}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'block rounded-xl px-3.5 py-3 text-sm font-semibold',
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-700 hover:bg-slate-50'
                )}
              >
                {item.label}
              </Link>
            );
          })}

          {authPending ? null : activeUser ? (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              {isClinicRole && (
                <Link
                  href={portalHref}
                  onClick={() => setMobileOpen(false)}
                  className="block"
                >
                  <Button className="w-full" size="sm">
                    {portalLabel}
                  </Button>
                </Link>
              )}
              {showRegisterClinic && (
                <Link
                  href={REGISTER_CLINIC_PATH}
                  onClick={() => setMobileOpen(false)}
                  className="block"
                >
                  <Button
                    variant="outline"
                    className="w-full"
                    size="sm"
                    leftIcon={<Building2 className="h-3.5 w-3.5" />}
                  >
                    Register Clinic
                  </Button>
                </Link>
              )}
              <Button
                variant="danger"
                className="w-full"
                size="sm"
                isLoading={loggingOut}
                onClick={handleLogout}
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
              >
                Logout
              </Button>
            </div>
          ) : (
            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
              <Link href={loginHref} onClick={() => setMobileOpen(false)}>
                <Button variant="outline" className="w-full" size="sm">
                  Login
                </Button>
              </Link>
              <Link href={REGISTER_CLINIC_PATH} onClick={() => setMobileOpen(false)}>
                <Button className="w-full" size="sm">
                  Register Clinic
                </Button>
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
