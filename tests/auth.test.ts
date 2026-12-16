import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { normalizeMobileNumber, validateOtpCode } from '../src/lib/auth/phone.ts';
import { resolvePostOtpRedirect } from '../src/lib/auth/redirect.ts';
import { mapSupabaseAuthError } from '../src/lib/auth/errors.ts';
import { formatRoleLabel, isDashboardRole } from '../src/types/database.ts';

test('normalizeMobileNumber formats numbers cleanly into E.164 without spaces', () => {
  assert.deepEqual(normalizeMobileNumber('98450 11223', '+91'), {
    ok: true,
    e164: '+919845011223',
  });
  assert.deepEqual(normalizeMobileNumber('+91-98450-11223'), {
    ok: true,
    e164: '+919845011223',
  });
  assert.equal(normalizeMobileNumber('12345').ok, false);
});

test('validateOtpCode requires exact 6 digits', () => {
  assert.deepEqual(validateOtpCode('654321'), { ok: true, token: '654321' });
  assert.equal(validateOtpCode('12345').ok, false);
  assert.equal(validateOtpCode('abcdef').ok, false);
});

test('mapSupabaseAuthError surfaces invalid, expired, unregistered, and test-mode errors', () => {
  assert.equal(
    mapSupabaseAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid' }, 'verify_otp').kind,
    'invalid_or_expired_otp'
  );
  assert.equal(
    mapSupabaseAuthError({ code: 'invalid_otp', message: 'Invalid token' }, 'verify_otp').kind,
    'invalid_otp'
  );
  assert.equal(
    mapSupabaseAuthError({ code: 'otp_disabled', message: 'Signups not allowed for otp' }, 'send_otp').kind,
    'user_not_found'
  );
  assert.equal(
    mapSupabaseAuthError(
      { message: 'SMS delivery is disabled in test mode. Use a configured Supabase test phone number.' },
      'send_otp'
    ).kind,
    'test_mode_only'
  );
});

test('isDashboardRole blocks patient roles and permits clinic/admin roles', () => {
  assert.equal(isDashboardRole('user'), false);
  assert.equal(isDashboardRole('patient'), false);
  assert.equal(isDashboardRole(null), false);

  assert.equal(isDashboardRole('clinic_owner'), true);
  assert.equal(isDashboardRole('doctor'), true);
  assert.equal(isDashboardRole('receptionist'), false);
  assert.equal(isDashboardRole('super_admin'), true);

  assert.equal(formatRoleLabel('clinic_owner'), 'Clinic Owner');
  assert.equal(formatRoleLabel('user'), 'Patient');
});

test('tokendesk-frontend src contains no service_role or secret keys', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');
  const files: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(full);
    }
  }
  walk(srcRoot);

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      /service_role|sb_secret_|SUPABASE_SERVICE_ROLE_KEY/i.test(content),
      false,
      `Forbidden secret reference found in ${file}`
    );
  }
});

test('OTP login checks approved clinic applications before routing patients to bookings', () => {
  const service = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'services', 'dataService.ts'),
    'utf8'
  );
  assert.match(service, /from\('clinic_applications'\)/);
  assert.match(service, /status === 'approved' && !item\.claimed_clinic_id/);
  assert.match(service, /claimApprovedGuestApplicationRequest\(unclaimedApprovedApp\.id\)/);
  const screen = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'auth', 'OtpAuthScreen.tsx'),
    'utf8'
  );
  assert.match(screen, /hasClinicApplication: res\.hasClinicApplication/);
  assert.equal(
    resolvePostOtpRedirect('user', '/bookings', { hasClinicApplication: true }),
    '/clinicdashboard'
  );
});
