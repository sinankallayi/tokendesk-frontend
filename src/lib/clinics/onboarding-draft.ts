export interface ClinicOnboardingDraft {
  step: 1 | 2 | 3;
  name: string;
  type: string;
  registrationNumber: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  stateName: string;
  postalCode: string;
  openingTime: string;
  closingTime: string;
  avgConsultMins: string;
  walkinEnabled: boolean;
  adminName: string;
  adminPhone: string;
  adminEmail: string;
  agreedTerms: boolean;
}

export const CLINIC_ONBOARDING_DRAFT_KEY = 'tokendesk_clinic_onboarding_draft_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getSessionStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveClinicOnboardingDraft(
  draft: ClinicOnboardingDraft,
  storage?: StorageLike | null
): void {
  const target = getSessionStorage(storage);
  if (!target) return;
  try {
    target.setItem(CLINIC_ONBOARDING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function loadClinicOnboardingDraft(
  storage?: StorageLike | null
): Partial<ClinicOnboardingDraft> | null {
  const target = getSessionStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(CLINIC_ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Partial<ClinicOnboardingDraft>;
  } catch {
    return null;
  }
}

export function clearClinicOnboardingDraft(storage?: StorageLike | null): void {
  const target = getSessionStorage(storage);
  if (!target) return;
  try {
    target.removeItem(CLINIC_ONBOARDING_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}
