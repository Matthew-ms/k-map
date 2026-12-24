# Part 3: Map and list

Third of six. Branch `redesign-3-map-list` from `redesign-2-home`. Read [the common rules](redesign-common.md).

**Goal:** one screen with the map and, over it, the ranked list in three sizes. The map shows prices.

Functions: F8–F16, F18, F33–F40, F69; states E3, E4, E13.
Drawing: all "Map and list" states; "料金の見方" under "Small sheets".

## 1. Opening

| From | List size | Shows |
|---|---|---|
| Map tile | short (two shops) | now, 30 min, all chains |
| Free time tile | full | now, free time, all chains |
| Chain tile | full | now, 30 min, that chain |
| Plan's compare button | full | plan's time, 30 min or free time as the plan |

The size is not saved, and `kmap.sheet` is no longer read (leave the value alone). Coming back from a shop restores size, scroll,
map position and opened pin group; a new opening starts at the top (audit 2.5: today it reopens 900 px down).

## 2. The list

- Head: ←, title that says which time (いまの最安 / 12/26（土）20:30の最安), who is going under it (opens that sheet), plan, filter.
- Two segmented choices: now (with the clock time) or plan's time; 30 min or free time with the number of shops in each.
- Chain chips with counts on the map; they stay visible at full size.
- Grip: drag, or tap to go short → half → full → short. After a drag it settles at the nearest. It never leaves the screen, and a
  drag on it does not move the map or pull the page to refresh.
- Rows: rank, mark, name, walking time, slot and window (free time: until, last entry), price with marks, unit, tags チェーン最安 and
  選択中. **Polish left from the drawing:** a "·" must never start or stand alone on a line, and free time rows in English at
  320 px are too tall: put the window and the last entry on lines of their own there, all of it readable.
- Fold for shops without a price, with the four reasons.
- ⓘ opens "料金の見方": who, per person with tax, the marks in use, that only the searched area counts.
- Empty: the four sentences (no price now / at that time / filters / area), each with a way out (reset the filters, or the map).

## 3. The map

- **Price pins**: mark + price for the chosen time and kind, cheapest first where there is room (78 × 32 px); the rest show the
  chain mark only. A shop without a price is a quieter mark. The cheapest is deep-coloured; the chosen shop has a ring and
  is bigger. The chain chip and the filters thin out the pins too.
- **Bubbles**: light, "3店 300〜" with the lowest price inside, or only "3店". The price must follow time, kind, people and clock.
  Tap zooms in; one building fans out. Today's merge distance is 40 px in the code (CLAUDE.md says 32); with wider pins, find the
  distance at which no two labels cover each other, and write the real number down.
- **F18**: without the clustering add-on, plain pins with today's behaviour. Test by blocking its address.
- このエリアで検索: after a zoom or a move over 10%, as today. The searched area is what is visible of the map **page**, as in
  part 2; the list covering part of it does not make it smaller.
- Location: blue dot, zoom, walking times everywhere; the two refusal messages.
- Empty map tapped: list goes short. Escape: one step back.
- © OpenStreetMap stays visible above the list at short and half size.
- **Colours of the map pictures**: softened in light, darkened in dark, by a CSS filter on the picture layer only, never on pins or the
  credit. Take pictures with **real** map tiles, with and without, light and dark, and let the owner choose. Chosen 2026-12-24: softened.

## 4. Speed

Shinjuku and all of Tokyo in view: opening, a tap on 30 min / free time, and a drag of the grip. Measure in the emulator or with the
browser slowed 4×. Over 200 ms for a tap: price only the pins in view. Write the figures down.

## Check especially

Audit 2.1 (5 of 20 shops visible, 2 at 320 × 568), 2.2 (64% of letters 12 px or smaller), 2.3 (marks explained 1,765 px down), 2.4 (map
strip 119 px), 1.1 and 1.2 (no price on the map; priced and unpriced look alike). The ranking equals today's for the same time, people and
area, tested on the frozen data for all five types, 1 and 2 people, both kinds.

## After this part: the owner's first phone test

**Not done (2026-12-24):** the owner has no iPhone to test with for now and accepted the part without it. The script stays for later.

GitHub Pages shows only `main`, so the test needs a copy at `…/k-map/next/`. Write `scripts/next-copy.js`: it writes a `next/` folder
from the app's files, reading the data from `../data/`, without `sw.js`, its registration and the manifest (its own offline copy
would delete the normal app's), and with "next" in the page title. **Prepare it, then stop:** putting it on `main` and pushing is the
owner's decision. Tell them: it shares the saved settings with the normal app, and the normal app's offline copy also covers
that address, so a stale page is solved by reloading with a connection.
To try on the iPhone: dragging the grip, pinching the map, the bottom edge, the edge swipe back, location.
