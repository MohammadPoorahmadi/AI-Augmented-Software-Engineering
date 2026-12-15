import { useState } from 'react';
import type { Event, EventFormData } from '../lib/types';
import { toDatetimeLocalValue } from '../lib/types';
import { supabase } from '../lib/supabase';
import { localStore } from '../lib/store';

interface Props {
  initial: Event | null;
  yesCount: number;
  onDone: () => void;
  onCancel: () => void;
}

interface FormErrors {
  title?: string;
  date?: string;
  time?: string;
  location?: string;
  capacity?: string;
}

export default function EventForm({ initial, yesCount, onDone, onCancel }: Props) {
  const initialDt = initial ? toDatetimeLocalValue(initial.starts_at) : { date: '', time: '' };
  const [form, setForm] = useState<EventFormData>({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    date: initialDt.date,
    time: initialDt.time,
    location: initial?.location ?? '',
    capacity: initial ? String(initial.capacity) : '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof EventFormData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const validate = (): FormErrors => {
    const errs: FormErrors = {};
    if (!form.title.trim()) errs.title = 'Title is required.';
    if (!form.date) errs.date = 'Date is required.';
    if (!form.time) errs.time = 'Time is required.';
    if (!form.location.trim()) errs.location = 'Location is required.';
    const cap = Number(form.capacity);
    if (!form.capacity.trim()) errs.capacity = 'Capacity is required.';
    else if (!Number.isInteger(cap) || cap < 1) errs.capacity = 'Capacity must be a whole number of at least 1.';
    else if (initial && cap < yesCount)
      errs.capacity = `Capacity can't be less than the ${yesCount} confirmed attendee${yesCount === 1 ? '' : 's'} already going.`;
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    setSubmitError(null);
    const startsAt = new Date(`${form.date}T${form.time}`).toISOString();
    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      starts_at: startsAt,
      location: form.location.trim(),
      capacity: Number(form.capacity),
    };

    const { error: dbError } = initial
      ? supabase
        ? await supabase.from('events').update(payload).eq('id', initial.id)
        : await localStore.updateEvent(initial.id, payload)
      : supabase
        ? await supabase.from('events').insert(payload)
        : await localStore.insertEvent(payload);

    if (dbError) {
      setSubmitError('Could not save the event. Please try again.');
      setSubmitting(false);
      return;
    }
    onDone();
  };

  const fieldClass =
    'mt-1 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20';

  return (
    <div className="mx-auto max-w-xl rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-bold tracking-tight">{initial ? 'Edit event' : 'Create event'}</h1>
      <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
        <div>
          <label htmlFor="ev-title" className="block text-sm font-medium text-stone-700">Title</label>
          <input id="ev-title" type="text" value={form.title} onChange={set('title')} placeholder="Team meetup" className={fieldClass} />
          {errors.title && <p className="mt-1 text-sm text-red-600">{errors.title}</p>}
        </div>
        <div>
          <label htmlFor="ev-desc" className="block text-sm font-medium text-stone-700">
            Description <span className="font-normal text-stone-400">(optional)</span>
          </label>
          <textarea id="ev-desc" value={form.description} onChange={set('description')} rows={3} placeholder="What's this event about?" className={fieldClass} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="ev-date" className="block text-sm font-medium text-stone-700">Date</label>
            <input id="ev-date" type="date" value={form.date} onChange={set('date')} className={fieldClass} />
            {errors.date && <p className="mt-1 text-sm text-red-600">{errors.date}</p>}
          </div>
          <div>
            <label htmlFor="ev-time" className="block text-sm font-medium text-stone-700">Time</label>
            <input id="ev-time" type="time" value={form.time} onChange={set('time')} className={fieldClass} />
            {errors.time && <p className="mt-1 text-sm text-red-600">{errors.time}</p>}
          </div>
        </div>
        <div>
          <label htmlFor="ev-location" className="block text-sm font-medium text-stone-700">Location</label>
          <input id="ev-location" type="text" value={form.location} onChange={set('location')} placeholder="Community hall, Main St" className={fieldClass} />
          {errors.location && <p className="mt-1 text-sm text-red-600">{errors.location}</p>}
        </div>
        <div>
          <label htmlFor="ev-capacity" className="block text-sm font-medium text-stone-700">Capacity</label>
          <input id="ev-capacity" type="number" min={1} value={form.capacity} onChange={set('capacity')} placeholder="20" className={fieldClass} />
          {errors.capacity && <p className="mt-1 text-sm text-red-600">{errors.capacity}</p>}
        </div>
        {submitError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{submitError}</div>
        )}
        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-700 transition-colors disabled:opacity-60"
          >
            {submitting ? 'Saving…' : initial ? 'Save changes' : 'Create event'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-stone-300 px-5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
