const E164_REGEX = /^\+[1-9]\d{7,14}$/;
const OTP_REGEX = /^\d{6}$/;

export function normalizeMobileNumber(
  rawPhone: string,
  defaultCountryCode = '+91'
): { ok: true; e164: string } | { ok: false; error: string } {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter your mobile number.' };
  }

  let cleaned = trimmed.replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (!cleaned.startsWith('+')) {
    const cc = defaultCountryCode.startsWith('+')
      ? defaultCountryCode
      : `+${defaultCountryCode}`;
    if (/^\d{10}$/.test(cleaned)) {
      cleaned = `${cc}${cleaned}`;
    } else if (/^\d{11,15}$/.test(cleaned)) {
      cleaned = `+${cleaned}`;
    } else {
      return {
        ok: false,
        error: 'Enter a valid 10-digit mobile number or international E.164 number.',
      };
    }
  }

  if (!E164_REGEX.test(cleaned)) {
    return {
      ok: false,
      error: 'Mobile number must be valid E.164 format (e.g. +919876543210).',
    };
  }

  return { ok: true, e164: cleaned };
}

export function validateOtpCode(
  rawOtp: string
): { ok: true; token: string } | { ok: false; error: string } {
  const token = rawOtp.replace(/\s+/g, '');
  if (!OTP_REGEX.test(token)) {
    return { ok: false, error: 'Please enter a valid 6-digit numeric OTP.' };
  }
  return { ok: true, token };
}
