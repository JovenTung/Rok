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
- Reordering plates by dragging, more than one gym session in a day, custom plate colours, and planning which day is which

## 2. Core rules

### Days

| Field | Values | How it shows |
|---|---|---|
| Plate (session type) | one of my plates, or none | A weight plate in that plate's colour |
| Bouldering | yes or no | A green pixel-art jug. The shape matters more than the colour. |

- One plate per day. Picking a new plate replaces the old one, and any sets already logged stay.
- Tapping the active plate again clears it. If the day has sets, ask first.
- Bouldering toggles on its own and never touches the plate. Bouldering isn't a plate: the jug can't be renamed, recoloured or removed.
- A day with both shows the plate, with a small jug on its lower right edge.
- "Gym days" counts days with a plate. "Bouldering days" is counted separately. A day with both counts once in each.
- The default plates are Gym, Upper and Lower. Gym means any weights session that isn't specifically upper or lower. It's called gym as in weights gym, as opposed to the bouldering gym.
- Past days can be edited. Future days are disabled.
- Weeks start on Monday.

### Plates

The session types are a list I own, called plates. Someone who trains push, pull, legs sees Push, Pull and Legs everywhere, and never the word Upper. There are one to five active plates, each with its own colour. Their order is the order in the tray.

No plate edit may lose a logged day. A day points at a plate's id, never at its name or colour.

Everything that shows a plate looks up its name, colour and height in `types`: calendar cells and their labels, barbell, tray, workout screen, exercise sheet, import and charts. No component contains the words "Upper", "Lower" or "Gym", or a plate colour, written in by hand.

| Action | Old days |
|---|---|
| Rename a plate | They take the new name, because it's the same plate |
| Recolour a plate | They take the new colour |
| Remove a plate, or change to a split without it | They keep the old name and colour |
| Choose a split that has the plate again | The old plate comes back, with the split's name and colour |
| Name a plate like a removed one | The removed one comes back, with its days |

- A removed plate that still has days is archived. A plate with no days is deleted.
- Naming a plate like a removed one only brings it back when the renamed plate has no days of its own. It keeps the typed name and the row's colour.
- An archived plate is unchanged on the calendar and the barbell, and isn't shown in the tray. When a day on one is selected, the tray title starts with its name instead of "Today": "Upper, Tue 8 December". Tapping an active plate replaces it as usual.
- The workout screen for such a day opens normally, with the old name and colour.
- A day pointing at an id that isn't in `types` shows a grey plate called "Gym" (section 4). It must never crash or drop the day.

### Workouts

- One workout per date. It needs a plate first.
- A workout is a list of exercises, and each exercise is a list of sets. A set is kilograms and reps.
- A new workout starts with the exercises from the last workout on the same plate, with no sets yet. With none, it starts empty.
- Exercises with no sets are not saved when leaving the screen.
- The next set is prefilled from the previous set in this workout. For the first set, use the first set from last time.
- "Last" means the most recent earlier workout containing that exercise, whatever the plate.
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
- [ ] The tray at the bottom holds my active plates and the jug, in one row, always visible. Sizes are in section 4.
- [ ] A pencil beside the date in the tray opens the plates sheet (P2).
- [ ] Tapping one sends it to the selected day. Its slot in the tray shows a dashed outline with a tick. Tapping the outline takes it back.
- [ ] Tapping a past day selects it, and the tray then edits that day.
- [ ] Tapping the active plate on a day with sets asks first, in a small sheet: "Clear Upper from Tue 29 Dec? Its 2 exercises and 5 sets will be deleted." **Clear day** (ink) deletes that day's sets and clears the plate. **Keep**, Escape or tapping outside changes nothing. Picking a different plate never asks, because the sets stay.
- [ ] The calendar changes in the same frame as the tap. Saving happens after.

**F3. Barbell**
- [ ] One plate per gym day this month, in date order, in its plate's colour.
- [ ] Height goes with the colour, the way real plates go by weight (section 4). A recoloured plate changes height.
- [ ] A new plate slides on from the right and pushes the collar along.
- [ ] Plates get thinner past 18 so a full month still fits.
- [ ] One line under it: "14 gym days, 5 bouldering", with a Progress button at the right. No other counters or charts on this screen.

