/*
# Create events and rsvps tables (single-tenant, no auth)

1. New Tables
- `events`
  - `id` (uuid, primary key, default gen_random_uuid())
  - `title` (text, not null) — event name
  - `description` (text) — optional event description
  - `starts_at` (timestamptz, not null) — event date and time
  - `location` (text, not null) — event location
  - `capacity` (integer, not null, > 0) — maximum number of "yes" RSVPs
  - `created_at` (timestamptz, default now())
- `rsvps`
  - `id` (uuid, primary key, default gen_random_uuid())
  - `event_id` (uuid, not null, foreign key to events, cascades on delete)
  - `attendee_name` (text, not null)
  - `attendee_email` (text, not null)
  - `status` (text, not null, check in ('yes','no'))
  - `created_at` (timestamptz, default now())
  - unique index on (event_id, attendee_email) — one RSVP per email per event, upserted on repeat visits

2. Security
- Enable RLS on both tables.
- Grant SELECT/INSERT/UPDATE/DELETE to `anon` + `authenticated` (no sign-in; data is intentionally public).
- Allow anon + authenticated CRUD because this app has no sign-in and the data is shared.

3. Other
- Function `enforce_rsvp_capacity()` raises an error if an inserted "yes" RSVP would exceed the event's capacity. Attached as a BEFORE INSERT trigger on `rsvps` so capacity is enforced in the database, not just the UI.
*/

CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  starts_at timestamptz NOT NULL,
  location text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rsvps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  attendee_name text NOT NULL,
  attendee_email text NOT NULL,
  status text NOT NULL CHECK (status IN ('yes','no')),
  created_at timestamptz DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS rsvps_event_email_unique
  ON rsvps (event_id, lower(attendee_email));

CREATE INDEX IF NOT EXISTS rsvps_event_id_idx ON rsvps (event_id);
CREATE INDEX IF NOT EXISTS events_starts_at_idx ON events (starts_at);

ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE rsvps ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON events TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON rsvps TO anon, authenticated;

DROP POLICY IF EXISTS "Public can view events" ON events;
CREATE POLICY "Public can view events" ON events
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can create events" ON events;
CREATE POLICY "Public can create events" ON events
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Public can update events" ON events;
CREATE POLICY "Public can update events" ON events
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public can delete events" ON events;
CREATE POLICY "Public can delete events" ON events
  FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can view rsvps" ON rsvps;
CREATE POLICY "Public can view rsvps" ON rsvps
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can create rsvps" ON rsvps;
CREATE POLICY "Public can create rsvps" ON rsvps
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Public can update rsvps" ON rsvps;
CREATE POLICY "Public can update rsvps" ON rsvps
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public can delete rsvps" ON rsvps;
CREATE POLICY "Public can delete rsvps" ON rsvps
  FOR DELETE TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION enforce_rsvp_capacity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  event_capacity integer;
  yes_count integer;
BEGIN
  IF NEW.status = 'yes' THEN
    SELECT capacity INTO event_capacity FROM events WHERE id = NEW.event_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Event not found';
    END IF;

    SELECT count(*) INTO yes_count FROM rsvps
      WHERE event_id = NEW.event_id AND status = 'yes'
      AND id <> NEW.id;

    IF yes_count >= event_capacity THEN
      RAISE EXCEPTION 'Event full: no more yes RSVPs can be accepted'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_rsvp_capacity_trigger ON rsvps;
CREATE TRIGGER enforce_rsvp_capacity_trigger
  BEFORE INSERT ON rsvps
  FOR EACH ROW EXECUTE FUNCTION enforce_rsvp_capacity();
