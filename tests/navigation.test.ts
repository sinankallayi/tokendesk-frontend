import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getAccountNavItems,
  getDashboardSidebarItems,
  getPrimaryNavItems,
  getUserMobileDisplay,
  isClinicPortalViewer,
  resolveNavViewerKind,
} from '../src/lib/navigation/nav-config.ts';

test('resolveNavViewerKind classifies guest, patient, clinic_owner, doctor, and super_admin', () => {
  assert.equal(resolveNavViewerKind(null), 'guest');
  assert.equal(resolveNavViewerKind(undefined), 'guest');
  assert.equal(resolveNavViewerKind({ role: 'user' }), 'patient');
  assert.equal(resolveNavViewerKind({ role: 'clinic_owner' }), 'clinic_owner');
  assert.equal(resolveNavViewerKind({ role: 'doctor' }), 'doctor');
  assert.equal(resolveNavViewerKind({ role: 'super_admin' }), 'super_admin');
});

test('logged-in patient sees Home and Book Token in primary navbar without My Bookings, Profile, Features, or Clinic Portal', () => {
  const items = getPrimaryNavItems('patient');
  assert.deepEqual(
    items.map((i) => i.label),
    ['Home', 'Book Token']
  );
  assert.equal(items.some((i) => i.label === 'My Bookings'), false);
  assert.equal(items.some((i) => i.label === 'Profile'), false);
  assert.equal(items.some((i) => i.label === 'Features'), false);
  assert.equal(items.some((i) => i.label === 'Clinic Portal'), false);
  assert.equal(isClinicPortalViewer('patient'), false);
});

test('patient account menu keeps all three destinations separate from primary navigation', () => {
  const account = getAccountNavItems('patient');
  assert.deepEqual(account.map(({ label, href }) => [label, href]), [
    ['My Queue', '/status'],
    ['My Bookings', '/bookings'],
    ['Profile', '/profile'],
  ]);
  const primary = getPrimaryNavItems('patient');
  assert.ok(account.every((link) => !primary.some((item) => item.href === link.href)));
});

test('guest and staff account menus do not expose patient queue or bookings links', () => {
  assert.deepEqual(getAccountNavItems('guest'), []);
  for (const role of ['clinic_owner', 'doctor', 'super_admin'] as const) {
    assert.deepEqual(getAccountNavItems(role).map((item) => item.href), [
      role === 'super_admin' ? '/super-admin' : '/clinicdashboard',
      '/profile',
    ]);
  }
});

test('clinic_owner, doctor, and super_admin hide clinic links in public navbar while keeping role-scoped sidebar portals', () => {
  assert.equal(isClinicPortalViewer('clinic_owner'), true);
  const ownerItems = getPrimaryNavItems('clinic_owner');
  assert.deepEqual(ownerItems, []);

  assert.equal(isClinicPortalViewer('super_admin'), true);
  const superAdminItems = getPrimaryNavItems('super_admin');
  assert.deepEqual(
    superAdminItems.map((i) => ({ label: i.label, href: i.href })),
    [
      { label: 'Home', href: '/' },
      { label: 'Super Admin', href: '/super-admin' },
    ]
  );
  assert.equal(superAdminItems.some((i) => i.label === 'Book Token'), false);
  assert.equal(superAdminItems.some((i) => i.label === 'Features'), false);

  assert.equal(isClinicPortalViewer('doctor'), true);
  const doctorItems = getPrimaryNavItems('doctor');
  assert.deepEqual(doctorItems, []);
});

test('unauthenticated visitors keep Home and Book Token in navbar without Features or Clinic Portal', () => {
  const guestItems = getPrimaryNavItems('guest');
  assert.deepEqual(
    guestItems.map((i) => ({ label: i.label, href: i.href })),
    [
      { label: 'Home', href: '/' },
      { label: 'Book Token', href: '/book' },
    ]
  );
  assert.equal(guestItems.some((i) => i.label === 'Clinic Portal'), false);
  assert.equal(guestItems.some((i) => i.label === 'Features'), false);
  assert.equal(isClinicPortalViewer('guest'), false);
});

test('getDashboardSidebarItems scopes Doctor Management away from doctor role and targets /clinicdashboard', () => {
  assert.deepEqual(
    getDashboardSidebarItems('doctor').map((i) => ({
      label: i.label,
      href: i.href,
    })),
    [
      { label: 'Queue & Overview', href: '/clinicdashboard' },
      { label: 'Queue', href: '/clinicdashboard/queue' },
      { label: 'Session Config', href: '/clinicdashboard/sessions' },
    ]
  );
  assert.deepEqual(
    getDashboardSidebarItems('clinic_owner').map((i) => ({
      label: i.label,
      href: i.href,
    })),
    [
      { label: 'Queue & Overview', href: '/clinicdashboard' },
      { label: 'Queue', href: '/clinicdashboard/queue' },
      { label: 'Doctor Management', href: '/clinicdashboard/doctors' },
      { label: 'Session Config', href: '/clinicdashboard/sessions' },
    ]
  );
  assert.deepEqual(
    getDashboardSidebarItems('super_admin').map((i) => ({
      label: i.label,
      href: i.href,
    })),
    [
      { label: 'Queue & Overview', href: '/clinicdashboard' },
      { label: 'Queue', href: '/clinicdashboard/queue' },
      { label: 'Doctor Management', href: '/clinicdashboard/doctors' },
      { label: 'Session Config', href: '/clinicdashboard/sessions' },
    ]
  );
});

test('getUserMobileDisplay formats verified mobile number cleanly', () => {
  assert.equal(
    getUserMobileDisplay({
      mobile_number: '+917034579250',
      phone: '',
      email: '',
    }),
    '+917034579250'
  );
  assert.equal(
    getUserMobileDisplay({
      mobile_number: null,
      phone: '+919876543210',
      email: '',
    }),
    '+919876543210'
  );
});