**F4. Light and dark**
- [ ] Follows the phone's setting by default, with a manual override that is remembered.
- [ ] No white flash when opening in dark mode. Set the theme with a tiny inline script in `<head>`.

### Part 1b: plates

**P1. Choose a split on first open**
- [ ] Shows once, only when nothing has ever been logged. Anyone with logged days never sees it.
- [ ] One tap on a split closes it and shows the home screen. "Set up my own" opens the plates sheet with the default three.

| Split | Plates |
|---|---|
| Gym, upper, lower (default) | Gym yellow, Upper blue, Lower red |
| Push, pull, legs | Push blue, Pull red, Legs yellow |
| Upper, lower | Upper blue, Lower red |
| Full body | Full body blue |

**P2. Edit plates**
- [ ] The pencil in the tray opens a "Your plates" sheet. Done, Escape or tapping outside closes it.
- [ ] Tapping a name edits it. Up to 12 characters. Changes show straight away, and there's no save button.
- [ ] When the field loses focus, an empty name goes back to the previous one, and so does a name another active plate has, ignoring case.
- [ ] Tapping the plate shows the five colours. Picking a colour another plate has swaps the two.
- [ ] "Add a plate" adds one in the first unused colour, named "New plate", with its name selected and the keyboard open. The button disappears at five plates.
- [ ] The cross removes a plate. The last one can't be removed.
- [ ] Removing a plate or changing split shows Undo for 5 seconds. Only the latest change can be undone, and Undo goes when the sheet closes.

**P3. Change split later**
- [ ] The same four splits sit at the bottom of the sheet. The current one is filled in. A list that has been changed by hand matches none of them.

### Part 2: sets and reps

**F5. Workout screen**
- [ ] Opens from the button in the tray. The button says "Add sets and reps" when empty and "4 exercises, 12 sets" once there are some.
- [ ] The title, the set plates and the Log set button take the day's plate name and colour from `types`. Button text is white or `#131a26`, from the colours table in section 4.
- [ ] Each exercise shows its name, last time's numbers, and its sets as plates in the plate's colour. Reps sit in the middle, weight underneath.
- [ ] The dashed plate with a plus is the next set. The active one has a solid outline.
- [ ] The dock at the bottom has weight and reps steppers and one Log set button.
- [ ] Weight moves in 2.5 kg steps and reps in 1. Holding a button repeats. Tapping the number opens the number pad.
- [ ] After logging, the next set is ready with the same numbers.
- [ ] When a set beats the previous best, the exercise's "Last" text changes to "New best, 62.5 kg" in bold. No pop-up or confetti.
- [ ] Tapping a finished set loads it in the dock to save changes or delete it. Delete offers Undo for 5 seconds.
- [ ] Leaving and coming back, or the phone locking mid-session, loses nothing.

**F6. Exercises**
- [ ] Add exercise opens a sheet with a search field. It lists exercises logged under this plate, most recent first, then ones whose area fits the plate's areas. The rest are found through search. A plate with no areas fits everything.
- [ ] Logging a set adds the plate's id to the exercise's `types`.
- [ ] Typing a name that doesn't exist offers to create it.
- [ ] Ships with about 40 common exercises, each with an area: push, pull, legs or core.
- [ ] Exercises can be renamed, reordered within a workout by dragging, and removed.
- [ ] Tapping an exercise's name opens a small sheet: its name (renaming it changes it in every workout, with the same rules as plate names, up to 40 characters), Move up, Move down, and "Remove from workout", which offers Undo for 5 seconds.
- [ ] Holding the name for 0.4 s lifts the row to drag it. Moving first scrolls the list instead.

### Part 3: history

**F7. Import from Strong.** Read the CSV export in the browser. Nothing is uploaded.
- Columns seen in a real export: `Date`, `Workout Name`, `Exercise Name`, `Set Order`, `Weight`, `Reps`, `Seconds`. The file starts with a BOM, so strip it. Trim spaces around exercise names. Keep rows where `Set Order` is a number.
- Map workout names to active plates by name first, ignoring case. Then by area: Push and Pull go to a plate covering push or pull, Legs to one covering legs. Anything else goes to a plate with no areas, or the first plate. Let me change the mapping before importing.
- Rok stores total weight. For each barbell exercise, ask whether the export is the total or the weight per side. If per side, store `weight * 2 + 20`. Show one example before and after so it's obvious which is right.
- Never overwrite a day logged by hand. Show a preview first.
- Build this before the progress screen, so the charts can be made and checked with real data.

