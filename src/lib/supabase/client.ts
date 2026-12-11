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
let signingOutUntil = 0;
let otpVerifyInFlight = false;

/**
 * Tracks when OTP verification is actively finalizing a session so
 * `onAuthStateChange('SIGNED_IN')` does not run a duplicate profile fetch.
 */
export function setOtpVerifyInFlight(active: boolean): void {
  otpVerifyInFlight = active;
}

/**
 * Returns true while `verifyOtp` is actively completing on the client.
 */
export function isOtpVerifyInFlight(): boolean {
  return otpVerifyInFlight;
}

/**
 * Marks a short sign-out window so late auth events or background refreshes
 * cannot resurrect a logged-out user session on the client.
 */
export function markSigningOut(durationMs = 2500): void {
  signingOutUntil = Date.now() + Math.max(0, durationMs);
}

/**
 * Clears the active sign-out window flag once a fresh sign-in succeeds.
 */
export function clearSigningOutFlag(): void {
  signingOutUntil = 0;
}

/**
 * Returns true while the client is inside an active sign-out transition.
 */
export function isSigningOutNow(): boolean {
  return Date.now() < signingOutUntil;
}

/**
 * Sets or clears the cached browser access token synchronously after login/refresh.
 */
export function setCachedBrowserAccessToken(token: string | null): void {
  const normalized = token && token.trim() ? token.trim() : null;
  if (normalized) {
    clearSigningOutFlag();
  }
  cachedAccessToken = normalized;
}

/**
 * Clears any in-memory access token cache and pending session lookups on logout.
 */
export function clearBrowserAuthCache(): void {
  cachedAccessToken = null;
  pendingSessionPromise = null;
}

/**
 * Immediately expires all Supabase auth cookies (`sb-*`) and browser storage
 * keys on the client so sign-out cannot stall or leave a stale session behind.
 */
export function clearSupabaseAuthCookiesClient(): void {
  if (typeof document !== 'undefined') {
    try {
      const cookies = document.cookie ? document.cookie.split(';') : [];
      const isHttps =
        typeof window !== 'undefined' && window.location.protocol === 'https:';
      for (const rawCookie of cookies) {
        const eqIdx = rawCookie.indexOf('=');
        const name = (eqIdx >= 0 ? rawCookie.slice(0, eqIdx) : rawCookie).trim();
        if (!name || !name.startsWith('sb-')) continue;
        document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
        if (isHttps) {
          document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax; Secure`;
        }
      }
    } catch {
      // Ignore cookie access errors in restricted frames
    }
  }

  if (typeof window !== 'undefined') {
    for (const storageKind of ['localStorage', 'sessionStorage'] as const) {
      try {
        const store = window[storageKind];
        const keysToRemove: string[] = [];
        for (let i = 0; i < store.length; i += 1) {
          const key = store.key(i);
          if (key && key.startsWith('sb-')) {
            keysToRemove.push(key);
          }
        }
        for (const key of keysToRemove) {
          store.removeItem(key);
        }
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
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
    browserClient.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        cachedAccessToken = null;
        return;
      }
      if (isSigningOutNow() && event !== 'SIGNED_IN') {
        return;
      }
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
  if (isSigningOutNow()) return {};
  const client = getSupabaseClient();
  if (!client) return {};
  if (cachedAccessToken) {
    return { Authorization: `Bearer ${cachedAccessToken}` };
  }
  if (!pendingSessionPromise) {
    pendingSessionPromise = client.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (isSigningOutNow()) return null;
        cachedAccessToken = session?.access_token ?? null;
        return cachedAccessToken;
      })
      .catch(() => null)
      .finally(() => {
        pendingSessionPromise = null;
      });
  }
  const token = await pendingSessionPromise;
  return token && !isSigningOutNow() ? { Authorization: `Bearer ${token}` } : {};
}
