import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { SuperAdminDashboardClient } from '@/components/super-admin/SuperAdminDashboardClient';
import { DashboardShellSkeleton } from '@/components/ui/Skeleton';

export const instant = false;

async function ApprovalsRedirectGate() {
  await connection();

  const useLiveAuth =
    isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true';

  if (useLiveAuth) {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect('/login?next=/super-admin');
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profile?.role === 'super_admin') {
      redirect('/super-admin');
    }
  }

  return <SuperAdminDashboardClient />;
}

export default function DashboardApprovalsPage() {
  return (
    <Suspense fallback={<DashboardShellSkeleton />}>
      <ApprovalsRedirectGate />
    </Suspense>
  );
}
