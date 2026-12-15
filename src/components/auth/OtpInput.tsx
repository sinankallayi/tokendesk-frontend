'use client';

import React, { useRef } from 'react';
import { cn } from '@/lib/utils';

interface OtpInputProps {
  value: string;
  onChange: (next: string) => void;
  hasError?: boolean;
  disabled?: boolean;
}

export function OtpInput({
  value,
  onChange,
  hasError = false,
  disabled = false,
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  const focusIndex = (idx: number) => {
    const el = inputsRef.current[Math.max(0, Math.min(5, idx))];
    el?.focus();
    el?.select();
  };

  const handleChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const nextArr = [...digits];
      nextArr[idx] = '';
      onChange(nextArr.join(''));
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, 6);
      onChange(pasted);
      focusIndex(Math.min(5, pasted.length - 1));
      return;
    }

    const nextArr = [...digits];
    nextArr[idx] = clean;
    onChange(nextArr.join(''));
    if (idx < 5) {
      focusIndex(idx + 1);
    }
  };

  const handleKeyDown = (
    idx: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === 'Backspace') {
      if (!digits[idx] && idx > 0) {
        const nextArr = [...digits];
        nextArr[idx - 1] = '';
        onChange(nextArr.join(''));
        focusIndex(idx - 1);
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      focusIndex(idx - 1);
    } else if (e.key === 'ArrowRight' && idx < 5) {
      focusIndex(idx + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, 6);
    if (pasted) {
      onChange(pasted);
      focusIndex(Math.min(5, pasted.length - 1));
    }
  };

  return (
    <div className="grid grid-cols-6 gap-1.5 min-[380px]:gap-2 sm:gap-3">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          aria-label={`OTP digit ${idx + 1}`}
          className={cn(
            'font-mono-token h-11 min-[380px]:h-12 sm:h-14 w-full rounded-xl border bg-white text-center text-lg min-[380px]:text-xl font-bold text-slate-900 transition-all focus:outline-none focus:ring-2',
            hasError
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
              : digit
              ? 'border-teal-600 ring-1 ring-teal-500/15 focus:ring-teal-500/25'
              : 'border-slate-200 hover:border-slate-300 focus:border-teal-600 focus:ring-teal-500/25'
          )}
        />
      ))}
    </div>
  );
}
