'use client';

import React, { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { DOCTOR_AVATAR_COLORS, MEDICAL_SPECIALTIES } from '@/lib/constants';
import type { Doctor, DoctorStatus } from '@/types/database';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/ToastProvider';

interface DoctorFormModalProps {
  open: boolean;
  onClose: () => void;
  editingDoctor: Doctor | null;
}

function DoctorFormInner({
  onClose,
  editingDoctor,
}: {
  onClose: () => void;
  editingDoctor: Doctor | null;
}) {
  const { activeClinicId, addDoctor, updateDoctor } = useAppState();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(editingDoctor?.full_name ?? '');
  const [specialty, setSpecialty] = useState<string>(
    editingDoctor?.specialty ?? MEDICAL_SPECIALTIES[0]
  );
  const [qualification, setQualification] = useState(
    editingDoctor?.qualification ?? 'MBBS, MD'
  );
  const [registrationNumber, setRegistrationNumber] = useState(
    editingDoctor?.registration_number ?? ''
  );
  const [experienceYears, setExperienceYears] = useState(
    String(editingDoctor?.experience_years ?? 8)
  );
  const [consultationFee, setConsultationFee] = useState(
    String(editingDoctor?.consultation_fee ?? 600)
  );
  const [avgConsultMins, setAvgConsultMins] = useState(
    String(editingDoctor?.avg_consultation_minutes ?? 12)
  );
  const [roomNumber, setRoomNumber] = useState(
    editingDoctor?.room_number ?? 'Room 105'
  );
  const [status, setStatus] = useState<DoctorStatus>(
    editingDoctor?.status ?? 'available'
  );
  const [avatarColor, setAvatarColor] = useState<string>(
    editingDoctor?.avatar_color ?? DOCTOR_AVATAR_COLORS[0]
  );
  const [bio, setBio] = useState(editingDoctor?.bio ?? '');
  const [isActive, setIsActive] = useState(editingDoctor?.is_active ?? true);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 3) {
      setError('Enter the doctor’s full name (e.g. Dr. Neha Kulkarni).');
      return;
    }
    if (qualification.trim().length < 2) {
      setError('Qualification is required.');
      return;
    }
    if (registrationNumber.trim().length < 3) {
      setError('Medical council registration ID is required.');
      return;
    }

    const payload = {
      clinic_id: activeClinicId,
      full_name: fullName.trim(),
      specialty,
      qualification: qualification.trim(),
      registration_number: registrationNumber.trim(),
      experience_years: Math.max(0, Number(experienceYears) || 0),
      consultation_fee: Math.max(0, Number(consultationFee) || 0),
      avg_consultation_minutes: Math.max(5, Number(avgConsultMins) || 12),
      room_number: roomNumber.trim() || 'Room 101',
      bio: bio.trim() || `${specialty} specialist at TokenDesk clinic.`,
      avatar_color: avatarColor,
      status,
      is_active: isActive,
    };

    if (editingDoctor) {
      updateDoctor(editingDoctor.id, payload);
      showToast({
        variant: 'success',
        title: 'Doctor Profile Updated',
        description: `${payload.full_name} (${payload.specialty}) saved.`,
      });
    } else {
      addDoctor(payload);
      showToast({
        variant: 'success',
        title: 'Doctor Added to Clinic',
        description: `${payload.full_name} is ready for OPD session setup.`,
      });
    }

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
        <Input
          label="Full Name"
          required
          placeholder="Dr. Neha Kulkarni"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <Select
          label="Primary Specialty"
          value={specialty}
          onChange={(e) => setSpecialty(e.target.value)}
        >
          {MEDICAL_SPECIALTIES.map((sp) => (
            <option key={sp} value={sp}>
              {sp}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input
          label="Qualifications"
          required
          placeholder="MBBS, MD (Medicine)"
          value={qualification}
          onChange={(e) => setQualification(e.target.value)}
        />
        <Input
          label="Medical Reg. Number"
          required
          placeholder="KMC-71204"
          value={registrationNumber}
          onChange={(e) => setRegistrationNumber(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Input
          label="Experience (Yrs)"
          type="number"
          min={0}
          value={experienceYears}
          onChange={(e) => setExperienceYears(e.target.value)}
        />
        <Input
          label="Fee (INR)"
          type="number"
          min={0}
          value={consultationFee}
          onChange={(e) => setConsultationFee(e.target.value)}
        />
        <Input
          label="Avg Mins/Visit"
          type="number"
          min={5}
          max={60}
          value={avgConsultMins}
          onChange={(e) => setAvgConsultMins(e.target.value)}
        />
        <Input
          label="Cabin / Room"
          placeholder="Room 105"
          value={roomNumber}
          onChange={(e) => setRoomNumber(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Select
          label="Initial Duty Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as DoctorStatus)}
        >
          <option value="available">Available</option>
          <option value="in_consultation">In Consultation</option>
          <option value="on_break">On Break</option>
          <option value="off_duty">Off Duty</option>
        </Select>

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Badge Accent Color
          </span>
          <div className="flex items-center gap-2 h-10">
            {DOCTOR_AVATAR_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setAvatarColor(color)}
                aria-label={`Select color ${color}`}
                className={`h-7 w-7 rounded-full ${color} transition-transform cursor-pointer ${
                  avatarColor === color
                    ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                    : 'opacity-75 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Short Clinical Bio
        </label>
        <textarea
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Clinical focus areas shown to patients during booking..."
          className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
      </div>

      <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
        <span className="text-xs font-semibold text-slate-800">
          Active & Visible in Patient Booking Portal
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
        <Button type="submit" leftIcon={<Stethoscope className="h-4 w-4" />}>
          {editingDoctor ? 'Save Changes' : 'Add Doctor'}
        </Button>
      </div>
    </form>
  );
}

export function DoctorFormModal({
  open,
  onClose,
  editingDoctor,
}: DoctorFormModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingDoctor ? 'Edit Doctor Profile' : 'Add New Doctor'}
      description="Synced with the Supabase doctors table for this clinic."
      maxWidthClass="max-w-2xl"
    >
      {open && (
        <DoctorFormInner
          key={editingDoctor?.id ?? 'new-doctor'}
          onClose={onClose}
          editingDoctor={editingDoctor}
        />
      )}
    </Modal>
  );
}
