import { normalizeMobileNumber } from '../auth/phone.ts';
import { getBrowserAuthHeaders } from '../supabase/client.ts';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

/**
 * Direct clinic registration entry point.
 * Both guests (who can type their mobile number) and authenticated users
 * (whose mobile number locks to their signed-in account) open `/register-clinic` directly.
 */
export const REGISTER_CLINIC_PATH = '/register-clinic';
export const REGISTER_CLINIC_LOGIN_HREF = '/login?next=%2Fregister-clinic';

export function getRegisterClinicHref(_isAuthenticated?: boolean): string {
  void _isAuthenticated;
  return REGISTER_CLINIC_PATH;
}

export interface BackendClinicRecord {
  id: string;
  record_type?: 'application' | 'clinic';
  clinic_name: string;
  clinic_type?: string | null;
  registration_number?: string | null;
  owner_id: string;
  phone_number: string;
  clinic_email?: string | null;
  admin_full_name?: string | null;
  admin_mobile_number?: string | null;
  admin_email?: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postal_code?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  avg_consultation_minutes?: number | null;
  walkin_enabled?: boolean | null;
  is_active: boolean;
  approval_status: ApprovalStatus;
  rejection_reason: string | null;
  admin_otp_verified?: boolean;
  otp_verified_at?: string | null;
  claimed_clinic_id?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  claimed_at?: string | null;
  created_at: string;
  updated_at?: string | null;
  owner?: {
    id: string;
    full_name?: string | null;
    mobile_number?: string | null;
  } | null;
}

export interface GuestClinicApplicationPayload {
  clinic_name: string;
  phone_number: string;
  admin_full_name: string;
  admin_mobile_number: string;
  clinic_email?: string | null;
  admin_email?: string | null;
  clinic_type?: string | null;
  registration_number?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  avg_consultation_minutes?: number;
  walkin_enabled?: boolean;
}

export interface GuestClinicApplicationReceipt {
  id: string;
  clinic_name: string;
  status: ApprovalStatus;
  admin_full_name: string;
  admin_mobile_number: string;
  submitted_at: string;
  status_token: string;
}

export interface GuestClinicApplicationRecord {
  id: string;
  clinic_name: string;
  clinic_type: string | null;
  registration_number: string | null;
  phone_number: string;
  clinic_email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  opening_time: string | null;
  closing_time: string | null;
  avg_consultation_minutes: number;
  walkin_enabled: boolean;
  admin_full_name: string;
  admin_mobile_number: string;
  admin_email: string | null;
  status: ApprovalStatus;
  rejection_reason: string | null;
  claimed_clinic_id: string | null;
  claimed_at: string | null;
  submitted_at: string;
  updated_at?: string | null;
}

export interface ClinicOnboardPayload {
  clinic_name: string;
  phone_number: string;
  admin_mobile_number?: string;
  email: string;
  address: string;
  city: string;
  state: string;
}

export interface ClinicResubmitPayload {
  clinic_name?: string;
  phone_number?: string;
  admin_mobile_number?: string;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
}

interface ApiResponseBody<T> {
  ok?: boolean;
  error?: { message?: string } | string;
  message?: string;
  clinic?: BackendClinicRecord;
  clinics?: BackendClinicRecord[];
  data?: T;
}

function extractApiErrorMessage(body: ApiResponseBody<unknown> | null, fallback: string): string {
  if (!body) return fallback;
  if (typeof body.error === 'string' && body.error.trim()) return body.error;
  if (body.error && typeof body.error === 'object' && typeof body.error.message === 'string') {
    return body.error.message;
  }
  if (typeof body.message === 'string' && body.message.trim()) return body.message;
  return fallback;
}

async function approvalFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const authHeaders = await getBrowserAuthHeaders();
  const mergedHeaders = {
    ...authHeaders,
    ...(init.headers as Record<string, string> | undefined),
  };
  return fetch(path, {
    credentials: 'include',
    ...init,
    ...(Object.keys(mergedHeaders).length > 0 ? { headers: mergedHeaders } : {}),
  });
}

export function isClinicApproved(
  clinic:
    | Pick<BackendClinicRecord, 'approval_status' | 'is_active' | 'admin_otp_verified'>
    | null
    | undefined
): boolean {
  return Boolean(
    clinic &&
      clinic.approval_status === 'approved' &&
      clinic.is_active === true &&
      clinic.admin_otp_verified !== false
  );
}

export function isClinicAwaitingOtpActivation(
  clinic:
    | Pick<BackendClinicRecord, 'approval_status' | 'is_active' | 'admin_otp_verified'>
    | null
    | undefined
): boolean {
  return Boolean(
    clinic &&
      clinic.approval_status === 'approved' &&
      (clinic.is_active !== true || clinic.admin_otp_verified === false)
  );
}

