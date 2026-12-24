# K-map

Goal: a phone map that compares karaoke shops (ジャンカラ, ビッグエコー, まねきねこ, カラオケ館) by price.
Platform and stack: static phone web app (vanilla JS + Leaflet/OpenStreetMap, PWA) on GitHub Pages; Node crawler
(cheerio) run weekly by GitHub Actions writes `data/shops.json`.

README.md explains the architecture, commands, data format and day-type rules; read it first.

## Status
See PROGRESS.md (what is done, what is next).
See DECISIONS.md (why things are the way they are).

## Project-only rules

### Data rules (from the owner, strict)
- Wrong data is worse than missing data. Never invent or guess a price; when unsure, skip and leave a pin + link.
- Keep the site's own text for cells without a number (`yen: null, text: "-"`); mark inferences (＊ † +1D, notes).
- Hand-entered prices (`data/manual-prices.json`) are published only after the owner checked them and said OK.

### Crawling etiquette
- User-Agent `K-map/0.1 (+https://github.com/Matthew-ms/k-map)`, at most one request per 3 s per host (crawler/common.js).
- Respect robots.txt: Manekineko's price PDFs (/wp-content/uploads/) are disallowed — never fetch them; the owner
  downloads them by hand into `manual/`.
- Never send the owner's email address to any site (not in headers, not in URLs).
- `manual/` PDFs, images and HTML and `crawler/cache/` are git-ignored: never commit them.

