import React, { Suspense } from 'react';
import { OtpAuthScreen } from '@/components/auth/OtpAuthScreen';
import { FormPanelSkeleton } from '@/components/ui/Skeleton';

export default function LoginPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">
      <Suspense
        fallback={<div className="flex flex-1 items-center justify-center p-6"><FormPanelSkeleton /></div>}
      >
        <OtpAuthScreen defaultNextPath="/bookings" />
      </Suspense>
    </div>
  );
}
