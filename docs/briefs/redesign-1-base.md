# Part 1: Base

First of six. Branch `redesign-1-base` from `ui-redesign`. Read [the common rules](redesign-common.md).

**Goal:** everything the other five parts share. The app still has today's screens and works as today, but in the new colours,
letters and icons, and the phone's Back button works.

Functions: F68, F71, F72, the stored keys (section 3 of the function list). F4, F22, F3, F19–F21 must keep working.

## 1. Tests first, on today's code

1. `store.js`: move reading and saving of the five keys out of `app.js`, unchanged, including the `party` form, the plan moving
   to the next half hour when its date has passed, and storage that throws (private mode). `test/store.test.js` pins names,
   shapes and those cases, with a stand-in `localStorage`.
2. `test/texts.test.js`: every key in `DICT.en` and `DICT['zh-Hant']` appears as a quoted text in an app file; both languages
   have every `t('…')` text. Needs `DICT` exported, and a stand-in `document`, because `i18n.js` touches it on load. Today one text
   is unused: 店舗を選ぶと金額を表示; remove it. Texts used through tables (`CUSTOMER_JA`, `BRAND_NAMES`) count.
   English has 4 more keys than Chinese on purpose: the chain names, which Chinese shows in Japanese. Name them in the test.
3. `geo.js` with `test/geo.test.js`, no Leaflet in it: straight-line distance; the area seen from a centre, zoom and size in px
   (compare with Leaflet's own `getBounds()` once, in the browser); and the area name from an address.
   Area name rule: take out spaces and the prefecture, then city + ward (大阪市中央区), county + town, city, ward, or town. Tried on
   all 1,582 addresses: none left without a name. Traps to test: 四日市市, 野々市市, 廿日市市 (市 inside the name), 市川市市川
   (must stop at 市川市), 東村山市, 宇都宮市, "東京都 東村山 市栄町".
4. `scripts/check-ui.js`: drives the app like `screenshot.js` (share its server code). It uses a fixed clock and a small frozen data file,
   `test/fixtures/ui-shops.json`: about 40 real records copied from `data/shops.json`, so weekly data changes do not break it.
   Include: each chain; without prices; `price_error`; special period; dated rows; typed-in; third day column; long hours; no
   booking link; no phone; two shops in one building; the longest name. Put no `.js` helper in `test/`: `node --test`
   would run it as a test.

## 2. Named values

- `:root` gets the drawing's names: ground, surface, ink, muted, line, action, on-action, due, win (the deep tile), pin, tints,
  corners, gaps, the two movements. Every shade comes from a hue and a strength; the five themes are in the drawing's `TH` table.
  `data-theme` on `<html>` picks one; it is set before the first paint, so no blue flash.
- Today's names (`--bg`, `--fg`, `--accent`, `--hl`, `--btn`, …) point at the new ones, so old screens change colour at once. Each part
  removes the ones it no longer needs; none may be left after part 6.
- Text contrast at least 4.5 for all five themes, light and dark, measured by a script that reads the browser's own computed
  colours. Known: the drawing's lowest is 4.58; white on Manekineko's amber and Karaoke-kan's green fails, so their marks are dark.
- Choosing a theme has no screen yet (part 2). Test it by writing `kmap.theme`. An unknown value means blue.

## 3. Letters

Nunito 600/800/900 and Zen Maru Gothic 500/700/900 from Google Fonts, `display=swap`, with `preconnect`. Chinese uses the phone's own
Chinese font after Nunito (`:lang(zh-Hant)`), because Zen Maru lacks some characters. Figures all the same width.
Put `crossorigin` on the font stylesheet link: without it the service worker cannot see that the answer is fine and never saves it.
Do not put the fonts in `SHELL`: if Google did not answer, installing the offline copy would fail.

## 4. Shared pieces (`ui.js`)

Written once, used by every screen: icons (drawn, one line weight; replace ×, ↗, ☎, ▾, ←, ＋, −, ✓ on today's screens too), icon
button, chip, chip row that fades at the edge, segmented choice with the sliding marker, stepper, main and second button, warning
line, fold, chain mark, list row, empty state, message with an optional button, small sheet, page.

- **Small sheet**: title, ×, scrolling body, pinned foot; closes by ×, the dark area, Escape, Back. `role="dialog"`, focus stays
  inside, what is behind is `inert`. Move "who is going" and the language choice into it now, as the first users.
- **Page**: grows out of what was tapped (420 ms), title, back arrow.
- **Going back** uses the browser's history, so the ← arrow, Escape, Android's Back and the iPhone's edge swipe are the same one
  step. Every page and small sheet is one entry; the entry holds only plain values (page, shop id, list settings, scroll). At home, Back leaves the
  app as normal. No own animation when the phone already animates the swipe (`hasUAVisualTransition`). A reload starts at home.
  Two quick taps must not open two pages. Today's panels get an entry each in this part.

## Check especially

- F71: prices follow the clock: move the fake clock past 19:00 and see the price change without a tap.
- F72: light and dark by the phone's setting, changed while the app is open; reduced motion.
- Offline: load once, cut the network, reload: app, icons and letters are there.
- Not in this part: new screens. If an old screen looks odd in the new colours but works, leave it.
