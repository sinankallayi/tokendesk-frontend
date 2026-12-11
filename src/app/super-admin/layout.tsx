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
  let userId: string | null = null;
  let claimPhone = '';
  let claimEmail = '';
  try {
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const claims = claimsData?.claims as Record<string, unknown> | undefined;
    if (!claimsError && typeof claims?.sub === 'string') {
      userId = claims.sub;
      claimPhone = typeof claims.phone === 'string' ? claims.phone : '';
      claimEmail = typeof claims.email === 'string' ? claims.email : '';
    }
  } catch {
    userId = null;
  }

  if (!userId) {
    redirect('/login?next=/super-admin');
  }

  const { data: profileRow, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, mobile_number, role, created_at')
    .eq('id', userId)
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
    phone: profileRow.mobile_number ?? claimPhone,
    email: claimEmail,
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
