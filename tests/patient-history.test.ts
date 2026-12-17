import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolvePostOtpRedirect } from '../src/lib/auth/redirect.ts';
import { confirmedPatientPhone, mergeGuestBookings } from '../src/lib/bookings/patient-history.ts';
import {
  loadGuestBookingPassesLocal,
  saveGuestBookingPassLocal,
  selectActiveBookings,
  selectPastBookings,
  type GuestBookingPass,
  type PatientBookingSummary,
} from '../src/lib/bookings/patient-queue.ts';

const accountBooking: PatientBookingSummary = {
  booking_id: 'account',
  token_number: 3,
  patient_name: 'Test patient',
  patient_id: 'patient',
  booking_status: 'waiting',
  booking_type: 'online',
  booked_at: '2026-12-15T07:10:00Z',
  session_date_id: 'slot',
  session_date: '2026-12-15',
  session_name: 'Morning',
  start_time: '09:00',
  end_time: '13:00',
  doctor_id: 'doctor',
  doctor_name: 'Doctor',
  doctor_specialization: null,
  clinic_id: 'clinic',
  clinic_name: 'Clinic',
  current_token: 2,
  next_token: 4,
};

function pass(bookingId: string, patientPhone = '+91 10000 00001'): GuestBookingPass {
  return {
    bookingId, patientPhone, statusToken: 'pass-token', tokenNumber: 3, bookedAt: null,
    patientName: 'Stale name', clinicId: 'clinic', clinicName: 'Clinic',
    doctorId: 'doctor', doctorName: 'Doctor', doctorSpecialization: null,
    sessionId: 'session', sessionName: 'Morning', sessionDateId: 'slot',
    sessionDate: '2026-12-15', startTime: '09:00', endTime: '13:00',
  };
}

test('unified /login handles patient OTP login and no separate /login/patient page exists', () => {
  assert.equal(existsSync(new URL('../src/app/login/patient', import.meta.url)), false);
  const page = readFileSync(new URL('../src/app/login/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /<OtpAuthScreen defaultNextPath="\/bookings"/);
  const proxy = readFileSync(new URL('../src/lib/supabase/proxy.ts', import.meta.url), 'utf8');
  assert.match(proxy, /pathname === '\/login' \? '\/bookings' : null/);
  assert.equal(resolvePostOtpRedirect('user', '/bookings'), '/bookings');
  assert.equal(resolvePostOtpRedirect('patient', '/bookings'), '/bookings');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/bookings'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('super_admin', '/bookings'), '/super-admin');
});

test('only a matching, phone-confirmed patient session can sync passes', () => {
  const user = { id: 'patient', phone: '911000000001', phone_confirmed_at: '2026-12-12' };
  const profile = { id: user.id, role: 'user' } as const;
  assert.equal(confirmedPatientPhone(user, profile), user.phone);
  assert.equal(confirmedPatientPhone(null, profile), null);
  assert.equal(confirmedPatientPhone({ ...user, phone_confirmed_at: undefined }, profile), null);
  assert.equal(confirmedPatientPhone(user, { ...profile, id: 'another' }), null);
  assert.equal(confirmedPatientPhone(user, { ...profile, role: 'clinic_owner' }), null);
  assert.equal(confirmedPatientPhone(user, { ...profile, role: 'super_admin' }), null);
});

test('history only adds confirmed same-phone passes and keeps account bookings authoritative', async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(url);
    assert.equal(init.method, 'GET');
    assert.equal(new Headers(init.headers).get('x-booking-status-token'), 'pass-token');
    return Response.json({ queue: {
      ...accountBooking, booking_id: 'previous', booking_status: 'completed',
      booked_at: '2026-11-01T07:10:00Z', patient_name: 'Verified name',
    } });
  });
  const history = await mergeGuestBookings([accountBooking], '911000000001', [
    pass('account'), pass('previous'), pass('previous'), pass('different', '+911000000002'),
    pass('other-country', '+11000000001'), pass('invalid', 'abc'),
  ]);
  assert.deepEqual(requests, ['/api/public/bookings/previous/queue']);
  assert.deepEqual(selectActiveBookings(history.bookings), [accountBooking]);
  assert.deepEqual(selectPastBookings(history.bookings).map(b => b.patient_name), ['Verified name']);
  assert.deepEqual([...history.guestIds], ['previous']);
  assert.equal(history.unavailableCount, 0);
});

test('old passes without a token use the verified phone, failed lookups never invent records', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('/missing/')) return new Response(null, { status: 404 });
    if (url.includes('/mismatch/')) return Response.json({ queue: accountBooking });
    assert.equal(url, '/api/public/bookings/older/queue?phone=%2B911000000001');
    return Response.json({ queue: { ...accountBooking, booking_id: 'older', booking_status: 'booked' } });
  });
  const result = await mergeGuestBookings([accountBooking], '+911000000001', [
    { ...pass('older', '1000000001'), statusToken: null }, pass('missing'), pass('mismatch'),
  ]);
  assert.deepEqual([...result.guestIds], ['older']);
  assert.equal(result.unavailableCount, 2);
  assert.equal(result.bookings.length, 2);
  assert.ok(result.bookings.includes(accountBooking));
});

