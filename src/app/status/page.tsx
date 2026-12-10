import { Suspense } from 'react';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { Skeleton } from '@/components/ui/Skeleton';
import type { Profile } from '@/types/database';
import PatientStatusClient from './PatientStatusClient';

export const instant = false;

async function getInitialUser(): Promise<Profile | null> {
  if (!isSupabaseConfigured || process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true') {
    return null;
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) return null;

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name, mobile_number, role, created_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) return null;

    return {
      id: profile.id,
      full_name: profile.full_name,
      mobile_number: profile.mobile_number,
      phone: profile.mobile_number ?? user.phone ?? '',
      email: user.email ?? '',
      role: profile.role,
      clinic_id: null,
      created_at: profile.created_at ?? '',
    };
  } catch {
    return null;
  }
}

async function StatusNavbar() {
  const initialUser = await getInitialUser();
  return <PublicNavbar initialUser={initialUser} />;
}

export default function PatientStatusPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <Suspense
        fallback={
          <div className="h-16 shrink-0 border-b border-slate-200/80 bg-white px-4 sm:px-6 lg:px-8">
            <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between">
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-9 w-24 rounded-xl" />
            </div>
          </div>
        }
      >
        <StatusNavbar />
      </Suspense>
      <PatientStatusClient />
      <PublicFooter />
    </div>
  );
}
