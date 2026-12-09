import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isDashboardRole, type Profile } from '@/types/database';
import { DashboardShellSkeleton } from '@/components/ui/Skeleton';
import { io } from 'next/cache';

// The auth gate needs request-time Supabase state, so this segment cannot be
// fully prerendered for instant navigation.
export const instant = false;

async function DashboardAuthGate({ children }: { children: React.ReactNode }) {
  await io();

  const useLiveAuth =
    isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true';

  if (!useLiveAuth) {
    return <DashboardShell>{children}</DashboardShell>;
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect('/login?next=/clinicdashboard');
  }

  const { data: profileRow, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, mobile_number, role, created_at')
    .eq('id', user.id)
    .single();

  if (profileError || !profileRow) {
    redirect('/login');
  }

  // Normal users ('user') stay on the main public site rather than clinic dashboard.
  if (!isDashboardRole(profileRow.role)) {
    redirect('/');
  }

  const initialUser: Profile = {
    id: profileRow.id,
    full_name: profileRow.full_name,
    mobile_number: profileRow.mobile_number,
    phone: profileRow.mobile_number ?? user.phone ?? '',
    email: user.email ?? '',
    role: profileRow.role,
    clinic_id: null,
    created_at: profileRow.created_at ?? '',
  };

  return <DashboardShell initialUser={initialUser}>{children}</DashboardShell>;
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={<DashboardShellSkeleton />}
    >
      <DashboardAuthGate>{children}</DashboardAuthGate>
    </Suspense>
  );
}
