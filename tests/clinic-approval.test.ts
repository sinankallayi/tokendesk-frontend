import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildGuestClinicApplicationPayload,
  buildOnboardClinicPayload,
  getClinicApplicationHeadline,
  getClinicStatusHeadline,
  isClinicApproved,
  isClinicAwaitingOtpActivation,
  isClinicManagementLocked,
  type BackendClinicRecord,
} from '../src/lib/clinics/clinic-approval.ts';
import { resolvePostOtpRedirect } from '../src/lib/auth/redirect.ts';
import {
  clearClinicOnboardingDraft,
  loadClinicOnboardingDraft,
  saveClinicOnboardingDraft,
  type ClinicOnboardingDraft,
  type StorageLike,
} from '../src/lib/clinics/onboarding-draft.ts';

function makeClinic(
  overrides: Partial<BackendClinicRecord> = {}
): BackendClinicRecord {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    clinic_name: 'Horizon Clinic',
    owner_id: '22222222-2222-4222-8222-222222222222',
    phone_number: '+919876543210',
    admin_mobile_number: '+919876543210',
    email: 'care@horizon.example',
    address: '12 MG Road',
    city: 'Kochi',
    state: 'Kerala',
    is_active: false,
    approval_status: 'pending',
    admin_otp_verified: false,
    otp_verified_at: null,
    rejection_reason: null,
    created_at: '2026-12-07T10:00:00Z',
    ...overrides,
  };
}

test('pending state keeps clinic locked and renders Waiting for Super Admin Approval headline', () => {
  const pendingClinic = makeClinic({
    approval_status: 'pending',
    is_active: false,
    admin_otp_verified: false,
  });

  assert.equal(isClinicApproved(pendingClinic), false);
  assert.equal(isClinicAwaitingOtpActivation(pendingClinic), false);
  assert.equal(isClinicManagementLocked('clinic_owner', pendingClinic), true);
  assert.equal(isClinicManagementLocked('user', pendingClinic), true);
  assert.equal(isClinicManagementLocked('clinic_owner', null), true);
  assert.equal(
    getClinicStatusHeadline('pending'),
    'Waiting for Super Admin Approval'
  );
  assert.equal(
    getClinicApplicationHeadline(pendingClinic),
    'Waiting for Super Admin Approval'
  );
});

test('approved-awaiting-OTP state requires admin OTP verification before unlocking management', () => {
  const approvedAwaitingOtp = makeClinic({
    approval_status: 'approved',
    is_active: false,
    admin_otp_verified: false,
  });

  assert.equal(isClinicApproved(approvedAwaitingOtp), false);
  assert.equal(isClinicAwaitingOtpActivation(approvedAwaitingOtp), true);
  assert.equal(isClinicManagementLocked('clinic_owner', approvedAwaitingOtp), true);
  assert.equal(isClinicManagementLocked('user', approvedAwaitingOtp), true);
  assert.equal(
    getClinicApplicationHeadline(approvedAwaitingOtp),
    'Approved — Verify Admin Mobile OTP to Activate'
  );
});

test('approved state unlocks clinic management only when approved, active, and admin OTP verified', () => {
  const activatedClinic = makeClinic({
    approval_status: 'approved',
    is_active: true,
    admin_otp_verified: true,
    otp_verified_at: '2026-12-08T10:00:00Z',
  });
  const unverifiedOtpClinic = makeClinic({
    approval_status: 'approved',
    is_active: true,
    admin_otp_verified: false,
  });

  assert.equal(isClinicApproved(activatedClinic), true);
  assert.equal(isClinicAwaitingOtpActivation(activatedClinic), false);
  assert.equal(isClinicManagementLocked('clinic_owner', activatedClinic), false);
  assert.equal(
    getClinicApplicationHeadline(activatedClinic),
    'Clinic Approved & Active'
  );

  assert.equal(isClinicApproved(unverifiedOtpClinic), false);
  assert.equal(
    isClinicManagementLocked('clinic_owner', unverifiedOtpClinic),
    true
  );
});

test('rejected state keeps clinic locked, shows rejected headline, while super_admin remains unlocked', () => {
  const rejectedClinic = makeClinic({
    approval_status: 'rejected',
    is_active: false,
    admin_otp_verified: false,
    rejection_reason: 'Please submit valid clinic address',
  });

  assert.equal(isClinicApproved(rejectedClinic), false);
  assert.equal(isClinicAwaitingOtpActivation(rejectedClinic), false);
  assert.equal(isClinicManagementLocked('clinic_owner', rejectedClinic), true);
  assert.equal(isClinicManagementLocked('super_admin', rejectedClinic), false);
  assert.equal(isClinicManagementLocked('super_admin', null), false);
  assert.match(getClinicStatusHeadline('rejected'), /Rejected/);
});

