import { getSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { mapSupabaseAuthError, type AuthErrorKind } from '@/lib/auth/errors';
import { normalizeMobileNumber } from '@/lib/auth/phone';
import {
  activateApprovedClinicRequest,
  claimApprovedGuestApplicationRequest,
  fetchMyClinicApplications,
  isClinicAwaitingOtpActivation,
} from '@/lib/clinics/clinic-approval';
import type { Profile } from '@/types/database';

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

export interface SendOtpResult {
  sent: boolean;
  mode: 'supabase' | 'mock';
  error?: string;
  errorKind?: AuthErrorKind;
}

export interface VerifyOtpResult {
  verified: boolean;
  mode: 'supabase' | 'mock';
  profile?: Profile | null;
  error?: string;
  errorKind?: AuthErrorKind;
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
        return {
          sent: false,
          mode: 'supabase',
          error: mapped.message,
          errorKind: mapped.kind,
        };
      }

      return { sent: true, mode: 'supabase' };
    }

    return { sent: true, mode: 'mock' };
  },

  async verifyOtp(params: {
    channel: 'phone' | 'email';
    destination: string;
    token: string;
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

      const { data: profileRow, error: profileErr } = await supabase
        .from('profiles')
        .select('id, full_name, mobile_number, role, created_at')
        .eq('id', data.user.id)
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
        data.user.phone ?? params.destination,
        data.user.email ?? ''
      );

      if (profile.role !== 'super_admin') {
        try {
          const myApplications = await fetchMyClinicApplications();
          const unclaimedApprovedApp = myApplications.find(
            (item) =>
              item.record_type === 'application' &&
              item.approval_status === 'approved' &&
              !item.claimed_clinic_id
          );
          if (unclaimedApprovedApp) {
            await claimApprovedGuestApplicationRequest(unclaimedApprovedApp.id);
            const refreshedProfile = await this.fetchCurrentProfile();
            if (refreshedProfile) {
              profile = refreshedProfile;
            }
          } else {
            const awaitingActivationClinic = myApplications.find(
              (item) =>
                item.record_type !== 'application' &&
                isClinicAwaitingOtpActivation(item)
            );
            if (awaitingActivationClinic) {
              await activateApprovedClinicRequest(awaitingActivationClinic.id);
              const refreshedProfile = await this.fetchCurrentProfile();
              if (refreshedProfile) {
                profile = refreshedProfile;
              }
            }
          }
        } catch {
          // Non-blocking: keep verified profile if clinic claim/activation is unavailable
        }
      }

      return {
        verified: true,
        mode: 'supabase',
        profile,
      };
    }

    return {
      verified: params.token.trim().length === 6,
      mode: 'mock',
    };
  },

  async fetchCurrentProfile(): Promise<Profile | null> {
    const supabase = getSupabaseClient();
    if (useMockMode || !supabase) {
      return null;
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return null;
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

    return { verified: true };
  },

  async signOut(): Promise<{ ok: boolean; error?: string }> {
    const supabase = getSupabaseClient();
    if (!useMockMode && supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return { ok: false, error: error.message };
      }
    }
    return { ok: true };
  },
};
