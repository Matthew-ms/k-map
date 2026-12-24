# Redesign: rules for all six parts

Read first, in this order: `CLAUDE.md`, `DESIGN.md` ("The new look"), [the plan](../ui-plan.md),
[the function list](../ui-functions.md), this file, your part's brief, `~/claude-workflow/ui/STYLE.md`.

**The look** is [ui-board.html](../ui-board.html). Open it and use it; "Screens ▾" jumps to any of 57 states, and
`__go('Shop', 'Normal (1 / 2+ people)')` in the console does the same. Only `[data-look=b]` counts. Later rules in its
stylesheet override earlier ones, so read sizes and colours from the browser, not from the first match. It is a drawing with
made-up prices and simplified price rules: copy the look, never its code or figures. **Where it and the app disagree about
what a screen can do or what a price is, the app wins.**

## Which rules win while this is being built

`CLAUDE.md` "UI rules (redesign 2026-10)" describes the old look. For a screen your part rebuilds, section 3 of the plan
replaces those rules; for screens not rebuilt yet, they still hold. Everything else in `CLAUDE.md` stays: data rules, crawling
rules, commit and push rules, checking UI changes yourself. Part 6 rewrites the UI rules.

Kept from the old look: 44 px to tap, 16 px in inputs, warnings amber and written out, line breaks set per language, the
phone's own pickers lying invisibly over chips, one spelling per machine.

## Decided by the owner, 2026-12-23

- Blue is the default theme colour; five colours to choose from.
- No two tiles open the same thing. Cheapest now → who is going. Map → map with the short list. Free time and each chain →
  the full list. Plan → plan.
- The list is not a separate page beside the map, and there is no sideways swipe.
- The plan's recommendations (its section 5): first-start sheet stays; list size not remembered; Google Fonts; area name =
  commonest city or ward; app icon stays. Phone tests were planned after parts 3 and 6; since 2026-12-24 they are
  open until the owner has a phone to test with.

## Branch and session

- One session, one worktree, one branch per part, one after the other: `redesign-1-base` is cut from `ui-redesign`,
  `redesign-2-home` from `redesign-1-base`, and so on. Check with `git log -1` that you start from the commit you were given.
- `npm ci`, then `npm i --no-save playwright` (its browser is already on this laptop). Never link `node_modules`.
- Commit after each step that runs, `npm test` before every commit. **Do not push, merge, deploy or delete files**; ask.
- `price.js`, `crawler/`, `data/`, `manual/`, `.github/` are not touched. If a screen seems to need a change there, stop and ask.
- No new dependency and no build step: the app stays plain files.

## Code

- Files: `app.js` keeps the screens. Part 1 adds `ui.js` (shared controls, icons, pages), `store.js` (what is saved on the
  phone) and `geo.js` (distance, area, area name). No other new app files without a reason. **Every new file goes into `SHELL`
  in `sw.js`, and each part raises `CACHE` by one**, or the installed app breaks offline.
- Colours, corners, gaps and type are named values in `:root` of `style.css`; no literal colours elsewhere, except the
  chain colours in their one place.
- **No `light-dark()` and no `color-mix()`**: they need newer iPhones (iOS 17.5 and 16.2). Light and dark go through
  `prefers-color-scheme`, as now; a pale shade is the same `oklch()` with an alpha, or a named value of its own. `oklch()`
  itself needs iOS 15.4.
- Names already taken in `style.css` with another meaning: `.chips` (machine list), `.pin`, `.badge`, `.back`, `.close`,
  `.hours`, `.warn`, `.hint`, `.tag`, `.notes`; and `me`, `plan`, `view`, `map`, `area` in `app.js`. When your part rebuilds
  the last screen that uses an old class, take its CSS out in the same commit. Do not leave two meanings for one name.
- Chain order is always `BRAND_NAMES` order, not the order in the data.
- Text from data goes through `esc()`. Links out keep `target="_blank" rel="noopener"`.
- New words go into `i18n.js` for English and Traditional Chinese at once. The drawing's new words are in its `NEW` table.
- A redraw must not move the page: the minute clock (`setInterval(refresh)`) and every tap keep the scroll position, the
  focus, an open fold, an opened pin group and an open phone picker.
- Pressing something announces only the message (`#toast`, `role="status"`), not the whole redrawn page: no `aria-live` on
  page bodies. A new page moves the focus to its title; back returns it to what opened it.
- Reduced motion: no animation, no information lost, and the map jumps instead of flying.

## No function may be lost

1. Your brief names its F and E numbers. **Before writing code**, read today's code for them again and add anything the list
   misses to `docs/ui-functions.md`.
2. Build. Try each one in the running app, then tick it in section 1 with nothing but `[x]`. One you could not try stays
   unticked, with the reason.
3. `scripts/check-ui.js` (made in part 1) gets at least one check per number of your part. A check counts only after it has
   failed once with the function broken on purpose.
4. The unused-text test (part 1) fails when a text is no longer used. Do not delete a text just to make it pass: list each
   removed text in your report with where its function went.
5. Errors, warnings, price marks, "ask the shop" and price dates stay, word for word unless the brief says otherwise.

## Saved on the phone

`kmap.lang`, `kmap.identity`, `kmap.plan`, `kmap.view`, `kmap.sheet` keep their names and shapes, the older `party` form is
still read, and nothing is ever deleted. New: `kmap.theme`, `kmap.seen`. Save only what the person chose, never a default. After
your part, start the app with values saved by today's live version and read them back.

## Checks before you report

1. `npm test`; `node scripts/check-ui.js`; `node scripts/screenshot.js`.
2. **Your part updates `scripts/screenshot.js`** for the screens it changes: it finds buttons by today's ids, so it breaks the
   moment one goes. Look at every picture: 3 languages, light and dark, 375 × 812 and 320 × 568, one theme besides blue.
3. By script on each screen of your part: no sideways scroll, nothing to tap under 44 px, no input text under 16 px, no page
   errors; and the audit numbers named in your brief, before and after.
4. Awkward cases: longest shop name, no shop chosen, no shop in the area, no price now, no location, 20 people.
5. `ui-style` skill, job 3, and `/ponytail-review` on your diff. Fix every "Must fix"; list the rest by number.
6. On the local Android emulator (`~/claude-workflow/docs/phone-testing.md`): your main path, touch, the Back button.
7. `PROGRESS.md`, `DECISIONS.md`, `DESIGN.md` updated. Until the owner has tried it: "not verified on the owner's phone".

Map pictures did not load in the script's browser before. If they still do not, look at the map in the app's built-in browser.

## Report

Unticked functions first; removed texts; commits; what was checked and how; what was not; leftovers by number; pictures in light
and dark; what the owner should try, at most six steps. End with one button: "Works, start part <n>".

## After part 6 (the planning session does this, each step with the owner's OK)

`main` gets data commits every week, so it has moved on. Merge `origin/main` into the last branch, run all checks again, then
`git merge --ff-only` into `main` and push. After that `/ponytail-debt`.
