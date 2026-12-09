import type { Profile } from '@/types/database';

export type NavViewerKind =
  | 'guest'
  | 'patient'
  | 'clinic_owner'
  | 'doctor'
  | 'super_admin';

export type NavItemId =
  | 'home'
  | 'features'
  | 'book'
  | 'status'
  | 'bookings'
  | 'profile'
  | 'clinic_portal'
  | 'doctors'
  | 'sessions'
  | 'super_admin';

export interface NavItem {
  id: NavItemId;
  href: string;
  label: string;
}

export function resolveNavViewerKind(
  user: Pick<Profile, 'role'> | null | undefined
): NavViewerKind {
  if (!user) return 'guest';
  if (user.role === 'super_admin') return 'super_admin';
  if (user.role === 'doctor') return 'doctor';
  if (
    user.role === 'clinic_owner' ||
    user.role === 'clinic_admin' ||
    user.role === 'staff'
  ) {
    return 'clinic_owner';
  }
  return 'patient';
}

export function isClinicPortalViewer(kind: NavViewerKind): boolean {
  return kind === 'clinic_owner' || kind === 'doctor' || kind === 'super_admin';
}

export function getPrimaryNavItems(kind: NavViewerKind): NavItem[] {
  if (kind === 'patient') {
    return [
      { id: 'home', href: '/', label: 'Home' },
      { id: 'book', href: '/book', label: 'Book Token' },
      { id: 'status', href: '/status', label: 'My Queue' },
      { id: 'bookings', href: '/bookings', label: 'My Bookings' },
      { id: 'profile', href: '/profile', label: 'Profile' },
    ];
  }

  if (kind === 'doctor') {
    return [
      { id: 'home', href: '/', label: 'Home' },
      { id: 'clinic_portal', href: '/dashboard', label: 'Clinic Portal' },
      { id: 'sessions', href: '/dashboard/sessions', label: 'Sessions' },
    ];
  }

  if (kind === 'super_admin') {
    return [
      { id: 'home', href: '/', label: 'Home' },
      { id: 'super_admin', href: '/super-admin', label: 'Super Admin' },
    ];
  }

  if (kind === 'clinic_owner') {
    return [
      { id: 'home', href: '/', label: 'Home' },
      { id: 'clinic_portal', href: '/dashboard', label: 'Clinic Portal' },
      { id: 'doctors', href: '/dashboard/doctors', label: 'Doctors' },
      { id: 'sessions', href: '/dashboard/sessions', label: 'Sessions' },
    ];
  }

  // Unauthenticated visitor
  return [
    { id: 'home', href: '/', label: 'Home' },
    { id: 'features', href: '/#features', label: 'Features' },
    { id: 'book', href: '/book', label: 'Book Token' },
    { id: 'status', href: '/status', label: 'Live Queue' },
    { id: 'clinic_portal', href: '/clinic-status', label: 'Clinic Portal' },
  ];
}

export function getDashboardSidebarItems(kind: NavViewerKind): NavItem[] {
  if (kind === 'doctor') {
    return [
      { id: 'clinic_portal', href: '/dashboard', label: 'Queue & Overview' },
      { id: 'sessions', href: '/dashboard/sessions', label: 'Session Config' },
    ];
  }

  return [
    { id: 'clinic_portal', href: '/dashboard', label: 'Queue & Overview' },
    { id: 'doctors', href: '/dashboard/doctors', label: 'Doctor Management' },
    { id: 'sessions', href: '/dashboard/sessions', label: 'Session Config' },
  ];
}

export function getUserMobileDisplay(
  user: Pick<Profile, 'mobile_number' | 'phone' | 'email'> | null | undefined
): string {
  if (!user) return '';
  return user.mobile_number || user.phone || user.email || 'Verified Account';
}
