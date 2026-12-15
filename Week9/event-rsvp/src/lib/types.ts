export interface Event {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  location: string;
  capacity: number;
  created_at: string;
}

export interface Rsvp {
  id: string;
  event_id: string;
  attendee_name: string;
  attendee_email: string;
  status: 'yes' | 'no';
  created_at: string;
}

export interface EventFormData {
  title: string;
  description: string;
  date: string;
  time: string;
  location: string;
  capacity: string;
}

export function toDatetimeLocalValue(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
