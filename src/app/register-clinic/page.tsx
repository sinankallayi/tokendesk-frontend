import { Suspense } from 'react';
import { io } from 'next/cache';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Skeleton } from '@/components/ui/Skeleton';
import { getServerAuthenticatedProfile } from '@/lib/supabase/server';
import RegisterClinicClient from './RegisterClinicClient';

async function RegisterClinicWithSession() {
  await io();
  const initialUser = await getServerAuthenticatedProfile();

  return <RegisterClinicClient initialUser={initialUser} />;
}

export default function RegisterClinicPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">
      <Suspense
        fallback={
          <main className="flex-1 mx-auto max-w-6xl w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
            <Skeleton className="h-96 w-full rounded-3xl" />
          </main>
        }
      >
        <RegisterClinicWithSession />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
