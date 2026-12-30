# Rok: everything new since Prompt 6

This replaces `PRD-plates.md`, `PRD-sync.md` and `PRD-front.md`. If those files are in the project, ignore them and delete them at the end.

`PRD.md` still describes the app. Where the two disagree, this file wins. Type and field names come from the specs, so if the code uses different names, keep the code's.

## Parts, in order

| Part | What | Needs from me |
|---|---|---|
| 1 | Fix the Progress button and wide screens | Nothing |
| 2 | Editable plates | Nothing. This may already be built. |
| 3 | Last time's sets as grey plates | Nothing |
| 4 | Profile and the other missing pages | A contact email |
| 5 | Front page for new visitors | The site's address |
| 6 | Online backup, sign-in and account deletion | A Supabase project and a Resend account |

## Every page

| Page | Opens from | Image in `design/screens/` | Part |
|---|---|---|---|
| Front page | The address, for new visitors | `front-page`, `front-page-dark`, `front-page-computer` | 5 |
| Add to Home Screen steps | Front page | `front-page-install` | 5 |
| Choose a split | First use | `choose-split` | 2 |
| Calendar | Home | `home`, `home-logged`, `home-dark` | Built |
| Your plates | Pencil in the tray, or profile | `edit-plates`, `edit-plates-dark` | 2 |
| Workout | Button in the tray | `workout`, `workout-dark` | 3 |
| Add exercise | Workout | `add-exercise` | Built |
| Progress, strength and days | Progress on the calendar | `progress-strength`, `progress-days`, and dark | 1 |
| Progress with nothing yet | Same | `progress-empty` | 1 |
| Profile | Person icon on the calendar | `profile`, `profile-dark`, `profile-no-account` | 4 |
| Exercises | Profile | `exercises` | 4 |
| One exercise | Exercises | `exercise`, `exercise-edit` | 4 |
| Import from Strong | Profile | None. It was never built, so it's built in Part 4 from F7 in `PRD.md` and the matching rules in Part 2, in the style of the Backup sheet. | 4 |
| Backup and sign-in | Profile | `backup-signed-out`, `backup-code`, `backup-signed-in`, and dark | 4 and 6 |
| Delete account | Profile | `delete-account` | 4 and 6 |
| Privacy | Profile, sign-in, or `/privacy` | `privacy` | 4 |
| Page not found | Any wrong address | `page-not-found` | 4 |
| Something went wrong | A crash | `something-went-wrong` | 4 |

Left out on purpose: friends and feeds, rest timer, body weight, bouldering grades, reminders.

---

## Part 1: fixes

### Progress button

Pressing Progress on the calendar does nothing in the built app. Find the cause before changing anything, and tell me what it was.

1. Write a test that presses Progress and expects the Progress screen. Watch it fail.
2. Check, in this order: is the button connected to anything, does the screen exist, does an error appear in the console, and does the screen open off to the side on a wide window.
3. Fix it, then run the test with no workouts, one workout, and a year of imported data.

With too little to chart, show `progress-empty.png` instead of a blank screen. The tabs stay, so Days still opens.

### Wide screens

The app stretches across the whole window on a computer, which puts the date and other details far from what they belong to.

- [ ] Above 480 px wide, show the app as one centred column, 480 px wide.
- [ ] The background fills the rest in the same flat colour. No frame, border or shadow.
- [ ] Sheets, the tray and sliding screens stay inside the column.
- [ ] The front page is the exception. It has its own computer layout in Part 5.

---

## Part 2: editable plates

Images: `choose-split`, `edit-plates`, `edit-plates-dark`, `home-push-pull-legs`, `home-five-plates`.

Check what exists first. If this is already built, run its tests, fix what's missing, and move on.

### What the user can do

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
- [ ] The pencil in the tray, and Plates in the profile, open a "Your plates" sheet.
- [ ] Tapping a name edits it. Up to 12 characters. Changes show straight away, and there's no save button.
- [ ] An empty name goes back to the previous one when the field loses focus. Two active plates can't share a name, ignoring case.
- [ ] Tapping the plate shows the five colours. Picking a colour another plate has swaps the two.
- [ ] "Add a plate" adds one in the first unused colour, with its name selected and the keyboard open. The button disappears at five plates.
- [ ] The cross removes a plate. The last one can't be removed.
- [ ] Removing a plate or changing split shows Undo for 5 seconds.

