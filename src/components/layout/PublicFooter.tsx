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
      <div className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 py-9 sm:py-12">
        <div className="grid grid-cols-1 gap-x-4 gap-y-7 min-[360px]:grid-cols-2 lg:gap-8 lg:grid-cols-4">
          <div className="space-y-3 min-[360px]:col-span-2 sm:col-span-1">
            <BrandMark />
            <p className="text-sm text-slate-500 leading-relaxed">
              Modern outpatient token booking and real-time queue orchestration
              built for clinics, polyclinics, and specialty care centers.
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 border border-teal-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified Clinic OPD Platform
            </div>
          </div>

          {!isClinicUser && (
            <div>
              <h4 className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-900 mb-3">
                Patient Experience
              </h4>
              <ul className="space-y-1 text-sm text-slate-600 [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center">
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
                    My Queue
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
              <h4 className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-900 mb-3">
                Clinic Operations
              </h4>
              <ul className="space-y-1 text-sm text-slate-600 [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center">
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

          <div className={isPatient ? undefined : "min-[360px]:col-span-2 sm:col-span-1"}>
            <h4 className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-900 mb-3">
              Why TokenDesk
            </h4>
            <p className="text-sm text-slate-500 leading-relaxed">
              Built for clinics, polyclinics, and multi-specialty centers to
              reduce waiting room crowding, streamline daily OPD shifts, and
              keep patients informed in real time.
            </p>
          </div>
        </div>

        <div className="mt-8 sm:mt-10 pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-center sm:text-left text-xs text-slate-500">
          <p>© 2026 TokenDesk Medical SaaS. All rights reserved.</p>
          <p>Privacy-First Patient Queues · Live OPD Tracking</p>
        </div>
      </div>
    </footer>
  );
}
