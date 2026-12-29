# PRD: Rok

A gym and bouldering tracker. Web app, installed with Add to Home Screen.

Owner: Joven Tung
Status: design approved. Ready to build.

The images in `design/screens/` are the visual source of truth. `design/prototype-source.html` holds the exact sizes, colours, SVG paths and timings behind them. It's reference markup from a design tool, so read it, don't run it or copy its structure. If this PRD and the design files disagree on looks, the design files win. If they disagree on behaviour, this PRD wins.

## 1. What we're building

Open the app, tap a plate, today is logged. Then, if I want, add the exercises, sets and reps from that session. Over time, the progress screen shows how much stronger I've got.

The home screen answers one question at a glance: how many days have I trained this month. A barbell at the top gains a plate for every gym day, and the calendar below shows which days they were.

### Goals

1. Logging today's session type takes one tap after the app opens.
2. Logging a set takes one tap when weight and reps match the last set.
3. It opens and responds instantly. Speed beats every other feature.
4. I can see at a glance how much each lift has improved.
5. It looks like a serious training app with some personality. Clean, never cluttered, and never like a game.

### Not in version 1

- Accounts, login, or a server
- Rest timer, supersets, RPE, warm-up sets
- Bouldering grades and climbs. Bouldering is a yes or no per day.
- Social features, reminders, body weight, calories

## 2. Core rules

### Days

| Field | Values | How it shows |
|---|---|---|
| Gym type | `gym`, `upper`, `lower`, or none | A weight plate: yellow, blue, red |
| Bouldering | yes or no | A green pixel-art jug. The shape matters more than the colour. |

- One gym type per day. Picking a new type replaces the old one, and any sets already logged stay.
- Tapping the active type again clears it. If the day has sets, ask first.
- Bouldering toggles on its own and never touches the gym type.
- A day with both shows the plate, with a small jug on its lower right edge.
- "Gym days" counts days with a gym type. "Bouldering days" is counted separately. A day with both counts once in each.
- `gym` means any weights session that isn't specifically upper or lower. It's called gym as in weights gym, as opposed to the bouldering gym.
- Past days can be edited. Future days are disabled.
- Weeks start on Monday.

### Workouts

- One workout per date. It needs a gym type first.
- A workout is a list of exercises, and each exercise is a list of sets. A set is kilograms and reps.
- A new workout starts with the exercises from the last workout of the same type, with no sets yet.
- Exercises with no sets are not saved when leaving the screen.
- The next set is prefilled from the previous set in this workout. For the first set, use the first set from last time.
- "Last" means the most recent earlier workout containing that exercise, whatever the session type.
- "Best" means the heaviest set ever logged for that exercise with at least one rep.
- Weight is the total lifted, bar included. For dumbbells it's the weight of one dumbbell.
- 0 kg is allowed and shows as "Body" for bodyweight exercises.

## 3. Features

### Part 1: calendar

**F1. Month calendar**
- [ ] Shows the current month on open, with today selected.
- [ ] Previous and next buttons, plus horizontal swipe, change the month.
- [ ] Months with 4, 5 and 6 rows all fit at 375 x 667 without scrolling. Shrink row height first, then the barbell.

**F2. Log a day**
- [ ] The tray at the bottom holds three plates and a jug, always visible.
- [ ] Tapping one sends it to the selected day. Its slot in the tray shows a dashed outline with a tick. Tapping the outline takes it back.
- [ ] Tapping a past day selects it, and the tray then edits that day.
- [ ] The calendar changes in the same frame as the tap. Saving happens after.

**F3. Barbell**
- [ ] One plate per gym day this month, in date order, coloured by type.
- [ ] Heights differ by type: gym short, upper medium, lower tall.
- [ ] A new plate slides on from the right and pushes the collar along.
- [ ] Plates get thinner past 18 so a full month still fits.
- [ ] One line under it: "14 gym days, 5 bouldering", with a Progress button at the right. No other counters or charts on this screen.

**F4. Light and dark**
- [ ] Follows the phone's setting by default, with a manual override that is remembered.
- [ ] No white flash when opening in dark mode. Set the theme with a tiny inline script in `<head>`.

