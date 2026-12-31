# Rok

A training calendar for the gym and the climbing wall. Try it at **[rok-tau.vercel.app](https://rok-tau.vercel.app/)**.

Each gym day gets a coloured plate for the session you did (Push, Upper, Legs, or plates you name yourself), and each bouldering day gets a climbing hold. Log your sets and reps as you go, and watch your lifts go up on the Progress screen.

Rok is a web app made for your phone. Add it to your Home Screen and it opens like an app and works without a connection. There's no server: your training is saved on your phone.

## What it does

- **Calendar.** Tap a plate to log a gym day, tap the hold for bouldering. The barbell at the top loads up as the month fills in.
- **Sets and reps.** Each set is saved the moment you log it, and filled in from last time so most sets are one tap.
- **Progress.** Your heaviest set over time for each lift, and your training days per month.
- **Your plates.** Start from a split such as Push, pull, legs or Upper, lower, or set up your own names, colours and muscle areas.
- **Import from Strong.** Bring your history in from a Strong CSV export. It's read in the browser and never uploaded.
- **Backup file.** Export everything to one file, and import it on another phone.

## Running it

You need Node 24.

```sh
npm install
npm run dev
```

Then open the address it prints. In development, `?sample` loads made-up training (`?sample=logged`, `ppl`, `five` and `fresh` load other screens' data), and skips the front page that new visitors see.

| Command | What it does |
|---|---|
| `npm run dev` | Development server, reachable from your phone on the same network |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the production build |
| `npm run typecheck` | TypeScript, no output |
| `npm test` | Unit tests (Vitest), in Melbourne time so daylight saving is covered |
| `npm run e2e` | Browser tests (Playwright) in Chromium and WebKit, online and offline |
| `npm run compare` | Screenshots at 390 × 844 in light and dark, compared with `design/screens/` |
| `npm run size` | JavaScript sizes against the budgets below |

The first `npm run e2e` needs the browsers: `npx playwright install chromium webkit`.

## How it's built

- React 19, TypeScript, Vite and Tailwind CSS. No animation or chart libraries.
- Days, plates and settings live in `localStorage`; exercises and workouts in IndexedDB (through `idb`).
- A service worker (`vite-plugin-pwa`) caches the app, so it opens offline after the first visit.
- **Speed budget:** the JavaScript needed to open the calendar stays under 100 KB gzipped, and all of it together under 200 KB. Every other screen loads when it's opened. `npm run size` checks both.

| Folder | Holds |
|---|---|
| `src/app` | The app shell: home screen, sheets, install hint, offline, theme, crash screen |
| `src/calendar`, `src/tray`, `src/barbell` | The month grid, the tray of plates, and the barbell |
| `src/workout`, `src/exercises`, `src/progress` | Sets and reps, the exercise list, and the charts |
| `src/plates`, `src/profile`, `src/privacy` | Your plates, the profile with backup and deleting, and the privacy page |
| `src/import`, `src/front` | Strong import, and the front page for new visitors |
| `src/storage` | Everything that reads or writes the phone's storage |
| `e2e` | Playwright tests, including the design comparisons |
| `design` | The screen designs, prototypes and the jug artwork |
| `supabase` | Database migrations for the optional online backup |

`PRD.md` describes how everything behaves, `design/screens/` how it looks, and `CLAUDE.md` holds the rules that are easy to break, such as the size budget and building calendar dates from local date parts.

## Deploying

Rok is a static site on Vercel: build with `npm run build` and serve `dist/`. `vercel.json` turns on clean URLs, so `/privacy` works.

## Your data

Training stays on your phone. CSV files and backup files are ignored by git, so a real export can't be committed by accident. Please keep it that way.
