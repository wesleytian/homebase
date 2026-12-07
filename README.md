# Homebase

One place for your goals, habits, to-dos, and reflections.

![Dashboard](docs/screenshots/dashboard.jpg)

**Monthly reflection:** rate each area of life, keep notes, and track a weighted score over time.

<p>
  <img src="docs/screenshots/monthly-reflection.jpg" width="49%" alt="Monthly reflection ratings" />
  <img src="docs/screenshots/monthly-reflection-summary.jpg" width="49%" alt="Monthly reflection summary" />
</p>

**Nested to-dos, routines with streaks, and goals**

<p>
  <img src="docs/screenshots/todos.jpg" width="38%" alt="Nested to-dos" />
  <img src="docs/screenshots/routines.jpg" width="30%" alt="Routines with streaks" />
  <img src="docs/screenshots/goals.jpg" width="28%" alt="Goals" />
</p>

<p>
  <img src="docs/screenshots/journal.png" width="49%" alt="Journal" />
  <img src="docs/screenshots/health.png" width="49%" alt="Health" />
</p>
<p align="center">
  <img src="docs/screenshots/mobile.png" width="280" alt="Mobile" />
</p>

<sub>Screenshots use the built-in sample mode. All names and data are made up.</sub>

## Features

- **To-dos** grouped into dated lists, with nesting, bullets, toggles, drag to reorder, and undo
- **Multi-select** to-dos with shift-click, then turn them all into to-dos or bullets at once
- **Hide or pin lists**, and drag whole lists to reorder them. The choice is saved to your account, so it follows you across browsers and the home-screen app
- **Routines** with weekly targets, daily check-offs, and streaks (streak badges can be turned off in Settings)
- **Goals** for the quarter, the year, and life, with subtasks. Each quarter starts fresh and older goals move under "Past quarters"
- **Gratitude journal** with morning and evening prompts
- **Monthly reflections** that rate each area of life and keep notes. A month opens for reflection in its last 7 days
- **Friends** sorted into tiers, with last-contact tracking
- **Health** page for quick facts, supplements, a medkit list, and recurring tests by month
- **Reading notes** and a "cookie jar" of past wins
- **AI chat** that uses your own Anthropic API key (set in Settings)
- Installable as a PWA, with a mobile layout

## Stack

React 18, TypeScript, Vite. Supabase for Postgres and Google sign-in. No other backend.

## Running it

You need Node 18+, Yarn, and your own Supabase project.

1. **Install**

   ```sh
   yarn
   ```

2. **Set up Supabase**

   Create a new project at [supabase.com](https://supabase.com). In its SQL editor, paste and run `supabase/schema.sql`. That one file creates every table, column, index, row-level security policy, and function the app uses. It's safe to run again, so run it again after pulling updates to pick up new columns.

   Then turn on the Google provider under Authentication → Providers and add your local and deployed URLs to the redirect allow list.

3. **Environment**

   Create `.env.local`:

   ```sh
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

   Set these. Without them, `src/supabase.ts` falls back to the original author's project, where you won't be able to read anything anyway.

4. **Run**

   ```sh
   yarn dev
   ```

   `yarn build` makes a production build in `dist/`.

## Opening it in every new window (optional)

`run.sh` serves the built app from `dist/` at `http://localhost:5173` (edit the Python path in it for your machine, and run `yarn build` after code changes). `chrome-newtab/` is a small Chrome extension that opens that address in every new window while leaving new tabs alone. Load it at `chrome://extensions` with Developer mode on, using "Load unpacked".

## Sample mode

To see the app without Supabase or signing in, start the dev server in sample mode:

```sh
VITE_SAMPLE=1 yarn dev
```

or open any dev URL with `?sample`, like `http://localhost:5173/?sample`.

Sample mode swaps the Supabase client for an in-memory one loaded with fictional data (`src/sample/`). Nothing goes over the network. Edits work while the tab is open and are gone on reload. It only works in dev, so production builds never enter it.

## Data and privacy

Each user's data lives in Supabase. Every row has a `user_id`, and row-level security policies only let a signed-in user read and write their own rows. The anon key in the client is public by design. RLS is what keeps data separate.

`supabase-schema.sql`, `sql-migration-1-add-user-id.sql`, `supabase/migrations/`, and `supabase/legacy/` are the history of how the original database evolved. You don't need them for a new setup.
