import React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

interface BrandMarkProps {
  href?: string;
  size?: 'sm' | 'md';
  inverted?: boolean;
  compact?: boolean;
  onClick?: () => void;
}

export function BrandMark({
  href = '/',
  size = 'md',
  inverted = false,
  compact = false,
  onClick,
}: BrandMarkProps) {
  const iconBox = size === 'sm' ? 'h-8 w-8 rounded-xl' : 'h-9 w-9 rounded-xl';
  const titleSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <Link
      href={href}
      onClick={onClick}
      title="TokenDesk"
      className={cn(
        'inline-flex items-center group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-500',
        compact ? 'justify-center' : 'gap-2.5'
      )}
    >
      <span
        className={cn(
          'flex items-center justify-center bg-teal-600 text-white shadow-sm shadow-teal-600/25 transition-transform group-hover:scale-[1.03] shrink-0',
          iconBox
        )}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 12h3.5l2-5 3 10 2.5-6.5 1.5 1.5H20"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none whitespace-nowrap">
          <span
            className={cn(
              'font-extrabold tracking-tight',
              titleSize,
              inverted ? 'text-white' : 'text-slate-900'
            )}
          >
            Token<span className="text-teal-500">Desk</span>
          </span>
          <span
            className={cn(
              'text-[10px] font-semibold tracking-wider uppercase mt-0.5',
              inverted ? 'text-slate-400' : 'text-slate-500'
            )}
          >
            Clinic OS
          </span>
        </span>
      )}
    </Link>
  );
}