test('buildOnboardClinicPayload captures admin_mobile_number cleanly for post-approval OTP', () => {
  const minimal = buildOnboardClinicPayload({
    fallbackPhone: '+917034579250',
  });

  assert.equal(minimal.clinic_name, 'New Clinic');
  assert.equal(minimal.phone_number, '+917034579250');
  assert.equal(minimal.admin_mobile_number, '+917034579250');
  assert.match(minimal.email, /@/);
  assert.ok(minimal.address.length > 0);
  assert.ok(minimal.city.length > 0);
  assert.ok(minimal.state.length > 0);

  const custom = buildOnboardClinicPayload({
    clinicName: '  Sunrise OPD  ',
    phoneNumber: ' +919876543210 ',
    adminMobile: ' 9811122233 ',
    email: ' owner@sunrise.in ',
    address: ' Station Road ',
    city: ' Thrissur ',
    state: ' Kerala ',
  });

  assert.equal(custom.clinic_name, 'Sunrise OPD');
  assert.equal(custom.phone_number, '+919876543210');
  assert.equal(custom.admin_mobile_number, '+919811122233');
  assert.equal(custom.email, 'owner@sunrise.in');
  assert.equal(custom.city, 'Thrissur');
});

test('register-clinic allows guests with editable mobile and locks mobile for signed-in users, clinic-status activates post-approval via OTP', () => {
  const registerPage = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'register-clinic', 'page.tsx'),
    'utf8'
  );
  assert.match(registerPage, /getServerAuthenticatedProfile/);
  assert.doesNotMatch(registerPage, /redirect\(REGISTER_CLINIC_LOGIN_HREF\)/);

  const registerClient = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'register-clinic', 'RegisterClinicClient.tsx'),
    'utf8'
  );
  assert.doesNotMatch(registerClient, /\brequired\b\s*(?:=|\/>|>)/);
  assert.match(registerClient, /submitClinicApplicationRequest/);
  assert.doesNotMatch(registerClient, /submitGuestClinicApplicationRequest/);
  assert.doesNotMatch(registerClient, /saveLastGuestApplicationRef/);
  assert.match(registerClient, /verifiedMobile/);
  assert.match(registerClient, /isMobileLocked/);
  assert.match(registerClient, /readOnly=\{isMobileLocked\}/);
  assert.match(registerClient, /\/clinic-status/);
  const step1Idx = registerClient.indexOf('{step === 1 && (');
  const step2Idx = registerClient.indexOf('{step === 2 && (');
  const adminFieldIdx = registerClient.indexOf('Primary Admin Full Name');
  const clinicFieldIdx = registerClient.indexOf('Clinic / Hospital Name');
  assert.ok(step1Idx !== -1 && step2Idx !== -1 && step1Idx < step2Idx);
  assert.ok(
    adminFieldIdx > step1Idx && adminFieldIdx < step2Idx,
    'Primary Admin fields must appear in Step 1 before Clinic Details'
  );
  assert.ok(
    clinicFieldIdx > step2Idx,
    'Clinic Details must appear in Step 2 after Step 1 Admin fields'
  );

  const guestPayload = buildGuestClinicApplicationPayload({
    clinicName: '  Horizone Clinic ',
    phoneNumber: '+91 98765 43210',
    adminFullName: 'Dr. Rajesh Menon',
    adminMobile: '9876543210',
    adminEmail: 'admin@horizone.in',
  });
  assert.equal(guestPayload.clinic_name, 'Horizone Clinic');
  assert.equal(guestPayload.admin_mobile_number, '+919876543210');

  const dataServiceSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'services', 'dataService.ts'),
    'utf8'
  );
  assert.match(dataServiceSource, /sendGuestClinicApplicationOtp/);
  assert.match(dataServiceSource, /verifyGuestClinicApplicationOtp/);

  const statusPage = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'clinic-status', 'page.tsx'),
    'utf8'
  );
  assert.doesNotMatch(statusPage, /fetchGuestClinicApplicationStatus/);
  assert.doesNotMatch(statusPage, /trackingRef/);
  assert.match(statusPage, /fetchMyClinicApplications/);
  assert.match(statusPage, /claimApprovedGuestApplicationRequest/);
  assert.match(statusPage, /resubmitGuestClinicApplicationRequest/);
  assert.match(statusPage, /getClinicApplicationHeadline/);
});