test('no verified number or no matching passes leaves the history empty without a guest lookup', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }));
  for (const phone of [null, '', '+911000000002']) {
    const result = await mergeGuestBookings([], phone, [pass('previous')]);
    assert.deepEqual(result.bookings, []);
    assert.equal(result.unavailableCount, 0);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('switching numbers on one browser keeps guest bookings private until the booking number signs in', async (t) => {
  const passes = [pass('guest-visit', '+91 10000 00001')];
  const lookup = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ queue: { ...accountBooking, booking_id: 'guest-visit' } })
  );
  const signIn = (id: string, phone: string) => confirmedPatientPhone(
    { id, phone, phone_confirmed_at: '2026-12-16' },
    { id, role: 'user' }
  );
  const other = signIn('other', '911000000002');
  const bookingOwner = signIn('owner', '911000000001');

  const first = await mergeGuestBookings([], other, passes);
  assert.deepEqual(first.bookings, []);
  assert.equal(lookup.mock.callCount(), 0);

  const switched = await mergeGuestBookings([], bookingOwner, passes);
  assert.deepEqual([...switched.guestIds], ['guest-visit']);
  assert.equal(lookup.mock.callCount(), 1);

  const returned = await mergeGuestBookings([accountBooking], other, passes);
  assert.deepEqual(returned.bookings, [accountBooking]);
  assert.equal(returned.guestQueuesById.size, 0);
  assert.equal(lookup.mock.callCount(), 1);
});

test('a new patient with no account bookings sees their existing passes from this browser', async (t) => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  saveGuestBookingPassLocal(pass('prior-visit'));
  saveGuestBookingPassLocal(pass('other-person', '+911000000002'));
  const before = new Map(store);
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, '/api/public/bookings/prior-visit/queue');
    return Response.json({ queue: {
      ...accountBooking, booking_id: 'prior-visit', booking_status: 'completed',
    } });
  });
  const history = await mergeGuestBookings([], '911000000001', loadGuestBookingPassesLocal());
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(selectPastBookings(history.bookings).map(b => b.booking_id), ['prior-visit']);
  assert.deepEqual([...history.guestIds], ['prior-visit']);
  assert.deepEqual(store, before);
});

test('guest booking made before patient login syncs active queue details and history for that exact number', async (t) => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });

  // 1. Visitor books as guest before ever logging in
  saveGuestBookingPassLocal({
    ...pass('guest-active-sync', '+911000000005'),
    tokenNumber: 7,
    bookedAt: '2026-12-16T10:00:00Z',
    patientName: 'Test Patient',
  });
  // Another number on the same shared browser must never leak into this session
  saveGuestBookingPassLocal(pass('other-device-user', '+911000000009'));

  const seenUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    seenUrls.push(url);
    const tokenHeader = new Headers(init?.headers).get('x-booking-status-token');
    if (tokenHeader === 'pass-token') {
      // Simulate expired statusToken falling back cleanly to verified phone query
      return new Response(JSON.stringify({ error: 'Expired status token' }), { status: 401 });
    }
    assert.equal(url, '/api/public/bookings/guest-active-sync/queue?phone=%2B911000000005');
    return Response.json({
      queue: {
        booking_id: 'guest-active-sync',
        patient_name: 'Test Patient',
        token_number: 7,
        booking_status: 'waiting',
        booked_at: null,
        session_date_id: 'slot',
        session_date: '2026-12-16',
        session_name: 'Morning',
        start_time: '09:00',
        end_time: '13:00',
        doctor_name: 'Dr. Meera',
        doctor_specialization: 'Cardiology',
        clinic_id: 'clinic',
        clinic_name: 'City Clinic',
        current_token: 4,
        next_token: 9,
        patients_ahead: 2,
        queue_updated_at: '2026-12-16T10:05:00Z',
      },
    });
  });

  // 2. User logs in as patient user with confirmed phone 911000000005
  const confirmed = confirmedPatientPhone(
    { id: 'new-patient-uid', phone: '911000000005', phone_confirmed_at: '2026-12-16T10:06:00Z' },
    { id: 'new-patient-uid', role: 'user' }
  );
  assert.equal(confirmed, '911000000005');

  const history = await mergeGuestBookings([], confirmed, loadGuestBookingPassesLocal());
  assert.equal(history.bookings.length, 1);
  assert.equal(selectActiveBookings(history.bookings).length, 1);
  assert.equal(history.guestIds.has('guest-active-sync'), true);
  assert.equal(history.guestIds.has('other-device-user'), false);

  // Queue details map has live queue metrics ready immediately for /status
  const syncedLiveQueue = history.guestQueuesById.get('guest-active-sync');
  assert.ok(syncedLiveQueue);
  assert.equal(syncedLiveQueue.token_number, 7);
  assert.equal(syncedLiveQueue.current_token, 4);
  assert.equal(syncedLiveQueue.patients_ahead, 2);
  assert.equal(syncedLiveQueue.booked_at, '2026-12-16T10:00:00Z');
  assert.equal(seenUrls.length, 2);
});
