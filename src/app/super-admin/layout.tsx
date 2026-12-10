import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { SuperAdminShell } from '@/components/super-admin/SuperAdminShell';
import { DashboardShellSkeleton } from '@/components/ui/Skeleton';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isDashboardRole, type Profile } from '@/types/database';

export const instant = false;

async function SuperAdminAuthGate({ children }: { children: React.ReactNode }) {
  await connection();

  const useLiveAuth =
    isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true';

  if (!useLiveAuth) {
    redirect('/login?next=/super-admin');
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect('/login?next=/super-admin');
  }

  const { data: profileRow, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, mobile_number, role, created_at')
    .eq('id', user.id)
    .single();

  if (profileError || !profileRow) {
    redirect('/login');
  }

  if (profileRow.role !== 'super_admin') {
    if (!isDashboardRole(profileRow.role)) {
      redirect('/');
    }
    redirect('/clinicdashboard');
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

  return <SuperAdminShell initialUser={initialUser}>{children}</SuperAdminShell>;
}

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardShellSkeleton />}>
      <SuperAdminAuthGate>{children}</SuperAdminAuthGate>
    </Suspense>
  );
}
