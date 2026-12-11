import type { SupabaseClient } from '@supabase/supabase-js';
import {
  clearBrowserAuthCache,
  clearSigningOutFlag,
  clearSupabaseAuthCookiesClient,
  getBrowserAuthHeaders,
  getSupabaseClient,
  isSigningOutNow,
  isSupabaseConfigured,
  markSigningOut,
  setCachedBrowserAccessToken,
  setOtpVerifyInFlight,
} from '@/lib/supabase/client';
import { mapSupabaseAuthError, type AuthErrorKind } from '@/lib/auth/errors';
import { normalizeMobileNumber } from '@/lib/auth/phone';
import { claimApprovedGuestApplicationRequest } from '@/lib/clinics/clinic-approval';
import { isDashboardRole, type Profile } from '@/types/database';

const useMockMode =
  !isSupabaseConfigured || process.env.NEXT_PUBLIC_USE_MOCK_DATA === 'true';

export interface ClinicOnboardingSessionCheck {
  status: 'authenticated' | 'unauthenticated' | 'error';
  profile?: Profile;
  message?: string;
}

export interface ClinicActivationOtpSendResult {
  sent: boolean;
  channelType?: 'sms' | 'phone_change';
  normalizedPhone?: string;
  error?: string;
  errorKind?: AuthErrorKind;
}

export interface ClinicActivationOtpVerifyResult {
  verified: boolean;
  error?: string;
  errorKind?: AuthErrorKind;
}

export type OtpAuthFlow = 'supabase_otp' | 'applicant_test_otp';

export interface SendOtpResult {
  sent: boolean;
  mode: 'supabase' | 'mock';
  authFlow?: OtpAuthFlow;
  error?: string;
  errorKind?: AuthErrorKind;
}

export interface VerifyOtpResult {
  verified: boolean;
  mode: 'supabase' | 'mock';
  profile?: Profile | null;
  hasClinicApplication?: boolean;
  error?: string;
  errorKind?: AuthErrorKind;
}

function extractTestOtpErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as Record<string, unknown>;
  if (typeof record.error === 'string' && record.error.trim()) return record.error;
  if (record.error && typeof record.error === 'object') {
    const nested = (record.error as Record<string, unknown>).message;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  return fallback;
}

function extractSessionTokens(
  payload: unknown
): { accessToken: string; refreshToken: string } | null {
  if (!payload || typeof payload !== 'object') return null;
  const root = payload as Record<string, unknown>;
  const candidates: Array<Record<string, unknown> | undefined> = [
    root,
    root.session as Record<string, unknown> | undefined,
    root.data as Record<string, unknown> | undefined,
    (root.data as Record<string, unknown> | undefined)?.session as
      | Record<string, unknown>
      | undefined,
  ];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const access = candidate.access_token;
    const refresh = candidate.refresh_token;
    if (typeof access === 'string' && access && typeof refresh === 'string' && refresh) {
      return { accessToken: access, refreshToken: refresh };
    }
  }
  return null;
}

function mapDbProfileToUiProfile(
  row: {
    id: string;
    full_name: string;
    mobile_number: string | null;
    role: Profile['role'];
    created_at: string | null;
  },
  fallbackPhone = '',
  fallbackEmail = ''
): Profile {
  const phone = row.mobile_number ?? fallbackPhone;
  return {
    id: row.id,
    full_name: row.full_name,
    mobile_number: row.mobile_number,
    phone,
    email: fallbackEmail,
    role: row.role,
    clinic_id: null,
    created_at: row.created_at ?? '',
  };
}

/**
 * Service boundary between the Next.js UI and Supabase Auth.
 * Clinic/team data access lives in `@/lib/clinics/clinic-team` (backend APIs)
 * and `@/lib/bookings/*`; there is intentionally no mock fallback here in
 * live mode.
 */
