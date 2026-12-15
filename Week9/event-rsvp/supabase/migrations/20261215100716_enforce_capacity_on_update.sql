/*
# Enforce RSVP capacity on UPDATE as well as INSERT

1. Modified Objects
- Trigger `enforce_rsvp_capacity_trigger` on `rsvps`: previously fired only on INSERT, so changing an existing "no" RSVP to "yes" (e.g. via upsert on repeat visit) could push attendance past capacity. Now fires on `BEFORE INSERT OR UPDATE OF status, event_id`, covering both paths.
- Function `enforce_rsvp_capacity()`: on UPDATE, skips the capacity check when the row already had status 'yes' (an existing attendee updating their name or staying "yes" must never be blocked) and when the event_id is unchanged (moving events can't create headroom elsewhere).

2. Security
- No changes: RLS policies and grants are untouched.
*/

CREATE OR REPLACE FUNCTION enforce_rsvp_capacity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  event_capacity integer;
  yes_count integer;
BEGIN
  IF NEW.status = 'yes' THEN
    IF TG_OP = 'UPDATE' AND OLD.status = 'yes' AND OLD.event_id = NEW.event_id THEN
      RETURN NEW;
    END IF;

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
  BEFORE INSERT OR UPDATE OF status, event_id ON rsvps
  FOR EACH ROW EXECUTE FUNCTION enforce_rsvp_capacity();