test('OTP redirect keeps normal users on main site, routes clinic roles to /clinicdashboard, routes super_admin to /super-admin', () => {
  assert.equal(resolvePostOtpRedirect('user', '/register-clinic'), '/register-clinic');
  assert.equal(resolvePostOtpRedirect('user', '/clinic-status'), '/clinic-status');
  assert.equal(resolvePostOtpRedirect('user', '/clinicdashboard'), '/');
  assert.equal(resolvePostOtpRedirect('user', '/clinicdashboard/doctors'), '/');
  assert.equal(resolvePostOtpRedirect('user', '/dashboard'), '/');
  assert.equal(resolvePostOtpRedirect('user', '/dashboard/doctors'), '/');
  assert.equal(resolvePostOtpRedirect('user', '/super-admin'), '/');
  assert.equal(resolvePostOtpRedirect('user', '//evil.example'), '/');
  assert.equal(resolvePostOtpRedirect('user', null), '/');

  assert.equal(resolvePostOtpRedirect('clinic_owner', '/'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/book'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/status'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/register-clinic'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/clinic-status'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/super-admin'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/clinicdashboard/approvals'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('clinic_owner', '/clinicdashboard/doctors'), '/clinicdashboard/doctors');
  assert.equal(resolvePostOtpRedirect('clinic_owner', null), '/clinicdashboard');

  assert.equal(resolvePostOtpRedirect('doctor', '/'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('doctor', '/clinicdashboard/doctors'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('doctor', '/clinicdashboard/sessions'), '/clinicdashboard/sessions');
  assert.equal(resolvePostOtpRedirect('doctor', '/super-admin'), '/clinicdashboard');
  assert.equal(resolvePostOtpRedirect('super_admin', null), '/super-admin');
  assert.equal(resolvePostOtpRedirect('super_admin', '/'), '/super-admin');
  assert.equal(resolvePostOtpRedirect('super_admin', '/clinicdashboard'), '/super-admin');
  assert.equal(resolvePostOtpRedirect('super_admin', '/super-admin'), '/super-admin');
});

test('frontend /super-admin proxy, server layout, and dashboard UI enforce authorization and expose application filters + details', () => {
  const proxySource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'supabase', 'proxy.ts'),
    'utf8'
  );
  assert.match(proxySource, /PROTECTED_PREFIXES = \['\/clinicdashboard', '\/dashboard', '\/super-admin'\]/);

  const superAdminLayout = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'super-admin', 'layout.tsx'),
    'utf8'
  );
  assert.match(superAdminLayout, /profileRow\.role !== 'super_admin'/);
  assert.match(superAdminLayout, /redirect\('\/login\?next=\/super-admin'\)/);
  assert.match(superAdminLayout, /redirect\('\/'\)/);
  assert.match(superAdminLayout, /redirect\('\/clinicdashboard'\)/);

  const dashboardClient = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'super-admin', 'SuperAdminDashboardClient.tsx'),
    'utf8'
  );
  assert.match(dashboardClient, /fetchAdminClinicApprovalsWithCounts/);
  assert.match(dashboardClient, /reviewClinicApprovalRequest/);
  assert.match(dashboardClient, /View Details/);
  assert.match(dashboardClient, /All Applications/);
  assert.match(dashboardClient, /Pending/);
  assert.match(dashboardClient, /Approved/);
  assert.match(dashboardClient, /Rejected/);
});

test('clinic onboarding form draft persists across login redirects and clears after submission', () => {
  const store = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };

  const sampleDraft: ClinicOnboardingDraft = {
    step: 3,
    name: 'Kochi Heart Care',
    type: 'Specialty Polyclinic',
    registrationNumber: 'KL-1029',
    email: 'care@kochiheart.in',
    phone: '+919876543210',
    address: '14 MG Road',
    city: 'Kochi',
    stateName: 'Kerala',
    postalCode: '682016',
    openingTime: '08:30',
    closingTime: '19:30',
    avgConsultMins: '15',
    walkinEnabled: true,
    adminName: 'Dr. Meera',
    adminPhone: '+919876543210',
    adminEmail: 'meera@kochiheart.in',
    agreedTerms: true,
  };

  saveClinicOnboardingDraft(sampleDraft, mockStorage);
  const restored = loadClinicOnboardingDraft(mockStorage);
  assert.deepEqual(restored, sampleDraft);

  clearClinicOnboardingDraft(mockStorage);
  assert.equal(loadClinicOnboardingDraft(mockStorage), null);
});

