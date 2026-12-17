import { PublicFooter } from '@/components/layout/PublicFooter';
import PatientStatusClient from './PatientStatusClient';

export default function PatientStatusPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#EEF2F6]">
      <PatientStatusClient />
      <PublicFooter />
    </div>
  );
}
