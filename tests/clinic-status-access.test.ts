import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  fetchGuestClinicApplicationStatus,
  getRegisterClinicHref,
  REGISTER_CLINIC_LOGIN_HREF,
  resubmitGuestClinicApplicationRequest,
} from '../src/lib/clinics/clinic-approval.ts';

const APP_ID = '11111111-1111-4111-8111-111111111111';
const SECRET_TOKEN = 'secret-tracking-token-for-test';

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function stubFetch(body: unknown, status = 200) {
  const calls: FetchCall[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    } as Response;
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

const sampleApplication = {
  id: APP_ID,
  clinic_name: 'Horizon Clinic',
  phone_number: '+919876543210',
  admin_full_name: 'Dr. Rajesh',
  admin_mobile_number: '+919876543210',
  status: 'pending',
  rejection_reason: null,
  claimed_clinic_id: null,
  claimed_at: null,
  submitted_at: '2026-12-08T10:00:00Z',
};

test('guest status lookup sends the tracking token in a header, never the URL', async () => {
  const stub = stubFetch({ application: sampleApplication });
  try {
    const app = await fetchGuestClinicApplicationStatus(APP_ID, SECRET_TOKEN);
    assert.equal(app.id, APP_ID);
    assert.equal(stub.calls.length, 1);
    const { url, init } = stub.calls[0];
    assert.equal(url, `/api/clinic-applications/${APP_ID}/status`);
    assert.equal(url.includes(SECRET_TOKEN), false);
    assert.equal(url.includes('token='), false);
    assert.equal(
      (init?.headers as Record<string, string> | undefined)?.[
        'x-application-token'
      ],
      SECRET_TOKEN
    );
    assert.equal(init?.credentials, 'include');
  } finally {
    stub.restore();
  }
});

test('status lookup without a token sends no token header (authenticated path)', async () => {
  const stub = stubFetch({ application: sampleApplication });
  try {
    await fetchGuestClinicApplicationStatus(APP_ID, null);
    const headers = stub.calls[0].init?.headers as
      | Record<string, string>
      | undefined;
    assert.equal(headers?.['x-application-token'], undefined);
  } finally {
    stub.restore();
  }
});

test('resubmit sends the tracking token in a header, not in the body', async () => {
  const stub = stubFetch({ application: sampleApplication });
  try {
    await resubmitGuestClinicApplicationRequest(APP_ID, {
      status_token: SECRET_TOKEN,
      clinic_name: 'Horizon Clinic v2',
    });
    const { init } = stub.calls[0];
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers['x-application-token'], SECRET_TOKEN);
    const sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    assert.equal('status_token' in sentBody, false);
    assert.equal(sentBody.clinic_name, 'Horizon Clinic v2');
  } finally {
    stub.restore();
  }
});

test('guests and authenticated users open /register-clinic directly; signed-in mobile locks in form', () => {
  assert.equal(getRegisterClinicHref(false), '/register-clinic');
  assert.equal(getRegisterClinicHref(true), '/register-clinic');
  assert.equal(REGISTER_CLINIC_LOGIN_HREF, '/login?next=%2Fregister-clinic');

  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'src'
  );
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

  // Navbar register-clinic actions point directly to /register-clinic.
  const navbar = read('components/layout/PublicNavbar.tsx');
  assert.match(navbar, /REGISTER_CLINIC_PATH/);
  assert.doesNotMatch(navbar, /REGISTER_CLINIC_LOGIN_HREF/);

  // Landing page register CTAs resolve through getRegisterClinicHref.
  const landing = read('app/page.tsx');
  assert.match(landing, /getRegisterClinicHref\(Boolean\(currentUser\)\)/);
  assert.equal(landing.includes('href="/register-clinic"'), false);

  // Registration page renders directly without forcing a login redirect;
  // client locks admin mobile when user is signed in and allows editing for guests.
  const registerPage = read('app/register-clinic/page.tsx');
  assert.doesNotMatch(registerPage, /redirect\(REGISTER_CLINIC_LOGIN_HREF\)/);
  const registerClient = read('app/register-clinic/RegisterClinicClient.tsx');
  assert.match(registerClient, /verifiedMobile/);
  assert.match(registerClient, /isMobileLocked/);
  assert.match(registerClient, /readOnly=\{isMobileLocked\}/);
});

test('clinic-status page scrubs token/application from the URL after capture', () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'src'
  );
  const page = fs.readFileSync(
    path.join(root, 'app', 'clinic-status', 'page.tsx'),
    'utf8'
  );
  assert.match(page, /searchParams\.delete\('token'\)/);
  assert.match(page, /searchParams\.delete\('application'\)/);
  assert.match(page, /history\.replaceState/);
  // No token values are ever logged to the console from the page.
  assert.equal(/console\.log\([^)]*token/i.test(page), false);

  const approvalClient = fs.readFileSync(
    path.join(root, 'lib', 'clinics', 'clinic-approval.ts'),
    'utf8'
  );
  assert.equal(approvalClient.includes('?token='), false);
  assert.match(approvalClient, /x-application-token/);
});
