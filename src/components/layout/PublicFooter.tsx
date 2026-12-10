'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  isClinicPortalViewer,
  resolveNavViewerKind,
} from '@/lib/navigation/nav-config';
import { BrandMark } from './BrandMark';

export function PublicFooter() {
  const { currentUser, isHydrated } = useAppState();
  const viewerKind = resolveNavViewerKind(isHydrated ? currentUser : null);
  const isPatient = viewerKind === 'patient';
  const isClinicUser = isClinicPortalViewer(viewerKind);
  const canManageClinics =
    viewerKind === 'clinic_owner' || viewerKind === 'super_admin' || viewerKind === 'guest';

  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandMark />
            <p className="text-sm text-slate-500 leading-relaxed">
              Modern outpatient token booking and real-time queue orchestration
              built for clinics, polyclinics, and specialty care centers.
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 border border-teal-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              Supabase + PostgreSQL Ready
            </div>
          </div>

          {!isClinicUser && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
                Patient Experience
              </h4>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <Link href="/" className="hover:text-teal-700 transition-colors">
                    Home
                  </Link>
                </li>
                <li>
                  <Link href="/book" className="hover:text-teal-700 transition-colors">
                    Book Token
                  </Link>
                </li>
                <li>
                  <Link href="/status" className="hover:text-teal-700 transition-colors">
                    {isPatient ? 'My Queue' : 'Live Queue'}
                  </Link>
                </li>
                {isPatient ? (
                  <>
                    <li>
                      <Link href="/bookings" className="hover:text-teal-700 transition-colors">
                        My Bookings
                      </Link>
                    </li>
                    <li>
                      <Link href="/profile" className="hover:text-teal-700 transition-colors">
                        Profile
                      </Link>
                    </li>
                  </>
                ) : (
                  <li>
                    <Link href="/login" className="hover:text-teal-700 transition-colors">
                      Patient OTP Login
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          )}

          {!isPatient && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
                Clinic Operations
              </h4>
              <ul className="space-y-2 text-sm text-slate-600">
                {canManageClinics && (
                  <li>
                    <Link
                      href="/register-clinic"
                      className="hover:text-teal-700 transition-colors"
                    >
                      Register Your Clinic
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    href="/clinicdashboard"
                    prefetch={false}
                    className="hover:text-teal-700 transition-colors"
                  >
                    Clinic Portal
                  </Link>
                </li>
                {canManageClinics && (
                  <li>
                    <Link
                      href="/clinicdashboard/doctors"
                      prefetch={false}
                      className="hover:text-teal-700 transition-colors"
                    >
                      Doctor Management
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    href="/clinicdashboard/sessions"
                    prefetch={false}
                    className="hover:text-teal-700 transition-colors"
                  >
                    OPD Session Config
                  </Link>
                </li>
              </ul>
            </div>
          )}

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
              Platform Stack
            </h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Next.js App Router, TypeScript, Tailwind CSS, and Supabase JS
              client mapped cleanly to <code className="text-xs">profiles</code>,{' '}
              <code className="text-xs">clinics</code>, and{' '}
              <code className="text-xs">doctors</code>.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>© 2026 TokenDesk Medical SaaS. All rights reserved.</p>
          <p>Responsive Clinical UI · PostgreSQL RLS Protected</p>
        </div>
      </div>
    </footer>
  );
}
