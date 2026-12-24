# Plan: the new look (tile board)

Status 2026-12-23: **OK'd by the owner**, recommendations in section 5 included. The six briefs in `docs/briefs/` (`redesign-…`) are
OK'd too; each part's session starts only on the owner's yes. The drawing is `docs/ui-board.html`,
the checklist is `docs/ui-functions.md`. Where the drawing and the app disagree about what a screen can do, the app wins.

## 1. Parts, in order

Each part ends with a working app on the branch: screens not rebuilt yet keep working in their old form. `main` keeps the
old look until all six are confirmed.

| Part | What changes | Functions |
|---|---|---|
| 1 Base | One file part with every colour, corner and gap by name; five theme colours; typeface; drawn icons; the shared chip, segment, stepper, sheet and page; moving between pages with back. Two guard tests: a text no longer used anywhere fails; what is saved on the phone keeps its keys and shapes | F68, F71, F72, stored keys |
| 2 Home | Tiles, first start, settings, "who is going", loading, load-error screens | F1–F7, F17, F19–F22, E1, E15 |
| 3 Map and list | Price pins, bubbles, the list over the map in three sizes, ⓘ prices explained | F8–F16, F18, F33–F40, F69, E3, E4, E13 |
| 4 Shop | Full page with the map strip; price right now first | F41–F57, E6–E8, E14 |
| 5 Plan | Full page; total first | F58–F67, E9–E12 |
| 6 Filters, search, rest | Both sheets, wide screens, phone bar and splash colour, offline copy, old code out, `scripts/screenshot.js`, full pass over F1–F73 in the app, CLAUDE.md rules rewritten | F23–F32, F70, F73, E5 |

`price.js`, the crawler and `data/` are not touched.

**After every part:** `npm test`; the part's functions tried in the running app; what was saved is read back; screenshots
in 3 languages, light and dark, at 375 and 320 px; the audit's numbers measured again; one commit per step.

## 2. What you will notice is different

1. The app opens on tiles, not on the map, and each tile has its own job (owner, 2026-12-23): cheapest now → who is going;
   map → the map with a short list; free time and each chain → the full list, dragged down to see the map; plan → the plan.
   The 30-minute list of all chains is two taps away: a list tile, then 30分 or 全て.
2. Pins show the price where there is room (680 of 1,582 shops have one); others keep the chain mark.
3. Shop and plan are full pages with a back arrow, not sheets you resize. Only the list keeps the grip, and it settles at
   three sizes instead of any height.
4. The compare button and the plan card at the bottom are gone: the tiles do their work. With 0 shops the list still
   opens and says why it is empty; today the button is just off.
5. × (clear the shop) is on the plan page, one tap further than today.
6. The globe became a gear: language and theme colour together.
7. New, not in today's app: first-start sheet, area name as title, theme colour, screens for failed loading.

## 3. Rules that change

| Rule today | New rule | Why |
|---|---|---|
| Buttons, prices and いま are ink | Buttons and chosen things are the theme colour; prices stay ink, or white on the deep tile | You wanted colour; with only black and grey, buttons and chips looked alike (audit 6.1) |
| Chain colours only on pins and badges | Also as a pale tint on the four chain tiles | On the board a tile's colour says its subject |
| Pins merge into an ink count bubble | The bubble is light and names the lowest price: "3店 300〜" | A bare count says nothing about price |
| Primary button names its result, with the count | Kept for filters and the plan; the compare button is gone | Replaced by the tile |
| The language button is a globe | A gear | It now holds two settings |
| Shop and plan are resizable sheets; one size for all | Pages; only the list is a sheet | Both were taller than their sheet (1,050 and 701 px in 597) |
| Buttons sit pinned in the sheet foot | Pinned at the foot of the page | Same reason as before |
| Wider screens get a centred column (DESIGN.md) | 400 px column beside the map from 768 px | The app already does this today |

Kept: every tap target at least 44 px, input text at least 16 px, warnings amber and written out, per-language line breaks,
phone pickers under the chips, one spelling per machine, the price rules.

## 4. What is saved on the phone

Nothing saved is changed or removed; `kmap.sheet` is no longer read. Two new entries: `kmap.theme` (written only when you pick a colour) and `kmap.seen` (first-start
sheet closed). Anyone with something saved already never sees the first-start sheet.

## 5. Open points, with my recommendation

1. **First-start sheet: keep it?** Yes. The default "1 person, student member" is wrong for most new people, and every
   price depends on it. One button closes it.
2. **List size: remember it?** No. The tile decides: full from a list tile, short from the map. The saved size of today's
   app (`kmap.sheet`) is left alone but no longer read.
3. **Typeface: Nunito + Zen Maru Gothic from Google Fonts?** Yes. Each phone then asks Google for the letters, as it already asks
   cdnjs for the map code. Without a connection the phone's own font shows until the letters have been saved once.
4. **Real map pictures.** They are more colourful than the drawing. Soften them in light, darken them in dark; decide on
   a screenshot with real tiles in part 3. Decided 2026-12-24: softened.
5. **Area name** is the commonest city or ward among the shops shown (7 of 1,582 addresses give none). With no shop in the
   area the title is "K-map", never a guess. In English and Chinese it stays Japanese, like shop names.
6. **App icon** stays as it is. The phone's bar follows the theme; the splash screen is fixed when installed, so it becomes blue.
7. **How you test before `main` changes.** GitHub Pages shows only `main`. Recommended: after part 3 and after part 6, with
   your OK to push, a copy at `…/k-map/next/` that you open on the phone, while the normal address keeps the old look. It
   reads the same saved settings, and must not install its own offline copy: that would delete the normal app's.
   Between those, I check on a virtual phone and send screenshots.
   Changed 2026-12-24: no iPhone to test with for now, so no test after part 3; it is open until there is a phone.
8. **Who builds.** Recommended: one session per part, one after the other, from its written brief. I list them and ask
   before starting any.

## 6. Risks

- **iPhone Safari is untested.** The drawing's way of switching light and dark needs a recent iOS; the app will use the older
  way it uses now, so that need goes away. Dragging the list, the bottom edge and the keyboard need your phone.
- **Many price pins at once** may be slow on the phone. Checked in part 3 with a dense area (Shinjuku).
- **The weekly crawl** writes to `main` meanwhile. It touches only `data/`, which this branch does not.
