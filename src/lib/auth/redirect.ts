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
 * - Other dashboard roles (`clinic_owner`, `doctor`, `clinic_admin`, `staff`) route directly
 *   to `/clinicdashboard` (or an allowed `/clinicdashboard/*` subpath).
 * - Normal users (`user` / `patient`) stay on the main website (`/`) or their prior public page (`nextPath`).
 */
export function resolvePostOtpRedirect(
  role: string | null | undefined,
  nextPath: string | null | undefined,
  options?: { hasClinicApplication?: boolean }
): string {
  const safeNext = sanitizeNextPath(nextPath);
  const nextPathname = safeNext?.split('?')[0] ?? null;

  if (role === 'super_admin') {
    if (
      safeNext &&
      nextPathname &&
      (nextPathname === '/super-admin' || nextPathname.startsWith('/super-admin/'))
    ) {
      return safeNext;
    }
    return '/super-admin';
  }

  const canAccessDashboard = isDashboardRole(role);

  if (canAccessDashboard) {
    const isDashboardTarget =
      Boolean(nextPathname) &&
      (nextPathname === '/clinicdashboard' ||
        nextPathname!.startsWith('/clinicdashboard/'));
    const isApprovalsPath =
      Boolean(nextPathname) &&
      (nextPathname === '/clinicdashboard/approvals' ||
        nextPathname!.startsWith('/clinicdashboard/approvals/'));
    const isDoctorBlockedPath =
      role === 'doctor' &&
      Boolean(nextPathname) &&
      (nextPathname === '/clinicdashboard/doctors' ||
        nextPathname!.startsWith('/clinicdashboard/doctors/'));

    if (safeNext && isDashboardTarget && !isApprovalsPath && !isDoctorBlockedPath) {
      return safeNext;
    }
    return '/clinicdashboard';
  }

  if (options?.hasClinicApplication) {
    return '/clinicdashboard';
  }

  if (
    safeNext &&
    nextPathname &&
    nextPathname !== '/clinicdashboard' &&
    !nextPathname.startsWith('/clinicdashboard/') &&
    nextPathname !== '/dashboard' &&
    !nextPathname.startsWith('/dashboard/') &&
    nextPathname !== '/super-admin' &&
    !nextPathname.startsWith('/super-admin/') &&
    nextPathname !== '/login' &&
    nextPathname !== '/register'
  ) {
    return safeNext;
  }

  return '/';
}