export const dataService = {
  isMockMode(): boolean {
    return useMockMode;
  },

  // Supabase Auth: Phone OTP (strictly fails closed in live mode; no silent mock fallback)
  async sendOtp(params: {
    channel: 'phone' | 'email';
    destination: string;
    shouldCreateUser?: boolean;
    fullName?: string;
  }): Promise<SendOtpResult> {
    const supabase = getSupabaseClient();

    if (!useMockMode && supabase) {
      if (params.channel !== 'phone') {
        return {
          sent: false,
          mode: 'supabase',
          error: 'Only mobile OTP authentication is enabled.',
          errorKind: 'provider_disabled',
        };
      }

      const { error } = await supabase.auth.signInWithOtp({
        phone: params.destination,
        options: {
          shouldCreateUser: params.shouldCreateUser ?? false,
          ...(params.shouldCreateUser && params.fullName
            ? { data: { full_name: params.fullName.trim() } }
            : {}),
        },
      });

      if (error) {
        const mapped = mapSupabaseAuthError(error, 'send_otp');

        if (mapped.kind === 'test_mode_only') {
          try {
            const testOtpRes = await fetch('/api/auth/applicant-test-otp/send', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ phone: params.destination }),
            });
            if (testOtpRes.ok) {
              return {
                sent: true,
                mode: 'supabase',
                authFlow: 'applicant_test_otp',
              };
            }
          } catch {
            // Fall through cleanly to the mapped Supabase error below
          }
        }

        return {
          sent: false,
          mode: 'supabase',
          error: mapped.message,
          errorKind: mapped.kind,
        };
      }

      return { sent: true, mode: 'supabase', authFlow: 'supabase_otp' };
    }

    return { sent: true, mode: 'mock' };
  },

  async verifyOtp(params: {
    channel: 'phone' | 'email';
    destination: string;
    token: string;
    authFlow?: OtpAuthFlow;
  }): Promise<VerifyOtpResult> {
    const supabase = getSupabaseClient();

    if (!useMockMode && supabase) {
      if (params.channel !== 'phone') {
        return {
          verified: false,
          mode: 'supabase',
          error: 'Only mobile OTP authentication is enabled.',
          errorKind: 'provider_disabled',
        };
      }

      setOtpVerifyInFlight(true);
      try {
        let verifiedSession = null as {
          access_token?: string;
          user: { id: string; phone?: string; email?: string };
        } | null;

        if (params.authFlow === 'applicant_test_otp') {
          let verifyPayload: unknown = null;
          let verifyRes: Response;
          try {
            verifyRes = await fetch('/api/auth/applicant-test-otp/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                phone: params.destination,
                token: params.token,
              }),
            });
            verifyPayload = await verifyRes.json().catch(() => null);
          } catch {
            return {
              verified: false,
              mode: 'supabase',
              error: 'Unable to reach applicant OTP verification service. Please try again.',
              errorKind: 'network',
            };
          }

          const tokens = extractSessionTokens(verifyPayload);
          if (!verifyRes.ok || !tokens) {
            return {
              verified: false,
              mode: 'supabase',
              error: extractTestOtpErrorMessage(
                verifyPayload,
                'Invalid or unavailable test OTP code. Please try again.'
              ),
              errorKind: 'invalid_otp',
            };
          }

          const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
            access_token: tokens.accessToken,
            refresh_token: tokens.refreshToken,
          });

          if (sessionErr || !sessionData.session || !sessionData.user) {
            const mapped = sessionErr
              ? mapSupabaseAuthError(sessionErr, 'verify_otp')
              : null;
            return {
              verified: false,
              mode: 'supabase',
              error: mapped?.message ?? 'Verification did not return an active session.',
              errorKind: mapped?.kind ?? 'unknown',
            };
          }

          setCachedBrowserAccessToken(sessionData.session.access_token);
          verifiedSession = {
            access_token: sessionData.session.access_token,
            user: sessionData.user,
          };
        } else {
          const { data, error } = await supabase.auth.verifyOtp({
            phone: params.destination,
            token: params.token,
            type: 'sms',
          });

          if (error) {
            const mapped = mapSupabaseAuthError(error, 'verify_otp');
            return {
              verified: false,
              mode: 'supabase',
              error: mapped.message,
              errorKind: mapped.kind,
            };
          }

          if (!data.session || !data.user) {
            return {
              verified: false,
              mode: 'supabase',
              error: 'Verification did not return an active session.',
              errorKind: 'unknown',
            };
          }

          setCachedBrowserAccessToken(data.session.access_token);
          verifiedSession = {
            access_token: data.session.access_token,
            user: data.user,
          };
        }

        const { data: profileRow, error: profileErr } = await supabase
          .from('profiles')
          .select('id, full_name, mobile_number, role, created_at')
          .eq('id', verifiedSession.user.id)
          .single();

        if (profileErr || !profileRow) {
          return {
            verified: false,
            mode: 'supabase',
            error: 'Account verified, but user profile could not be loaded.',
            errorKind: 'unknown',
          };
        }

        let profile = mapDbProfileToUiProfile(
          profileRow,
          verifiedSession.user.phone ?? params.destination,
          verifiedSession.user.email ?? ''
        );

        let hasClinicApplication = false;

        // Dashboard roles and Super Admins already have a direct destination;
        // only normal users check Supabase clinic_applications so login never stalls.
        if (profile.role !== 'super_admin' && !isDashboardRole(profile.role)) {
          try {
            const untypedSupabase = supabase as unknown as SupabaseClient;
            const { data: appRows } = await untypedSupabase
              .from('clinic_applications')
              .select('id, status, claimed_clinic_id')
              .is('archived_at', null)
              .limit(5);

            const applications = Array.isArray(appRows)
              ? (appRows as Array<{
                  id: string;
                  status?: string | null;
                  claimed_clinic_id?: string | null;
                }>)
              : [];
            hasClinicApplication = applications.length > 0;

            const unclaimedApprovedApp = applications.find(
              (item) => item.status === 'approved' && !item.claimed_clinic_id
            );
            if (unclaimedApprovedApp) {
              await claimApprovedGuestApplicationRequest(unclaimedApprovedApp.id);
              const refreshedProfile = await this.fetchCurrentProfile();
              if (refreshedProfile) {
                profile = refreshedProfile;
              }
            }
          } catch {
            // Non-blocking: keep verified profile if clinic claim lookup is unavailable
          }
        }

        return {
          verified: true,
          mode: 'supabase',
          profile,
          hasClinicApplication,
        };
      } finally {
        setOtpVerifyInFlight(false);
      }
    }

    return {
      verified: params.token.trim().length === 6,
      mode: 'mock',
    };
  },

  async fetchCurrentProfile(): Promise<Profile | null> {
    if (isSigningOutNow()) {
      return null;
    }
    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return null;
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    const user = session?.user ?? null;
    if (sessionError || !user || isSigningOutNow()) {
      return null;
    }

    if (session?.access_token) {
      setCachedBrowserAccessToken(session.access_token);
    }

    const { data: profileRow, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name, mobile_number, role, created_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profileRow) {
      return null;
    }

    return mapDbProfileToUiProfile(
      profileRow,
      user.phone ?? '',
      user.email ?? ''
    );
  },

  async verifyClinicOnboardingSession(): Promise<ClinicOnboardingSessionCheck> {
    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return {
        status: 'error',
        message: 'Supabase authentication is not configured in this environment.',
      };
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        status: 'unauthenticated',
        message:
          'Please sign in to submit your clinic application. Mobile OTP verification is not required until after Super Admin approval.',
      };
    }

    const { data: profileRow, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name, mobile_number, role, created_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profileRow) {
      return {
        status: 'error',
        message:
          'Your session is active, but your account profile could not be loaded. Refresh the page and try again.',
      };
    }

    return {
      status: 'authenticated',
      profile: mapDbProfileToUiProfile(
        profileRow,
        user.phone ?? '',
        user.email ?? ''
      ),
    };
  },

  async sendClinicAdminActivationOtp(
    adminMobile: string
  ): Promise<ClinicActivationOtpSendResult> {
    const normalized = normalizeMobileNumber(adminMobile, '+91');
    if (!normalized.ok) {
      return { sent: false, error: normalized.error };
    }

    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return {
        sent: true,
        channelType: 'sms',
        normalizedPhone: normalized.e164,
      };
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return {
        sent: false,
        error: 'Sign in with your applicant account before verifying the admin OTP.',
      };
    }

    const userPhoneDigits = (user.phone ?? '').replace(/\D/g, '');
    const targetDigits = normalized.e164.replace(/\D/g, '');
    const matchesExistingPhone =
      Boolean(userPhoneDigits) && userPhoneDigits === targetDigits;

    if (matchesExistingPhone) {
      const { error } = await supabase.auth.signInWithOtp({
        phone: normalized.e164,
        options: { shouldCreateUser: false },
      });
      if (error) {
        const mapped = mapSupabaseAuthError(error, 'send_otp');
        return { sent: false, error: mapped.message, errorKind: mapped.kind };
      }
      return {
        sent: true,
        channelType: 'sms',
        normalizedPhone: normalized.e164,
      };
    }

    const { error } = await supabase.auth.updateUser({
      phone: normalized.e164,
    });
    if (error) {
      const mapped = mapSupabaseAuthError(error, 'send_otp');
      return { sent: false, error: mapped.message, errorKind: mapped.kind };
    }

    return {
      sent: true,
      channelType: 'phone_change',
      normalizedPhone: normalized.e164,
    };
  },

  async verifyClinicAdminActivationOtp(params: {
    adminMobile: string;
    token: string;
    channelType: 'sms' | 'phone_change';
  }): Promise<ClinicActivationOtpVerifyResult> {
    const normalized = normalizeMobileNumber(params.adminMobile, '+91');
    if (!normalized.ok) {
      return { verified: false, error: normalized.error };
    }

    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return { verified: params.token.trim().length === 6 };
    }

    const { error } = await supabase.auth.verifyOtp({
      phone: normalized.e164,
      token: params.token.trim(),
      type: params.channelType,
    });

    if (error) {
      const mapped = mapSupabaseAuthError(error, 'verify_otp');
      return {
        verified: false,
        error: mapped.message,
        errorKind: mapped.kind,
      };
    }

    clearSigningOutFlag();
    return { verified: true };
  },

  async sendGuestClinicApplicationOtp(params: {
    adminMobile: string;
    adminFullName?: string;
  }): Promise<ClinicActivationOtpSendResult> {
    const normalized = normalizeMobileNumber(params.adminMobile, '+91');
    if (!normalized.ok) {
      return { sent: false, error: normalized.error };
    }

    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return { sent: true, channelType: 'sms', normalizedPhone: normalized.e164 };
    }

    const { error } = await supabase.auth.signInWithOtp({
      phone: normalized.e164,
      options: {
        shouldCreateUser: true,
        ...(params.adminFullName?.trim()
          ? { data: { full_name: params.adminFullName.trim() } }
          : {}),
      },
    });

    if (error) {
      const mapped = mapSupabaseAuthError(error, 'send_otp');
      return { sent: false, error: mapped.message, errorKind: mapped.kind };
    }

    return { sent: true, channelType: 'sms', normalizedPhone: normalized.e164 };
  },

  async verifyGuestClinicApplicationOtp(params: {
    adminMobile: string;
    token: string;
  }): Promise<ClinicActivationOtpVerifyResult> {
    const normalized = normalizeMobileNumber(params.adminMobile, '+91');
    if (!normalized.ok) {
      return { verified: false, error: normalized.error };
    }

    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return { verified: params.token.trim().length === 6 };
    }

    const { error } = await supabase.auth.verifyOtp({
      phone: normalized.e164,
      token: params.token.trim(),
      type: 'sms',
    });

    if (error) {
      const mapped = mapSupabaseAuthError(error, 'verify_otp');
      return { verified: false, error: mapped.message, errorKind: mapped.kind };
    }

    clearSigningOutFlag();
    return { verified: true };
  },

  async signOut(): Promise<{ ok: boolean; error?: string }> {
    const supabase = getSupabaseClient();
    const capturedHeaders =
      !useMockMode && supabase
        ? await Promise.race([
            getBrowserAuthHeaders().catch(() => ({} as Record<string, string>)),
            new Promise<Record<string, string>>((resolve) =>
              setTimeout(() => resolve({}), 150)
            ),
          ])
        : ({} as Record<string, string>);

    markSigningOut();
    clearBrowserAuthCache();
    clearSupabaseAuthCookiesClient();

    try {
      if (!useMockMode && supabase) {
        const tasks: Array<Promise<unknown>> = [
          Promise.race([
            supabase.auth.signOut({ scope: 'local' }).catch(() => null),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
          ]),
        ];

        if (typeof fetch === 'function') {
          tasks.push(
            (async () => {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 1200);
              try {
                await fetch('/auth/signout', {
                  method: 'POST',
                  credentials: 'include',
                  headers: {
                    Accept: 'application/json',
                    'x-tokendesk-signout': '1',
                    ...capturedHeaders,
                  },
                  signal: controller.signal,
                });
              } catch {
                // Bounded timeout: cookies were already expired on client above.
              } finally {
                clearTimeout(timer);
              }
            })()
          );
        }

        await Promise.allSettled(tasks);
      }
    } finally {
      clearBrowserAuthCache();
      clearSupabaseAuthCookiesClient();
    }

    return { ok: true };
  },
};
