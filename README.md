# Rok

A training calendar for the gym and the climbing wall. Try it at **[rok-tau.vercel.app](https://rok-tau.vercel.app/)**.

Each gym day gets a coloured plate for the session you did (Push, Upper, Legs, or plates you name yourself), and each bouldering day gets a climbing hold. Log your sets and reps as you go, and watch your lifts go up on the Progress screen.

Rok is a web app made for your phone. Add it to your Home Screen and it opens like an app and works without a connection. Your training is saved on your phone first, always. If you sign in, a copy is kept online too, so a lost phone doesn't lose your training and a second phone sees the same days.

## What it does

- **Calendar.** Tap a plate to log a gym day, tap the hold for bouldering. The barbell at the top loads up as the month fills in.
- **Sets and reps.** Each set is saved the moment you log it, and filled in from last time so most sets are one tap.
- **Progress.** Your heaviest set over time for each lift, and your training days per month.
- **Your plates.** Start from a split such as Push, pull, legs or Upper, lower, or set up your own names, colours and muscle areas.
- **Import from Strong.** Bring your history in from a Strong CSV export. It's read in the browser and never uploaded.
- **Online backup (optional).** Sign in with your email and a 6-digit code. Every change is backed up in the background a few seconds later, and a second phone signed in to the same account gets it too. Nothing ever waits for the network.
- **Backup file.** Export everything to one file, and import it on another phone, signed in or not.

## Running it

You need Node 24.

```sh
npm install
npm run dev
```

Then open the address it prints. In development, `?sample` loads made-up training (`?sample=logged`, `ppl`, `five` and `fresh` load other screens' data), and skips the front page that new visitors see. `?backup` opens the Backup sheet over the calendar.

Online backup needs the Supabase project's address and publishable key in `.env.local`, which git ignores:

```sh
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
```

Without them the app works the same, and the Backup sheet keeps only export and import. Anything starting with `VITE_` ends up in the browser, which is what the publishable key is for. The secret key (`sb_secret_…`) must never be in this project. Sign-in codes are emailed by Supabase Auth through Resend, and the email templates must send `{{ .Token }}` (a code), not a link: a link opens in Safari, which doesn't share storage with the installed app.

| Command | What it does |
|---|---|
| `npm run dev` | Development server, reachable from your phone on the same network |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build |
| `npm run typecheck` | TypeScript, no output |
| `npm test` | Unit tests (Vitest), in Melbourne time so daylight saving is covered. The live Supabase tests run only when `.env.test.local` has two test users (see `src/sync/live.test.ts`) |
| `npm run e2e` | Browser tests (Playwright) in Chromium and WebKit, online and offline. Online backup talks to a fake Supabase (`e2e/fakeSupabase.ts`), never the real project |
| `npm run compare` | Screenshots at 390 × 844 in light and dark, compared with `design/screens/` |
| `npm run size` | JavaScript sizes against the budgets below |

The first `npm run e2e` needs the browsers: `npx playwright install chromium webkit`.

## How it's built

- React 19, TypeScript, Vite and Tailwind CSS. No animation or chart libraries.
- Days, plates and settings live in `localStorage`; exercises and workouts in IndexedDB (through `idb`).
- A service worker (`vite-plugin-pwa`) caches the app, so it opens offline after the first visit.
- Online backup uses `@supabase/auth-js` and `@supabase/postgrest-js` (not the whole `supabase-js`), loaded after the calendar has painted and only on a phone that's signed in or opening the Backup sheet. The browser talks to Supabase directly; there's no server of our own. Each change waits in an outbox on the phone until the server has it, and the first sign-in on a phone receives everything, merges it (the later change wins), then sends.
- **Speed budget:** the JavaScript needed to open the calendar stays under 100 KB gzipped, and all of it together under 200 KB. Every other screen loads when it's opened. `npm run size` checks both.

| Folder | Holds |
|---|---|
| `src/app` | The app shell: home screen, sheets, install hint, offline, theme, crash screen |
| `src/calendar`, `src/tray`, `src/barbell` | The month grid, the tray of plates, and the barbell |
| `src/workout`, `src/exercises`, `src/progress` | Sets and reps, the exercise list, and the charts |
| `src/plates`, `src/profile`, `src/privacy` | Your plates, the profile with backup and deleting, and the privacy page |
| `src/import`, `src/front` | Strong import, and the front page for new visitors |
| `src/storage` | Everything that reads or writes the phone's storage |
| `src/sync` | Online backup: sign-in, the outbox, merging and when to sync. No screen imports Supabase |
| `e2e` | Playwright tests, including the design comparisons |
| `design` | The screen designs, prototypes and the jug artwork |
| `supabase` | Database migrations for the optional online backup (tables with row-level security, and `delete_account`) |

`PRD.md` describes how everything behaves, `design/screens/` how it looks, and `CLAUDE.md` holds the rules that are easy to break, such as the size budget and building calendar dates from local date parts.

## Deploying

Rok is a static site on Vercel: build with `npm run build` and serve `dist/`. `vercel.json` turns on clean URLs, so `/privacy` works. For online backup, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the Vercel project's environment variables before building.

## Your data

Training stays on your phone unless you sign in, and then Supabase keeps a copy in Tokyo that only your account can read. Deleting your account removes it online straight away. CSV files, backup files and `.env` files are ignored by git, so a real export or a key can't be committed by accident. Please keep it that way.
