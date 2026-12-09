import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { Skeleton } from '@/components/ui/Skeleton';
import { REGISTER_CLINIC_LOGIN_HREF } from '@/lib/clinics/clinic-approval';
import { getServerAuthenticatedProfile } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import RegisterClinicClient from './RegisterClinicClient';

async function RegisterClinicWithSession() {
  const initialUser = await getServerAuthenticatedProfile();

  // Login-first: in live mode only authenticated users may open registration.
  // Guests are sent to OTP login and returned here via `next`.
  const useLiveAuth =
    isSupabaseConfigured && process.env.NEXT_PUBLIC_USE_MOCK_DATA !== 'true';
  if (useLiveAuth && !initialUser) {
    redirect(REGISTER_CLINIC_LOGIN_HREF);
  }
  return (
    <>
      <PublicNavbar initialUser={initialUser} />
      <RegisterClinicClient initialUser={initialUser} />
    </>
  );
}

export default function RegisterClinicPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <Suspense
        fallback={
          <>
            <div className="h-16 shrink-0 border-b border-slate-200/80 bg-white px-4 sm:px-6 lg:px-8">
              <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between">
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-9 w-24 rounded-xl" />
              </div>
            </div>
            <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
              <Skeleton className="h-96 w-full rounded-3xl" />
            </main>
          </>
        }
      >
        <RegisterClinicWithSession />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