**P3. Change split later**
- [ ] The same four splits sit at the bottom of the sheet. The current one is filled in. A list that has been changed by hand matches none of them.

Bouldering isn't a plate. The jug can't be renamed, recoloured or removed.

### What happens to old days

This matters most. No edit here may lose a logged day.

| Action | Old days |
|---|---|
| Rename a plate | They take the new name, because it's the same plate |
| Recolour a plate | They take the new colour |
| Remove a plate, or change to a split without it | They keep the old name and colour |
| Choose a split that has the plate again | The old plate comes back, with the split's name and colour |
| Add a plate with the same name as a removed one | The removed one comes back, with its days |

A plate that's been removed but still has days is archived. A plate with no days is deleted.

How an archived plate appears:
- **Calendar and barbell:** unchanged.
- **Tray:** not shown. When a day with an archived plate is selected, the title starts with its name: "Upper, Tue 8 December". Tapping an active plate replaces it as usual.
- **Workout screen:** opens normally, with the old name and colour.
- **Days chart:** grey `#8fa0b5`, with `#a9b7c8` for the centre of its plate in the list. Listed by name under the active plates, and only if it has days in the range. Grey stops an old blue Upper being mistaken for a new blue Push.

### Colours

Five colours, picked so they stay apart for colour-blind users too. Green is left out because it belongs to the jug. No custom colour picker.

| Key | Plate | Centre | Text on it | Barbell height | Chart line, light | Chart line, dark |
|---|---|---|---|---|---|---|
| `blue` | `#1d6fd6` | `#1657ab` | `#ffffff` | 66 | `#1d6fd6` | `#4b96f3` |
| `red` | `#d8372a` | `#b02a1f` | `#ffffff` | 80 | `#d8372a` | `#f4604f` |
| `yellow` | `#f5b800` | `#ffd35c` | `#131a26` | 54 | `#a87900` | `#f5b800` |
| `purple` | `#5b2a9d` | `#7d52c4` | `#ffffff` | 73 | `#5b2a9d` | `#a98be0` |
| `pink` | `#ee7fb0` | `#f8b9d3` | `#131a26` | 60 | `#c4447f` | `#ee7fb0` |

- Each active plate has its own colour. The order above is also the order new plates use them.
- Barbell height goes with the colour, the way real plates do.
- In dark mode, give purple a 1.5 px inner edge in `#a98be0` on plates, the barbell and chart bars. It's too dim without one.

### Tray sizes

One row, always. The jug never moves to a second line.

| Plates | Plate size | Label | Jug |
|---|---|---|---|
| 1 to 3 | 64 px | 16 px | `jug.svg`, 66 x 52 |
| 4 | 58 px | 15 px | `jug-small.svg`, 46 x 36 |
| 5 | 50 px | 14 px | `jug-small.svg`, 46 x 36 |

A name too long for its column is cut with an ellipsis. Check "Full body" with five plates at 375 px wide. Every button stays at least 44 px wide.

### Data

```ts
type PlateColour = 'blue' | 'red' | 'yellow' | 'purple' | 'pink';
type Area = 'push' | 'pull' | 'legs' | 'core';

interface SessionType {
  id: string;            // never changes, never shown
  name: string;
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

interface Exercise {
  id: string;
  name: string;
  types: string[];       // SessionType ids it has been tagged with or logged under
  area: Area | null;     // replaces `group`. null when the user created it.
  step: number;
  lastUsedAt: number | null;
}
```

Ids and areas for the built-in plates:

| Id | Areas |
|---|---|
| `gym`, `full` | none, so everything is suggested |
| `upper` | push, pull, core |
| `lower` | legs, core |
| `push` | push, core |
| `pull` | pull, core |
| `legs` | legs, core |

Plates the user adds get a random id and no areas.

#### Moving existing data to version 2

- Keep the ids `gym`, `upper` and `lower`, so every day already logged stays correct without being rewritten.
- Add the default three to `types`. Set `splitChosen` to true if any day is logged.
- Save an untouched copy of the version 1 data under a second key first.
- Run it before the first render. Running it twice must change nothing.
- In IndexedDB, set `area` on the built-in exercises and leave it `null` on ones the user made. Workouts and sets don't change.

A day pointing at an id that isn't in `types` shows as a grey plate called "Gym". It must never crash or drop the day.

### Everything that reads session types

Look up name, colour and height from `types` in all of these. After this change, no component should contain the words "Upper", "Lower" or "Gym", or a plate colour, written in by hand.