test('clinic-status page is authenticated-only: signed-in users see only their own applications via fetchMyClinicApplications', () => {
  const statusPage = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'clinic-status', 'page.tsx'),
    'utf8'
  );

  // No guest token lookup remains in the normal flow.
  assert.doesNotMatch(statusPage, /fetchGuestClinicApplicationStatus/);
  assert.doesNotMatch(statusPage, /loadLastGuestApplicationRef/);
  assert.match(statusPage, /fetchMyClinicApplications/);
  assert.match(statusPage, /currentUser/);
  assert.match(statusPage, /if\s*\(!currentUser\)\s*{[\s\S]*setClinics\(\[\]\)/);
});

test('public navbar omits Clinic Portal for unauthenticated users while sidebar targets /clinicdashboard', () => {
  const navConfig = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'navigation', 'nav-config.ts'),
    'utf8'
  );

  // Guest primary navbar keeps Home, Book Token, Live Queue (no Clinic Portal)
  assert.doesNotMatch(navConfig, /Unauthenticated visitor[\s\S]*Clinic Portal/);
  assert.match(navConfig, /getDashboardSidebarItems[\s\S]*\/clinicdashboard/);
});

test('clinic applicants route to /clinicdashboard with pending notice and wire applicant test OTP endpoints', () => {
  assert.equal(
    resolvePostOtpRedirect('user', null, { hasClinicApplication: true }),
    '/clinicdashboard'
  );
  assert.equal(
    resolvePostOtpRedirect('user', '/login', { hasClinicApplication: true }),
    '/clinicdashboard'
  );
  assert.equal(
    resolvePostOtpRedirect('user', null, { hasClinicApplication: false }),
    '/'
  );

  const shellSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'layout', 'DashboardShell.tsx'),
    'utf8'
  );
  assert.match(
    shellSource,
    /You can access these only after admin accepts your request\./
  );

  const dataServiceSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'services', 'dataService.ts'),
    'utf8'
  );
  assert.match(dataServiceSource, /\/api\/auth\/applicant-test-otp\/send/);
  assert.match(dataServiceSource, /\/api\/auth\/applicant-test-otp\/verify/);
});

test('fast login/logout optimizations keep proxy, signout route, and admin shells non-blocking', () => {
  const rootProxySource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'proxy.ts'),
    'utf8'
  );
  assert.match(rootProxySource, /api\|\/auth\/signout|api\/\|auth\/signout/);

  const supabaseProxySource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'supabase', 'proxy.ts'),
    'utf8'
  );
  assert.match(supabaseProxySource, /cookie\.name\.startsWith\('sb-'\)/);
  assert.doesNotMatch(supabaseProxySource, /supabase\.auth\.getUser\(\)/);

  const signoutRouteSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'auth', 'signout', 'route.ts'),
    'utf8'
  );
  assert.match(signoutRouteSource, /NextResponse\.json/);
  assert.doesNotMatch(signoutRouteSource, /revalidatePath/);

  const superAdminShellSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'super-admin', 'SuperAdminShell.tsx'),
    'utf8'
  );
  assert.match(superAdminShellSource, /loginUser/);
  assert.doesNotMatch(superAdminShellSource, /fetch\('\/auth\/signout'/);

  const superAdminDashboardSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'super-admin', 'SuperAdminDashboardClient.tsx'),
    'utf8'
  );
  assert.doesNotMatch(superAdminDashboardSource, /if\s*\(!isHydrated\)\s*return;/);

  const dashboardShellSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'layout', 'DashboardShell.tsx'),
    'utf8'
  );
  assert.doesNotMatch(dashboardShellSource, /fetch\('\/auth\/signout'/);
});

