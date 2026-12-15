import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { localStore } from './lib/store';
import type { Event, Rsvp } from './lib/types';
import EventList from './components/EventList';
import EventDetail from './components/EventDetail';
import EventForm from './components/EventForm';

type View =
  | { name: 'list' }
  | { name: 'detail'; eventId: string }
  | { name: 'create' }
  | { name: 'edit'; event: Event };

export default function App() {
  const [view, setView] = useState<View>({ name: 'list' });
  const [events, setEvents] = useState<Event[]>([]);
  const [rsvps, setRsvps] = useState<Rsvp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [eventsRes, rsvpsRes] = await Promise.all([
      supabase ? supabase.from('events').select('*').order('starts_at', { ascending: true }) : localStore.listEvents(),
      supabase ? supabase.from('rsvps').select('*') : localStore.listRsvps(),
    ]);
    if (eventsRes.error) {
      setError('Could not load events. Please try again.');
    } else if (rsvpsRes.error) {
      setError('Could not load RSVPs. Please try again.');
    } else {
      setEvents(eventsRes.data ?? []);
      setRsvps(rsvpsRes.data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedEvent =
    view.name === 'detail' ? events.find((e) => e.id === view.eventId) ?? null : null;

  const yesCount = (eventId: string) =>
    rsvps.filter((r) => r.event_id === eventId && r.status === 'yes').length;

  const handleDelete = async (event: Event) => {
    if (!confirm(`Delete "${event.title}"? This also removes all of its RSVPs.`)) return;
    const { error: deleteError } = supabase
      ? await supabase.from('events').delete().eq('id', event.id)
      : await localStore.deleteEvent(event.id);
    if (deleteError) {
      alert('Could not delete the event. Please try again.');
      return;
    }
    setEvents((prev) => prev.filter((e) => e.id !== event.id));
    setRsvps((prev) => prev.filter((r) => r.event_id !== event.id));
    setView({ name: 'list' });
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="bg-white border-b border-stone-200">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
          <button
            onClick={() => setView({ name: 'list' })}
            className="flex items-center gap-2 text-lg font-semibold tracking-tight hover:opacity-70 transition-opacity"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>
            </span>
            Event RSVP
          </button>
          {view.name !== 'create' && (
            <button
              onClick={() => setView({ name: 'create' })}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 transition-colors"
            >
              + Create event
            </button>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8">
        {error && (
          <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-stone-500">Loading events…</p>
        ) : view.name === 'list' ? (
          <EventList
            events={events}
            yesCounts={Object.fromEntries(events.map((e) => [e.id, yesCount(e.id)]))}
            onOpen={(id) => setView({ name: 'detail', eventId: id })}
          />
        ) : view.name === 'detail' && selectedEvent ? (
          <EventDetail
            key={selectedEvent.id}
            event={selectedEvent}
            rsvps={rsvps.filter((r) => r.event_id === selectedEvent.id)}
            yesCount={yesCount(selectedEvent.id)}
            onRsvpChange={load}
            onEdit={() => setView({ name: 'edit', event: selectedEvent })}
            onDelete={() => handleDelete(selectedEvent)}
            onBack={() => setView({ name: 'list' })}
          />
        ) : (
          <EventForm
            key={view.name === 'edit' ? view.event.id : 'create'}
            initial={view.name === 'edit' ? view.event : null}
            yesCount={view.name === 'edit' ? yesCount(view.event.id) : 0}
            onDone={async () => {
              await load();
              setView({ name: 'list' });
            }}
            onCancel={() => setView({ name: 'list' })}
          />
        )}
      </main>
    </div>
  );
}
