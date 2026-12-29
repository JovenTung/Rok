# Rok: editable plates

An addition to `PRD.md`. Build it before step 7 (Strong import), because the import and the charts both depend on session types.

Today the three session types are fixed in code: gym, upper, lower. After this they're a list the user owns. Someone who trains push, pull, legs should see Push, Pull and Legs everywhere, and never see the word Upper.

Type and field names below come from `PRD.md`. If the code already uses different names, keep the code's names.

Images: `choose-split.png`, `edit-plates.png`, `edit-plates-dark.png`, `home-push-pull-legs.png` and `home-five-plates.png` in `design/screens/`. The home images also changed: there's now a pencil beside the date in the tray.

## 1. What the user can do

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
- [ ] The pencil in the tray opens a "Your plates" sheet.
- [ ] Tapping a name edits it. Up to 12 characters. Changes show straight away, and there's no save button.
- [ ] An empty name goes back to the previous one when the field loses focus. Two active plates can't share a name, ignoring case.
- [ ] Tapping the plate shows the five colours. Picking a colour another plate has swaps the two.
- [ ] "Add a plate" adds one in the first unused colour, with its name selected and the keyboard open. The button disappears at five plates.
- [ ] The cross removes a plate. The last one can't be removed.
- [ ] Removing a plate or changing split shows Undo for 5 seconds.

**P3. Change split later**
- [ ] The same four splits sit at the bottom of the sheet. The current one is filled in. A list that has been changed by hand matches none of them.

Bouldering isn't a plate. The jug can't be renamed, recoloured or removed.

## 2. What happens to old days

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

## 3. Colours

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

## 4. Tray sizes

One row, always. The jug never moves to a second line.

| Plates | Plate size | Label | Jug |
|---|---|---|---|
| 1 to 3 | 64 px | 16 px | `jug.svg`, 66 x 52 |
| 4 | 58 px | 15 px | `jug-small.svg`, 46 x 36 |
| 5 | 50 px | 14 px | `jug-small.svg`, 46 x 36 |

A name too long for its column is cut with an ellipsis. Check "Full body" with five plates at 375 px wide. Every button stays at least 44 px wide.

## 5. Data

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

### Moving existing data to version 2

- Keep the ids `gym`, `upper` and `lower`, so every day already logged stays correct without being rewritten.
- Add the default three to `types`. Set `splitChosen` to true if any day is logged.
- Save an untouched copy of the version 1 data under a second key first.
- Run it before the first render. Running it twice must change nothing.
- In IndexedDB, set `area` on the built-in exercises and leave it `null` on ones the user made. Workouts and sets don't change.

A day pointing at an id that isn't in `types` shows as a grey plate called "Gym". It must never crash or drop the day.

## 6. Everything that reads session types

Look up name, colour and height from `types` in all of these. After this change, no component should contain the words "Upper", "Lower" or "Gym", or a plate colour, written in by hand.

- Calendar cells and their labels
- Barbell
- Tray
- Workout screen: title, set plates, Log set button. Button text is white or `#131a26`, from the table in section 3.
- Exercise sheet, in this order: exercises logged under this type with the most recent first, then ones whose area fits, then the rest through search. Logging a set adds the type's id to the exercise.
- New workout prefill: still the last workout of the same type. With none, start empty.

Still to be built, so change the rules in `PRD.md`:

- **Strong import (F7).** Match workout names to active plates by name first, ignoring case. Then by area: Push and Pull go to a plate covering push or pull, Legs to one covering legs. Anything else goes to a plate with no areas, or the first plate. The mapping can still be changed before importing.
- **Strength chart (F8).** The line takes the colour of the first active plate that has areas and covers the lift's area. If there's none, use the active plate it's been logged under most, then the first plate.
- **Days chart (F9).** Bars stack in the order of `types`, first plate at the top, with archived plates at the bottom in grey.
- **Backup (F11).** Include `types`, archived ones too. Importing a version 1 backup runs the same migration.

## 7. Not included

Reordering plates by dragging, more than one gym session in a day, custom colours, and planning which day is which.

## 8. Tests

- Migration: empty store, a year of days, broken data, and running it twice.
- Rename keeps the day count and the workouts.
- Remove a plate with days: archived, days unchanged. Remove one without days: gone.
- Gym, upper, lower to push, pull, legs and back: every day ends as it started.
- Undo after removing and after changing split.
- Colour swap leaves no two active plates the same colour.
- Adding a plate named like an archived one brings it back.
- Prefill and suggestions for a new custom plate with no history.
- End to end: open fresh, choose push, pull, legs, log Pull, add a set, rename Pull to Back, reload offline. The day, the set and the new name are all there.

## 9. Prompts

### Prompt 4b (use plan mode)

> Read PRD-plates.md and look at the images it names in design/screens/. It replaces the fixed gym, upper and lower types with plates I can rename, add and remove. If I have uncommitted work, commit it first. Then list every place in the code that assumes those three types, and plan the change, starting with the data migration and its tests. My logged days and sets must survive. Don't write code yet.

### Prompt 4c (after approving the plan)

> Build it. Run all the tests and compare with the new images at 390 x 844 in light and dark. Then merge PRD-plates.md into PRD.md, fix anything in PRD.md that it contradicts, and delete PRD-plates.md. Stop so I can try it on my phone before Prompt 5.
