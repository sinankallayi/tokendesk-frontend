'use client';

import React, { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import {
  DOCTOR_AVATAR_COLORS,
  MEDICAL_SPECIALTIES,
  type DoctorDutyStatus,
} from '@/lib/constants';
import {
  usePortalUiMeta,
  type DoctorUiMeta,
} from '@/lib/clinics/portal-ui-meta';
import type { Doctor } from '@/types/database';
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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function DoctorFormInner({
  onClose,
  editingDoctor,
  initialMeta,
  saveDoctorUiMeta,
}: {
  onClose: () => void;
  editingDoctor: Doctor | null;
  initialMeta?: DoctorUiMeta;
  saveDoctorUiMeta: (doctorId: string, patch: DoctorUiMeta) => void;
}) {
  const { addDoctor, updateDoctor } = useAppState();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(editingDoctor?.full_name ?? '');
  const [specialization, setSpecialization] = useState<string>(
    editingDoctor?.specialization ?? MEDICAL_SPECIALTIES[0]
  );
  const [phoneNumber, setPhoneNumber] = useState(
    editingDoctor?.phone_number ?? ''
  );
  const [email, setEmail] = useState(editingDoctor?.email ?? '');
  const [roomNumber, setRoomNumber] = useState(initialMeta?.room_number ?? '');
  const [qualification, setQualification] = useState(
    initialMeta?.qualification ?? ''
  );
  const [consultationFee, setConsultationFee] = useState(
    initialMeta?.consultation_fee ? String(initialMeta.consultation_fee) : ''
  );
  const [avgConsultMins, setAvgConsultMins] = useState(
    String(initialMeta?.avg_consultation_minutes ?? 12)
  );
  const [dutyStatus, setDutyStatus] = useState<DoctorDutyStatus>(
    initialMeta?.duty_status ??
      (editingDoctor && !editingDoctor.is_active ? 'off_duty' : 'available')
  );
  const [avatarColor, setAvatarColor] = useState<string>(
    initialMeta?.avatar_color ?? DOCTOR_AVATAR_COLORS[0]
  );
  const [registrationNumber, setRegistrationNumber] = useState(
    initialMeta?.registration_number ?? ''
  );
  const [profileId, setProfileId] = useState(editingDoctor?.profile_id ?? '');
  const [bio, setBio] = useState(initialMeta?.bio ?? '');
  const [canManageQueue, setCanManageQueue] = useState(
    editingDoctor?.can_manage_queue ?? true
  );
  const [isActive, setIsActive] = useState(editingDoctor?.is_active ?? true);
  const [error, setError] = useState('');

  const specialtyOptions = MEDICAL_SPECIALTIES.includes(
    specialization as (typeof MEDICAL_SPECIALTIES)[number]
  )
    ? MEDICAL_SPECIALTIES
    : [specialization, ...MEDICAL_SPECIALTIES];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setError('Enter the doctor’s full name (e.g. Dr. Neha Kulkarni).');
      return;
    }
    const trimmedProfileId = profileId.trim();
    if (trimmedProfileId && !UUID_REGEX.test(trimmedProfileId)) {
      setError(
        'Doctor login profile ID must be a valid UUID, or left blank.'
      );
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !trimmedEmail.includes('@')) {
      setError('Enter a valid doctor email address, or leave it blank.');
      return;
    }

    const payload = {
      full_name: fullName.trim(),
      specialization: specialization.trim() || null,
      phone_number: phoneNumber.trim() || null,
      email: trimmedEmail || null,
      profile_id: trimmedProfileId || null,
      can_manage_queue: canManageQueue,
      is_active: isActive,
    };

    const parsedFee = Number(consultationFee);
    const parsedAvg = Number(avgConsultMins);
    const uiMetaPatch: DoctorUiMeta = {
      duty_status: dutyStatus,
      avatar_color: avatarColor,
      room_number: roomNumber.trim() || undefined,
      qualification: qualification.trim() || undefined,
      registration_number: registrationNumber.trim() || undefined,
      consultation_fee:
        Number.isFinite(parsedFee) && parsedFee > 0 ? parsedFee : undefined,
      avg_consultation_minutes:
        Number.isFinite(parsedAvg) && parsedAvg >= 5 ? parsedAvg : 12,
      bio: bio.trim() || undefined,
    };

    setError('');
    if (editingDoctor) {
      saveDoctorUiMeta(editingDoctor.id, uiMetaPatch);
      void updateDoctor(editingDoctor.id, payload).catch((err) => {
        showToast({
          variant: 'error',
          title: 'Could Not Update Doctor',
          description:
            err instanceof Error ? err.message : 'Doctor changes were reverted.',
        });
      });
      showToast({
        variant: 'success',
        title: 'Doctor Profile Updated',
        description: `${payload.full_name} (${payload.specialization ?? 'General'}) saved.`,
      });
    } else {
      void addDoctor(payload, uiMetaPatch).catch((err) => {
        showToast({
          variant: 'error',
          title: 'Could Not Add Doctor',
          description:
            err instanceof Error ? err.message : 'Doctor could not be saved.',
        });
      });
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
          value={specialization}
          onChange={(e) => setSpecialization(e.target.value)}
        >
          {specialtyOptions.map((sp) => (
            <option key={sp} value={sp}>
              {sp}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input
          label="Phone Number"
          placeholder="+91 98450 00000"
          value={phoneNumber}
          onChange={(e) => setPhoneNumber(e.target.value)}
        />
        <Input
          label="Email"
          type="email"
          placeholder="doctor@clinic.in"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-3">
        <Input
          label="Cabin / Room"
          placeholder="Room 105"
          value={roomNumber}
          onChange={(e) => setRoomNumber(e.target.value)}
        />
        <Input
          label="Qualifications"
          placeholder="MBBS, MD"
          value={qualification}
          onChange={(e) => setQualification(e.target.value)}
        />
        <Input
          label="Fee (INR)"
          type="number"
          min={0}
          placeholder="600"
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
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Select
          label="Initial Duty Status"
          value={dutyStatus}
          onChange={(e) => setDutyStatus(e.target.value as DoctorDutyStatus)}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input
          label="Medical Reg. Number (optional)"
          placeholder="KMC-71204"
          value={registrationNumber}
          onChange={(e) => setRegistrationNumber(e.target.value)}
        />
        <Input
          label="Doctor Login Profile ID (optional)"
          placeholder="UUID of user with role 'doctor'"
          value={profileId}
          onChange={(e) => setProfileId(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
          Short Clinical Bio (optional)
        </label>
        <textarea
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Clinical focus areas shown to clinic staff and patients..."
          className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
      </div>

      <div className="space-y-2">
        <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
          <span className="text-xs font-semibold text-slate-800">
            Can manage own live queue (call next, status changes)
          </span>
          <input
            type="checkbox"
            checked={canManageQueue}
            onChange={(e) => setCanManageQueue(e.target.checked)}
            className="h-4 w-4 accent-teal-600 rounded"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 cursor-pointer">
          <span className="text-xs font-semibold text-slate-800">
            Active &amp; Visible in Patient Booking Portal
          </span>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 accent-teal-600 rounded"
          />
        </label>
      </div>

      <div className="flex flex-col-reverse min-[400px]:flex-row items-stretch min-[400px]:items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
        <Button
          variant="outline"
          className="w-full min-[400px]:w-auto"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="w-full min-[400px]:w-auto"
          leftIcon={<Stethoscope className="h-4 w-4" />}
        >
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
  const { doctorMeta, saveDoctorUiMeta } = usePortalUiMeta();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingDoctor ? 'Edit Doctor Profile' : 'Add New Doctor'}
      description="Synced with your clinic's doctor roster via the TokenDesk backend."
      maxWidthClass="max-w-2xl"
    >
      {open && (
        <DoctorFormInner
          key={editingDoctor?.id ?? 'new-doctor'}
          onClose={onClose}
          editingDoctor={editingDoctor}
          initialMeta={editingDoctor ? doctorMeta[editingDoctor.id] : undefined}
          saveDoctorUiMeta={saveDoctorUiMeta}
        />
      )}
    </Modal>
  );
}