- Calendar cells and their labels
- Barbell
- Tray
- Workout screen: title, set plates, Log set button. Button text is white or `#131a26`, from the colour table above.
- Exercise sheet, in this order: exercises logged under this type with the most recent first, then ones whose area fits, then the rest through search. Logging a set adds the type's id to the exercise.
- New workout prefill: still the last workout of the same type. With none, start empty.

These were built with the old fixed types, so update them:

- **Strong import (F7).** Match workout names to active plates by name first, ignoring case. Then by area: Push and Pull go to a plate covering push or pull, Legs to one covering legs. Anything else goes to a plate with no areas, or the first plate. The mapping can still be changed before importing.
- **Strength chart (F8).** The line takes the colour of the first active plate that has areas and covers the lift's area. If there's none, use the active plate it's been logged under most, then the first plate.
- **Days chart (F9).** Bars stack in the order of `types`, first plate at the top, with archived plates at the bottom in grey.
- **Backup (F11).** Include `types`, archived ones too. Importing a version 1 backup runs the same migration.

### Not included

Reordering plates by dragging, more than one gym session in a day, custom colours, and planning which day is which.

### Tests

- Migration: empty store, a year of days, broken data, and running it twice.
- Rename keeps the day count and the workouts.
- Remove a plate with days: archived, days unchanged. Remove one without days: gone.
- Gym, upper, lower to push, pull, legs and back: every day ends as it started.
- Undo after removing and after changing split.
- Colour swap leaves no two active plates the same colour.
- Adding a plate named like an archived one brings it back.
- Prefill and suggestions for a new custom plate with no history.
- End to end: open fresh, choose push, pull, legs, log Pull, add a set, rename Pull to Back, reload offline. The day, the set and the new name are all there.

---

## Part 3: last time's sets on the workout screen

Images: `workout`, `workout-dark`.

Each exercise shows the sets from last time as grey plates, waiting to be filled in. There's no need to read "Last 22 kg × 10, 10, 10" at the right any more.

- [ ] "Last time" follows the rule in `PRD.md`: the most recent earlier workout with that exercise, whatever the session type. When editing an old day, use the workout before that day.
- [ ] One grey plate per set, in the same order, with last time's reps in the middle and weight underneath.
- [ ] Logging a set fills the next grey plate with the session colour, with the same animation as now.
- [ ] The next plate to fill has the solid outline. Tapping any grey plate in an exercise selects that exercise.
- [ ] The plus appears once every grey plate is filled, or straight away if there's no last time. It adds an extra set.
- [ ] Unfilled grey plates are never saved. They don't count in "2 exercises, 5 sets", the charts, or last time for the next workout.
- [ ] Deleting a filled set brings its grey plate back.
- [ ] Remove the "Last" text. "New best, 62.5 kg" still shows at the right, and "First time" shows for a new exercise.
- [ ] More than six plates wrap onto a second row.

**What the steppers start on**
- The reps from the grey plate about to be filled.
- Its weight too, unless the set just logged used a different weight from last time. Then keep today's weight.
- After the last grey plate, the same numbers as the previous set.

Example: last time was 60 kg for 8, 8, 7. Today set 1 is 62.5 kg × 8. The steppers move to 62.5 kg and 8, then 62.5 kg and 7.

| | Light | Dark |
|---|---|---|
| Grey plate | `#c9d3df` | `#334059` |
| Centre | `#dbe2eb` | `#273245` |
| Reps and weight | `#4a576c` | `#a9b5c8` |
| Reps on the next one | `#131a26` | `#f1f5fb` |

A screen reader hears "Bench press, last time set 2, 60 kilograms, 8 reps, not logged yet".

**Tests:** the example above, fewer sets than last time, more sets than last time, a bodyweight exercise, an exercise last done in a different session type, and editing a day in the past.

---

## Part 4: profile and the other missing pages

### Profile

Images: `profile`, `profile-dark`, `profile-no-account`.

