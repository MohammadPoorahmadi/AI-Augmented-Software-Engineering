import type { Event, Rsvp } from './types';

const EVENTS_KEY = 'rsvp-app:events';
const RSVPS_KEY = 'rsvp-app:rsvps';

function read<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function write<T>(key: string, rows: T[]): void {
  localStorage.setItem(key, JSON.stringify(rows));
}

export const localStore = {
  listEvents(): Promise<{ data: Event[]; error: null }> {
    return Promise.resolve({ data: read<Event>(EVENTS_KEY), error: null });
  },

  listRsvps(): Promise<{ data: Rsvp[]; error: null }> {
    return Promise.resolve({ data: read<Rsvp>(RSVPS_KEY), error: null });
  },

  insertEvent(payload: Omit<Event, 'id' | 'created_at'>): Promise<{ error: null }> {
    const events = read<Event>(EVENTS_KEY);
    const event: Event = {
      ...payload,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    write(EVENTS_KEY, [...events, event]);
    return Promise.resolve({ error: null });
  },

  updateEvent(id: string, payload: Partial<Omit<Event, 'id' | 'created_at'>>): Promise<{ error: null }> {
    const events = read<Event>(EVENTS_KEY).map((e) => (e.id === id ? { ...e, ...payload } : e));
    write(EVENTS_KEY, events);
    return Promise.resolve({ error: null });
  },

  deleteEvent(id: string): Promise<{ error: null }> {
    write(
      EVENTS_KEY,
      read<Event>(EVENTS_KEY).filter((e) => e.id !== id)
    );
    write(
      RSVPS_KEY,
      read<Rsvp>(RSVPS_KEY).filter((r) => r.event_id !== id)
    );
    return Promise.resolve({ error: null });
  },

  // Mirrors the database capacity trigger: rejects a "yes" that would exceed capacity.
  upsertRsvp(payload: Omit<Rsvp, 'id' | 'created_at'>): Promise<{ error: { message: string } | null }> {
    const rsvps = read<Rsvp>(RSVPS_KEY);
    const existing = rsvps.find(
      (r) => r.event_id === payload.event_id && r.attendee_email === payload.attendee_email
    );

    if (payload.status === 'yes' && existing?.status !== 'yes') {
      const yesCount = rsvps.filter((r) => r.event_id === payload.event_id && r.status === 'yes').length;
      const capacity = read<Event>(EVENTS_KEY).find((e) => e.id === payload.event_id)?.capacity;
      if (capacity !== undefined && yesCount >= capacity) {
        return Promise.resolve({ error: { message: 'Event full' } });
      }
    }

    if (existing) {
      write(
        RSVPS_KEY,
        rsvps.map((r) => (r.id === existing.id ? { ...r, ...payload } : r))
      );
    } else {
      const rsvp: Rsvp = { ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() };
      write(RSVPS_KEY, [...rsvps, rsvp]);
    }
    return Promise.resolve({ error: null });
  },
};
