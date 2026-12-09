import type { BookingStatus, ClinicStatus } from '@/types/database';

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