### Part 2: sets and reps

**F5. Workout screen**
- [ ] Opens from the button in the tray. The button says "Add sets and reps" when empty and "4 exercises, 12 sets" once there are some.
- [ ] Each exercise shows its name, last time's numbers, and its sets as plates in the session colour. Reps sit in the middle, weight underneath.
- [ ] The dashed plate with a plus is the next set. The active one has a solid outline.
- [ ] The dock at the bottom has weight and reps steppers and one Log set button.
- [ ] Weight moves in 2.5 kg steps and reps in 1. Holding a button repeats. Tapping the number opens the number pad.
- [ ] After logging, the next set is ready with the same numbers.
- [ ] When a set beats the previous best, the exercise's "Last" text changes to "New best, 62.5 kg" in bold. No pop-up or confetti.
- [ ] Tapping a finished set loads it in the dock to save changes or delete it. Delete offers Undo for 5 seconds.
- [ ] Leaving and coming back, or the phone locking mid-session, loses nothing.

**F6. Exercises**
- [ ] Add exercise opens a sheet with a search field and exercises for this session type, most recent first.
- [ ] Typing a name that doesn't exist offers to create it.
- [ ] Ships with about 40 common exercises already tagged by type.
- [ ] Exercises can be renamed, reordered within a workout by dragging, and removed.

### Part 3: history

**F7. Import from Strong.** Read the CSV export in the browser. Nothing is uploaded.
- Columns seen in a real export: `Date`, `Workout Name`, `Exercise Name`, `Set Order`, `Weight`, `Reps`, `Seconds`. The file starts with a BOM, so strip it. Trim spaces around exercise names. Keep rows where `Set Order` is a number.
- Map workout names to types: Push and Pull to `upper`, Legs to `lower`, anything else to `gym`. Let me change the mapping before importing.
- Rok stores total weight. For each barbell exercise, ask whether the export is the total or the weight per side. If per side, store `weight * 2 + 20`. Show one example before and after so it's obvious which is right.
- Never overwrite a day logged by hand. Show a preview first.
- Build this before the progress screen, so the charts can be made and checked with real data.

### Part 4: progress

**F8. Strength**
- [ ] Opens from the Progress button on the home screen, on the lift trained most recently.
- [ ] Shows the lift's name, its current best in the range, and the change in plain words: "up 10 kg in 6 months", "down 2.5 kg in 3 months", or "same as 3 months ago".
- [ ] Line chart of the heaviest set over time. One point per week for 3 months, per fortnight for 6 months, per month for a year. Skip empty periods, don't draw them as zero.
- [ ] Dragging across the chart moves a marker, and the headline changes to that set's weight, date and reps. Letting go returns to now.
- [ ] A list below shows every lift with a small trend line and its change, most improved first. Tapping one loads it in the chart.
- [ ] Lifts with fewer than 2 sessions in the range are left out. If none qualify, say "Log a lift twice to see it here."

**F9. Days**
- [ ] One bar per month, stacked by upper, lower and gym. Bouldering hangs below as its own green bar with a clear gap, so it never reads as part of the gym total.
- [ ] The gym total sits above each bar.
- [ ] Tapping a month changes the headline and the list below to that month.

Both tabs share one range control: 3M, 6M, 1Y. It starts on 6M.

### Part 5: installable

**F10. Install and offline**
- [ ] Installs from Safari and Chrome, opens full screen with its own icon.
- [ ] Works fully in airplane mode after the first visit. Gyms have bad reception.
- [ ] On iPhone, a one-time hint explains Share, then Add to Home Screen. Hide it when already installed.

**F11. Backup**
- [ ] Export everything as one JSON file, and import it back.

### Later

**F12. Weekly target.** Count weeks that hit the target, not days, so rest days never break a run.
**F13. Sync.** Supabase auth and row level security, only if more than one device needs it.

## 4. Design

### Screens

1. Home: month name, barbell, one line of counts, calendar, tray
2. Workout: session name, exercises, dock
3. Add exercise: sheet over the workout
4. Progress: Strength tab and Days tab

