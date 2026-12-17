import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ApiRequestError,
  cancelMyBookingRequest,
  estimateBookingWaitMinutes,
  fetchMyBookingLiveQueue,
  fetchMyBookings,
  fetchPublicGuestBookingQueue,
  formatTokenNumber,
  getQueueBannerMeta,
  pickSelectedActiveBooking,
  selectActiveBookings,
  selectPastBookings,
  type PatientBookingSummary,
  type PatientLiveQueueEntry,
} from '../src/lib/bookings/patient-queue.ts';
import { isDashboardRole } from '../src/types/database.ts';
import { resolvePostOtpRedirect } from '../src/lib/auth/redirect.ts';

function makeBooking(
  overrides: Partial<PatientBookingSummary> = {}
): PatientBookingSummary {
  return {
    booking_id: '99999999-9999-4999-8999-999999999901',
    patient_id: '88888888-8888-4888-8888-888888888881',
    patient_name: 'Ananya Menon',
    session_date_id: '77777777-7777-4777-8777-777777777777',
    session_date: '2026-12-07',
    session_name: 'Morning OPD',
    start_time: '09:00:00',
    end_time: '13:00:00',
    doctor_id: '55555555-5555-4555-8555-555555555555',
    doctor_name: 'Dr. Meera Iyer',
    doctor_specialization: 'Cardiology',
    clinic_id: '44444444-4444-4444-8444-444444444444',
    clinic_name: 'Kochi Heart Clinic',
    token_number: 5,
    booking_type: 'online',
    booking_status: 'booked',
    booked_at: '2026-12-07T04:40:00Z',
    current_token: 4,
    next_token: 6,
    ...overrides,
  };
}

test('patient role is non-dashboard and stays on public site after login', () => {
  assert.equal(isDashboardRole('user'), false);
  assert.equal(resolvePostOtpRedirect('user', null), '/');
  assert.equal(resolvePostOtpRedirect('user', '/clinicdashboard'), '/');
  assert.equal(resolvePostOtpRedirect('user', '/dashboard'), '/');
  assert.equal(resolvePostOtpRedirect('user', '/register-clinic'), '/register-clinic');
  assert.equal(resolvePostOtpRedirect('user', '/book'), '/book');
  const authScreenSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/auth/OtpAuthScreen.tsx'),
    'utf8'
  );
  assert.match(
    authScreenSource,
    /resolvePostOtpRedirect\(\s*res\.profile\.role,\s*nextPath(?:,\s*\{\s*hasClinicApplication:\s*res\.hasClinicApplication,?\s*\})?\s*\)/
  );
  assert.equal(/\/status\?token=A-014/.test(authScreenSource), false);
});

test('selectActiveBookings and pickSelectedActiveBooking filter and prioritize real bookings cleanly', () => {
  const bookings: PatientBookingSummary[] = [
    makeBooking({ booking_id: 'b-done', booking_status: 'completed', token_number: 1 }),
    makeBooking({ booking_id: 'b-cancel', booking_status: 'cancelled', token_number: 2 }),
    makeBooking({ booking_id: 'b-skip', booking_status: 'skipped', token_number: 3 }),
    makeBooking({ booking_id: 'b-booked', booking_status: 'booked', token_number: 5 }),
    makeBooking({ booking_id: 'b-consult', booking_status: 'consulting', token_number: 4 }),
  ];

  const active = selectActiveBookings(bookings);
  assert.deepEqual(
    active.map((b) => b.booking_id),
    ['b-booked', 'b-consult']
  );

  const past = selectPastBookings(bookings);
  assert.deepEqual(
    past.map((b) => b.booking_id),
    ['b-done', 'b-cancel', 'b-skip']
  );

  // Consulting booking takes priority when no specific bookingId is requested
  assert.equal(pickSelectedActiveBooking(active)?.booking_id, 'b-consult');
  // Explicit requested bookingId wins if active
  assert.equal(pickSelectedActiveBooking(active, 'b-booked')?.booking_id, 'b-booked');
  // Empty list returns null
  assert.equal(pickSelectedActiveBooking([]), null);
});