export function isClinicManagementLocked(
  role: string | null | undefined,
  clinic:
    | Pick<BackendClinicRecord, 'approval_status' | 'is_active' | 'admin_otp_verified'>
    | null
    | undefined
): boolean {
  if (role === 'super_admin') return false;
  if (role === 'clinic_owner' || role === 'clinic_admin') {
    return !isClinicApproved(clinic);
  }
  return clinic ? !isClinicApproved(clinic) : false;
}

export function getClinicStatusHeadline(status: ApprovalStatus): string {
  switch (status) {
    case 'approved':
      return 'Clinic Approved & Active';
    case 'rejected':
      return 'Application Rejected — Action Required';
    case 'pending':
    default:
      return 'Waiting for Super Admin Approval';
  }
}

export function getClinicApplicationHeadline(
  clinic: Pick<BackendClinicRecord, 'approval_status' | 'is_active' | 'admin_otp_verified'>
): string {
  if (clinic.approval_status === 'approved') {
    return isClinicApproved(clinic)
      ? 'Clinic Approved & Active'
      : 'Approved — Verify Admin Mobile OTP to Activate';
  }
  return getClinicStatusHeadline(clinic.approval_status);
}

export function buildOnboardClinicPayload(input: {
  clinicName?: string;
  phoneNumber?: string;
  adminMobile?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  fallbackPhone?: string | null;
}): ClinicOnboardPayload {
  const clinicName = input.clinicName?.trim() || 'New Clinic';
  const rawPhone =
    input.phoneNumber?.trim() ||
    input.adminMobile?.trim() ||
    input.fallbackPhone?.trim() ||
    '';
  const rawAdminMobile = input.adminMobile?.trim() || rawPhone;
  const normalizedAdmin = rawAdminMobile
    ? normalizeMobileNumber(rawAdminMobile, '+91')
    : null;
  const adminMobile =
    normalizedAdmin && normalizedAdmin.ok ? normalizedAdmin.e164 : rawAdminMobile;
  const email = input.email?.trim() || 'pending-review@clinic.tokendesk.local';
  const address = input.address?.trim() || 'Address to be updated';
  const city = input.city?.trim() || 'City pending';
  const state = input.state?.trim() || 'State pending';

  return {
    clinic_name: clinicName,
    phone_number: rawPhone,
    ...(adminMobile ? { admin_mobile_number: adminMobile } : {}),
    email,
    address,
    city,
    state,
  };
}

