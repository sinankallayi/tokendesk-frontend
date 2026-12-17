'use client';

import { useEffect, useRef, useState } from 'react';

export function useHeaderMenu<T extends HTMLElement>() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<T>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const desktop = window.matchMedia('(min-width: 48rem)');
    const close = () => setOpen(false);
    const closeOutside = (event: Event) => {
      if (!containerRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      toggleRef.current?.focus();
    };

    desktop.addEventListener('change', close);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', close);
    return () => {
      desktop.removeEventListener('change', close);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', close);
    };
  }, [open]);

  return { open, setOpen, containerRef, toggleRef };
}
