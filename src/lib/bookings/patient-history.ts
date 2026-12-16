import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { PatientGender, Profile } from '../../types/database.ts';
import { normalizeMobileNumber } from '../auth/phone.ts';
import { getSupabaseClient } from '../supabase/client.ts';
import {
  ApiRequestError,
  fetchPublicGuestBookingQueue,
  loadGuestBookingPassesLocal,
  type GuestBookingPass,
  type PatientBookingSummary,
  type PatientLiveQueueEntry,
} from './patient-queue.ts';

export interface PatientHistory {
  bookings: PatientBookingSummary[];
  guestIds: Set<string>;
  guestQueuesById: Map<string, PatientLiveQueueEntry>;
  guestPassesById: Map<string, GuestBookingPass>;
  unavailableCount: number;
}

export function createEmptyPatientHistory(): PatientHistory {
  return {
    bookings: [],
    guestIds: new Set(),
    guestQueuesById: new Map(),
    guestPassesById: new Map(),
    unavailableCount: 0,
  };
}

export function isPatientAccountRole(role: string | null | undefined): boolean {
  return role === 'user' || role === 'patient';
}

export function confirmedPatientPhone(
  user: Pick<User, 'id' | 'phone' | 'phone_confirmed_at'> | null,
  profile: Pick<Profile, 'id' | 'role'> | null
): string | null {
  if (!user?.phone_confirmed_at || user.id !== profile?.id) return null;
  if (!isPatientAccountRole(profile.role)) return null;
  return user.phone ?? null;
}

export async function ensureAuthenticatedProfile(
  user: User | null,
  currentProfile: Profile | null
): Promise<Profile | null> {
  if (!user) return null;
  if (currentProfile && currentProfile.id === user.id) {
    return currentProfile;
  }
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data: row, error } = await supabase
    .from('profiles')
    .select('id, full_name, mobile_number, role, created_at')
    .eq('id', user.id)
    .single();

  if (error || !row) return null;

  return {
    id: row.id,
    full_name: row.full_name,
    mobile_number: row.mobile_number,
    phone: row.mobile_number ?? user.phone ?? '',
    email: user.email ?? '',
    role: row.role,
    clinic_id: null,
    created_at: row.created_at ?? '',
  };
}

// A saved pass is a reference, not proof of a booking or permission to cancel.
// Always prefer the account record and re-check other passes with the public API.
export async function mergeGuestBookings(
  accountBookings: PatientBookingSummary[],
  confirmedPhone: string | null,
  passes: readonly GuestBookingPass[]
): Promise<PatientHistory> {
  const history: PatientHistory = {
    bookings: [...accountBookings],
    guestIds: new Set(),
    guestQueuesById: new Map(),
    guestPassesById: new Map(),
    unavailableCount: 0,
  };
  if (!confirmedPhone || !passes.length) return history;
  const phone = normalizeMobileNumber(confirmedPhone);
  if (!phone.ok) return history;

  const seen = new Set(accountBookings.map((booking) => booking.booking_id));
  const matching = passes.filter((pass) => {
    if (typeof pass.patientPhone !== 'string' || !pass.bookingId.trim()) return false;
    const savedPhone = normalizeMobileNumber(pass.patientPhone);
    if (!savedPhone.ok || savedPhone.e164 !== phone.e164 || seen.has(pass.bookingId)) {
      return false;
    }
    seen.add(pass.bookingId);
    return true;
  });

  if (!matching.length) return history;

  const results = await Promise.allSettled(
    matching.map(async (pass) => {
      const statusToken =
        typeof pass.statusToken === 'string' && pass.statusToken.trim()
          ? pass.statusToken.trim()
          : null;

      let booking: PatientLiveQueueEntry;
      if (statusToken) {
        try {
          booking = await fetchPublicGuestBookingQueue(pass.bookingId, {
            statusToken,
          });
        } catch (err) {
          if (
            err instanceof ApiRequestError &&
            (err.status === 401 || err.status === 403)
          ) {
            booking = await fetchPublicGuestBookingQueue(pass.bookingId, {
              phone: phone.e164,
            });
          } else {
            throw err;
          }
        }
      } else {
        booking = await fetchPublicGuestBookingQueue(pass.bookingId, {
          phone: phone.e164,
        });
      }

      if (booking.booking_id !== pass.bookingId) {
        throw new Error('Booking reference mismatch.');
      }

      const enriched: PatientLiveQueueEntry = {
        ...booking,
        booked_at: booking.booked_at ?? pass.bookedAt ?? null,
        session_date: booking.session_date ?? (pass.sessionDate || null),
        session_name: booking.session_name ?? (pass.sessionName || null),
        start_time: booking.start_time ?? (pass.startTime || null),
        end_time: booking.end_time ?? (pass.endTime || null),
        doctor_id: booking.doctor_id ?? (pass.doctorId || null),
        doctor_name: booking.doctor_name ?? (pass.doctorName || null),
        doctor_specialization:
          booking.doctor_specialization ?? pass.doctorSpecialization ?? null,
        clinic_id: booking.clinic_id ?? (pass.clinicId || null),
        clinic_name: booking.clinic_name ?? (pass.clinicName || null),
      };

      return { pass, booking: enriched };
    })
  );

  for (const result of results) {
    if (result.status === 'fulfilled') {
      const { pass, booking } = result.value;
      history.guestIds.add(booking.booking_id);
      history.guestQueuesById.set(booking.booking_id, booking);
      history.guestPassesById.set(booking.booking_id, pass);
      history.bookings.push(booking);
    } else {
      history.unavailableCount++;
    }
  }

  history.bookings.sort((a, b) => (b.booked_at ?? '').localeCompare(a.booked_at ?? ''));
  return history;
}