export async function fetchMyClinicApplications(): Promise<BackendClinicRecord[]> {
  const res = await approvalFetch('/api/my/clinic-applications', {
    method: 'GET',
    cache: 'no-store',
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{
    clinics?: BackendClinicRecord[];
  }> | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to load clinic applications.'));
  }
  return body?.clinics ?? body?.data?.clinics ?? [];
}

export async function activateApprovedClinicRequest(
  clinicId: string
): Promise<BackendClinicRecord> {
  const res = await approvalFetch(`/api/clinics/${encodeURIComponent(clinicId)}/activate`, {
    method: 'POST',
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{
    clinic?: BackendClinicRecord;
  }> | null;
  if (!res.ok) {
    throw new Error(
      extractApiErrorMessage(body, 'Failed to activate clinic after OTP verification.')
    );
  }
  const clinic = body?.clinic ?? body?.data?.clinic;
  if (!clinic) {
    throw new Error('Clinic activation response was empty.');
  }
  return clinic;
}

export function buildClinicApplicationPayload(input: {
  clinicName?: string;
  clinicType?: string;
  registrationNumber?: string;
  clinicEmail?: string;
  phoneNumber?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  openingTime?: string;
  closingTime?: string;
  avgConsultationMinutes?: number;
  walkinEnabled?: boolean;
  adminFullName?: string;
  adminMobile?: string;
  adminEmail?: string;
}): GuestClinicApplicationPayload {
  const clinicName = input.clinicName?.trim() || 'New Clinic';
  const rawAdminMobile = input.adminMobile?.trim() || input.phoneNumber?.trim() || '';
  const normalizedAdmin = rawAdminMobile
    ? normalizeMobileNumber(rawAdminMobile, '+91')
    : null;
  const adminMobile =
    normalizedAdmin && normalizedAdmin.ok ? normalizedAdmin.e164 : rawAdminMobile;
  const phoneNumber = input.phoneNumber?.trim() || adminMobile;
  const adminFullName = input.adminFullName?.trim() || 'Clinic Administrator';

  return {
    clinic_name: clinicName,
    phone_number: phoneNumber,
    admin_full_name: adminFullName,
    admin_mobile_number: adminMobile,
    ...(input.clinicEmail?.trim() ? { clinic_email: input.clinicEmail.trim() } : {}),
    ...(input.adminEmail?.trim() ? { admin_email: input.adminEmail.trim() } : {}),
    ...(input.clinicType?.trim() ? { clinic_type: input.clinicType.trim() } : {}),
    ...(input.registrationNumber?.trim()
      ? { registration_number: input.registrationNumber.trim() }
      : {}),
    ...(input.address?.trim() ? { address: input.address.trim() } : {}),
    ...(input.city?.trim() ? { city: input.city.trim() } : {}),
    ...(input.state?.trim() ? { state: input.state.trim() } : {}),
    ...(input.postalCode?.trim() ? { postal_code: input.postalCode.trim() } : {}),
    ...(input.openingTime?.trim() ? { opening_time: input.openingTime.trim() } : {}),
    ...(input.closingTime?.trim() ? { closing_time: input.closingTime.trim() } : {}),
    ...(typeof input.avgConsultationMinutes === 'number'
      ? { avg_consultation_minutes: input.avgConsultationMinutes }
      : {}),
    ...(typeof input.walkinEnabled === 'boolean'
      ? { walkin_enabled: input.walkinEnabled }
      : {}),
  };
}

/** @deprecated Guest naming retained as an alias; submission is authenticated-only. */
export const buildGuestClinicApplicationPayload = buildClinicApplicationPayload;

export async function submitClinicApplicationRequest(
  payload: GuestClinicApplicationPayload
): Promise<GuestClinicApplicationReceipt> {
  const res = await approvalFetch('/api/clinic-applications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as
    | (ApiResponseBody<unknown> & { application?: GuestClinicApplicationReceipt })
    | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to submit clinic application.'));
  }
  const application = body?.application;
  if (!application) {
    throw new Error('Clinic application receipt was empty.');
  }
  return application;
}

/** @deprecated Guest naming retained as an alias; submission is authenticated-only. */
export const submitGuestClinicApplicationRequest = submitClinicApplicationRequest;

export async function fetchGuestClinicApplicationStatus(
  applicationId: string,
  statusToken?: string | null
): Promise<GuestClinicApplicationRecord> {
  // The tracking token is sent ONLY in the x-application-token header —
  // never in the URL/query string, where it would land in access logs.
  const res = await approvalFetch(
    `/api/clinic-applications/${encodeURIComponent(applicationId)}/status`,
    {
      method: 'GET',
      cache: 'no-store',
      headers: statusToken
        ? { 'x-application-token': statusToken }
        : undefined,
    }
  );
  const body = (await res.json().catch(() => null)) as
    | (ApiResponseBody<unknown> & { application?: GuestClinicApplicationRecord })
    | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to load clinic application status.'));
  }
  if (!body?.application) {
    throw new Error('Clinic application status response was empty.');
  }
  return body.application;
}

export async function resubmitGuestClinicApplicationRequest(
  applicationId: string,
  payload: {
    status_token?: string | null;
    clinic_name?: string;
    phone_number?: string;
    admin_full_name?: string;
    admin_mobile_number?: string;
    clinic_email?: string | null;
    admin_email?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
  }
): Promise<GuestClinicApplicationRecord> {
  // Send the tracking token in a header, not the request body/URL.
  const { status_token: tokenFromPayload, ...rest } = payload;
  const res = await approvalFetch(
    `/api/clinic-applications/${encodeURIComponent(applicationId)}/resubmit`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(tokenFromPayload
          ? { 'x-application-token': tokenFromPayload }
          : {}),
      },
      body: JSON.stringify(rest),
    }
  );
  const body = (await res.json().catch(() => null)) as
    | (ApiResponseBody<unknown> & { application?: GuestClinicApplicationRecord })
    | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to resubmit clinic application.'));
  }
  if (!body?.application) {
    throw new Error('Clinic application resubmission response was empty.');
  }
  return body.application;
}

export async function claimApprovedGuestApplicationRequest(
  applicationId: string
): Promise<BackendClinicRecord> {
  const res = await approvalFetch(
    `/api/clinic-applications/${encodeURIComponent(applicationId)}/claim`,
    {
      method: 'POST',
    }
  );
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{
    clinic?: BackendClinicRecord;
  }> | null;
  if (!res.ok) {
    throw new Error(
      extractApiErrorMessage(body, 'Failed to activate clinic after OTP verification.')
    );
  }
  const clinic = body?.clinic ?? body?.data?.clinic;
  if (!clinic) {
    throw new Error('Clinic activation response was empty.');
  }
  return clinic;
}

