import { isDashboardRole } from '../../types/database.ts';

export function sanitizeNextPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) {
    return null;
  }
  return path;
}

/**
 * Computes the safe destination after OTP verification.
 * - `super_admin` routes to `/super-admin` (or a `/super-admin/*` next path).
 * - Other dashboard roles (`clinic_owner`, `doctor`, etc.) route to `/dashboard` (never `/super-admin`).
 * - Patient (`user`) accounts preserve non-dashboard onboarding/public paths and default to `/status`.
 */
export function resolvePostOtpRedirect(
  role: string | null | undefined,
  nextPath: string | null | undefined
): string {
  const safeNext = sanitizeNextPath(nextPath);

  if (role === 'super_admin') {
    if (
      safeNext &&
      (safeNext === '/super-admin' || safeNext.startsWith('/super-admin/'))
    ) {
      return safeNext;
    }
    return '/super-admin';
  }

  const canAccessDashboard = isDashboardRole(role);

  if (canAccessDashboard) {
    if (
      safeNext &&
      safeNext !== '/super-admin' &&
      !safeNext.startsWith('/super-admin/') &&
      safeNext !== '/login' &&
      safeNext !== '/register'
    ) {
      return safeNext;
    }
    return '/dashboard';
  }

  if (
    safeNext &&
    safeNext !== '/dashboard' &&
    !safeNext.startsWith('/dashboard/') &&
    safeNext !== '/super-admin' &&
    !safeNext.startsWith('/super-admin/') &&
    safeNext !== '/login' &&
    safeNext !== '/register'
  ) {
    return safeNext;
  }

  return '/status';
}