- [ ] A person icon replaces the light and dark button on the calendar. Nothing else is added to the home screen.
- [ ] The big plate shows the first letter of the name, in the colour of the type logged most. With no name it's blank.
- [ ] Tapping the name edits it, up to 24 characters. It's optional.
- [ ] Under the name: the email when signed in, otherwise "Saved on this phone only".
- [ ] The barbell holds all training so far, with one plate for every 10 days of one type, added in the order each 10 was reached. Use 1, 10, 25, 50 or 100 days per plate, whichever is the smallest that keeps it to 20 plates. Say which under the count, except when it's 1.
- [ ] One line of totals: "126 gym days, 57 bouldering since January". Add the year when it isn't this year.
- [ ] Rows: Plates, Exercises, Backup, Import from Strong, Appearance, Privacy, Send feedback.
- [ ] Appearance has Auto, Light and Dark. Auto follows the phone and is the default. Keep the setting people already have.
- [ ] Send feedback opens an email to my contact address, with the app version in the subject.
- [ ] Sign out and Delete account show only when signed in. Without an account, "Delete my training" shows instead.

Until Part 6 is built, the Backup sheet shows only Export file and Import file, and the row shows nothing at its right.

### Exercises

Images: `exercises`, `exercise`, `exercise-edit`.

- [ ] Every exercise, most recently used first, with its last top set. Search filters as you type, and a new name offers to create it.
- [ ] Tapping one opens its page: heaviest set with its date, a Chart button that opens Progress on that lift, and every session with its sets as plates.
- [ ] Sessions use the colour of the day's type. Tapping one opens that workout. Load 20 at a time.
- [ ] The pencil edits the name, how much the weight steppers move (1, 2.5 or 5 kg), and what it trains (Push, Pull, Legs or Core), which decides where it's suggested.
- [ ] Renaming keeps all history. If the new name already exists, ask whether to combine the two.
- [ ] Deleting hides it from lists and suggestions. Logged sets stay in old workouts. Undo shows for 5 seconds.

### Deleting

Image: `delete-account`.

- [ ] The button works only after typing "delete", in any case.
- [ ] Export file first is always offered.
- [ ] Without an account, it clears every day, workout, exercise and plate from the phone, then goes to the split chooser.
- [ ] With an account, see Part 6.

### Privacy

Image: `privacy`. Use the words in the image, with one change: the Supabase project is in Tokyo, so the page must say "Supabase stores your training in Tokyo", even though the image says Sydney.

- [ ] It has its own address, `/privacy`, that opens without the app being set up.
- [ ] Ask me for the contact email. Use today's date.
- [ ] If the app ever adds a service or stores something new, this page changes in the same commit.

### When something is wrong

Images: `page-not-found`, `something-went-wrong`.

- [ ] A wrong address shows Page not found with a 404 status.
- [ ] A crash shows Something went wrong instead of a white screen. Export file must work there, so it can't depend on the screen that crashed.
- [ ] If a new version is ready while the app is open, load it the next time the app opens. Never reload during a workout.

**Tests:** totals and plates per step at 5, 20, 21, 200 and 600 days, a custom plate, the name being kept offline, combining two exercises, deleting with and without confirming, `/privacy` in a fresh browser, and a forced crash followed by an export.

---

## Part 5: front page

### Who sees it

It lives at the same address as the app. Decide which one to show in the small script that already runs before the first paint, so neither flashes up before the other.

| Visitor | Sees |
|---|---|
| In a browser, no split chosen, nothing logged, not signed in | Front page |
| Opened from the Home Screen icon, first time | Split chooser |
| Anyone else | The calendar, straight away |

- [ ] Adding `?welcome` to the address always shows it, so I can check it without clearing my data. "Start using Rok" then goes back to my calendar and changes nothing.
- [ ] The front page is a separate chunk. Regular users never run it, and opening the calendar gets no slower.

### What's on it

- [ ] Name, headline, one paragraph, then a working demo: barbell, this week, and the tray.
- [ ] Tapping a plate fills the next day of the week and slides that plate onto the bar. The jug fills a day but adds nothing to the bar. After seven days, the next tap starts a new week.
- [ ] The demo starts with Upper, Boulder and Lower already in. It uses the real plate, jug and barbell components with this week's real dates.
- [ ] The demo saves nothing.
- [ ] The day count under the bar updates and is read out by screen readers.
- [ ] With reduced motion on, plates appear in place without sliding.

Text:
- Headline: Load the bar every time you train.
- Paragraph: Rok is a training calendar for the gym and the climbing wall. Log your sets and reps, and see your lifts go up.

### The main button

| Where | Button | What it does |
|---|---|---|
| iPhone or iPad | Add to Home Screen | Opens the steps sheet |
| A browser that fires `beforeinstallprompt` on a phone | Install Rok | Shows the browser's own install prompt |
| Computer, or anything else | Start using Rok | Goes to the split chooser |

