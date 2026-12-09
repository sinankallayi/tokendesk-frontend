import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn('motion-safe:animate-pulse rounded-lg bg-slate-200/80', className)}
      {...props}
    />
  );
}

export function PublicPageSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]" role="status" aria-label="Loading page">
      <div className="h-16 border-b border-slate-200/80 bg-white px-4 sm:px-6 lg:px-8">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="hidden h-8 w-64 md:block" />
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6 lg:px-8 sm:py-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-3 h-8 w-64 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </div>
        {Array.from({ length: cards }, (_, index) => (
          <section
            key={index}
            className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="hidden h-24 lg:block" />
            </div>
          </section>
        ))}
      </main>
      <div className="h-28 border-t border-slate-200 bg-white" />
      <span className="sr-only">Loading content</span>
    </div>
  );
}

export function DashboardPageSkeleton() {
  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8" role="status" aria-label="Loading dashboard">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Skeleton className="h-80 rounded-2xl xl:col-span-2" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
      <span className="sr-only">Loading dashboard content</span>
    </div>
  );
}

export function DashboardShellSkeleton() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] lg:flex" role="status" aria-label="Loading workspace">
      <aside className="hidden w-64 shrink-0 space-y-6 bg-slate-950 p-5 lg:block">
        <Skeleton className="h-8 w-32 bg-slate-800" />
        <Skeleton className="h-16 rounded-xl bg-slate-800" />
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((item) => (
            <Skeleton key={item} className="h-10 rounded-xl bg-slate-800" />
          ))}
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="h-16 border-b border-slate-200 bg-white" />
        <DashboardPageSkeleton />
      </main>
      <span className="sr-only">Loading your workspace</span>
    </div>
  );
}

export function FormPanelSkeleton() {
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8" role="status" aria-label="Loading form">
      <Skeleton className="h-7 w-56 max-w-full" />
      <Skeleton className="h-4 w-72 max-w-full" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-11 w-full rounded-xl" />
      <span className="sr-only">Loading form</span>
    </div>
  );
}

export function BookingListSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading bookings">
      {[0, 1].map((section) => (
        <section key={section} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 p-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-8 w-28 rounded-xl" />
          </div>
          {[0, 1].map((row) => (
            <div key={row} className="flex items-center gap-4 border-b border-slate-100 p-5 last:border-0">
              <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-48 max-w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              <Skeleton className="hidden h-9 w-24 rounded-xl sm:block" />
            </div>
          ))}
        </section>
      ))}
      <span className="sr-only">Loading bookings</span>
    </div>
  );
}

export function QueueStatusSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading queue status">
      <div className="rounded-3xl border border-slate-200 bg-white p-6">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="mt-3 h-8 w-80 max-w-full" />
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
      </div>
      <div className="rounded-3xl border border-slate-200 bg-white p-6">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="mt-4 h-28 rounded-2xl" />
      </div>
      <span className="sr-only">Loading queue status</span>
    </div>
  );
}
