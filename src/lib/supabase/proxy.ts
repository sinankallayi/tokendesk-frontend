import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isDashboardRole } from '../../types/database.ts';
import { resolvePostOtpRedirect } from '../auth/redirect.ts';
import {
  isLiveAuthEnabled,
  supabasePublicKey,
  supabaseUrl,
} from './config.ts';

const PROTECTED_PREFIXES = ['/clinicdashboard', '/dashboard', '/super-admin'];

function normalizeProtectedNextPath(pathname: string): string {
  if (pathname === '/dashboard') return '/clinicdashboard';
  if (pathname.startsWith('/dashboard/')) {
    return `/clinicdashboard${pathname.slice('/dashboard'.length)}`;
  }
  return pathname;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  if (!isLiveAuthEnabled) {
    return supabaseResponse;
  }

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // Zero-latency unauthenticated fast path: skip creating a Supabase client or
  // calling getClaims() when no Supabase auth cookie (`sb-*`) is present.
  const hasSupabaseCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith('sb-'));

  if (!hasSupabaseCookie) {
    if (isProtected) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('next', normalizeProtectedNextPath(pathname));
      const redirectResponse = NextResponse.redirect(loginUrl);
      redirectResponse.headers.set('Cache-Control', 'private, no-store');
      return redirectResponse;
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabasePublicKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
        if (headers) {
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          );
        }
      },
    },
  });

  let claimsUserId: string | null = null;
  try {
    const { data } = await supabase.auth.getClaims();
    claimsUserId = typeof data?.claims?.sub === 'string' ? data.claims.sub : null;
  } catch {
    claimsUserId = null;
  }

  const isAuthenticated = Boolean(claimsUserId);

  if (!isAuthenticated && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', normalizeProtectedNextPath(pathname));
    const redirectResponse = NextResponse.redirect(loginUrl);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    redirectResponse.headers.set('Cache-Control', 'private, no-store');
    return redirectResponse;
  }

  if (
    claimsUserId &&
    (pathname === '/' ||
      pathname === '/login' ||
      pathname === '/register' ||
      pathname === '/clinic-status')
  ) {
    try {
      const { data: profileRow, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', claimsUserId)
        .single();

      if (!profileError && profileRow) {
        let hasClinicApplication = false;
        if (profileRow.role !== 'super_admin' && !isDashboardRole(profileRow.role)) {
          const { data: applicantApps } = await supabase
            .from('clinic_applications')
            .select('id')
            .limit(1);
          hasClinicApplication =
            Array.isArray(applicantApps) && applicantApps.length > 0;
        }

        let redirectTarget: string | null = null;

        if (pathname === '/' || pathname === '/clinic-status') {
          if (profileRow.role === 'super_admin') {
            redirectTarget = '/super-admin';
          } else if (isDashboardRole(profileRow.role) || hasClinicApplication) {
            redirectTarget = '/clinicdashboard';
          }
        } else {
          redirectTarget = resolvePostOtpRedirect(
            profileRow.role,
            request.nextUrl.searchParams.get('next') ??
              (pathname === '/login' ? '/bookings' : null),
            { hasClinicApplication }
          );
        }

        if (redirectTarget && redirectTarget.split('?')[0] !== pathname) {
          const targetUrl = new URL(redirectTarget, request.url);
          const redirectResponse = NextResponse.redirect(targetUrl);
          supabaseResponse.cookies.getAll().forEach((cookie) => {
            redirectResponse.cookies.set(cookie);
          });
          redirectResponse.headers.set('Cache-Control', 'private, no-store');
          return redirectResponse;
        }
      }
    } catch {
      // Fall through cleanly if profile lookup fails
    }
  }

  if (isProtected) {
    supabaseResponse.headers.set('Cache-Control', 'private, no-store');
  }

  return supabaseResponse;
}
