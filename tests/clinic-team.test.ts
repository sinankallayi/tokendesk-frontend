import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ClinicApiError,
  callNextClinicToken,
  createClinicBooking,
  createClinicDoctor,
  fetchClinicBookings,
} from '../src/lib/clinics/clinic-team.ts';
import { BOOKING_STATUS_META } from '../src/lib/constants.ts';

const CLINIC_ID = '11111111-1111-4111-8111-111111111111';
const DOCTOR_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_DATE_ID = '33333333-3333-4333-8333-333333333333';

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function stubFetch(handler: (call: FetchCall) => { status: number; body: unknown }) {
  const calls: FetchCall[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const call: FetchCall = { url: String(url), init };
    calls.push(call);
    const { status, body } = handler(call);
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

test('createClinicDoctor posts to the clinic doctors API with credentials', async () => {
  const stub = stubFetch(() => ({
    status: 201,
    body: {
      doctor: {
        id: DOCTOR_ID,
        clinic_id: CLINIC_ID,
        profile_id: null,
        full_name: 'Dr. Rao',
        specialization: 'Cardiology',
        phone_number: null,
        email: null,
        can_manage_queue: true,
        is_active: true,
        created_at: '2026-12-08T00:00:00Z',
      },
    },
  }));
  try {
    const doctor = await createClinicDoctor(CLINIC_ID, {
      full_name: 'Dr. Rao',
      specialization: 'Cardiology',
    });
    assert.equal(doctor.id, DOCTOR_ID);
    assert.equal(stub.calls.length, 1);
    assert.equal(
      stub.calls[0].url,
      `/api/clinics/${CLINIC_ID}/doctors`
    );
    assert.equal(stub.calls[0].init?.method, 'POST');
    assert.equal(stub.calls[0].init?.credentials, 'include');
    const sent = JSON.parse(String(stub.calls[0].init?.body)) as Record<
      string,
      unknown
    >;
    assert.equal(sent.full_name, 'Dr. Rao');
    assert.equal(sent.specialization, 'Cardiology');
  } finally {
    stub.restore();
  }
});

test('API errors throw ClinicApiError with status and never fall back to mock data', async () => {
  const stub = stubFetch(() => ({
    status: 403,
    body: { error: 'Clinic must be approved and OTP-verified first.' },
  }));
  try {
    await assert.rejects(
      () =>
        createClinicDoctor(CLINIC_ID, {
          full_name: 'Dr. Rao',
          specialization: 'Cardiology',
        }),
      (err: unknown) => {
        assert.ok(err instanceof ClinicApiError);
        assert.equal((err as ClinicApiError).status, 403);
        assert.match((err as Error).message, /approved/);
        return true;
      }
    );
  } finally {
    stub.restore();
  }
});

test('fetchClinicBookings builds date/status query and walk-in posts to bookings API', async () => {
  const stub = stubFetch((call) => {
    if (call.url.includes('/bookings') && call.init?.method === 'POST') {
      return {
        status: 201,
        body: {
          booking: {
            id: 'booking-1',
            session_date_id: SESSION_DATE_ID,
            patient_id: 'patient-1',
            token_number: 7,
            booking_type: 'walk_in',
            booking_status: 'booked',
            booked_at: '2026-12-08T09:00:00Z',
            booked_by_profile_id: 'owner-1',
            patient_name: 'Walk In',
            patient_phone: '+919000000000',
            session_id: 'session-1',
            session_name: 'Morning OPD',
            session_date: '2026-12-08',
            doctor_id: DOCTOR_ID,
            doctor_name: 'Dr. Rao',
            doctor_specialization: 'Cardiology',
            current_token: null,
            next_token: null,
          },
        },
      };
    }
    return { status: 200, body: { bookings: [] } };
  });
  try {
    const bookings = await fetchClinicBookings(CLINIC_ID, {
      date: '2026-12-08',
      status: 'waiting',
    });
    assert.deepEqual(bookings, []);
    assert.match(
      stub.calls[0].url,
      /\/api\/clinics\/11111111-1111-4111-8111-111111111111\/bookings\?date=2026-12-08&status=waiting/
    );

    const created = await createClinicBooking(CLINIC_ID, {
      session_date_id: SESSION_DATE_ID,
      booking_type: 'walk_in',
      patient: {
        full_name: 'Walk In',
        mobile_number: '+919000000000',
        gender: 'Female',
      },
    });
    assert.equal(created.token_number, 7);
    assert.equal(stub.calls[1].init?.method, 'POST');
  } finally {
    stub.restore();
  }
});

test('callNextClinicToken posts session_date_id to the queue API', async () => {
  const stub = stubFetch(() => ({
    status: 200,
    body: { queue: { session_date_id: SESSION_DATE_ID, current_token: 7, next_token: 8 } },
  }));
  try {
    const queue = await callNextClinicToken(CLINIC_ID, SESSION_DATE_ID);
    assert.equal(queue?.current_token, 7);
    assert.match(stub.calls[0].url, /\/queue\/call-next$/);
    const sent = JSON.parse(String(stub.calls[0].init?.body)) as Record<
      string,
      unknown
    >;
    assert.equal(sent.session_date_id, SESSION_DATE_ID);
  } finally {
    stub.restore();
  }
});

test('booking status meta covers every database booking status', () => {
  assert.deepEqual(Object.keys(BOOKING_STATUS_META).sort(), [
    'booked',
    'cancelled',
    'completed',
    'consulting',
    'skipped',
    'waiting',
  ]);
});

test('frontend src contains no non-existent tokens table references', () => {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'src'
  );
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(root);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      /\.from\(['"]tokens['"]\)/.test(content),
      false,
      `${path.relative(root, file)} must not query the non-existent tokens table`
    );
  }
});

test('AppStateContext loads multi-date clinic bookings and /clinicdashboard/queue displays all doctors cleanly', () => {
  const appStateSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/context/AppStateContext.tsx'),
    'utf8'
  );
  assert.doesNotMatch(
    appStateSource,
    /fetchClinicBookings\([^,]+,\s*\{\s*date:\s*today/
  );
  assert.match(appStateSource, /fetchClinicBookings\(clinicId\)/);
  assert.match(appStateSource, /fetchClinicBookings\(activeClinicId\)/);

  const queuePageSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/clinicdashboard/queue/page.tsx'),
    'utf8'
  );
  assert.match(queuePageSource, /export const instant = false;/);

  const queueClientSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/app/clinicdashboard/queue/queue-client.tsx'),
    'utf8'
  );
  assert.match(queueClientSource, /All Doctors Queue/);
  assert.match(queueClientSource, /Today & Upcoming/);
  assert.match(queueClientSource, /updateBookingStatus/);
  assert.match(queueClientSource, /callNextToken/);
});