### Part 4: progress

**F8. Strength**
- [ ] Opens from the Progress button on the home screen, on the lift trained most recently.
- [ ] Shows the lift's name, its current best in the range, and the change in plain words: "up 10 kg in 6 months", "down 2.5 kg in 3 months", or "same as 3 months ago".
- [ ] The line takes the colour of the first active plate that has areas and covers the lift's area. If there's none, the active plate it's been logged under most, then the first plate.
- [ ] Line chart of the heaviest set over time. One point per week for 3 months, per fortnight for 6 months, per month for a year. Skip empty periods, don't draw them as zero.
- [ ] Dragging across the chart moves a marker, and the headline changes to that set's weight, date and reps. Letting go returns to now.
- [ ] A list below shows every lift with a small trend line and its change, most improved first. Tapping one loads it in the chart.
- [ ] Lifts with fewer than 2 sessions in the range are left out. If none qualify, say "Log a lift twice to see it here."

**F9. Days**
- [ ] One bar per month, stacked by plate in the order of `types`, first plate at the top. Archived plates sit at the bottom in grey. Bouldering hangs below as its own green bar with a clear gap, so it never reads as part of the gym total.
- [ ] The list names archived plates under the active ones, in grey, and only if they have days in the range. Grey stops an old blue Upper being mistaken for a new blue Push.
- [ ] The gym total sits above each bar.
- [ ] Tapping a month changes the headline and the list below to that month.

Both tabs share one range control: 3M, 6M, 1Y. It starts on 6M.

### Part 5: installable

**F10. Install and offline**
- [ ] Installs from Safari and Chrome, opens full screen with its own icon. The icon is the blue tray plate on the light background (`npm run icons` draws it).
- [ ] Works fully in airplane mode after the first visit. Gyms have bad reception.
- [ ] On iPhone, a one-time hint explains Share, then Add to Home Screen. Hide it when already installed. It's a small sheet on first open, after the split chooser if that shows, with one OK button.
- [ ] A new version downloads in the background and is switched to when the app comes back to the front with no workout open.

**F11. Backup**
- [ ] Export everything as one JSON file, and import it back. Both sit under "Backup" at the bottom of the Your plates sheet. Import names what the file holds ("120 gym days and 80 workouts") and asks before replacing everything on the phone; a file that isn't a backup is refused.
- [ ] Include `types`, archived ones too. Importing a version 1 backup runs the same migration as the app (section 6).

### Later

**F12. Weekly target.** Count weeks that hit the target, not days, so rest days never break a run.
**F13. Sync.** Supabase auth and row level security, only if more than one device needs it.

## 4. Design

### Screens

1. Home: month name, barbell, one line of counts, calendar, tray
   - Your plates: sheet over home (`edit-plates.png`, `edit-plates-dark.png`)
   - Choose a split: first open only (`choose-split.png`)
   - Other splits in the tray: `home-push-pull-legs.png`, `home-five-plates.png`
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

Plates come in five colours, picked so they stay apart for colour-blind users too. Green is left out because it belongs to the jug. There's no custom colour picker. The order below is the order new plates take them in.

| Key | Plate | Centre | Text on it | Barbell height | Chart line, light | Chart line, dark |
|---|---|---|---|---|---|---|
| `blue` | `#1d6fd6` | `#1657ab` | `#ffffff` | 66 | `#1d6fd6` | `#4b96f3` |
| `red` | `#d8372a` | `#b02a1f` | `#ffffff` | 80 | `#d8372a` | `#f4604f` |
| `yellow` | `#f5b800` | `#ffd35c` | `#131a26` | 54 | `#a87900` | `#f5b800` |
| `purple` | `#5b2a9d` | `#7d52c4` | `#ffffff` | 73 | `#5b2a9d` | `#a98be0` |
| `pink` | `#ee7fb0` | `#f8b9d3` | `#131a26` | 60 | `#c4447f` | `#ee7fb0` |
| grey: archived on the Days chart, or a missing plate | `#8fa0b5` | `#a9b7c8` | `#131a26` | 54 | | |
| Jug | `#3dbd85` | from the SVG files | `#ffffff` | | | |

