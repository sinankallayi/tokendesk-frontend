'use client';

import React, { useState } from 'react';
import { CalendarClock, Sparkles } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { computeOptimalCapacity } from '@/lib/utils';
import type { DoctorSession } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/ToastProvider';

interface SessionFormModalProps {
  open: boolean;
  onClose: () => void;
  doctorId: string;
  editingSession: DoctorSession | null;
}

const PRESETS = [
  {
    label: 'Morning OPD',
    session_name: 'Morning OPD',
    start_time: '09:00',
    end_time: '13:00',
    token_limit: 24,
  },
  {
    label: 'Afternoon Review',
    session_name: 'Afternoon Follow-up OPD',
    start_time: '14:00',
    end_time: '17:00',
    token_limit: 15,
  },
  {
    label: 'Evening Clinic',
    session_name: 'Evening Specialty Clinic',
    start_time: '17:30',
    end_time: '20:30',
    token_limit: 18,
  },
];

function SessionFormInner({
  onClose,
  doctorId,
  editingSession,
}: {
  onClose: () => void;
  doctorId: string;
  editingSession: DoctorSession | null;
}) {
  const { doctors, addSession, updateSession } = useAppState();
  const { showToast } = useToast();

  const doctor = doctors.find((d) => d.id === doctorId);

  const [name, setName] = useState(editingSession?.session_name ?? 'Morning OPD');
  const [startTime, setStartTime] = useState(editingSession?.start_time?.slice(0, 5) ?? '09:00');
  const [endTime, setEndTime] = useState(editingSession?.end_time?.slice(0, 5) ?? '13:00');
  const [tokenLimit, setTokenLimit] = useState(
    String(editingSession?.token_limit ?? 20)
  );
  const [isActive, setIsActive] = useState(editingSession?.is_active ?? true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setName(preset.session_name);
    setStartTime(preset.start_time);
    setEndTime(preset.end_time);
    setTokenLimit(String(preset.token_limit));
  };

  const numericLimit = Math.max(1, Number(tokenLimit) || 1);
  // Advisory only: assume a typical 12-minute consultation when sizing the
  // window; the stored record carries only token_limit.
  const optimalCapacity = computeOptimalCapacity(startTime, endTime, 12);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Enter a clear session name.');
      return;
    }
    if (endTime <= startTime) {
      setError('Session end time must be after start time.');
      return;
    }
    if (!Number.isInteger(Number(tokenLimit)) || numericLimit < 1 || numericLimit > 500) {
      setError('Token limit must be an integer between 1 and 500.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (editingSession) {
        await updateSession(editingSession.id, {
          session_name: name.trim(),
          start_time: startTime,
          end_time: endTime,
          token_limit: numericLimit,
          is_active: isActive,
        });
        showToast({
          variant: 'success',
          title: 'OPD Session Updated',
          description: `${name.trim()} saved.`,
        });
      } else {
        await addSession({
          doctor_id: doctorId,
          session_name: name.trim(),
          start_time: startTime,
          end_time: endTime,
          token_limit: numericLimit,
          is_active: isActive,
        });
        showToast({
          variant: 'success',
          title: 'OPD Session Created',
          description: `${name.trim()} added for ${doctor?.full_name ?? 'doctor'}. Add bookable dates from the sessions page.`,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save session.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!editingSession && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5 text-teal-600" />
            Quick Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <Input
        label="Session Title"
        required
        placeholder="e.g. Morning Cardiology OPD"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
        <Input
          label="Start Time"
          type="time"
          required
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
        />
        <Input
          label="End Time"
          type="time"
          required
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
        />
        <Input
          label="Token Limit (per date)"
          type="number"
          min={1}
          max={500}
          required
          value={tokenLimit}
          onChange={(e) => setTokenLimit(e.target.value)}
        />
      </div>

      {optimalCapacity > 0 && numericLimit > optimalCapacity && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Note: token limit ({numericLimit}) exceeds the estimated window
          capacity (~{optimalCapacity} patients at 12 min each).
        </div>
      )}

      <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
        <span className="text-xs font-semibold text-slate-800">
          Session Active &amp; visible to patients
        </span>
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="h-4 w-4 accent-teal-600 rounded"
        />
      </label>

      <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          type="submit"
          leftIcon={<CalendarClock className="h-4 w-4" />}
          isLoading={saving}
        >
          {editingSession ? 'Save Session' : 'Create Session'}
        </Button>
      </div>
    </form>
  );
}

export function SessionFormModal({
  open,
  onClose,
  doctorId,
  editingSession,
}: SessionFormModalProps) {
  const { doctors } = useAppState();
  const doctor = doctors.find((d) => d.id === doctorId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingSession ? 'Edit Doctor OPD Session' : 'Configure New OPD Session'}
      description={
        doctor
          ? `Schedule & token capacity rules for ${doctor.full_name} (${doctor.specialization ?? 'General'}).`
          : 'Configure timing and capacity for this session.'
      }
      maxWidthClass="max-w-2xl"
    >
      {open && (
        <SessionFormInner
          key={`${editingSession?.id ?? 'new-session'}-${doctorId}`}
          onClose={onClose}
          doctorId={doctorId}
          editingSession={editingSession}
        />
      )}
    </Modal>
  );
}
