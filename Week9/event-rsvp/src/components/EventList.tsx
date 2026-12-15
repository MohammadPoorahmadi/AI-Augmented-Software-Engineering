import type { Event } from '../lib/types';
import { formatDateTime } from '../lib/types';
import { Calendar, MapPin, Users, ChevronRight } from 'lucide-react';

interface Props {
  events: Event[];
  yesCounts: Record<string, number>;
  onOpen: (id: string) => void;
}

export default function EventList({ events, yesCounts, onOpen }: Props) {
  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
        <p className="text-stone-600 font-medium">No events yet</p>
        <p className="mt-1 text-sm text-stone-500">Create your first event to start collecting RSVPs.</p>
      </div>
    );
  }

  return (
    <ul className="space-y-3">
      {events.map((event) => {
        const yes = yesCounts[event.id] ?? 0;
        const full = yes >= event.capacity;
        return (
          <li key={event.id}>
            <button
              onClick={() => onOpen(event.id)}
              className="w-full rounded-xl border border-stone-200 bg-white p-5 text-left shadow-sm hover:border-teal-400 hover:shadow transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="font-semibold text-lg leading-snug">{event.title}</h2>
                  <div className="mt-2 space-y-1 text-sm text-stone-600">
                    <p className="flex items-center gap-2">
                      <Calendar size={15} className="shrink-0 text-teal-600" />
                      {formatDateTime(event.starts_at)}
                    </p>
                    <p className="flex items-center gap-2">
                      <MapPin size={15} className="shrink-0 text-teal-600" />
                      {event.location}
                    </p>
                  </div>
                </div>
                <ChevronRight size={20} className="mt-1 shrink-0 text-stone-400" />
              </div>
              <div className="mt-4 flex items-center gap-2 text-sm">
                <Users size={15} className="text-stone-400" />
                <span className="font-medium">
                  {yes} of {event.capacity} going
                </span>
                {full && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                    Event full
                  </span>
                )}
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