- Each active plate has its own colour.
- In dark mode, purple gets a 1.5 px inner edge in `#a98be0` on plates, the barbell and chart bars. It's too dim without one.

### Tray sizes

One row, always. The jug never moves to a second line.

| Plates | Plate size | Label | Jug |
|---|---|---|---|
| 1 to 3 | 64 px | 16 px | `jug.svg`, 66 x 52 |
| 4 | 58 px | 15 px | `jug-small.svg`, 46 x 36 |
| 5 | 50 px | 14 px | `jug-small.svg`, 46 x 36 |

A name too long for its column is cut with an ellipsis. Check "Full body" with five plates at 375 px wide. Every button stays at least 44 px wide.

The jug is a wide dome with a bolt on each side and a pocket in the middle. Use `design/jug.svg` in the tray and `design/jug-small.svg` on the calendar and in lists. Always draw them at whole multiples of their grid (33 x 26 and 23 x 18) with `shape-rendering="crispEdges"`, so the pixels stay sharp. The date sits inside the pocket, the same way it sits in the centre of a plate.

Backgrounds are one flat colour on every screen. No dots, speckles, lines, textures or patterns anywhere.

### Charts

- Draw them by hand in SVG and CSS. No chart library.
- Colour follows the lift's plate (F8). Lines use the chart line colours from the colours table: the dark ones are brighter, because the plate colours are too dim there.
- Strength line: 3 px, round joins, no fill underneath, an 18 px marker on the current point. Three or four light grid lines, kg labels on the left.
- Bars: up to 28 px wide, 4 px rounded ends, 2 px gaps between plates.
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
| Open or close the plates sheet | Sheet slides up from the bottom, home dims | 550 ms, dimming 400 ms |
| Undo appears | Bar rises 16 px and fades in over the split chips | 400 ms |
| Pick a split on first open | The split screen slides up and away | 600 ms |
| Open Progress or change lift or range | Line draws from left to right, bars grow from the baseline | 600 to 900 ms |
| Switch theme | Colours cross-fade, icon turns 180 degrees | 400 ms |

Rules:
- Animate `transform` and `opacity` only. The chart line may also use `clip-path` to draw itself.
- Animation never blocks input. Five quick taps on Log set give five sets. A sheet or screen sliding away lets taps through to what's behind it.
- Changing a plate's colour snaps. Only the barbell height animates.
- With Reduce Motion on, everything jumps to its end state.
- Use CSS and the Web Animations API. No GSAP, anime.js or other animation library.

## 5. Speed budget

| Measure | Target |
|---|---|
| Opening from the Home Screen to usable | under 1 second on a mid-range phone |
| Tap to visible change | under 100 ms |
| Opening a workout or Progress | under 100 ms, with no spinner |
| JavaScript needed to open the calendar, gzipped | under 100 KB |
| All JavaScript together, gzipped | under 200 KB |
| Animation | 60 fps when logging days and sets |
| Lighthouse performance, mobile | 95 or higher |

How to get there:
- Precache the whole app with the service worker, so opening it never waits for the network.
- Read the days synchronously before the first render. Load the workout for the selected day in the background, so it's ready before it's tapped.
- Load the workout and progress code right after the home screen has painted.
- Load Profile, Exercises, the exercise page, Delete, Privacy, Strong import, the front page and sync only when they're opened. The service worker caches them in the background after the calendar appears, so they open quickly and work offline.
- Keep the crash screen in the first load, because it has to work when other files fail.
- `npm run size` reports both numbers. Report them after each part.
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

Check current stable versions when installing. Don't pin from memory. Keep React. If the first load goes over 100 KB, stop and ask before switching to Preact.

### Data

