import test from 'node:test';
import assert from 'node:assert/strict';

import {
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

test('logged-in patient sees Home, Book Token, My Queue, My Bookings, and Profile without Features or Clinic Portal', () => {
  const items = getPrimaryNavItems('patient');
  assert.deepEqual(
    items.map((i) => i.label),
    ['Home', 'Book Token', 'My Queue', 'My Bookings', 'Profile']
  );
  assert.equal(items.some((i) => i.label === 'Features'), false);
  assert.equal(items.some((i) => i.label === 'Clinic Portal'), false);
  assert.equal(isClinicPortalViewer('patient'), false);
});

test('clinic_owner, doctor, and super_admin see role-scoped portal navigation and hide patient-specific links', () => {
  assert.equal(isClinicPortalViewer('clinic_owner'), true);
  const ownerItems = getPrimaryNavItems('clinic_owner');
  assert.deepEqual(
    ownerItems.map((i) => i.label),
    ['Home', 'Clinic Portal', 'Doctors', 'Sessions']
  );
  assert.equal(ownerItems.some((i) => i.label === 'Book Token'), false);
  assert.equal(ownerItems.some((i) => i.label === 'My Queue'), false);
  assert.equal(ownerItems.some((i) => i.label === 'My Bookings'), false);
  assert.equal(ownerItems.some((i) => i.label === 'Features'), false);
  assert.equal(ownerItems.some((i) => i.label === 'Super Admin'), false);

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
  assert.deepEqual(
    doctorItems.map((i) => i.label),
    ['Home', 'Clinic Portal', 'Sessions']
  );
  assert.equal(doctorItems.some((i) => i.label === 'Doctors'), false);
  assert.equal(doctorItems.some((i) => i.label === 'Book Token'), false);
});

test('unauthenticated visitors keep Home, Features, Book Token, Live Queue, and Clinic Portal', () => {
  const guestItems = getPrimaryNavItems('guest');
  assert.deepEqual(
    guestItems.map((i) => i.label),
    ['Home', 'Features', 'Book Token', 'Live Queue', 'Clinic Portal']
  );
  assert.equal(isClinicPortalViewer('guest'), false);
});

test('getDashboardSidebarItems scopes Doctor Management away from doctor role', () => {
  assert.deepEqual(
    getDashboardSidebarItems('doctor').map((i) => i.label),
    ['Queue & Overview', 'Session Config']
  );
  assert.deepEqual(
    getDashboardSidebarItems('clinic_owner').map((i) => i.label),
    ['Queue & Overview', 'Doctor Management', 'Session Config']
  );
  assert.deepEqual(
    getDashboardSidebarItems('super_admin').map((i) => i.label),
    ['Queue & Overview', 'Doctor Management', 'Session Config']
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
