'use client';

import React, { useMemo, useState } from 'react';
import { TicketCheck } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { TODAY_DATE_ISO } from '@/data/mock-data';
import { formatTime12h } from '@/lib/utils';
import type { PatientGender, VisitType } from '@/types/database';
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
  const { activeClinicId, doctors, sessions, bookToken } = useAppState();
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
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('+91 ');
  const [patientAge, setPatientAge] = useState('34');
  const [patientGender, setPatientGender] = useState<PatientGender>('Female');
  const [visitType, setVisitType] = useState<VisitType>('new');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const doctorSessions = useMemo(
    () =>
      sessions.filter(
        (s) =>
          s.clinic_id === activeClinicId &&
          s.doctor_id === doctorId &&
          s.is_active
      ),
    [sessions, activeClinicId, doctorId]
  );

  const effectiveSessionId = doctorSessions.some(
    (s) => s.id === selectedSessionId
  )
    ? selectedSessionId
    : (doctorSessions.find((s) => s.status === 'live') ?? doctorSessions[0])
        ?.id ?? '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!doctorId || !effectiveSessionId) {
      setError('Select a doctor and active OPD session first.');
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
    const ageNum = Number(patientAge);
    if (!ageNum || ageNum < 1 || ageNum > 120) {
      setError('Enter a valid age between 1 and 120.');
      return;
    }

    const created = bookToken({
      clinic_id: activeClinicId,
      doctor_id: doctorId,
      session_id: effectiveSessionId,
      patient_name: patientName,
      patient_phone: patientPhone,
      patient_age: ageNum,
      patient_gender: patientGender,
      visit_type: visitType,
      notes,
      booking_date: TODAY_DATE_ISO,
      source: 'walk_in',
    });

    showToast({
      variant: 'success',
      title: `Walk-in Token ${created.token_code} Issued`,
      description: `${created.patient_name} checked in for ${formatTime12h(
        created.estimated_time
      )} estimated turn.`,
    });

    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Select
          label="Consulting Doctor"
          required
          value={doctorId}
          onChange={(e) => {
            setDoctorId(e.target.value);
            setSelectedSessionId('');
          }}
        >
          {clinicDoctors.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.full_name} ({doc.specialty})
            </option>
          ))}
        </Select>

        <Select
          label="OPD Session"
          required
          value={effectiveSessionId}
          onChange={(e) => setSelectedSessionId(e.target.value)}
        >
          {doctorSessions.length === 0 ? (
            <option value="">No active sessions</option>
          ) : (
            doctorSessions.map((sess) => (
              <option key={sess.id} value={sess.id}>
                {sess.name} ({sess.token_prefix}-series ·{' '}
                {formatTime12h(sess.start_time)})
              </option>
            ))
          )}
        </Select>
      </div>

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

      <div className="grid grid-cols-3 gap-3">
        <Input
          label="Age"
          type="number"
          min={1}
          max={120}
          required
          value={patientAge}
          onChange={(e) => setPatientAge(e.target.value)}
        />
        <Select
          label="Gender"
          value={patientGender}
          onChange={(e) => setPatientGender(e.target.value as PatientGender)}
        >
          <option value="Female">Female</option>
          <option value="Male">Male</option>
          <option value="Other">Other</option>
        </Select>
        <Select
          label="Visit Type"
          value={visitType}
          onChange={(e) => setVisitType(e.target.value as VisitType)}
        >
          <option value="new">New Visit</option>
          <option value="follow_up">Follow-up</option>
          <option value="priority">Priority</option>
        </Select>
      </div>

      <Input
        label="Triage / Reason Note"
        placeholder="Optional complaint or vitals note"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          leftIcon={<TicketCheck className="h-4 w-4" />}
          disabled={doctorSessions.length === 0}
        >
          Issue & Check In Token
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
      title="Issue Walk-In Token"
      description="Register an in-clinic patient directly into today's live OPD queue."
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
