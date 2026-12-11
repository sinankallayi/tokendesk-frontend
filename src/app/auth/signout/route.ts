import { type NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { supabasePublicKey, supabaseUrl } from '@/lib/supabase/config';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const REMOTE_LOGOUT_TIMEOUT_MS = 600;

async function revokeRemoteSessionBounded(authHeader: string | null): Promise<void> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !supabaseUrl || !supabasePublicKey) {
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMOTE_LOGOUT_TIMEOUT_MS);
  try {
    await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/logout?scope=global`, {
      method: 'POST',
      headers: {
        apikey: supabasePublicKey,
        Authorization: authHeader,
      },
      signal: controller.signal,
    });
  } catch {
    // Best-effort revocation; local cookie clearing proceeds immediately regardless.
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: NextRequest) {
  const wantsJson =
    request.headers.get('x-tokendesk-signout') === '1' ||
    Boolean(request.headers.get('accept')?.includes('application/json'));

  const response = wantsJson
    ? NextResponse.json({ ok: true }, { status: 200 })
    : NextResponse.redirect(new URL('/login', request.url), { status: 302 });

  if (isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true') {
    const authHeader = request.headers.get('authorization');

    try {
      await Promise.all([
        revokeRemoteSessionBounded(authHeader),
        (async () => {
          const supabase = await createServerSupabaseClient();
          await supabase.auth.signOut({ scope: 'local' });
        })(),
      ]);
    } catch {
      // Fall through to deterministic sb-* cookie deletion below.
    }
  }

  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith('sb-')) {
      response.cookies.set(cookie.name, '', {
        maxAge: 0,
        expires: new Date(0),
        path: '/',
        sameSite: 'lax',
      });
    }
  }

  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
