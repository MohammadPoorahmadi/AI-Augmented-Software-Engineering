# Event RSVP

A small Event RSVP app: organizers create and manage events (title, description, date/time, location, capacity), and visitors RSVP yes or no with their name and email. Yes-RSVP counts update live, and events stop accepting new "yes" RSVPs once full.

## Features

- Create, view, edit, and delete events (delete asks for confirmation and removes the event's RSVPs).
- RSVP yes or no with a name and email on each event page.
- Capacity enforcement in the UI and in the database: once an event is full, new "yes" RSVPs are blocked with an "Event full" message. Attendees who are already confirmed can still update their name.
- RSVPing again with the same email updates your previous response instead of creating a duplicate.
- Live "X of Y going" count and progress bar on every event, plus an "Event full" badge on the list.
- Friendly inline validation for required fields, email format, and capacity (whole number of at least 1, never below the number of confirmed attendees when editing).

## Prerequisites

- [Node.js](https://nodejs.org) 18 or newer and npm.

## Run locally

```bash
npm install
npm run dev
```

Open the printed URL (usually `http://localhost:5173`) in your browser.

## Storage (optional Supabase setup)

The app works out of the box with no configuration: events and RSVPs are saved to your browser's local storage.

To instead persist data in Supabase:

1. Create a project at [supabase.com](https://supabase.com).
2. Copy `.env.example` to `.env` and fill in your project's values (found in your Supabase project settings):
   ```
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
3. Create the `events` and `rsvps` tables and row level security policies in the Supabase SQL editor, using the migrations in `supabase/migrations/`.
4. Restart the dev server. The app detects the configuration and uses Supabase automatically; remove the variables (or the `.env` file) to fall back to local storage.

> Note: with local storage, data lives only in the current browser and is not shared between devices or visitors. Use Supabase for shared persistence.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | Type-check the project |
| `npm run lint` | Lint the project |

## Tech

- React + TypeScript + Vite
- Tailwind CSS and lucide-react icons
- Supabase (optional) with a local storage fallback
