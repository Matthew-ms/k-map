# Part 6: Filters, search, wide screens, clean-up

Last of six. Branch `redesign-6-rest` from `redesign-5-plan`. Read [the common rules](redesign-common.md).

**Goal:** the last two sheets, wide screens, the installed app, no old code left, and every function tried once more.

Functions: F23–F32, F70, F73, then F1–F73; states E5, then all.
Drawing: "Filters…" and "Search…" under "Small sheets"; "Wide screen" at the bottom of the menu.

## 1. Filters

As today in the new small sheet: chains with the number in the area, in fixed order (audit 5.1); two machine families; the fold with
the single models (14 today, counted from the data); four price limits for the current people and type; the line that shops without
a price now are left out. Foot: リセット, and "12店を表示", off at 0. Applied at each tap; home, map and list behind follow. For this visit only.

## 2. Search

Full height, box at the top, above the phone's keyboard. Same matching, order, limit of 30, texts and remembered words. Empty box
**and** a known location: the six nearest shops, under "近くの店舗" (new, audit 5.2); without a location only today's line.
Opening a shop and going back finds the words, results and scroll, without the keyboard popping up.

## 3. Wide screens

From 768 px: 400 px column beside the map, which is always there. The list has no grip and no sizes; the shop page has no strip,
and the map on the right goes to the shop, centred in what is visible. Small sheets stay in the column.
Home has **no map tile** there: the map is already beside it, and one map cannot be in two places. Check 768, 1,024 and 1,280 px, and
turning a tablet while a shop is open.

## 4. The installed app

- The phone's bar follows theme and light / dark, set by the app (`theme-color`). In the manifest it is blue, and so is the opening
  screen: plain hex values, since a manifest does not take `oklch()`. The red #e60012 goes there, **not** in the app icon
  or Jankara's mark. An app already installed may keep its old opening screen until it is installed again.
- Offline (F73): all app files, the data, Leaflet **and the clustering add-on with its stylesheet** are in `SHELL`; today the
  add-on is missing, so offline pins never merge. Letters are there after one visit with a connection. Map pictures are not
  saved (OpenStreetMap's rules).
- Update from today's live version: load that one first, then the new one, in the same browser: it takes over, settings stay.

## 5. Clean-up

- Old CSS classes, old colour names, `LANG_SHORT`, code nobody calls: gone from app files. No file is deleted without the
  owner's OK; list `docs/ui-preview.html` and the `next/` copy as candidates.
- `scripts/screenshot.js` covers every screen, with options for theme, dark and width.
- `CLAUDE.md` "UI rules" rewritten for the new look, each with its reason, no old rule left beside a new one. `DESIGN.md`: the
  sections above "The new look" that no longer hold are replaced. `README.md` where it names files or screens.

## 6. The full pass

- Untick everything in section 1 of `docs/ui-functions.md`, then try F1–F73 and E1–E15 in the finished app, all in one go.
- Measure all 25 audit points again; a table with before and after in the report.
- Start with settings saved by today's live version, use every screen, then compare what is saved: nothing gone, nothing renamed.
- `/code-review` on the whole redesign, besides the two reviews of every part.

## After this part: the owner's phone test, if there is a phone

Since 2026-12-24 the owner has no iPhone to test with, so part 3 was not tried either: ask first whether there is one now. If not, the
test stays open. If so: with the owner's OK, a `next/` copy. Also try what is listed at the end of the part 3 brief. To try on the iPhone: search with the keyboard open, date and time pickers, installing
to the home screen, dark mode, a call and a booking link, and offline (the normal app only, after the merge).
Then the steps under "After part 6" in the common rules, where `next/` is taken away again.