### Smooth, with one pixel piece

The jug is pixel art. **Nothing else is.** Plates, barbell, buttons, icons, corners, charts and text are all smooth. I tried a fully pixelated version and it felt like a game.

### Keeping it uncluttered

- Each screen has one main action, and it sits at the bottom within thumb reach.
- No cards, no borders around sections, no extra stats on the home screen.
- Colour belongs to plates and the jug. Everything else is ink, grey, or background.
- If a new feature needs space on the home screen, something else has to leave.

### Type

- Month name and session name: Bungee
- Headings and numbers: Space Grotesk, 600 to 700
- Everything else: Source Sans 3, 400 to 600

### Colours

| Token | Light | Dark |
|---|---|---|
| Background | `#e6ecf3` | `#151b27` |
| Text | `#131a26` | `#f1f5fb` |
| Muted text | `#4a576c` | `#a9b5c8` |
| Tray and sheets | `#ffffff` | `#212b3c` |
| Stepper fill | `#edf1f6` | `#2d394e` |
| Bar, collar | `#b4bfcc`, `#8491a4` | `#46536a`, `#77859d` |

| Type | Plate | Centre | Text on it |
|---|---|---|---|
| Gym | `#f5b800` | `#ffd35c` | `#131a26` |
| Upper | `#1d6fd6` | `#1657ab` | `#ffffff` |
| Lower | `#d8372a` | `#b02a1f` | `#ffffff` |
| Jug | `#3dbd85` | from the SVG files | `#ffffff` |

The jug is a wide dome with a bolt on each side and a pocket in the middle. Use `design/jug.svg` in the tray and `design/jug-small.svg` on the calendar and in lists. Always draw them at whole multiples of their grid (33 x 26 and 23 x 18) with `shape-rendering="crispEdges"`, so the pixels stay sharp. The date sits inside the pocket, the same way it sits in the centre of a plate.

Backgrounds are one flat colour on every screen. No dots, speckles, lines, textures or patterns anywhere.

### Charts

- Draw them by hand in SVG and CSS. No chart library.
- Colour follows the lift's type: upper is blue, lower is red. Lines in light mode use the plate colours. In dark mode they use `#4b96f3` and `#f4604f`, because the plate colours are too dim there.
- Strength line: 3 px, round joins, no fill underneath, an 18 px marker on the current point. Three or four light grid lines, kg labels on the left.
- Bars: up to 28 px wide, 4 px rounded ends, 2 px gaps between types.
- Text is always ink or muted grey, never the line colour.
- Every value on a chart can also be reached by keyboard, and read by a screen reader.

### Motion

Default easing: `cubic-bezier(.16, 1, .3, 1)`. Pop easing: `cubic-bezier(.34, 1.56, .64, 1)`.

| Moment | What moves | Time |
|---|---|---|
| Press any button | Scales to 0.93 and back | 350 ms |
| Log a day | Plate or jug flies from the tray to its day, turning as it goes | 600 ms |
| Barbell gains a plate | Plate slides in from the right | 600 ms |
| Add bouldering to a gym day | Jug shrinks from the centre to the plate's edge | 500 ms |
| Log a set | Plate spins in and the dashed one shifts along | 600 ms |
| Open or leave a workout | Screen slides in from the right, home moves back a little | 500 ms |
| Change month | Grid slides 60 px from the side you're heading to, and fades in | 500 ms |
| Open Progress or change lift or range | Line draws from left to right, bars grow from the baseline | 600 to 900 ms |
| Switch theme | Colours cross-fade, icon turns 180 degrees | 400 ms |

Rules:
- Animate `transform` and `opacity` only. The chart line may also use `clip-path` to draw itself.
- Animation never blocks input. Five quick taps on Log set give five sets.
- With Reduce Motion on, everything jumps to its end state.
- Use CSS and the Web Animations API. No GSAP, anime.js or other animation library.

## 5. Speed budget

