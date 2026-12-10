'use client';

import { useEffect, useState } from 'react';
import {
  DOCTOR_AVATAR_COLORS,
  type DoctorDutyStatus,
} from '@/lib/constants';
import type { Doctor, SessionDate } from '@/types/database';

export interface DoctorUiMeta {
  duty_status?: DoctorDutyStatus;
  avatar_color?: string;
  room_number?: string;
  qualification?: string;
  registration_number?: string;
  consultation_fee?: number;
  avg_consultation_minutes?: number;
  bio?: string;
}

export interface SessionUiMeta {
  token_prefix?: string;
  days_of_week?: number[];
  walkin_buffer_tokens?: number;
  avg_minutes_per_patient?: number;
  booking_opens_before_minutes?: number;
}

const DOCTOR_META_STORAGE_KEY = 'tokendesk_doctor_ui_meta_v1';
const SESSION_META_STORAGE_KEY = 'tokendesk_session_ui_meta_v1';
const PORTAL_META_EVENT = 'tokendesk:portal-meta-changed';

function readMetaRecord<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, T>;
  } catch {
    return {};
  }
}

function writeMetaRecord<T>(key: string, next: Record<string, T>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(PORTAL_META_EVENT));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function getDoctorAvatarColor(
  doctorId: string,
  index: number,
  meta?: DoctorUiMeta
): string {
  void doctorId;
  if (meta?.avatar_color && meta.avatar_color.trim()) {
    return meta.avatar_color;
  }
  return DOCTOR_AVATAR_COLORS[index % DOCTOR_AVATAR_COLORS.length];
}

export function resolveDoctorDutyStatus(
  doc: Pick<Doctor, 'is_active'>,
  meta: DoctorUiMeta | undefined,
  isConsulting: boolean
): DoctorDutyStatus {
  if (meta?.duty_status) {
    return meta.duty_status;
  }
  if (!doc.is_active) {
    return 'off_duty';
  }
  if (isConsulting) {
    return 'in_consultation';
  }
  return 'available';
}

export function isoDateToWeekday(iso: string): number {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return 1;
  }
  const [y, m, d] = parts;
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

export function getMatchingUpcomingDates(
  daysOfWeek: number[],
  horizonDays = 7
): string[] {
  const results: string[] = [];
  const baseMs = Date.now();
  for (let i = 0; i < horizonDays; i++) {
    const dt = new Date(baseMs + i * 86400000);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    if (daysOfWeek.includes(isoDateToWeekday(iso))) {
      results.push(iso);
    }
  }
  return results;
}

export function resolveSessionDays(
  sessionId: string,
  meta: SessionUiMeta | undefined,
  sessionDates: Pick<SessionDate, 'session_id' | 'session_date'>[]
): number[] {
  if (meta?.days_of_week && meta.days_of_week.length > 0) {
    return [...meta.days_of_week].sort((a, b) => a - b);
  }
  const derived = Array.from(
    new Set(
      sessionDates
        .filter((d) => d.session_id === sessionId)
        .map((d) => isoDateToWeekday(d.session_date))
    )
  ).sort((a, b) => a - b);
  if (derived.length > 0) {
    return derived;
  }
  return [1, 2, 3, 4, 5, 6];
}

export function saveDoctorUiMeta(doctorId: string, patch: DoctorUiMeta): void {
  if (!doctorId) return;
  const current = readMetaRecord<DoctorUiMeta>(DOCTOR_META_STORAGE_KEY);
  const next: Record<string, DoctorUiMeta> = {
    ...current,
    [doctorId]: {
      ...(current[doctorId] ?? {}),
      ...patch,
    },
  };
  writeMetaRecord(DOCTOR_META_STORAGE_KEY, next);
}

export function updateDoctorDutyStatus(
  doctorId: string,
  dutyStatus: DoctorDutyStatus
): void {
  saveDoctorUiMeta(doctorId, { duty_status: dutyStatus });
}

export function migrateDoctorUiMeta(fromId: string, toId: string): void {
  if (!fromId || !toId || fromId === toId) return;
  const current = readMetaRecord<DoctorUiMeta>(DOCTOR_META_STORAGE_KEY);
  const existing = current[fromId];
  if (!existing) return;
  const next: Record<string, DoctorUiMeta> = {
    ...current,
    [toId]: {
      ...existing,
      ...(current[toId] ?? {}),
    },
  };
  delete next[fromId];
  writeMetaRecord(DOCTOR_META_STORAGE_KEY, next);
}

export function removeDoctorUiMeta(doctorId: string): void {
  if (!doctorId) return;
  const current = readMetaRecord<DoctorUiMeta>(DOCTOR_META_STORAGE_KEY);
  if (!(doctorId in current)) return;
  const next: Record<string, DoctorUiMeta> = { ...current };
  delete next[doctorId];
  writeMetaRecord(DOCTOR_META_STORAGE_KEY, next);
}

export function saveSessionUiMeta(sessionId: string, patch: SessionUiMeta): void {
  if (!sessionId) return;
  const current = readMetaRecord<SessionUiMeta>(SESSION_META_STORAGE_KEY);
  const next: Record<string, SessionUiMeta> = {
    ...current,
    [sessionId]: {
      ...(current[sessionId] ?? {}),
      ...patch,
    },
  };
  writeMetaRecord(SESSION_META_STORAGE_KEY, next);
}

export function migrateSessionUiMeta(fromId: string, toId: string): void {
  if (!fromId || !toId || fromId === toId) return;
  const current = readMetaRecord<SessionUiMeta>(SESSION_META_STORAGE_KEY);
  const existing = current[fromId];
  if (!existing) return;
  const next: Record<string, SessionUiMeta> = {
    ...current,
    [toId]: {
      ...existing,
      ...(current[toId] ?? {}),
    },
  };
  delete next[fromId];
  writeMetaRecord(SESSION_META_STORAGE_KEY, next);
}

export function removeSessionUiMeta(sessionId: string): void {
  if (!sessionId) return;
  const current = readMetaRecord<SessionUiMeta>(SESSION_META_STORAGE_KEY);
  if (!(sessionId in current)) return;
  const next: Record<string, SessionUiMeta> = { ...current };
  delete next[sessionId];
  writeMetaRecord(SESSION_META_STORAGE_KEY, next);
}

export function usePortalUiMeta() {
  const [doctorMeta, setDoctorMeta] = useState<Record<string, DoctorUiMeta>>({});
  const [sessionMeta, setSessionMeta] = useState<Record<string, SessionUiMeta>>({});

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (!active) return;
      setDoctorMeta(readMetaRecord<DoctorUiMeta>(DOCTOR_META_STORAGE_KEY));
      setSessionMeta(readMetaRecord<SessionUiMeta>(SESSION_META_STORAGE_KEY));
    };

    const timer = window.setTimeout(sync, 0);
    const handleEvent = () => sync();

    window.addEventListener(PORTAL_META_EVENT, handleEvent);
    window.addEventListener('storage', handleEvent);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener(PORTAL_META_EVENT, handleEvent);
      window.removeEventListener('storage', handleEvent);
    };
  }, []);

  return {
    doctorMeta,
    sessionMeta,
    saveDoctorUiMeta,
    updateDoctorDutyStatus,
    saveSessionUiMeta,
  };
}
