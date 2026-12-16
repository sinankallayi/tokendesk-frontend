'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  LogIn,
  LogOut,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { getUserMobileDisplay } from '@/lib/navigation/nav-config';
import { dataService } from '@/lib/services/dataService';
import { getSupabaseClient } from '@/lib/supabase/client';
import { formatRoleLabel, isDashboardRole, type Profile } from '@/types/database';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import { PublicFooter } from '@/components/layout/PublicFooter';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/ToastProvider';
import { Skeleton } from '@/components/ui/Skeleton';

export default function ProfilePage() {
  const router = useRouter();
  const { currentUser, loginUser, logoutUser } = useAppState();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(currentUser);
  const [fullName, setFullName] = useState(currentUser?.full_name ?? '');
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const fetched = await dataService.fetchCurrentProfile();
        if (!active) return;
        const resolved = fetched ?? currentUser;
        setProfile(resolved);
        setFullName(resolved?.full_name ?? '');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProfile();
    return () => {
      active = false;
    };
  }, [currentUser]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const trimmed = fullName.trim();
    if (trimmed.length < 2) {
      showToast({
        variant: 'warning',
        title: 'Invalid Name',
        description: 'Full name must be at least 2 characters.',
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      // Role cannot be updated by end users (enforced by trg_protect_profile_role in PostgreSQL).
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: trimmed })
        .eq('id', profile.id);

      if (error) {
        showToast({
          variant: 'warning',
          title: 'Update Failed',
          description: error.message,
        });
        return;
      }

      const updated: Profile = { ...profile, full_name: trimmed };
      setProfile(updated);
      loginUser(updated);
      showToast({
        variant: 'success',
        title: 'Profile Updated',
        description: 'Your account name has been saved.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await dataService.signOut();
      logoutUser();
      router.replace('/login');
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          if (window.location.pathname !== '/login') {
            window.location.replace('/login');
          }
        }, 1500);
      }
    } catch {
      if (typeof window !== 'undefined') {
        window.location.replace('/login');
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#EEF2F6]">
      <PublicNavbar />

      <main className="flex-1 mx-auto max-w-3xl w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-6">
        {loading ? (
          <Card>
            <CardContent className="space-y-6 p-6 sm:p-8" role="status" aria-label="Loading profile">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-72 max-w-full" />
              <div className="grid gap-5 sm:grid-cols-2">
                <Skeleton className="h-16 rounded-xl" />
                <Skeleton className="h-16 rounded-xl" />
              </div>
              <Skeleton className="h-11 w-36 rounded-xl" />
              <span className="sr-only">Loading your profile</span>
            </CardContent>
          </Card>
        ) : !profile ? (
          <Card>
            <CardContent className="p-8 sm:p-10 text-center space-y-4">
              <LogIn className="h-9 w-9 text-teal-600 mx-auto" />
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-slate-900">
                  Sign in to manage your profile
                </h1>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Verify your mobile number via OTP to view your account details.
                </p>
              </div>
              <Link href="/login">
                <Button>Sign In with Mobile OTP</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-11 w-11 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <User className="h-5 w-5" />
                </span>
                <div>
                  <CardTitle>{profile.full_name || 'Account'}</CardTitle>
                  <p className="text-xs text-slate-500 font-mono-token mt-0.5">
                    {getUserMobileDisplay(profile)}
                  </p>
                </div>
              </div>
              <Badge variant="teal" dot>
                {formatRoleLabel(profile.role)}
              </Badge>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-teal-600" />
                    Verified Mobile Number
                  </p>
                  <p className="font-mono-token text-sm font-bold text-slate-900">
                    {getUserMobileDisplay(profile)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                    Account Role (Read-Only)
                  </p>
                  <p className="text-sm font-bold text-slate-900">
                    {formatRoleLabel(profile.role)}
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveName} className="space-y-4">
                <Input
                  label="Full Name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <div className="flex flex-col min-[400px]:flex-row flex-wrap gap-2">
                    <Button
                      type="submit"
                      isLoading={saving}
                      className="w-full min-[400px]:w-auto"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    >
                      Save Name
                    </Button>
                    {isDashboardRole(profile.role) ? (
                      <Link href="/clinicdashboard" className="w-full min-[400px]:w-auto">
                        <Button variant="outline" className="w-full min-[400px]:w-auto">
                          Back to Clinic Portal
                        </Button>
                      </Link>
                    ) : (
                      <Link href="/status" className="w-full min-[400px]:w-auto">
                        <Button variant="outline" className="w-full min-[400px]:w-auto">
                          View My Queue
                        </Button>
                      </Link>
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="danger"
                    className="w-full sm:w-auto"
                    isLoading={loggingOut}
                    onClick={handleLogout}
                    leftIcon={<LogOut className="h-4 w-4" />}
                  >
                    Logout
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
