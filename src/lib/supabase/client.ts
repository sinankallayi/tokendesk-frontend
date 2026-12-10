import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import {
  isSupabaseConfigured,
  supabasePublicKey,
  supabaseUrl,
} from './config.ts';

export { isSupabaseConfigured };

let browserClient: SupabaseClient<Database> | null = null;
let cachedAccessToken: string | null = null;
let authListenerBound = false;
let pendingSessionPromise: Promise<string | null> | null = null;

/**
 * Sets or clears the cached browser access token synchronously after login/refresh.
 */
export function setCachedBrowserAccessToken(token: string | null): void {
  cachedAccessToken = token && token.trim() ? token.trim() : null;
}

/**
 * Clears any in-memory access token cache and pending session lookups on logout.
 */
export function clearBrowserAuthCache(): void {
  cachedAccessToken = null;
  pendingSessionPromise = null;
}

/**
 * Immediately expires all Supabase auth cookies (`sb-*`) on the client so
 * sign-out cannot stall if browser Web Locks delay `supabase.auth.signOut()`.
 */
export function clearSupabaseAuthCookiesClient(): void {
  if (typeof document === 'undefined') return;
  try {
    const cookies = document.cookie ? document.cookie.split(';') : [];
    for (const rawCookie of cookies) {
      const eqIdx = rawCookie.indexOf('=');
      const name = (eqIdx >= 0 ? rawCookie.slice(0, eqIdx) : rawCookie).trim();
      if (!name || !name.startsWith('sb-')) continue;
      document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
    }
  } catch {
    // Ignore cookie access errors in restricted frames
  }
}

/**
 * Returns a cookie-backed SSR browser client when Supabase env vars are present.
 */
export function getSupabaseClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!browserClient) {
    browserClient = createBrowserClient<Database>(supabaseUrl, supabasePublicKey);
  }
  if (!authListenerBound && typeof window !== 'undefined') {
    authListenerBound = true;
    browserClient.auth.onAuthStateChange((_event, session) => {
      cachedAccessToken = session?.access_token ?? null;
    });
  }
  return browserClient;
}

/**
 * Resolves the active Supabase access token in the browser so same-origin
 * /api/* proxy requests carry both SSR cookies and Authorization Bearer JWT.
 * Concurrent calls share one in-flight `getSession()` request.
 */
export async function getBrowserAuthHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  if (!client) return {};
  if (cachedAccessToken) {
    return { Authorization: `Bearer ${cachedAccessToken}` };
  }
  if (!pendingSessionPromise) {
    pendingSessionPromise = client.auth
      .getSession()
      .then(({ data: { session } }) => {
        cachedAccessToken = session?.access_token ?? null;
        return cachedAccessToken;
      })
      .catch(() => null)
      .finally(() => {
        pendingSessionPromise = null;
      });
  }
  const token = await pendingSessionPromise;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