- "Use it in this browser" goes to the split chooser. Leave it out where the main button already does that.
- "I already use Rok" opens the Backup sheet to sign in. Hide it until Part 6 is built.
- Installing comes first on iPhone because Safari and the installed app may not share saved training. The steps sheet says so.
- Links opened inside Instagram, WeChat and similar apps often can't be added to the Home Screen. When one of those is detected, the sheet starts with "Open this page in Safari first".

Steps in the sheet, checked for iOS 27:
1. Tap the menu, then Share. It's beside the address. If you can already see Share, tap that.
2. Choose Add to Home Screen. Scroll down the list to find it.
3. Turn on Open as Web App. Then tap Add. Rok gets its own icon and opens without a connection.

### Sizes

- Up to 1,099 px wide: the phone layout, at most 480 px wide and centred.
- 1,100 px and up: the computer layout, with the barbell running the full width of the window.
- On short phones such as 375 x 667 the page scrolls, and the tray sits at the end instead of being fixed to the bottom.

### Link preview

- Copy `design/link-preview.png` to `public/link-preview.png`. It's 1200 x 630.
- Title: Rok, a gym and bouldering calendar
- Description: Log your sets and reps, mark your climbing days, and see your lifts go up.
- Add the Open Graph tags and `twitter:card` set to `summary_large_image` to `index.html`. The image needs a full `https://` address, so ask me for the site's address.

### Tests

- A new visitor sees the front page. After choosing a split and reloading, they see the calendar.
- With existing days, the front page never appears, not even for one frame.
- Opening as an installed app with no data goes to the split chooser.
- Tapping the demo changes nothing in storage.
- `?welcome` leaves existing data untouched.
- The JavaScript loaded by a returning user is no bigger than before. Report both numbers.

---

## Part 6: online backup and sync

Don't start until I say Supabase is ready.

### The idea

The phone stays in charge. Every tap still saves to the phone first and shows straight away, exactly as it does now. Supabase holds a copy that catches up in the background.

- Signing in is optional. Everything works without an account.
- No screen ever waits for the network, and there are no loading spinners outside the Backup sheet.
- If Supabase is down or paused, nothing in the app changes. Sync catches up later.
- The browser talks to Supabase directly. There's no server of our own and no Vercel Functions.

### What the user sees

**S1. Backup sheet**
- [ ] Opens from Backup in the profile. Export and import are already there from Part 4.
- [ ] Signed out: email field and "Email me a code".
- [ ] Code: one field for 6 digits, with `inputmode="numeric"` and `autocomplete="one-time-code"`. It submits by itself on the sixth digit. "Send a new code" is disabled for 60 seconds after each send.
- [ ] Signed out also has "What Rok stores", which opens the privacy page.
- [ ] Signed in: when it last synced, and the email.
- [ ] Export file and Import file stay in the sheet, signed in or not.
- [ ] Use a code, never a link. A link opens in Safari, which doesn't share storage with the installed app, so the app would stay signed out.

**S2. First open**
- [ ] The split chooser gets "I already use Rok", which opens the Backup sheet. After signing in, the chooser closes and the user's own plates and days appear.

**S3. Status text**

| State | Text |
|---|---|
| Up to date | Backed up just now, or Backed up 2 hours ago |
| Changes waiting | 3 changes waiting for a connection |
| Session ended | Sign in again to keep backing up |
| Wrong or old code | That code didn't work. Check it or send a new one. |
| Sending failed | Couldn't send the code. Check your connection and try again. |

**S4. Signing out**
- [ ] The button is at the bottom of the profile.
- [ ] Sends anything waiting first. If it can't, say how many changes aren't backed up and ask before going on.
- [ ] Training stays on the phone.
- [ ] If a different account then signs in on the same phone, don't mix the two. Say that this phone's training belongs to another account, offer Export file, and replace it only after a clear yes.

### Database

`supabase/migrations/20261230000000_sync.sql` and `20261230010000_delete_account.sql` are written and tested. Use them as they are.

| Table | One row per | Holds |
|---|---|---|
| `days` | date | Plate id, bouldering, source |
| `workouts` | date | The list of exercises and sets, as JSON |
| `exercises` | exercise | The exercise as JSON, and a deleted marker |
| `plates` | user | The list of plates as JSON |

What the database already takes care of:
- Users can only read and write their own rows. Signed-out requests are refused.
- An older change can't replace a newer one, whatever order they arrive in. It's skipped without an error.
- `updated_at` can't be in the future, so a phone with a fast clock can't win every time.
- `synced_at` is set by the server on every write.