| Measure | Target |
|---|---|
| Opening from the Home Screen to usable | under 1 second on a mid-range phone |
| Tap to visible change | under 100 ms |
| Opening a workout or Progress | under 100 ms, with no spinner |
| JavaScript on first load, gzipped | under 100 KB in total |
| Animation | 60 fps when logging days and sets |
| Lighthouse performance, mobile | 95 or higher |

How to get there:
- Precache the whole app with the service worker, so opening it never waits for the network.
- Read the days synchronously before the first render. Load the workout for the selected day in the background, so it's ready before it's tapped.
- Load the workout and progress code right after the home screen has painted.
- Keep a small summary of the heaviest set per exercise per day, updated as sets are logged. The progress screen reads that, never every set ever logged.
- Self-host fonts as subset WOFF2 files. Preload Bungee and Space Grotesk. Don't call Google Fonts at runtime.
- Draw everything with CSS and inline SVG. No image files except the app icons.
- Re-render only the day or set that changed.

## 6. Tech

| Part | Choice | Reason |
|---|---|---|
| Framework | Vite, React, TypeScript | Small static bundle. No pages to rank and no server, so Next.js would add weight for nothing. |
| Styling | Tailwind CSS with CSS variables for the tokens | Themes switch without re-rendering |
| Install and offline | `vite-plugin-pwa`, 1.3.0 or newer | That release added Vite 8 support |
| Days and settings | `localStorage` | Synchronous, so the first render already has the calendar |
| Workouts and exercises | IndexedDB through the small `idb` package | Years of sets are too much to rewrite on every tap in `localStorage` |
| Charts | Hand-written SVG | Two simple charts don't justify a library's weight |
| Tests | Vitest, Playwright | Unit tests for rules, one end-to-end run |
| Hosting | Vercel | Static deploy |

Check current stable versions when installing. Don't pin from memory. If the JavaScript budget is missed, switch React for Preact through its compatibility layer before cutting features.

### Data

```ts
type GymType = 'gym' | 'upper' | 'lower';
type DateKey = string; // local date, 'YYYY-MM-DD'

// localStorage
interface DayLog {
  gym: GymType | null;
  boulder: boolean;
  source: 'manual' | 'strong';
  updatedAt: number;
}
interface DayStore {
  version: 1;
  days: Record<DateKey, DayLog>;
  settings: { theme: 'system' | 'light' | 'dark' };
}

// IndexedDB
interface Exercise {
  id: string;
  name: string;
  types: GymType[];
  group: 'upper' | 'lower'; // chart colour
  step: number;        // kilograms per tap, 2.5 by default
  lastUsedAt: number | null;
}
interface SetEntry { id: string; kg: number; reps: number; at: number }
interface WorkoutItem { exerciseId: string; sets: SetEntry[] }
interface Workout {
  date: DateKey;       // primary key
  items: WorkoutItem[];
  updatedAt: number;
}
interface TopSet {     // the summary the progress screen reads
  exerciseId: string;
  date: DateKey;
  kg: number;
  reps: number;
}
```

The session type lives only on the day, never on the workout, so the two can't disagree. Keep all storage behind one repository module so sync can be added without touching the UI.

### Things that will bite

- **Dates.** Build the key from `getFullYear()`, `getMonth()` and `getDate()`. Never use `toISOString().slice(0, 10)`: it converts to UTC, so a morning session in Melbourne lands on the day before.
- **Midnight.** A workout belongs to the day it was opened on, even if it runs past midnight. The home screen's "today" updates when the app comes back to the front. Listen for `visibilitychange`.
- **Saving.** Write each set as it's logged, not when the screen closes. iPhone can stop a web app without warning.
- **iPhone storage.** Safari can clear a site's saved data after 7 days of use without a visit. Installed Home Screen apps are treated separately. Call `navigator.storage.persist()`, and show the install hint before the first log because Safari and the installed app may not share data.
- **Input zoom.** iPhone zooms into any input with text under 16 px.
- **Haptics.** Don't rely on `navigator.vibrate`. iPhone Safari doesn't support it.
- **Safe areas.** Pad with `env(safe-area-inset-*)` so the notch and home bar don't cover controls.
- **Updates.** Use auto-update and apply it on the next open, never in the middle of a workout.

