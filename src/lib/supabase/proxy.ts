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

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  if (!isLiveAuthEnabled) {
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

  let isAuthenticated = false;
  try {
    const { data } = await supabase.auth.getClaims();
    isAuthenticated = Boolean(data?.claims?.sub);
  } catch {
    isAuthenticated = false;
  }

  const pathname = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isAuthenticated && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    const normalizedNext =
      pathname === '/dashboard'
        ? '/clinicdashboard'
        : pathname.startsWith('/dashboard/')
        ? `/clinicdashboard${pathname.slice('/dashboard'.length)}`
        : pathname;
    loginUrl.searchParams.set('next', normalizedNext);
    const redirectResponse = NextResponse.redirect(loginUrl);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    redirectResponse.headers.set('Cache-Control', 'private, no-store');
    return redirectResponse;
  }

  if (
    isAuthenticated &&
    (pathname === '/' ||
      pathname === '/login' ||
      pathname === '/register' ||
      pathname === '/clinic-status')
  ) {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (!userError && user) {
        const { data: profileRow, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .single();

        if (!profileError && profileRow) {
          let redirectTarget: string | null = null;

          if (pathname === '/' || pathname === '/clinic-status') {
            if (profileRow.role === 'super_admin') {
              redirectTarget = '/super-admin';
            } else if (isDashboardRole(profileRow.role)) {
              redirectTarget = '/clinicdashboard';
            }
          } else {
            redirectTarget = resolvePostOtpRedirect(
              profileRow.role,
              request.nextUrl.searchParams.get('next')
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
      }
    } catch {
      // Fall through cleanly if user/profile lookup fails
    }
  }

  if (isProtected) {
    supabaseResponse.headers.set('Cache-Control', 'private, no-store');
  }

  return supabaseResponse;
}
