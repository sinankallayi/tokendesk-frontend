import type { BookingStatus, BookingType, ClinicStatus } from '@/types/database';

export const APP_NAME = 'TokenDesk';
export const APP_TAGLINE = 'Smart Outpatient Token & Live Queue OS';
export const DEMO_OTP_CODE = '123456';

export const CLINIC_TYPES = [
  'Multi-Specialty Clinic',
  'General Practice',
  'Specialty Polyclinic',
  'Pediatric Center',
  'Dental & Ortho Studio',
  'Diagnostic & OPD Center',
] as const;

export const MEDICAL_SPECIALTIES = [
  'Cardiology',
  'General Medicine',
  'Pediatrics',
  'Dermatology',
  'Orthopedics',
  'Gynecology & Obstetrics',
  'ENT & Head-Neck',
  'Ophthalmology',
  'Dental Care',
  'Neurology',
] as const;

export const DAYS_OF_WEEK = [
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
  { value: 7, short: 'Sun', label: 'Sunday' },
] as const;

export const DOCTOR_AVATAR_COLORS = [
  'bg-teal-600',
  'bg-sky-600',
  'bg-indigo-600',
  'bg-emerald-600',
  'bg-amber-600',
  'bg-rose-600',
] as const;

export type DoctorDutyStatus =
  | 'available'
  | 'in_consultation'
  | 'on_break'
  | 'off_duty';

export const DOCTOR_STATUS_META: Record<
  DoctorDutyStatus,
  { label: string; variant: 'emerald' | 'teal' | 'amber' | 'slate' }
> = {
  available: { label: 'Available', variant: 'emerald' },
  in_consultation: { label: 'In Consultation', variant: 'teal' },
  on_break: { label: 'On Break', variant: 'amber' },
  off_duty: { label: 'Off Duty', variant: 'slate' },
};

export const BOOKING_TYPE_META: Record<
  BookingType,
  { label: string; variant: 'sky' | 'teal' | 'amber' }
> = {
  online: { label: 'Online', variant: 'sky' },
  walk_in: { label: 'Walk-in', variant: 'teal' },
  phone: { label: 'Phone', variant: 'amber' },
};

export const CLINIC_STATUS_META: Record<
  ClinicStatus,
  { label: string; variant: 'emerald' | 'amber' | 'slate' }
> = {
  active: { label: 'Live & Accepting', variant: 'emerald' },
  pending_verification: { label: 'Verification Pending', variant: 'amber' },
  paused: { label: 'Bookings Paused', variant: 'slate' },
};

/** Mirrors public.bookings.booking_status values enforced by the queue RPCs. */
export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; variant: 'sky' | 'teal' | 'emerald' | 'amber' | 'rose' | 'slate' }
> = {
  booked: { label: 'Booked', variant: 'slate' },
  waiting: { label: 'Waiting', variant: 'sky' },
  consulting: { label: 'In Consultation', variant: 'emerald' },
  completed: { label: 'Completed', variant: 'teal' },
  skipped: { label: 'Skipped', variant: 'amber' },
  cancelled: { label: 'Cancelled', variant: 'rose' },
};