```ts
type DateKey = string; // local date, 'YYYY-MM-DD'
type PlateColour = 'blue' | 'red' | 'yellow' | 'purple' | 'pink';
type Area = 'push' | 'pull' | 'legs' | 'core';

// localStorage
interface SessionType {  // a plate
  id: string;            // never changes, never shown
  name: string;          // up to 12 characters
  colour: PlateColour;
  areas: Area[];         // which exercises to suggest. Empty means all of them.
  archived: boolean;
}
interface DayLog {
  gym: string | null;    // a SessionType id
  boulder: boolean;
  source: 'manual' | 'strong';
  updatedAt: number;
}
interface DayStore {
  version: 2;
  types: SessionType[];  // the order here is the order in the tray
  days: Record<DateKey, DayLog>;
  settings: { theme: 'system' | 'light' | 'dark'; splitChosen: boolean };
}

// IndexedDB
interface Exercise {
  id: string;
  name: string;
  types: string[];       // SessionType ids it has been tagged with or logged under
  area: Area | null;     // chart colour and suggestions. null when I created it.
  step: number;          // kilograms per tap, 2.5 by default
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

The plate lives only on the day, never on the workout, so the two can't disagree. Keep all storage behind one repository module so sync can be added without touching the UI.

Ids and areas of the built-in plates. Plates I add get a random id and no areas.

| Id | Areas |
|---|---|
| `gym`, `full` | none, so everything is suggested |
| `upper` | push, pull, core |
| `lower` | legs, core |
| `push` | push, core |
| `pull` | pull, core |
| `legs` | legs, core |

### Moving version 1 data to version 2

Version 1 had a fixed `GymType = 'gym' | 'upper' | 'lower'` and no `types`.

- Keep the ids `gym`, `upper` and `lower`, so every day already logged stays correct without being rewritten.
- Add the default three to `types`. Set `splitChosen` to true if any day is logged.
- First save an untouched copy of the version 1 data under `rok.days.v1`. Never overwrite an existing copy.
- Run it before the first render. Running it twice must change nothing.
- Exercises are created with `area` and `types` from the start, so IndexedDB has nothing to migrate.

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
  tray/          LogTray.tsx, Plate.tsx, Jug.tsx, flight.ts
  plates/        PlatesSheet.tsx, SplitChooser.tsx
  progress/      ProgressScreen.tsx, StrengthChart.tsx, DaysChart.tsx, series.ts
  import/        strong.ts, ImportSheet.tsx
  workout/       WorkoutScreen.tsx, SetPlate.tsx, SetDock.tsx, ExerciseSheet.tsx, prefill.ts
  storage/       repository.ts, days.ts, plates.ts, migrate.ts, workouts.ts, seedExercises.ts
  styles/        tokens.css, motion.css, home.css, plates.css, workout.css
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
- Changing the plate of a day keeps its sets.
- Day store migration: empty store, a year of version 1 days, broken data, and running it twice.
- Plates: renaming keeps the day count and the workouts. Removing a plate with days archives it and leaves its days unchanged; removing one without days deletes it.
- Gym, upper, lower to push, pull, legs and back: every day ends as it started.
- Undo after removing a plate and after changing split.
- A colour swap leaves no two active plates the same colour.
- Adding a plate named like an archived one brings it back.
- Prefill and suggestions for a new plate with no history.
- `series`: grouping by week, fortnight and month, empty periods, a single session, a lift that got lighter.
- The top-set summary stays right after editing or deleting the heaviest set.
- Strong import: BOM, trailing spaces in names, per side and total weights, a day already logged by hand.
- Date key: 8:00 am and 11:30 pm in `Australia/Melbourne`, and both daylight saving changes.
- Storage: broken JSON falls back to an empty store and keeps the broken copy under a second key.
- End to end: open fresh, choose Push, pull, legs, log Pull, add three sets, rename Pull to Back, reload offline. The day, the sets and the new name are all there.

## 9. Build order

Finish and check each step before starting the next.

1. Scaffold, tokens, themes, fonts
2. `monthMath`, counts and the day store, with tests
3. Home screen with sample data, matched to `design/screens/home.png` and `home-dark.png`
4. Logging days, barbell, month changes
   - 4b. Editable plates: day store version 2 and its migration, the plates sheet, the split chooser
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

### Prompt 4b (use plan mode)

Done. `PRD-plates.md` has since been merged into this file.

> Read PRD-plates.md and look at the images it names in design/screens/. It replaces the fixed gym, upper and lower types with plates I can rename, add and remove. If I have uncommitted work, commit it first. Then list every place in the code that assumes those three types, and plan the change, starting with the data migration and its tests. My logged days and sets must survive. Don't write code yet.

### Prompt 4c (after approving the plan)

> Build it. Run all the tests and compare with the new images at 390 x 844 in light and dark. Then merge PRD-plates.md into PRD.md, fix anything in PRD.md that it contradicts, and delete PRD-plates.md. Stop so I can try it on my phone before Prompt 5.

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
