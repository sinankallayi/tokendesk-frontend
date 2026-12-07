'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Building2,
  CalendarPlus,
  LayoutDashboard,
  Menu,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/#features', label: 'Features', icon: Activity },
  { href: '/book', label: 'Book Token', icon: CalendarPlus },
  { href: '/status', label: 'Live Queue', icon: Activity },
  { href: '/dashboard', label: 'Clinic Portal', icon: LayoutDashboard },
];

export function PublicNavbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          <BrandMark />

          <nav className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((item) => {
              const active =
                item.href !== '/#features' && pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors',
                    active
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            <Link href="/login">
              <Button variant="ghost" size="sm">
                Login / OTP
              </Button>
            </Link>
            <Link href="/register-clinic">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Building2 className="h-3.5 w-3.5" />}
              >
                Register Clinic
              </Button>
            </Link>
            <Link href="/book">
              <Button size="sm">Book Token</Button>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 animate-fade-in-up">
          {NAV_LINKS.map((item) => {
            const active =
              item.href !== '/#features' && pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'block rounded-xl px-3.5 py-2.5 text-sm font-semibold',
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-700 hover:bg-slate-50'
                )}
              >
                {item.label}
              </Link>
            );
          })}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
            <Link href="/login" onClick={() => setMobileOpen(false)}>
              <Button variant="outline" className="w-full" size="sm">
                Login / OTP
              </Button>
            </Link>
            <Link href="/register-clinic" onClick={() => setMobileOpen(false)}>
              <Button className="w-full" size="sm">
                Register Clinic
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