test('clinic dashboard and super-admin logouts prevent initialUser resurrection, discard stale 401s, and clear sb storage cleanly', () => {
  const dashboardShellSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'layout', 'DashboardShell.tsx'),
    'utf8'
  );
  assert.match(dashboardShellSource, /loggingOutRef/);
  assert.match(dashboardShellSource, /hydratedInitialUserRef/);
  assert.match(dashboardShellSource, /router\.replace\('\/'\)/);
  assert.match(dashboardShellSource, /window\.location\.replace\('\/'\)/);
  const logoutUserIndex = dashboardShellSource.indexOf('logoutUser();');
  const signOutIndex = dashboardShellSource.indexOf('await dataService.signOut();');
  assert.ok(
    logoutUserIndex !== -1 && signOutIndex !== -1 && logoutUserIndex < signOutIndex,
    'DashboardShell must call logoutUser() before awaiting dataService.signOut() so client state clears immediately'
  );

  const superAdminShellSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'super-admin', 'SuperAdminShell.tsx'),
    'utf8'
  );
  assert.match(superAdminShellSource, /loggingOutRef/);
  assert.match(superAdminShellSource, /hydratedInitialUserRef/);

  const appStateSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'context', 'AppStateContext.tsx'),
    'utf8'
  );
  assert.match(appStateSource, /teamClinicIdRef\.current\s*!==\s*clinicId/);
  assert.match(appStateSource, /isSigningOutNow\(\)/);

  const supabaseClientSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'supabase', 'client.ts'),
    'utf8'
  );
  assert.match(supabaseClientSource, /localStorage/);
  assert.match(supabaseClientSource, /sessionStorage/);
  assert.match(supabaseClientSource, /expires=Thu, 01 Jan 1970 00:00:00 GMT/);
});

test('post-OTP portal transition bypasses login flicker, suppresses duplicate profile fetch, and uses local getClaims() in portal gates', () => {
  const authScreenSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'auth', 'OtpAuthScreen.tsx'),
    'utf8'
  );
  assert.match(authScreenSource, /isPortalTarget/);
  assert.match(authScreenSource, /redirectingTarget/);
  assert.match(authScreenSource, /window\.location\.replace\(target\)/);
  assert.doesNotMatch(authScreenSource, /2500/);

  const navbarSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'components', 'layout', 'PublicNavbar.tsx'),
    'utf8'
  );
  assert.match(navbarSource, /isAuthRoute/);

  const dashboardLayoutSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'clinicdashboard', 'layout.tsx'),
    'utf8'
  );
  assert.match(dashboardLayoutSource, /supabase\.auth\.getClaims\(\)/);
  assert.doesNotMatch(dashboardLayoutSource, /supabase\.auth\.getUser\(\)/);

  const superAdminLayoutSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'app', 'super-admin', 'layout.tsx'),
    'utf8'
  );
  assert.match(superAdminLayoutSource, /supabase\.auth\.getClaims\(\)/);
  assert.doesNotMatch(superAdminLayoutSource, /supabase\.auth\.getUser\(\)/);

  const dataServiceSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'services', 'dataService.ts'),
    'utf8'
  );
  assert.match(dataServiceSource, /setOtpVerifyInFlight\(true\)/);
  assert.match(dataServiceSource, /setOtpVerifyInFlight\(false\)/);

  const appStateSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'context', 'AppStateContext.tsx'),
    'utf8'
  );
  assert.match(appStateSource, /isOtpVerifyInFlight\(\)/);
});

test('production builds never auto-enable mock mode or pre-authenticate INITIAL_ADMIN_PROFILE on first visit', () => {
  const dataServiceSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'services', 'dataService.ts'),
    'utf8'
  );
  assert.doesNotMatch(
    dataServiceSource,
    /!isSupabaseConfigured\s*\|\|\s*process\.env\.NEXT_PUBLIC_USE_MOCK_DATA/
  );
  assert.match(
    dataServiceSource,
    /const useMockMode = process\.env\.NEXT_PUBLIC_USE_MOCK_DATA === 'true';/
  );

  const appStateSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'context', 'AppStateContext.tsx'),
    'utf8'
  );
  assert.doesNotMatch(
    appStateSource,
    /useState<Profile \| null>\(\s*isMockMode \? INITIAL_ADMIN_PROFILE : null\s*\)/
  );
  assert.match(
    appStateSource,
    /const \[currentUser, setCurrentUser\] = useState<Profile \| null>\(null\);/
  );

  const configSource = fs.readFileSync(
    path.join(process.cwd(), 'src', 'lib', 'supabase', 'config.ts'),
    'utf8'
  );
  assert.match(configSource, /DEFAULT_PRODUCTION_SUPABASE_URL/);
  assert.equal(
    /service_role|sb_secret_|SUPABASE_SERVICE_ROLE_KEY/i.test(configSource),
    false
  );
});
