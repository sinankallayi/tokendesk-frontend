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
  return browserClient;
}

/**
 * Resolves the active Supabase access token in the browser so same-origin
 * /api/* proxy requests carry both SSR cookies and Authorization Bearer JWT.
 */
export async function getBrowserAuthHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  if (!client) return {};
  try {
    const {
      data: { session },
    } = await client.auth.getSession();
    if (session?.access_token) {
      return { Authorization: `Bearer ${session.access_token}` };
    }
  } catch {
    // Fall back to cookie-only auth if session lookup fails
  }
  return {};
}