export async function fetchManagedClinics(): Promise<BackendClinicRecord[]> {
  const res = await approvalFetch('/api/clinics', {
    method: 'GET',
    cache: 'no-store',
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{ clinics?: BackendClinicRecord[] }> | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to load clinic applications.'));
  }
  return body?.clinics ?? body?.data?.clinics ?? [];
}

export async function onboardClinicRequest(
  payload: ClinicOnboardPayload
): Promise<BackendClinicRecord> {
  const res = await approvalFetch('/api/clinics/onboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{ clinic?: BackendClinicRecord }> | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to submit clinic application.'));
  }
  const clinic = body?.clinic ?? body?.data?.clinic;
  if (!clinic) {
    throw new Error('Clinic application response was empty.');
  }
  return clinic;
}

export async function createPendingClinicRequest(
  payload: ClinicOnboardPayload
): Promise<BackendClinicRecord> {
  const res = await approvalFetch('/api/clinics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{ clinic?: BackendClinicRecord }> | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to submit clinic registration.'));
  }
  const clinic = body?.clinic ?? body?.data?.clinic;
  if (!clinic) {
    throw new Error('Clinic registration response was empty.');
  }
  return clinic;
}

export async function resubmitRejectedClinicRequest(
  clinicId: string,
  payload: ClinicResubmitPayload
): Promise<BackendClinicRecord> {
  const res = await approvalFetch(`/api/clinics/${encodeURIComponent(clinicId)}/resubmit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{ clinic?: BackendClinicRecord }> | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to resubmit clinic application.'));
  }
  const clinic = body?.clinic ?? body?.data?.clinic;
  if (!clinic) {
    throw new Error('Clinic resubmission response was empty.');
  }
  return clinic;
}

export interface AdminApprovalCounts {
  pending: number;
  approved: number;
  rejected: number;
  all: number;
}

export async function fetchAdminClinicApprovalsWithCounts(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending'
): Promise<{ clinics: BackendClinicRecord[]; counts: AdminApprovalCounts }> {
  const res = await approvalFetch(`/api/admin/clinic-approvals?status=${encodeURIComponent(status)}`, {
    method: 'GET',
    cache: 'no-store',
  });
  const body = (await res.json().catch(() => null)) as
    | (ApiResponseBody<{ clinics?: BackendClinicRecord[]; counts?: AdminApprovalCounts }> & {
        counts?: AdminApprovalCounts;
      })
    | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, 'Failed to load clinic approvals.'));
  }
  const clinics = body?.clinics ?? body?.data?.clinics ?? [];
  const counts = body?.counts ??
    body?.data?.counts ?? {
      pending: clinics.filter((c) => c.approval_status === 'pending').length,
      approved: clinics.filter((c) => c.approval_status === 'approved').length,
      rejected: clinics.filter((c) => c.approval_status === 'rejected').length,
      all: clinics.length,
    };
  return { clinics, counts };
}

export async function fetchAdminClinicApprovals(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending'
): Promise<BackendClinicRecord[]> {
  const { clinics } = await fetchAdminClinicApprovalsWithCounts(status);
  return clinics;
}

export async function reviewClinicApprovalRequest(
  clinicId: string,
  input:
    | { action: 'approve'; record_type?: 'application' | 'clinic' }
    | { action: 'reject'; rejection_reason: string; record_type?: 'application' | 'clinic' }
): Promise<BackendClinicRecord> {
  const res = await approvalFetch(`/api/admin/clinic-approvals/${encodeURIComponent(clinicId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<{ clinic?: BackendClinicRecord }> | null;
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, `Failed to ${input.action} clinic application.`));
  }
  const clinic = body?.clinic ?? body?.data?.clinic;
  if (!clinic) {
    throw new Error('Approval review response was empty.');
  }
  return clinic;
}

export async function archiveApprovedClinicRequest(
  clinic: BackendClinicRecord,
  confirmationName: string
): Promise<void> {
  const res = await approvalFetch(`/api/admin/clinic-approvals/${encodeURIComponent(clinic.id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true, confirmation_name: confirmationName, record_type: clinic.record_type ?? 'clinic' }),
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<unknown> | null;
  if (!res.ok) throw new Error(extractApiErrorMessage(body, 'Failed to archive clinic.'));
}

export async function deactivateApprovedClinicRequest(clinic: BackendClinicRecord): Promise<void> {
  const clinicId = clinic.claimed_clinic_id ?? clinic.id;
  const res = await approvalFetch(`/api/admin/clinic-approvals/${encodeURIComponent(clinicId)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'deactivate', record_type: 'clinic' }),
  });
  const body = (await res.json().catch(() => null)) as ApiResponseBody<unknown> | null;
  if (!res.ok) throw new Error(extractApiErrorMessage(body, 'Failed to deactivate clinic.'));
}