test('token formatting, wait estimation, and queue banner reflect real queue data', () => {
  assert.equal(formatTokenNumber(0), '—');
  assert.equal(formatTokenNumber(null), '—');
  assert.equal(formatTokenNumber(5), '#005');

  assert.equal(estimateBookingWaitMinutes(0, 10), 0);
  assert.equal(estimateBookingWaitMinutes(2, 10), 20);

  const waitingEntry: PatientLiveQueueEntry = {
    ...makeBooking({ booking_status: 'waiting' }),
    patients_ahead: 2,
    queue_updated_at: '2026-12-07T05:00:00Z',
  };
  assert.equal(getQueueBannerMeta(waitingEntry).headline, '2 patients ahead of you');

  const nextEntry: PatientLiveQueueEntry = {
    ...makeBooking({ booking_status: 'booked' }),
    patients_ahead: 0,
    queue_updated_at: '2026-12-07T05:00:00Z',
  };
  assert.match(getQueueBannerMeta(nextEntry).headline, /next in line/i);

  const consultingEntry: PatientLiveQueueEntry = {
    ...makeBooking({ booking_status: 'consulting' }),
    patients_ahead: 0,
    queue_updated_at: '2026-12-07T05:00:00Z',
  };
  assert.match(getQueueBannerMeta(consultingEntry).headline, /your turn/i);
});

