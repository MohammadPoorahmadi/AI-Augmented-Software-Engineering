import { useEffect, useState } from 'react';
import type { Event, Rsvp } from '../lib/types';
import { formatDateTime } from '../lib/types';
import { supabase } from '../lib/supabase';
import { localStore } from '../lib/store';
import { Calendar, MapPin, Users, Pencil, Trash2, ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';

interface Props {
  event: Event;
  rsvps: Rsvp[];
  yesCount: number;
  onRsvpChange: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onBack: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EventDetail({ event, rsvps, yesCount, onRsvpChange, onEdit, onDelete, onBack }: Props) {
  const full = yesCount >= event.capacity;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'yes' | 'no'>('yes');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSuccess(null);
    setSubmitError(null);
  }, [name, email, status]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: typeof fieldErrors = {};
    if (!name.trim()) errors.name = 'Please enter your name.';
    if (!email.trim()) errors.email = 'Please enter your email.';
    else if (!EMAIL_RE.test(email.trim())) errors.email = 'Please enter a valid email address.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    setSubmitError(null);

    // Fullness only blocks moving a new attendee (or a prior "no") to "yes".
    // An existing "yes" attendee can still update their name or stay "yes".
    const existingYes = rsvps.some(
      (r) => r.attendee_email === email.trim().toLowerCase() && r.status === 'yes'
    );
    if (status === 'yes' && full && !existingYes) {
      setSubmitError('Event full: no more yes RSVPs can be accepted.');
      setSubmitting(false);
      return;
    }

    const payload = {
      event_id: event.id,
      attendee_name: name.trim(),
      attendee_email: email.trim().toLowerCase(),
      status,
    };

    const { error: upsertError } = supabase
      ? await supabase.from('rsvps').upsert(payload, { onConflict: 'event_id,attendee_email' })
      : await localStore.upsertRsvp(payload);

    if (upsertError) {
      setSubmitError(
        upsertError.message.includes('Event full') || upsertError.message.includes('Event full:')
          ? 'Event full: no more yes RSVPs can be accepted.'
          : 'Could not submit your RSVP. Please try again.'
      );
    } else {
      setSuccess(status === 'yes' ? "You're going! Your RSVP has been recorded." : 'Your response has been recorded.');
      onRsvpChange();
    }
    setSubmitting(false);
  };

  return (
    <div className="space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 transition-colors"
      >
        <ArrowLeft size={16} /> All events
      </button>

      <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{event.title}</h1>
            {event.description && <p className="mt-2 text-stone-600 leading-relaxed">{event.description}</p>}
            <div className="mt-4 space-y-1.5 text-sm text-stone-600">
              <p className="flex items-center gap-2">
                <Calendar size={15} className="text-teal-600" /> {formatDateTime(event.starts_at)}
              </p>
              <p className="flex items-center gap-2">
                <MapPin size={15} className="text-teal-600" /> {event.location}
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={onEdit}
              title="Edit event"
              className="rounded-lg border border-stone-200 p-2 text-stone-500 hover:bg-stone-50 hover:text-stone-700 transition-colors"
            >
              <Pencil size={16} />
            </button>
            <button
              onClick={onDelete}
              title="Delete event"
              className="rounded-lg border border-stone-200 p-2 text-stone-500 hover:bg-red-50 hover:text-red-600 transition-colors"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between text-sm font-medium">
            <span className="flex items-center gap-2">
              <Users size={15} className="text-teal-600" />
              {yesCount} of {event.capacity} going
            </span>
            {full && (
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">Event full</span>
            )}
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              className={`h-full rounded-full transition-all ${full ? 'bg-red-400' : 'bg-teal-600'}`}
              style={{ width: `${Math.min((yesCount / event.capacity) * 100, 100)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-lg">RSVP to this event</h2>
        {success && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
            <CheckCircle2 size={16} /> {success}
          </div>
        )}
        {full && !success && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            Event full — this event has reached its capacity. You can still RSVP "no".
          </div>
        )}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
          <div>
            <label htmlFor="rsvp-name" className="block text-sm font-medium text-stone-700">
              Your name
            </label>
            <input
              id="rsvp-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jane Doe"
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            {fieldErrors.name && <p className="mt-1 text-sm text-red-600">{fieldErrors.name}</p>}
          </div>
          <div>
            <label htmlFor="rsvp-email" className="block text-sm font-medium text-stone-700">
              Your email
            </label>
            <input
              id="rsvp-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@example.com"
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            {fieldErrors.email && <p className="mt-1 text-sm text-red-600">{fieldErrors.email}</p>}
          </div>
          <div>
            <span className="block text-sm font-medium text-stone-700">Will you attend?</span>
            <div className="mt-2 flex gap-3">
              <button
                type="button"
                onClick={() => setStatus('yes')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  status === 'yes'
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <CheckCircle2 size={16} /> Yes, I'll be there
              </button>
              <button
                type="button"
                onClick={() => setStatus('no')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                  status === 'no'
                    ? 'border-stone-700 bg-stone-700 text-white'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <XCircle size={16} /> No
              </button>
            </div>
          </div>
          {submitError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{submitError}</div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-700 transition-colors disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : 'Submit RSVP'}
          </button>
          <p className="text-xs text-stone-500">
            RSVPing again with the same email updates your previous response.
          </p>
        </form>
      </div>

      {rsvps.length > 0 && (
        <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-semibold text-lg">Who's coming</h2>
          <ul className="mt-3 divide-y divide-stone-100">
            {rsvps.map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium">{r.attendee_name}</span>
                  <span className="ml-2 text-stone-500">{r.attendee_email}</span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    r.status === 'yes' ? 'bg-teal-100 text-teal-800' : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {r.status === 'yes' ? 'Going' : 'Not going'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