### Folders

```
.claude/skills/  project skills
design/          screens, jug SVGs, prototype source
src/
  app/           App.tsx, theme.ts
  calendar/      MonthGrid.tsx, DayCell.tsx, monthMath.ts
  barbell/       Barbell.tsx
  tray/          LogTray.tsx, Plate.tsx, Jug.tsx
  progress/      ProgressScreen.tsx, StrengthChart.tsx, DaysChart.tsx, series.ts
  import/        strong.ts, ImportSheet.tsx
  workout/       WorkoutScreen.tsx, SetPlate.tsx, SetDock.tsx, ExerciseSheet.tsx, prefill.ts
  storage/       repository.ts, days.ts, workouts.ts, seedExercises.ts
  styles/        tokens.css, motion.css
CLAUDE.md
PRD.md
```

## 7. Accessibility

- Every control is a real `<button>` at least 44 x 44 px.
- Each day has a full label, such as "Tuesday 29 December, Upper, bouldering".
- Each set has a full label, such as "Bench press set 2, 62.5 kilograms, 8 reps".
- Text contrast is at least 4.5:1 in both themes.
- Session type is never shown by colour alone. The day label, tray and workout title name it too.

## 8. Tests

- `monthMath`: months starting on each weekday, leap February, 6-row months, December to January.
- Counts: gym only, bouldering only, both, cleared day.
- `prefill`: first set ever, first set today, later sets, after deleting the last set.
- "Last" lookup ignores the current workout and any later dates.
- Changing the type of a day keeps its sets.
- `series`: grouping by week, fortnight and month, empty periods, a single session, a lift that got lighter.
- The top-set summary stays right after editing or deleting the heaviest set.
- Strong import: BOM, trailing spaces in names, per side and total weights, a day already logged by hand.
- Date key: 8:00 am and 11:30 pm in `Australia/Melbourne`, and both daylight saving changes.
- Storage: broken JSON falls back to an empty store and keeps the broken copy under a second key.
- End to end: log Upper, add three sets, reload offline, everything is still there.

## 9. Build order

Finish and check each step before starting the next.

1. Scaffold, tokens, themes, fonts
2. `monthMath`, counts and the day store, with tests
3. Home screen with sample data, matched to `design/screens/home.png` and `home-dark.png`
4. Logging days, barbell, month changes
5. Workout store, prefill rules, top-set summary, and tests
6. Workout screen and dock, then the exercise sheet
7. Import from Strong
8. Progress screen: Strength, then Days
9. Motion pass, including Reduce Motion
10. Service worker, manifest, icons, install hint, backup
11. Measure against section 5 on a real phone

### Prompt 1 (use plan mode)

> Read CLAUDE.md, PRD.md, and everything in design/. Look at the images. Plan steps 1 to 4 of the build order only. List the files you'll create, anything unclear in the PRD, and any risk to the speed budget. Don't write code yet.

### Prompt 2 (after approving the plan)

> Build steps 1 to 3. Run the tests, start the dev server, and compare the home screen with design/screens/home.png and home-dark.png at 390 x 844. Fix differences, then stop so I can look.

### Prompt 3

> Build step 4. Tapping quickly during an animation must still work. Then stop so I can use it on my phone.

### Prompt 4 (use plan mode first)

> Plan steps 5 and 6, then build them once I approve. Every set must be saved the moment it's logged. Compare with the workout and add-exercise images.

### Prompt 5 (use plan mode first)

> Plan steps 7 and 8, then build them once I approve. I'll give you my real Strong CSV to test the import. Keep that file out of git. Compare the charts with the progress images in light and dark.

### Prompt 6

> Build steps 9 and 10. Run Lighthouse on the production build and report each number in section 5 against its target.

### Prompt 7 (optional polish)

> /unslop review every screen. Keep the layout, colours, plates and pixel jug from design/. List what you'd change before editing anything.

## 10. Open questions

1. Is Rok the final name?
2. Address, for example `rok.joventung.com`.
