'use client';

import React, { useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { useAppState } from '@/context/AppStateContext';
import { MEDICAL_SPECIALTIES } from '@/lib/constants';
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
}: {
  onClose: () => void;
  editingDoctor: Doctor | null;
}) {
  const { addDoctor, updateDoctor } = useAppState();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(editingDoctor?.full_name ?? '');
  const [specialization, setSpecialization] = useState<string>(
    editingDoctor?.specialization ?? MEDICAL_SPECIALTIES[0]
  );
  const [phoneNumber, setPhoneNumber] = useState(editingDoctor?.phone_number ?? '');
  const [email, setEmail] = useState(editingDoctor?.email ?? '');
  const [profileId, setProfileId] = useState(editingDoctor?.profile_id ?? '');
  const [canManageQueue, setCanManageQueue] = useState(
    editingDoctor?.can_manage_queue ?? true
  );
  const [isActive, setIsActive] = useState(editingDoctor?.is_active ?? true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setError('Enter the doctor’s full name (e.g. Dr. Neha Kulkarni).');
      return;
    }
    const trimmedProfileId = profileId.trim();
    if (trimmedProfileId && !UUID_REGEX.test(trimmedProfileId)) {
      setError('Doctor login profile ID must be a valid UUID, or left blank.');
      return;
    }

    const payload = {
      full_name: fullName.trim(),
      specialization: specialization.trim() || null,
      phone_number: phoneNumber.trim() || null,
      email: email.trim() || null,
      profile_id: trimmedProfileId || null,
      can_manage_queue: canManageQueue,
      is_active: isActive,
    };

    setSaving(true);
    setError('');
    try {
      if (editingDoctor) {
        await updateDoctor(editingDoctor.id, payload);
        showToast({
          variant: 'success',
          title: 'Doctor Profile Updated',
          description: `${payload.full_name} (${payload.specialization ?? 'General'}) saved.`,
        });
      } else {
        await addDoctor(payload);
        showToast({
          variant: 'success',
          title: 'Doctor Added to Clinic',
          description: `${payload.full_name} is ready for OPD session setup.`,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save doctor.');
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input
          label="Full Name"
          required
          placeholder="Dr. Neha Kulkarni"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <Select
          label="Primary Specialization"
          value={specialization}
          onChange={(e) => setSpecialization(e.target.value)}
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

      <Input
        label="Doctor Login Profile ID (optional)"
        placeholder="UUID of an existing account with role 'doctor'"
        value={profileId}
        onChange={(e) => setProfileId(e.target.value)}
      />
      <p className="-mt-2 text-[11px] text-slate-500">
        Leave blank to add the doctor without a linked login. Only accounts
        whose role is <strong>doctor</strong> can be linked.
      </p>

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
          Active &amp; visible in patient booking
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
          leftIcon={<Stethoscope className="h-4 w-4" />}
          isLoading={saving}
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
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingDoctor ? 'Edit Doctor Profile' : 'Add New Doctor'}
      description="Saved to the clinic's doctor roster via the backend API."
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
