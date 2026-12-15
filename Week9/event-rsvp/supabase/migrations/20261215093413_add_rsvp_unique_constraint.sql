/*
# Add unique constraint for RSVP upsert conflict target

1. Modified Tables
- `rsvps`: adds a unique constraint on (event_id, attendee_email) so the frontend can upsert with `onConflict: 'event_id,attendee_email'`. The previous expression-based unique index on (event_id, lower(attendee_email)) is replaced; the app lowercases emails before writing, so behavior is unchanged.

2. Security
- No changes: RLS policies and grants are untouched.
*/

DROP INDEX IF EXISTS rsvps_event_email_unique;

ALTER TABLE rsvps
  ADD CONSTRAINT rsvps_event_email_unique UNIQUE (event_id, attendee_email);
