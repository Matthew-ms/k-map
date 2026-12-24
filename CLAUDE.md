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
- UI work (index.html, app.js, ui.js, store.js, geo.js, style.css, i18n.js, price.js) needs no network beyond the defaults, except that
  screenshots need cdnjs.cloudflare.com (Leaflet) and tile.openstreetmap.org (map tiles) allowed too.

### UI rules (the tile board, redesign of 2026-12, each with its reason)
How it looks (colours, letters, corners, motion) is in DESIGN.md "The new look"; every function, its number and its check: docs/ui-functions.md.
- Colour channels never mix: chain colours (Jankara red, Big Echo blue, Manekineko amber, Karaoke-kan green) only on marks, pins and the pale
  chain tiles; the theme colour (`--action`) on buttons and what is chosen; prices and いま are ink; warnings amber and always written out.
  Reason: Jankara's red was once also the action, price and いま colour, so a red thing could mean four things.
- Every tap target is at least 44 px (`--tap`), every text input at least 16 px. Reason: pins were 30 px and header buttons 38 px; under 16 px
  iPhones zoom in on focus. `check-ui.js` measures both.
- Every control exists once, in `ui.js`, and every colour, gap and letter size has a name at the top of `style.css`. Reason: a second one drifts.
- Every page and small sheet is one step in the browser's history (`nav` in `ui.js`), so ←, Escape, Android's Back and the edge swipe agree.
  Never close something without `nav`, or Back leaves the app.
- Home is a board of tiles, no two opening the same thing, on one screen from 320 × 568, in every language. Language and theme colour are in
  settings (gear). Reason: three tiles leading to one half-map page was needless (owner).
- Map and list are one page: the list lies over the map, with a grip (drag, or tap for short → half → full). The tile decides the size; none is
  saved, and `kmap.sheet` is left alone. Reason: the owner reads ranking and place together.
- One ranked list, one row per shop; each chain's cheapest carries チェーン最安 (a section per chain repeated 7 of 31 rows). It ranks at いま or at
  the plan's start; the title says which. Tiles, pins and list all use `rank()`, so they never disagree.
- Pins carry prices; a label that would cover another leaves its price out. Pins closer than 56 px (measured) merge into a group with its count and
  lowest price; tapping zooms in, and shops in one building fan out. Without the add-on: plain pins. Reason: 24 Namba pins stacked and taps
  landed on the wrong shop.
- Shop page: the price right now comes first and large, beside the free time that can still be entered (it sat 339 px down, 620 px for Big Echo).
  Price type chips switch one 2-column table (the every-type table was 676 px wide in 345). この店にする and booking stay at the foot. Long hours
  and notes fold, so official text never sits above the prices.
- Opening a shop, from anywhere, zooms the map to it (17) with its pin large on top. One outside the searched area shows このエリアで検索 but does not
  change the list (owner's choice, 2026-11). Reason: the owner wants to see where a shop is as soon as they look at it.
- Plan page: the total first and large, then what stands in the way and a cheaper free time with a one-tap switch; the total stays on screen at
  320 × 568, because every choice below changes it. The phone's own date and time pickers lie invisible over chips at 16 px (the browser's
  13 px boxes made iPhones zoom in) and are never redrawn, or the minute clock would shut one. The app never changes a saved plan by itself.
- Filters and search are small sheets. Filters apply as you tap; the button says how many shops are left and closes the sheet. Machines start as
  two families, single models fold; the price limit is four chips (the slider was hard to set). Search covers all shops in Japan.
- From 768 px everything is a 400 px column and the map is always beside it, so home has no map tile there: one map cannot be in two places.
- A mark (＊ † +1D) is explained wherever its price shows, and folding never hides that a price is an inference. Pins leave marks out; ⓘ says so.
- Primary buttons name their result ("12店を表示").
- Prices need both the shops and the holidays; the app starts without the map library and without Google's letters. Reason: without holidays the
  wrong day's prices would show, and a server that hangs left the page blank.
- A new version: raise `CACHE` in `sw.js` and every `?v=` in `index.html` to the same number (`npm test` compares them). Reason: GitHub lets a
  browser keep a file for 10 minutes, so new and old files mixed.
- Machine names have one spelling across chains (crawler/common.js `normalizeMachine`): "LIVE DAM WAO" → "LIVE DAM WAO!", otherwise the filter
  showed the same machine twice.

### Checking UI changes yourself
- After changing anything the owner sees, check it yourself in a phone-sized browser before asking them to test on
  the phone, and show them the screenshots you checked.
- Tool: Playwright with Chromium. In cloud sessions it is preinstalled (`require('playwright')`, `chromium.launch()`);
  don't install another version. When `HTTPS_PROXY` is set, launch with
  `proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }` or outside requests fail (the script
  below does this). On the owner's computer, use the Playwright MCP server.
- `node scripts/check-ui.js` (about a minute) tries every function; a new function gets a check there, seen failing once (`--faults`).
- Use `node scripts/screenshot.js`: it serves the project locally, emulates an iPhone 13 with locale ja-JP and time
  zone Asia/Tokyo, and screenshots every screen in all 3 languages into `screenshots/` (git-ignored). Options at the top of the
  file: `--lang`, `--time` (fake clock), `--shop`, `--scheme=dark`, `--theme`, `--size=320x568`, `--url`, `--out`. It collects page errors, console errors and failed requests, and exits 1 on any of them. Look at every
  screenshot of the screens the change touches, not just the exit code; add a screen to the script when a change
  touches one it doesn't capture.
- If CDN files or map tiles fail to load, the environment's network allowlist is blocking them: tell the owner which
  hosts to allow (cdnjs.cloudflare.com for Leaflet, tile.openstreetmap.org for tiles). Meanwhile for Leaflet:
  `npm pack leaflet@1.9.4` in the scratchpad, untar, pass `--leaflet=<that>/package/dist`.
- It is Chromium, not iOS Safari: say what still needs the real phone (Safari-only layout such as 100vh and safe
  areas, home-screen mode, real GPS, touch feel).
