import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DashboardShell } from '@/components/layout/DashboardShell';
import type { BackendClinicRecord } from '@/lib/clinics/clinic-approval';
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

  const isExplicitMock = process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true';
  if (isExplicitMock) {
    return <DashboardShell>{children}</DashboardShell>;
  }

  if (!isSupabaseConfigured) {
    redirect('/login?next=/clinicdashboard');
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
    redirect('/login?next=/clinicdashboard');
  }

  const untypedSupabase = supabase as unknown as SupabaseClient;

  // Fetch profile and clinic rows in parallel so Clinic Owner navigation saves a roundtrip.
  const [profileQuery, clinicsQuery] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, mobile_number, role, created_at')
      .eq('id', userId)
      .single(),
    untypedSupabase
      .from('clinics')
      .select(
        'id, clinic_name, owner_id, phone_number, email, address, city, state, is_active, approval_status, rejection_reason, admin_otp_verified, otp_verified_at, created_at'
      )
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
  ]);

  const { data: profileRow, error: profileError } = profileQuery;

  if (profileError || !profileRow) {
    redirect('/login');
  }

  const isClinicRole = isDashboardRole(profileRow.role);

  let initialClinics: BackendClinicRecord[] = [];
  if (isClinicRole && Array.isArray(clinicsQuery.data)) {
    initialClinics = clinicsQuery.data.map((row) => ({
      ...(row as BackendClinicRecord),
      record_type: 'clinic' as const,
    }));
  }

  if (initialClinics.length === 0) {
    const { data: appRows } = await untypedSupabase
      .from('clinic_applications')
      .select(
        'id, clinic_name, clinic_type, registration_number, phone_number, clinic_email, address, city, state, status, rejection_reason, admin_full_name, admin_mobile_number, admin_email, claimed_clinic_id, submitted_at'
      )
      .is('archived_at', null)
      .order('submitted_at', { ascending: false });

    if (Array.isArray(appRows)) {
      initialClinics = appRows.map((row) => {
        const rec = row as Record<string, unknown>;
        return {
          id: String(rec.id ?? ''),
          record_type: 'application' as const,
          clinic_name: String(rec.clinic_name ?? ''),
          clinic_type: (rec.clinic_type as string | null) ?? null,
          registration_number: (rec.registration_number as string | null) ?? null,
          owner_id: profileRow.id,
          phone_number: String(rec.phone_number ?? ''),
          clinic_email: (rec.clinic_email as string | null) ?? null,
          admin_full_name: (rec.admin_full_name as string | null) ?? null,
          admin_mobile_number: (rec.admin_mobile_number as string | null) ?? null,
          admin_email: (rec.admin_email as string | null) ?? null,
          email: (rec.clinic_email as string | null) ?? null,
          address: (rec.address as string | null) ?? null,
          city: (rec.city as string | null) ?? null,
          state: (rec.state as string | null) ?? null,
          is_active: false,
          approval_status: (rec.status as BackendClinicRecord['approval_status']) ?? 'pending',
          rejection_reason: (rec.rejection_reason as string | null) ?? null,
          admin_otp_verified: false,
          claimed_clinic_id: (rec.claimed_clinic_id as string | null) ?? null,
          submitted_at: (rec.submitted_at as string | null) ?? null,
          created_at: String(rec.submitted_at ?? ''),
        };
      });
    }
  }

  // Normal users ('user') stay on the main public site unless they have a clinic application.
  if (!isClinicRole && initialClinics.length === 0) {
    redirect('/');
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

  return (
    <DashboardShell initialUser={initialUser} initialClinics={initialClinics}>
      {children}
    </DashboardShell>
  );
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