interface StoredRecentPatient {
  fullName: string;
  mobileNumber: string;
  gender: PatientGender;
  relationMode: 'self' | 'other';
}

const RECENT_PATIENTS_STORAGE_KEY = 'tokendesk_recent_patients';
const syncedDeviceSessions = new Set<string>();

function readMatchingLocalRecentPatients(phoneE164: string): StoredRecentPatient[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_PATIENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: StoredRecentPatient[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<StoredRecentPatient>;
      if (typeof rec.fullName !== 'string' || typeof rec.mobileNumber !== 'string') {
        continue;
      }
      const norm = normalizeMobileNumber(rec.mobileNumber);
      if (!norm.ok || norm.e164 !== phoneE164) continue;
      const cleanName = rec.fullName.trim();
      if (cleanName.length < 2) continue;
      const gender: PatientGender =
        rec.gender === 'Male' || rec.gender === 'Female' || rec.gender === 'Other'
          ? rec.gender
          : 'Female';
      out.push({
        fullName: cleanName,
        mobileNumber: phoneE164,
        gender,
        relationMode: rec.relationMode === 'other' ? 'other' : 'self',
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Syncs browser-saved guest patient details for the logged-in patient's confirmed
 * mobile number into `profiles` (when name is blank/default) and `patients`.
 */
export async function syncGuestBrowserProfileData(params: {
  userId: string;
  profile: Profile;
  confirmedPhone: string | null;
}): Promise<Profile | null> {
  if (typeof window === 'undefined' || !params.confirmedPhone) return null;
  if (params.profile.id !== params.userId || !isPatientAccountRole(params.profile.role)) {
    return null;
  }

  const phone = normalizeMobileNumber(params.confirmedPhone);
  if (!phone.ok) return null;

  const syncKey = `${params.userId}:${phone.e164}`;
  if (syncedDeviceSessions.has(syncKey)) return null;

  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const matchingRecent = readMatchingLocalRecentPatients(phone.e164);
  const matchingPasses = loadGuestBookingPassesLocal().filter((pass) => {
    const norm = normalizeMobileNumber(pass.patientPhone);
    return norm.ok && norm.e164 === phone.e164 && pass.patientName.trim().length >= 2;
  });

  if (matchingRecent.length === 0 && matchingPasses.length === 0) {
    syncedDeviceSessions.add(syncKey);
    return null;
  }

  syncedDeviceSessions.add(syncKey);
  let updatedProfile: Profile | null = null;

  try {
    const existingName = (params.profile.full_name ?? '').trim();
    const needsProfileName =
      !existingName || existingName.toLowerCase() === 'user';
    const needsProfileMobile = !params.profile.mobile_number;

    const selfEntry = matchingRecent.find((item) => item.relationMode === 'self');
    const fallbackPassName =
      !selfEntry &&
      matchingRecent.every((item) => item.relationMode !== 'other') &&
      matchingPasses.length > 0
        ? matchingPasses[0].patientName.trim()
        : null;
    const candidateName = selfEntry?.fullName ?? fallbackPassName;

    if ((needsProfileName && candidateName) || needsProfileMobile) {
      const patch: { full_name?: string; mobile_number?: string } = {};
      if (needsProfileName && candidateName) {
        patch.full_name = candidateName;
      }
      if (needsProfileMobile) {
        patch.mobile_number = phone.e164;
      }
      const { error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', params.userId);
      if (!error) {
        updatedProfile = {
          ...params.profile,
          ...(patch.full_name ? { full_name: patch.full_name } : {}),
          ...(patch.mobile_number
            ? { mobile_number: patch.mobile_number, phone: patch.mobile_number }
            : {}),
        };
      }
    }

    // Sync guest-booked patient identities on this phone into `patients` table
    const untypedDb = supabase as unknown as SupabaseClient;
    const candidatesToSave: Array<{ fullName: string; gender: PatientGender }> = [];
    const seenLower = new Set<string>();

    for (const entry of matchingRecent) {
      const lower = entry.fullName.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      candidatesToSave.push({ fullName: entry.fullName, gender: entry.gender });
    }
    for (const pass of matchingPasses) {
      const clean = pass.patientName.trim();
      const lower = clean.toLowerCase();
      if (!clean || seenLower.has(lower)) continue;
      seenLower.add(lower);
      candidatesToSave.push({ fullName: clean, gender: 'Female' });
    }

    if (candidatesToSave.length > 0) {
      const { data: existingRows } = await untypedDb
        .from('patients')
        .select('full_name')
        .eq('owner_profile_id', params.userId)
        .eq('mobile_number', phone.e164);

      const existingNames = new Set(
        Array.isArray(existingRows)
          ? existingRows
              .map((r) =>
                typeof (r as { full_name?: unknown }).full_name === 'string'
                  ? (r as { full_name: string }).full_name.trim().toLowerCase()
                  : ''
              )
              .filter(Boolean)
          : []
      );

      const missingRows = candidatesToSave
        .filter((c) => !existingNames.has(c.fullName.toLowerCase()))
        .slice(0, 8)
        .map((c) => ({
          owner_profile_id: params.userId,
          full_name: c.fullName,
          mobile_number: phone.e164,
          gender: c.gender,
        }));

      if (missingRows.length > 0) {
        await untypedDb.from('patients').insert(missingRows);
      }
    }
  } catch {
    // Non-blocking background sync
  }

  return updatedProfile;
}
