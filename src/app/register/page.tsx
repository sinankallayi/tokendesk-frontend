import React, { Suspense } from 'react';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { OtpAuthScreen } from '@/components/auth/OtpAuthScreen';
import { FormPanelSkeleton } from '@/components/ui/Skeleton';

export default function RegisterPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar />
      <Suspense
        fallback={<div className="flex flex-1 items-center justify-center p-6"><FormPanelSkeleton /></div>}
      >
        <OtpAuthScreen defaultMode="register" />
      </Suspense>
    </div>
  );
}
