'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function MobileDrawer({
  label,
  onDismiss,
  children,
}: {
  label: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const drawer = ref.current;
    if (!drawer) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawer.showModal();
    return () => {
      drawer.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnResize = () => {
      if (desktop.matches) onDismiss();
    };
    desktop.addEventListener('change', closeOnResize);
    window.addEventListener('popstate', onDismiss);
    return () => {
      desktop.removeEventListener('change', closeOnResize);
      window.removeEventListener('popstate', onDismiss);
    };
  }, [onDismiss]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={onDismiss}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
      className="m-0 h-dvh max-h-none w-72 max-w-[88vw] overflow-y-auto overscroll-contain bg-slate-950 pl-[env(safe-area-inset-left)] shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-xs"
    >
      {children}
    </dialog>
  );
}
