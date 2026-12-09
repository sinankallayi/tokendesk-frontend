'use client';

import React, { useMemo, useState } from 'react';
import { TicketCheck } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { todayLocalIso } from '@/lib/clinics/clinic-team';
import { formatTime12h } from '@/lib/utils';
import type { BookingType, PatientGender } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/ToastProvider';

interface WalkInTokenModalProps {
  open: boolean;
  onClose: () => void;
  defaultDoctorId?: string;
}

function WalkInFormInner({
  onClose,
  defaultDoctorId,
}: {
  onClose: () => void;
  defaultDoctorId?: string;
}) {
  const {
    activeClinicId,
    doctors,
    sessions,
    sessionDates,
    bookToken,
  } = useAppState();
  const { showToast } = useToast();

  const clinicDoctors = useMemo(
    () =>
      doctors.filter((d) => d.clinic_id === activeClinicId && d.is_active),
    [doctors, activeClinicId]
  );

  const initialDoc =
    (defaultDoctorId &&
      clinicDoctors.some((d) => d.id === defaultDoctorId) &&
      defaultDoctorId) ||
    clinicDoctors[0]?.id ||
    '';

  const [doctorId, setDoctorId] = useState(initialDoc);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedSessionDateId, setSelectedSessionDateId] = useState('');
  const [bookingType, setBookingType] =
    useState<Exclude<BookingType, 'online'>>('walk_in');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('+91 ');
  const [patientGender, setPatientGender] = useState<PatientGender>('Female');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const doctorSessions = useMemo(
    () =>
      sessions.filter((s) => s.doctor_id === doctorId && s.is_active),
    [sessions, doctorId]
  );

  const effectiveSessionId = doctorSessions.some(
    (s) => s.id === selectedSessionId
  )
    ? selectedSessionId
    : doctorSessions[0]?.id ?? '';

  const sessionDateOptions = useMemo(() => {
    const today = todayLocalIso();
    return sessionDates
      .filter(
        (d) =>
          d.session_id === effectiveSessionId &&
          d.is_enabled &&
          d.session_date >= today
      )
      .sort((a, b) => a.session_date.localeCompare(b.session_date));
  }, [sessionDates, effectiveSessionId]);

  const effectiveSessionDateId = sessionDateOptions.some(
    (d) => d.id === selectedSessionDateId
  )
    ? selectedSessionDateId
    : (sessionDateOptions.find((d) => d.session_date === todayLocalIso()) ??
        sessionDateOptions[0])?.id ?? '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorId || !effectiveSessionId || !effectiveSessionDateId) {
      setError('Select a doctor, active session, and enabled session date first.');
      return;
    }
    if (patientName.trim().length < 2) {
      setError('Please enter patient full name.');
      return;
    }
    if (patientPhone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit phone number.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const created = await bookToken({
        session_date_id: effectiveSessionDateId,
        booking_type: bookingType,
        patient_name: patientName,
        patient_phone: patientPhone,
        patient_gender: patientGender,
      });
      showToast({
        variant: 'success',
        title: `Token #${created.token_number} Issued`,
        description: `${created.patient_name ?? patientName} added to the live queue.`,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue token.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { value: 'walk_in', label: 'Walk-in at clinic' },
            { value: 'phone', label: 'Phone booking' },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setBookingType(option.value)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
              bookingType === option.value
                ? 'border-teal-600 bg-teal-50 text-teal-800'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Select
          label="Consulting Doctor"
          required
          value={doctorId}
          onChange={(e) => {
            setDoctorId(e.target.value);
            setSelectedSessionId('');
            setSelectedSessionDateId('');
          }}
        >
          {clinicDoctors.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.full_name} ({doc.specialization ?? 'General'})
            </option>
          ))}
        </Select>

        <Select
          label="OPD Session"
          required
          value={effectiveSessionId}
          onChange={(e) => {
            setSelectedSessionId(e.target.value);
            setSelectedSessionDateId('');
          }}
        >
          {doctorSessions.length === 0 ? (
            <option value="">No active sessions</option>
          ) : (
            doctorSessions.map((sess) => (
              <option key={sess.id} value={sess.id}>
                {sess.session_name} ({formatTime12h(sess.start_time)})
              </option>
            ))
          )}
        </Select>
      </div>

      <Select
        label="Session Date"
        required
        value={effectiveSessionDateId}
        onChange={(e) => setSelectedSessionDateId(e.target.value)}
      >
        {sessionDateOptions.length === 0 ? (
          <option value="">No enabled upcoming dates — add one in Sessions</option>
        ) : (
          sessionDateOptions.map((date) => (
            <option key={date.id} value={date.id}>
              {date.session_date} · limit {date.token_limit}
            </option>
          ))
        )}
      </Select>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input
          label="Patient Full Name"
          required
          placeholder="e.g. Kavya Sundaram"
          value={patientName}
          onChange={(e) => setPatientName(e.target.value)}
        />
        <Input
          label="Mobile Number"
          required
          placeholder="+91 98450 00123"
          value={patientPhone}
          onChange={(e) => setPatientPhone(e.target.value)}
        />
      </div>

      <Select
        label="Gender"
        value={patientGender}
        onChange={(e) => setPatientGender(e.target.value as PatientGender)}
      >
        <option value="Female">Female</option>
        <option value="Male">Male</option>
        <option value="Other">Other</option>
      </Select>

      <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
        <Button variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          type="submit"
          leftIcon={<TicketCheck className="h-4 w-4" />}
          disabled={sessionDateOptions.length === 0}
          isLoading={saving}
        >
          Issue Token
        </Button>
      </div>
    </form>
  );
}

export function WalkInTokenModal({
  open,
  onClose,
  defaultDoctorId,
}: WalkInTokenModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Issue Walk-In / Phone Token"
      description="Registers the patient into a live session date via the secure booking service."
    >
      {open && (
        <WalkInFormInner
          key={defaultDoctorId ?? 'walk-in-default'}
          onClose={onClose}
          defaultDoctorId={defaultDoctorId}
        />
      )}
    </Modal>
  );
}
