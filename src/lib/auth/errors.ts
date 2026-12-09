export type AuthErrorKind =
  | 'expired_otp'
  | 'invalid_otp'
  | 'invalid_or_expired_otp'
  | 'user_not_found'
  | 'rate_limited'
  | 'provider_disabled'
  | 'test_mode_only'
  | 'network'
  | 'unknown';

export interface AuthErrorLike {
  message?: string | null;
  code?: string | null;
  status?: number | null;
}

export function mapSupabaseAuthError(
  error: AuthErrorLike | null | undefined,
  context: 'send_otp' | 'verify_otp' = 'verify_otp'
): { kind: AuthErrorKind; message: string } {
  if (!error) {
    return { kind: 'unknown', message: 'Authentication failed. Please try again.' };
  }

  const code = (error.code ?? '').toLowerCase();
  const rawMessage = error.message ?? '';
  const msg = rawMessage.toLowerCase();
  const status = error.status ?? 0;

  if (msg.includes('sms delivery is disabled in test mode')) {
    return {
      kind: 'test_mode_only',
      message: rawMessage,
    };
  }

  if (
    code === 'phone_provider_disabled' ||
    msg.includes('unsupported phone provider') ||
    (msg.includes('phone') && msg.includes('disabled'))
  ) {
    return {
      kind: 'provider_disabled',
      message: 'Phone OTP authentication is disabled on this Supabase project.',
    };
  }

  if (
    status === 429 ||
    code === 'over_sms_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('once every')
  ) {
    return {
      kind: 'rate_limited',
      message: 'Too many OTP requests. Please wait a moment and try again.',
    };
  }

  if (
    code === 'otp_disabled' ||
    code === 'user_not_found' ||
    msg.includes('signups not allowed for otp') ||
    msg.includes('user not found')
  ) {
    return {
      kind: 'user_not_found',
      message: 'No account found for this mobile number. Please register first.',
    };
  }

  if (context === 'verify_otp') {
    const expired = code === 'otp_expired' || msg.includes('expired');
    const invalid =
      code === 'invalid_otp' ||
      code === 'invalid_credentials' ||
      msg.includes('invalid');

    if (expired && invalid) {
      return {
        kind: 'invalid_or_expired_otp',
        message: 'Invalid or expired OTP. Please check the 6-digit code or request a new one.',
      };
    }
    if (expired) {
      return {
        kind: 'expired_otp',
        message: 'This OTP has expired. Please request a new code.',
      };
    }
    if (invalid) {
      return {
        kind: 'invalid_otp',
        message: 'Invalid OTP code. Please verify the 6-digit code and try again.',
      };
    }
  }

  if (msg.includes('fetch') || msg.includes('network')) {
    return {
      kind: 'network',
      message: 'Network error connecting to Supabase Auth. Please try again.',
    };
  }

  return {
    kind: 'unknown',
    message: rawMessage || 'Authentication failed. Please try again.',
  };
}