test('patient queue API clients call backend /api/my/bookings endpoints and surface errors', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method });

      if (url === '/api/my/bookings' && method === 'GET') {
        return new Response(
          JSON.stringify({ bookings: [makeBooking()] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/my/bookings/b-1/queue' && method === 'GET') {
        const entry: PatientLiveQueueEntry = {
          ...makeBooking({ booking_id: 'b-1' }),
          patients_ahead: 1,
          queue_updated_at: '2026-12-07T05:00:00Z',
        };
        return new Response(
          JSON.stringify({ queue: entry }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/my/bookings/b-1/cancel' && method === 'POST') {
        return new Response(
          JSON.stringify({
            booking: {
              id: 'b-1',
              session_date_id: '77777777-7777-4777-8777-777777777777',
              patient_id: '88888888-8888-4888-8888-888888888881',
              token_number: 5,
              booking_type: 'online',
              booking_status: 'cancelled',
              booked_at: '2026-12-07T04:40:00Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ error: 'Authentication required.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const mine = await fetchMyBookings();
    assert.equal(mine.length, 1);
    assert.equal(mine[0].token_number, 5);

    const queue = await fetchMyBookingLiveQueue('b-1');
    assert.equal(queue.patients_ahead, 1);
    assert.equal(queue.current_token, 4);

    const cancelled = await cancelMyBookingRequest('b-1');
    assert.equal(cancelled.booking_status, 'cancelled');

    await assert.rejects(
      () => fetchMyBookingLiveQueue('missing'),
      (err: unknown) => err instanceof ApiRequestError && err.status === 401
    );

    assert.deepEqual(calls.slice(0, 3), [
      { url: '/api/my/bookings', method: 'GET' },
      { url: '/api/my/bookings/b-1/queue', method: 'GET' },
      { url: '/api/my/bookings/b-1/cancel', method: 'POST' },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('/status page gates My Queue to logged-in patients, syncs browser passes, and contains zero demo fixtures', () => {
  const statusSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/status/page.tsx'),
    'utf8'
  );
  const clientSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/status/PatientStatusClient.tsx'),
    'utf8'
  );
  for (const forbidden of [
    'mock-data',
    'INITIAL_TOKENS',
    'TODAY_DATE_ISO',
    'A-014',
    'Quick Demo Tokens',
    'Simulate Next Patient',
    'Suresh Iyer',
    'Kavitha Rao',
    'Public Patient Tracker',
  ]) {
    assert.equal(
      statusSource.includes(forbidden),
      false,
      `Forbidden demo or public-unauthenticated artifact "${forbidden}" found in /status page`
    );
    assert.equal(
      clientSource.includes(forbidden),
      false,
      `Forbidden demo or public-unauthenticated artifact "${forbidden}" found in PatientStatusClient.tsx`
    );
  }

  for (const required of [
    'Sign in to access My Queue',
    'Sign In with Mobile OTP',
    '/login?next=',
    'Patient account required for My Queue',
    'Authenticated Patient Queue',
    'isPatientAccountRole',
    'confirmedPatientPhone',
    'mergeGuestBookings',
    'Live Clinic Boards',
    'Track My Token',
    'Clinics &amp; Doctors',
    'All Clinics',
    'fetchPublicBookingDirectory',
    'fetchPublicGuestBookingQueue',
  ]) {
    assert.equal(
      clientSource.includes(required),
      true,
      `Expected authenticated patient queue feature "${required}" in PatientStatusClient.tsx`
    );
  }
});

test('fetchPublicGuestBookingQueue uses header token or phone query param', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; tokenHeader: string | null }> = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({ url, tokenHeader: headers.get('x-booking-status-token') });

      if (url.startsWith('/api/public/bookings/b-99/queue')) {
        return new Response(
          JSON.stringify({
            queue: {
              booking_id: 'b-99',
              patient_name: 'Meera Krishnan',
              token_number: 7,
              booking_status: 'waiting',
              booked_at: '2026-12-10T04:00:00Z',
              session_date_id: 'sd-99',
              session_date: '2026-12-10',
              session_name: 'Morning OPD',
              start_time: '09:00:00',
              end_time: '12:00:00',
              doctor_name: 'Neha Sharma',
              doctor_specialization: 'Dermatology',
              clinic_id: 'c-99',
              clinic_name: 'City Care Clinic',
              current_token: 4,
              next_token: 9,
              patients_ahead: 2,
              queue_updated_at: '2026-12-10T04:30:00Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ error: 'Booking queue status not found.' }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const byToken = await fetchPublicGuestBookingQueue('b-99', {
      statusToken: 'tok-xyz',
    });
    assert.equal(byToken.booking_id, 'b-99');
    assert.equal(byToken.token_number, 7);
    assert.equal(byToken.patients_ahead, 2);
    assert.equal(byToken.current_token, 4);
    assert.equal(calls[0].url, '/api/public/bookings/b-99/queue');
    assert.equal(calls[0].tokenHeader, 'tok-xyz');

    const byPhone = await fetchPublicGuestBookingQueue('b-99', {
      phone: '+919876543210',
    });
    assert.equal(byPhone.patient_name, 'Meera Krishnan');
    assert.equal(
      calls[1].url,
      '/api/public/bookings/b-99/queue?phone=%2B919876543210'
    );
    assert.equal(calls[1].tokenHeader, null);

    await assert.rejects(
      () => fetchPublicGuestBookingQueue('missing-id', { phone: '+919876543210' }),
      (err: unknown) => err instanceof ApiRequestError && err.status === 404
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('/book page removes forced login wall and supports multi-patient booking on same number', () => {
  const bookSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/book/page.tsx'),
    'utf8'
  );
  const directorySource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/bookings/public-directory.ts'),
    'utf8'
  );

  for (const forbidden of [
    'Online booking requires a verified mobile OTP account',
    'Sign in / verify mobile',
    '/login?next=%2Fbook',
    'Who is this consultation for?',
    'Patient full name *',
    'Quick 1-Step Mobile Verification',
    'OtpInput',
  ]) {
    assert.equal(
      bookSource.includes(forbidden),
      false,
      `Forbidden login-wall or outdated string "${forbidden}" found in /book page`
    );
  }

  const layout = fs.readFileSync(path.resolve(process.cwd(), 'src/app/layout.tsx'), 'utf8');
  assert.match(layout, /<PublicNavbar \/>\s*\{children\}/);
  assert.doesNotMatch(bookSource, /<PublicNavbar/);

  for (const requiredUi of [
    '<PublicFooter',
    'Myself',
    'Others',
    'Book Another Patient (Same Number)',
  ]) {
    assert.equal(
      bookSource.includes(requiredUi),
      true,
      `Expected multi-patient UI string "${requiredUi}" in /book page`
    );
  }

  assert.equal(
    directorySource.includes("'/api/public/bookings'"),
    true,
    'createOnlineBooking should call /api/public/bookings for unauthenticated visitors'
  );
  assert.equal(
    directorySource.includes("'GUEST_ENDPOINT_UNAVAILABLE'"),
    true,
    'createOnlineBooking should expose GUEST_ENDPOINT_UNAVAILABLE fallback signal'
  );
  assert.equal(
    directorySource.includes(".ilike('full_name', patientName)"),
    true,
    'createOnlineBooking should distinguish multiple patient names sharing one mobile number'
  );
});

test('home page and hero widget never fall back to mock-data and render skeleton loaders while fetching real data', () => {
  const homeSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/page.tsx'),
    'utf8'
  );
  const heroSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/landing/LiveQueueHeroWidget.tsx'),
    'utf8'
  );

  for (const forbidden of ['mock-data', 'TODAY_DATE_ISO', 'isMockMode']) {
    assert.equal(
      homeSource.includes(forbidden),
      false,
      `Forbidden mock reference "${forbidden}" found in src/app/page.tsx`
    );
    assert.equal(
      heroSource.includes(forbidden),
      false,
      `Forbidden mock reference "${forbidden}" found in LiveQueueHeroWidget.tsx`
    );
  }

  assert.equal(homeSource.includes('<Skeleton'), true, 'Home page should render Skeleton loaders');
  assert.equal(heroSource.includes('<Skeleton'), true, 'LiveQueueHeroWidget should render Skeleton loaders');
  assert.equal(homeSource.includes('fetchPublicBookingDirectory'), true);
  // Hero stat counters must never render hardcoded placeholder values while loading
  for (const placeholder of ['~12 min', "'Multi'", "'Live'", '}+`']) {
    assert.equal(
      homeSource.includes(placeholder),
      false,
      `Hardcoded placeholder ${placeholder} found in src/app/page.tsx`
    );
  }
});

test('every data page renders skeleton loaders instead of zero values or plain loading text', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');

  const context = read('src/context/AppStateContext.tsx');
  assert.match(context, /teamInitialLoading/);

  for (const file of [
    'src/app/clinicdashboard/dashboard-client.tsx',
    'src/app/clinicdashboard/doctors/doctors-client.tsx',
    'src/app/clinicdashboard/queue/queue-client.tsx',
    'src/app/clinicdashboard/sessions/sessions-client.tsx',
  ]) {
    const source = read(file);
    assert.match(source, /teamInitialLoading/, `${file} must gate on first real load`);
    assert.match(source, /<Skeleton/, `${file} must render Skeleton loaders`);
    assert.equal(source.includes('Loading doctors...'), false);
    assert.equal(source.includes('Loading clinic bookings across all doctors...'), false);
  }

  const superAdmin = read('src/components/super-admin/SuperAdminDashboardClient.tsx');
  assert.match(superAdmin, /countsLoading/);
  assert.equal(superAdmin.includes('Loading clinic applications...'), false);

  const clinicStatus = read('src/app/clinic-status/page.tsx');
  assert.match(clinicStatus, /<Skeleton/);
  assert.equal(clinicStatus.includes('Loading clinic application status...'), false);

  const navbar = read('src/components/layout/PublicNavbar.tsx');
  assert.match(navbar, /authPending/);
  assert.doesNotMatch(navbar, /<Skeleton/);
  assert.match(read('src/app/layout.tsx'), /<PublicNavbar \/>\s*\{children\}/);
  assert.doesNotMatch(read('src/app/book/page.tsx'), /<PublicNavbar/);

  const shell = read('src/components/layout/DashboardShell.tsx');
  assert.match(shell, /<Skeleton/);
});