The user's name is saved with their account as user metadata, not in a table. Theme stays on each device and isn't synced. The heaviest-set summary isn't synced either. Rebuild it on the phone for any date that changes.

### How sync works

**Sending**
1. Every change adds its key to an outbox in IndexedDB, such as `day:2026-12-30`. The same key twice is one entry.
2. Send in batches of up to 200 rows with an upsert. Leave out `user_id` and `synced_at`, because the database fills them in.
3. Remove a key only once the server has answered, and only if the record hasn't changed again since it was sent.
4. A cleared day is sent as a row with no plate and no bouldering. A deleted exercise is sent with `deleted` true. Never delete rows to show a removal, because other devices wouldn't find out.

**Receiving**
1. After sending, ask each table for rows where `synced_at` is later than the last one received, minus one minute. Repeats are harmless.
2. Order by `synced_at` and read in pages, since Supabase returns at most 1,000 rows at a time.
3. If the record isn't in the outbox, take the server's version. If it is, keep whichever has the later `updated_at`.
4. Never replace the workout that's open on screen. Apply it when the user leaves.
5. Update only the days and sets that changed.

**When**
- After the home screen has painted, when the app comes back to the front, when the connection returns, and 3 seconds after the last change.
- When the app goes to the background, try once to send what's waiting. Don't rely on it finishing.
- One sync at a time. After a failure wait 5 seconds, then 30, then 5 minutes.

Two phones editing the same workout while both are offline: the later one wins and the other's sets are lost. That's accepted for now.

### First sign-in on a phone

1. Receive everything first, then merge, then send.
2. Days, workouts and exercises: whichever has the later `updated_at` wins.
3. Plates: if this phone has no logged days, use the account's plates. Otherwise the later list wins, and any plate missing from it that a day still uses is added back as archived.
4. Built-in exercises must have the same id on every phone. Check this before anything else. If ids are random today, give them fixed ids and update saved workouts to match.
5. Two exercises with the same name, ignoring case and spaces, become one. Keep the account's id and update this phone's workouts to use it.
6. Save an export file's worth of data under a separate key before merging, so a bad merge can be undone.

### Code

- Use `@supabase/auth-js` and `@supabase/postgrest-js` rather than the full `@supabase/supabase-js`. Bundled and gzipped they're about 30 KB against 60 KB, and Rok doesn't use the rest.
- Load them after the home screen has painted, and only if the user is signed in or opens the Backup sheet. The first-load budget in `PRD.md` doesn't change.
- Put it all in `src/sync/`, behind the storage module. No screen imports Supabase.
- `updatedAt` stays a number on the phone. Convert it at the edge.

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
```

- Put these in `.env.local`, which git ignores. If either is missing, hide the sign-in part of the sheet and keep export and import.
- Anything starting with `VITE_` ends up in the browser. The publishable key is made for that. The secret key, `sb_secret_`, must never be in this project.

### Tests

- Outbox: a change made while a send is in progress isn't lost. The app closing halfway through a send isn't either.
- Merge: every rule under "First sign-in on a phone", including plates on an empty phone.
- Changes made offline on two phones to different days both survive.
- A cleared day and a deleted exercise reach the other phone.
- More than 1,000 days arrive in full.
- The network failing at each step leaves the phone's data untouched.
- With two test accounts, neither can read or change the other's rows using the publishable key.
- End to end: sign in on a clean browser, log a session with sets, sign in on a second clean browser, and see it there.

### Deleting an account

- Call the `delete_account` database function. It removes the user and every row they own, and takes no user id.
- Then sign out on this phone only, with `signOut({ scope: 'local' })`. A normal sign out asks the server about a user who no longer exists, and fails.
- Training on the phone stays unless "Also delete it from this phone" is on. Empty the outbox either way.
- If the call fails, change nothing and say "Couldn't delete your account. Check your connection and try again."
- On another phone still signed in to that account, the next sync fails. Show "Sign in again to keep backing up" and keep its training.

---

## At the end

1. Go through "Every page" and open each one from where the table says, on a phone-sized screen in light and dark. List anything that doesn't open.
2. Run the whole flow offline: open, log a day, add sets, open Progress, open the profile.
3. Report the JavaScript size on first load against the budget in `PRD.md`.
4. Merge this file into `PRD.md`, then delete it.
