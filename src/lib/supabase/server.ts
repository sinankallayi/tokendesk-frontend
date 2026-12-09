import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database, Profile } from '@/types/database';
import {
  isLiveAuthEnabled,
  supabasePublicKey,
  supabaseUrl,
} from './config.ts';

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(supabaseUrl, supabasePublicKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Server Component; proxy.ts handles cookie refresh.
        }
      },
    },
  });
}

export async function getServerAuthenticatedProfile(): Promise<Profile | null> {
  if (!isLiveAuthEnabled) {
    return null;
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const { data: profileRow, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name, mobile_number, role, created_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profileRow) {
      return null;
    }

    return {
      id: profileRow.id,
      full_name: profileRow.full_name,
      mobile_number: profileRow.mobile_number,
      phone: profileRow.mobile_number ?? user.phone ?? '',
      email: user.email ?? '',
      role: profileRow.role,
      clinic_id: null,
      created_at: profileRow.created_at ?? '',
    };
  } catch {
    return null;
  }
}
