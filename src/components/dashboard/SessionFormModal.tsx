'use client';

import React, { useState } from 'react';
import { CalendarClock, Sparkles } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DAYS_OF_WEEK } from '@/lib/constants';
import { computeOptimalCapacity, formatTokenCode } from '@/lib/utils';
import type { DoctorSession, SessionStatus } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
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
    name: 'Morning OPD Session',
    start_time: '09:00',
    end_time: '13:00',
    days_of_week: [1, 2, 3, 4, 5, 6],
    max_tokens: 24,
    walkin_buffer_tokens: 4,
  },
  {
    label: 'Afternoon Review',
    name: 'Afternoon Follow-up OPD',
    start_time: '14:00',
    end_time: '17:00',
    days_of_week: [1, 3, 5],
    max_tokens: 15,
    walkin_buffer_tokens: 3,
  },
  {
    label: 'Evening Clinic',
    name: 'Evening Specialty Clinic',
    start_time: '17:30',
    end_time: '20:30',
    days_of_week: [1, 2, 3, 4, 5],
    max_tokens: 18,
    walkin_buffer_tokens: 3,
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
  const { activeClinicId, doctors, addSession, updateSession } = useAppState();
  const { showToast } = useToast();

  const doctor = doctors.find((d) => d.id === doctorId);

  const [name, setName] = useState(
    editingSession?.name ?? 'Morning OPD Session'
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    editingSession?.days_of_week ?? [1, 2, 3, 4, 5, 6]
  );
  const [startTime, setStartTime] = useState(
    editingSession?.start_time ?? '09:00'
  );
  const [endTime, setEndTime] = useState(editingSession?.end_time ?? '13:00');
  const [tokenPrefix, setTokenPrefix] = useState(
    editingSession?.token_prefix ?? 'A'
  );
  const [maxTokens, setMaxTokens] = useState(
    String(editingSession?.max_tokens ?? 20)
  );
  const [walkinBuffer, setWalkinBuffer] = useState(
    String(editingSession?.walkin_buffer_tokens ?? 4)
  );
  const [avgMinutes, setAvgMinutes] = useState(
    String(
      editingSession?.avg_minutes_per_patient ??
        doctor?.avg_consultation_minutes ??
        12
    )
  );
  const [bookingOpensBefore, setBookingOpensBefore] = useState(
    String(editingSession?.booking_opens_before_minutes ?? 1440)
  );
  const [status, setStatus] = useState<SessionStatus>(
    editingSession?.status ?? 'live'
  );
  const [isActive, setIsActive] = useState(editingSession?.is_active ?? true);
  const [error, setError] = useState('');

  const toggleDay = (dayVal: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(dayVal)
        ? prev.filter((d) => d !== dayVal)
        : [...prev, dayVal].sort((a, b) => a - b)
    );
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setName(preset.name);
    setStartTime(preset.start_time);
    setEndTime(preset.end_time);
    setDaysOfWeek(preset.days_of_week);
    setMaxTokens(String(preset.max_tokens));
    setWalkinBuffer(String(preset.walkin_buffer_tokens));
  };

  const optimalCapacity = computeOptimalCapacity(
    startTime,
    endTime,
    Math.max(5, Number(avgMinutes) || 12)
  );
  const numericMax = Math.max(1, Number(maxTokens) || 1);
  const numericBuffer = Math.max(0, Number(walkinBuffer) || 0);
  const cleanPrefix = (tokenPrefix || 'A').trim().toUpperCase().slice(0, 3);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      setError('Enter a clear session name.');
      return;
    }
    if (daysOfWeek.length === 0) {
      setError('Select at least one day of the week.');
      return;
    }
    if (endTime <= startTime) {
      setError('Session end time must be after start time.');
      return;
    }
    if (numericBuffer >= numericMax) {
      setError('Walk-in buffer must be lower than total max tokens.');
      return;
    }

    const payload = {
      clinic_id: activeClinicId,
      doctor_id: doctorId,
      name: name.trim(),
      days_of_week: daysOfWeek,
      start_time: startTime,
      end_time: endTime,
      max_tokens: numericMax,
      walkin_buffer_tokens: numericBuffer,
      token_prefix: cleanPrefix,
      avg_minutes_per_patient: Math.max(5, Number(avgMinutes) || 12),
      booking_opens_before_minutes: Number(bookingOpensBefore) || 1440,
      is_active: isActive,
      status,
    };

    if (editingSession) {
      updateSession(editingSession.id, payload);
      showToast({
        variant: 'success',
        title: 'OPD Session Updated',
        description: `${payload.name} (${cleanPrefix}-series) saved.`,
      });
    } else {
      addSession(payload);
      showToast({
        variant: 'success',
        title: 'OPD Session Created',
        description: `${payload.name} added for ${doctor?.full_name ?? 'doctor'}.`,
      });
    }

    onClose();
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="sm:col-span-2">
          <Input
            label="Session Title"
            required
            placeholder="e.g. Morning Cardiology OPD"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Input
          label="Token Prefix"
          required
          maxLength={3}
          placeholder="A"
          value={tokenPrefix}
          onChange={(e) => setTokenPrefix(e.target.value.toUpperCase())}
        />
      </div>

      {/* Days of Week */}
      <div className="space-y-1.5">
        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Operating Days <span className="text-rose-500">*</span>
        </span>
        <div className="grid grid-cols-7 gap-1.5">
          {DAYS_OF_WEEK.map((day) => {
            const selected = daysOfWeek.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                onClick={() => toggleDay(day.value)}
                className={`h-9 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  selected
                    ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {day.short}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
          label="Max Tokens"
          type="number"
          min={1}
          max={120}
          required
          value={maxTokens}
          onChange={(e) => setMaxTokens(e.target.value)}
        />
        <Input
          label="Walk-in Buffer"
          type="number"
          min={0}
          max={50}
          value={walkinBuffer}
          onChange={(e) => setWalkinBuffer(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          label="Avg Mins / Patient"
          type="number"
          min={5}
          max={60}
          value={avgMinutes}
          onChange={(e) => setAvgMinutes(e.target.value)}
        />

        <Select
          label="Booking Window Opens"
          value={bookingOpensBefore}
          onChange={(e) => setBookingOpensBefore(e.target.value)}
        >
          <option value="120">2 hours before</option>
          <option value="360">6 hours before</option>
          <option value="1440">24 hours before</option>
          <option value="4320">3 days before</option>
          <option value="10080">7 days before</option>
        </Select>

        <Select
          label="Session Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as SessionStatus)}
        >
          <option value="live">Live Now</option>
          <option value="scheduled">Scheduled</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
        </Select>
      </div>

      {/* Live Calculated Preview */}
      <div
        className={`rounded-2xl border p-3.5 text-xs space-y-1 ${
          optimalCapacity > 0 && numericMax > optimalCapacity
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-teal-200 bg-teal-50/70 text-teal-900'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
          <span>
            Token Range: {formatTokenCode(cleanPrefix, 1)} –{' '}
            {formatTokenCode(cleanPrefix, numericMax)}
          </span>
          <span>
            Online Slots: {numericMax - numericBuffer} · Walk-in Reserve:{' '}
            {numericBuffer}
          </span>
        </div>
        <p>
          Time Window Optimal Capacity:{' '}
          <strong>~{optimalCapacity} patients</strong> at {avgMinutes}{' '}
          mins/patient.
          {optimalCapacity > 0 &&
            numericMax > optimalCapacity &&
            ' Note: Max tokens exceed the estimated time window capacity.'}
        </p>
      </div>

      <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
        <span className="text-xs font-semibold text-slate-800">
          Session Active & Visible to Patients
        </span>
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="h-4 w-4 accent-teal-600 rounded"
        />
      </label>

      <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" leftIcon={<CalendarClock className="h-4 w-4" />}>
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
          ? `Schedule & token capacity rules for ${doctor.full_name} (${doctor.specialty}).`
          : 'Configure token prefix, timing, and capacity caps.'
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
