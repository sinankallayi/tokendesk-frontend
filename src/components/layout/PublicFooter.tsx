import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { BrandMark } from './BrandMark';

export function PublicFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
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

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
              Patient Experience
            </h4>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>
                <Link href="/book" className="hover:text-teal-700 transition-colors">
                  Book Doctor Token
                </Link>
              </li>
              <li>
                <Link href="/status" className="hover:text-teal-700 transition-colors">
                  Live Queue Tracker
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-teal-700 transition-colors">
                  Patient OTP Login
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-3">
              Clinic Operations
            </h4>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>
                <Link
                  href="/register-clinic"
                  className="hover:text-teal-700 transition-colors"
                >
                  Register Your Clinic
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard"
                  className="hover:text-teal-700 transition-colors"
                >
                  Admin Queue Dashboard
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard/doctors"
                  className="hover:text-teal-700 transition-colors"
                >
                  Doctor Management
                </Link>
              </li>
              <li>
                <Link
                  href="/dashboard/sessions"
                  className="hover:text-teal-700 transition-colors"
                >
                  OPD Session Config
                </Link>
              </li>
            </ul>
          </div>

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
          <p>Responsive Clinical UI · Demo State Synced Locally</p>
        </div>
      </div>
    </footer>
  );
}
