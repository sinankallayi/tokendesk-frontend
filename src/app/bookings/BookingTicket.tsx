import Link from 'next/link';
import { Activity, CalendarDays, Clock, MapPin, UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { formatTime12h, getInitials } from '@/lib/utils';
import {
  formatTokenNumber,
  LIVE_BOOKING_STATUS_META,
  type PatientBookingSummary,
} from '@/lib/bookings/patient-queue';

const visitDate = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function dateLabel(date: string | null) {
  if (!date) return 'Date to be confirmed';
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? date : visitDate.format(value);
}

type VisitProps = { booking: PatientBookingSummary; guest: boolean };

export function ActiveTicket({
  booking: b, guest, onCancel, cancelling,
}: VisitProps & { onCancel: () => void; cancelling: boolean }) {
  const status = LIVE_BOOKING_STATUS_META[b.booking_status];
  const canCancel = !guest && (b.booking_status === 'booked' || b.booking_status === 'waiting');
  return (
    <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm shadow-slate-900/5 sm:flex sm:flex-wrap">
      <div className="flex items-center justify-between gap-2 bg-gradient-to-br from-teal-800 to-teal-950 px-5 py-4 text-white sm:w-40 sm:shrink-0 sm:flex-col sm:justify-center sm:py-7">
        <div className="flex items-center gap-3 sm:flex-col sm:gap-1">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-teal-100">Token</span>
          <span className="font-mono-token text-2xl font-bold sm:text-4xl">{formatTokenNumber(b.token_number)}</span>
        </div>
        <Badge dot variant={status.variant} className="border-0 sm:mt-2">{status.label}</Badge>
      </div>
      <div className="min-w-0 flex-1 p-5 [overflow-wrap:anywhere] sm:p-6">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-teal-50 font-bold text-teal-800">
            {getInitials(b.doctor_name || 'Doctor')}
          </span>
          <div>
            <h3 className="text-lg font-extrabold leading-tight">{b.doctor_name || 'Doctor'}</h3>
            {b.doctor_specialization && <p className="text-sm text-teal-700">{b.doctor_specialization}</p>}
          </div>
        </div>
        <div className="mt-4 grid gap-2 text-sm text-slate-600 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-slate-400">
          <p className="flex items-center gap-2"><MapPin />{b.clinic_name || 'Clinic'}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <p className="flex items-center gap-2"><CalendarDays />{dateLabel(b.session_date)}</p>
            {(b.start_time || b.session_name) && (
              <p className="flex items-center gap-2">
                <Clock />
                {b.start_time ? formatTime12h(b.start_time) : b.session_name}
                {b.start_time && b.end_time && ' – ' + formatTime12h(b.end_time)}
              </p>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-2">
            <UserRound /><span className="min-w-0 flex-1">{b.patient_name}</span>
            {guest && <Badge>Guest · this browser</Badge>}
          </p>
        </div>
      </div>
      <div className="flex w-full items-center gap-3 border-t border-dashed border-slate-200 p-4 sm:mx-5 sm:w-[calc(100%-2.5rem)] sm:px-0 lg:mx-0 lg:my-5 lg:w-auto lg:flex-col lg:justify-center lg:border-t-0 lg:border-l lg:px-6">
        <Link href={'/status?booking=' + encodeURIComponent(b.booking_id)}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-bold text-white transition-colors hover:bg-teal-800 lg:flex-none">
          <Activity className="h-4 w-4" /> Track queue
        </Link>
        {canCancel && (
          <button type="button" disabled={cancelling} onClick={onCancel}
            className="min-h-11 cursor-pointer rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50">
            Cancel<span className="hidden sm:inline"> booking</span>
          </button>
        )}
      </div>
    </article>
  );
}

export function PastVisit({ booking: b, guest }: VisitProps) {
  const status = LIVE_BOOKING_STATUS_META[b.booking_status];
  return (
    <li className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 p-5 [overflow-wrap:anywhere] sm:grid-cols-[auto_1fr_auto] sm:px-6">
      <span className="font-mono-token rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-600">
        {formatTokenNumber(b.token_number)}
      </span>
      <div className="min-w-0">
        <h3 className="font-bold">{b.doctor_name || 'Doctor'}</h3>
        <p className="text-sm text-slate-600">{b.clinic_name || 'Clinic'} · {b.patient_name}</p>
        <p className="mt-1 text-xs text-slate-500">
          {dateLabel(b.session_date)}{b.session_name && ' · ' + b.session_name}
          {guest && ' · Guest on this browser'}
        </p>
      </div>
      <Badge className="col-start-2 justify-self-start sm:col-start-3" variant={status.variant}>{status.label}</Badge>
    </li>
  );
}
