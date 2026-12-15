# Week 9 — The Software Factory: Generate & Critique

## 1. Prompts & Iteration Count
- **Total iterations:** **2 prompts (2 iterations)** in [bolt.new](https://bolt.new/).
- **Iteration 1 — Initial generation prompt** (from `starter/PROMPT.md`):

```text
Build a small **Event RSVP** web app.

**Entities**
- `Event`: title, description, date/time, location, capacity (integer).
- `RSVP`: attendee name, email, status (`yes` / `no`), linked to an event.

**Features**
- Create, view, edit, and delete events (CRUD).
- On an event page, a visitor can RSVP `yes` or `no` with their name and email.
- Enforce capacity: block new `yes` RSVPs once the event is full; show "Event full".
- Show a live count of `yes` RSVPs vs. capacity on each event.
- Basic validation (required fields, valid email) and friendly error messages.

**Tech**
- Any modern full-stack default the generator prefers.
- Persistent storage (a database or file store).
- A clean, simple UI that surfaces: list of events, event detail + RSVP form, and a
  "create event" form.

**Deliverable**
- A running app with clear instructions to run it locally.
```

- **Iteration 2 — Follow-up prompt to fix local startup, edge-case bugs, and documentation:**

```text
Please fix four issues in this app so it runs cleanly when exported locally and enforces RSVP capacity across all edge cases, and add a complete README.md:

1. **Zero-Config Local Startup & Fallback Storage (`src/lib/supabase.ts`, `.env.example`, storage layer):**
   - When exported without a `.env` file, `createClient(supabaseUrl, supabaseAnonKey)` throws `supabaseUrl is required` and renders a blank white screen locally.
   - Add `.env.example` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   - Guard Supabase client creation when those variables are missing, and add a `localStorage` persistence fallback so the app works and persists events and RSVPs locally out of the box without any credentials, while still using Supabase whenever `.env` variables are configured.

2. **Refresh Event List After Create/Edit (`src/App.tsx`):**
   - When `EventForm` finishes (`onDone`), re-fetch the events and RSVPs (`await load()`) before returning to the list view so newly created or edited events appear immediately without a manual page refresh.

3. **Capacity Trigger on `UPDATE` & Existing `'yes'` Attendees (`supabase/migrations/`, `src/components/EventDetail.tsx`):**
   - Add a SQL migration updating `enforce_rsvp_capacity_trigger` to fire on `BEFORE INSERT OR UPDATE OF status, event_id ON rsvps` so changing an existing `'no'` RSVP to `'yes'` via upsert cannot bypass capacity.
   - In `EventDetail.tsx`, allow an attendee who already has a `'yes'` RSVP for that event to update their name even when the event is at capacity.

4. **Prevent Overbooking When Editing Event Capacity (`src/components/EventForm.tsx`):**
   - When editing an existing event, reject any `capacity` value smaller than the event's current number of confirmed `'yes'` RSVPs with a clear validation message.

5. **Local Run Documentation (`README.md`):**
   - Add a `README.md` documenting prerequisites, installation (`npm install`), optional `.env` setup, and how to run locally (`npm run dev`).
```

---

## 2. Issues Found & How Each Was Fixed
All four issues below were discovered by exporting the initial build, running it locally, and auditing the generated TypeScript and SQL migration files, and were fixed by **re-prompting Bolt** (Iteration 2) and re-exporting:

1. **Blank White Screen Locally Due to Missing `.env` (`src/lib/supabase.ts`, `.env.example`):**
   - *What was wrong:* Bolt provisioned a cloud database in its preview but exported the zip without a `.env` file, causing `createClient(supabaseUrl, supabaseAnonKey)` to throw `supabaseUrl is required` at startup and render a blank screen locally.
   - *How it was fixed:* Re-prompted Bolt to add `.env.example`, guard Supabase client initialization when environment variables are absent, and fall back to persistent browser `localStorage` automatically when unconfigured.

2. **Stale Event List After Creating or Editing an Event (`src/App.tsx`):**
   - *What was wrong:* Submitting `EventForm` navigated back to the list view without calling `load()`, so newly created or edited events did not appear until a manual browser refresh.
   - *How it was fixed:* Re-prompted Bolt to re-fetch events and RSVPs (`await load()`) in `onDone` before switching back to the list view.

3. **Capacity Trigger Bypassed on `UPDATE` & Existing `'yes'` Attendees Locked Out (`supabase/migrations/`, `src/components/EventDetail.tsx`):**
   - *What was wrong:* The SQL trigger `enforce_rsvp_capacity_trigger` only ran `BEFORE INSERT`, allowing a repeat `'no'` RSVP upserted to `'yes'` to bypass capacity, while the UI prevented an attendee who already held a `'yes'` spot from updating their name once the event reached capacity.
   - *How it was fixed:* Re-prompted Bolt to add a migration firing the trigger on `BEFORE INSERT OR UPDATE OF status, event_id` and to allow existing `'yes'` attendees to update their name when full.

4. **Overbooking via Event Capacity Edit (`src/components/EventForm.tsx`):**
   - *What was wrong:* Editing an existing event only validated `capacity >= 1`, allowing an organizer to lower `capacity` below the number of already-confirmed `'yes'` RSVPs.
   - *How it was fixed:* Re-prompted Bolt to validate that edited `capacity` cannot be less than the event's current confirmed `'yes'` count.

---

## 3. What You Learned
Generating the app with Bolt compressed boilerplate React, Tailwind, and PostgreSQL schema setup from hours into two prompts, whereas building by hand forces deliberate upfront decisions around offline fallbacks and edge-case state transitions that generators frequently overlook. While re-prompting Bolt quickly patched local startup without `.env` and closed capacity loopholes across `UPDATE` upserts and event edits, relying purely on prompt generation still required manual code inspection to spot subtle database trigger and form-validation gaps. If this app had to improve itself autonomously with minimal human input, database migrations and environment configuration would break first because a self-editing loop can easily drift SQL constraints or re-introduce missing-env crashes while modifying UI features. To prevent that, I would add an automated CI verification guardrail running TypeScript checks, a production build, and headless Playwright tests against a clean environment without `.env` to assert zero-config startup, capacity limits across `INSERT`/`UPDATE`/edit flows, and reload persistence before accepting any change.