### Workflow
- Commit after each step that runs, but push only when the owner asks (push to `main` deploys GitHub Pages:
  https://matthew-ms.github.io/k-map/).
- The owner tests on the phone via that Pages URL, not a LAN server.
- `npm test` before every commit; `node crawler/run.js --offline …` re-parses saved pages without fetching.
- The weekly GitHub Actions crawl (.github/workflows/crawl.yml, Mon 03:00 JST) commits `data/` by itself — pull first.

### Cloud sessions
- Run `npm ci` first. Node 22 (cloud default) is fine; CI uses 24.
- `crawler/cache/` and `manual/` don't exist there, so `--offline` has nothing to read. Fetching needs the
  environment's network access set to **Custom** with: jankara.ne.jp, big-echo.jp, shop.big-echo.jp,
  www.karaokemanekineko.jp, karaokekan.jp, karaokekan.net, holidays-jp.github.io.
- UI work (index.html, app.js, style.css, i18n.js, price.js) needs no network beyond the defaults, except that
  screenshots need cdnjs.cloudflare.com (Leaflet) and tile.openstreetmap.org (map tiles) allowed too.

### UI rules (redesign 2026-10, each with its reason)
- Colour channels never mix: chain colours (Jankara red, Big Echo blue, Manekineko amber, Karaoke-kan green) appear
  only on pins and chain badges; buttons and what is chosen are the theme colour (`--action`, blue by default; since
  2026-12-24), prices and いま are ink; warnings are
  amber and always written out. Reason: Jankara's red used to also be the action, price and いま colour, so a red
  thing could mean four things.
- Every tap target is at least 44 px (`--tap`), every text input at least 16 px. Reason: the audit found pins at
  30 px and header buttons at 38 px; under 16 px iPhones zoom in on focus.
- Pins that would overlap merge into a group with its count and lowest price (Leaflet.markercluster, 56 px radius, measured); tapping zooms in and
  shops in one building fan out. Without the add-on the map falls back to plain pins. Reason: 24 Namba pins stacked
  and taps landed on the wrong shop.
- Primary buttons name their result ("12店を表示").
- Home (redesign part 2, 2026-12): a board of tiles, no two opening the same thing; it fits one screen from 320 × 568. Language and
  theme colour are in settings (gear). The plan tile says what the plan is ("今日 20:30〜 2時間"), not an instruction.
- Shop card: the price right now is the first thing, large (it used to sit 339 px down, 620 px for Big Echo).
  Customer-type chips switch one 2-column table; there is no every-type table (it was 676 px wide in 345 and
  scrolled sideways inside a scrolling card). この店にする and the booking/phone button are pinned in the sheet
  foot (`.sheet-foot`), always on screen. Shop page and Google Maps are 44 px icon buttons beside the name. Long
  opening hours fold to one line and notes fold behind a row that says how many there are, so official text never
  sits above the prices.
- Comparison: one ranked list, one row per shop; each chain's cheapest carries a チェーン最安 tag (a separate
  per-chain section repeated rows: 31 rows for 24 shops, 4.2 screens). It ranks at いま or at the plan's start
  (owner's choice, 2026-10); the title says which. Since part 3 (2026-12-24) it lies over the map on one
  page: time and kind above, chains on the map, ⓘ explains the marks.
- Plan sheet: the total is first and large, the cheaper-plan hint right under it with a one-tap switch (the total
  used to be last, at 680–822 px on an 812 px phone). The visit is a sentence of chips; the phone's own date/time
  picker lies invisible over each chip at 16 px (the browser's 13 px boxes made iPhones zoom in). Word order
  follows the language ("From Thu 10/29 22:00" in English). Its pinned button opens the comparison at the plan's time.
- Filters are a sheet, not a popover (the popover was 672 px tall and still scrolled). Machines start as the two
  families; single models fold behind 機種を選ぶ. The price limit is four chips (the 13 px slider was hard to set).
  Filters apply as you tap; the pinned button says how many shops are left ("12店を表示") and closes the sheet.
- Search (header magnifier) covers all shops in Japan, not just the searched area. Opening any shop card zooms the map to
  it (17) with its pin large on top; a shop outside the searched area shows このエリアで検索 but doesn't change the
  comparison (owner's choice, 2026-11). Reason: the owner wants to see where a shop is as soon as they look at it.
- The list over the map has a grip: drag, or tap for short → half → full. The tile decides how it opens, so no size is saved
  (owner, 2026-12-23; `kmap.sheet` is left alone). Reason: the owner wants to read the map while comparing. The old panels (card,
  plan, filters) keep their grip until their part of the redesign.
- Folding rows (details/summary) carry their own ▾ / ▴, because the 44 px flex layout drops the browser's marker.
- Machine names have one spelling across chains (crawler/common.js `normalizeMachine`): "LIVE DAM WAO" → "LIVE DAM
  WAO!", otherwise the filter showed the same machine twice.

### Checking UI changes yourself
- After changing anything the owner sees, check it yourself in a phone-sized browser before asking them to test on
  the phone, and show them the screenshots you checked.
- Tool: Playwright with Chromium. In cloud sessions it is preinstalled (`require('playwright')`, `chromium.launch()`);
  don't install another version. When `HTTPS_PROXY` is set, launch with
  `proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }` or outside requests fail (the script
  below does this). On the owner's computer, use the Playwright MCP server.
- Use `node scripts/screenshot.js`: it serves the project locally, emulates an iPhone 13 with locale ja-JP and time
  zone Asia/Tokyo, and screenshots map, shop card, compare, plan, filters and identity in all 3 languages into
  `screenshots/` (git-ignored). Options at the top of the file: `--lang`, `--time` (fake clock), `--shop`, `--device`,
  `--url`. It collects page errors, console errors and failed requests, and exits 1 on any of them. Look at every
  screenshot of the screens the change touches, not just the exit code; add a screen to the script when a change
  touches one it doesn't capture.
- If CDN files or map tiles fail to load, the environment's network allowlist is blocking them: tell the owner which
  hosts to allow (cdnjs.cloudflare.com for Leaflet, tile.openstreetmap.org for tiles). Meanwhile for Leaflet:
  `npm pack leaflet@1.9.4` in the scratchpad, untar, pass `--leaflet=<that>/package/dist`.
- It is Chromium, not iOS Safari: say what still needs the real phone (Safari-only layout such as 100vh and safe
  areas, home-screen mode, real GPS, touch feel).
