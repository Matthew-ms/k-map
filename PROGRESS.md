# Progress

## Done
- Jankara: all 213 shops priced by the crawler.
- Karaoke-kan: all 195 shops hand-entered from their price images (last batch 2026-11-01); the monthly crawl flags changed images.
- Manekineko: 164 shops hand-entered from their PDFs (7 Namba; 22 Osaka and 129 Tokyo published 2026-11-09, the last 6 Tokyo 2026-11-21); the other 562 are pins with a link. 千日前2号店 is hand-entered
  too but left the official site in the 2026-11 crawl, so it no longer shows.
- Manekineko one-click round (2026-11-08): `node scripts/manekineko-pdfs.js` moves the PDFs the owner clicked from Downloads
  into `manual/` and writes the list of what is left (`manual/manekineko-download-list.html`). Tried on real downloads 2026-11-08: file names match.
- Older finished work (2026-11-01 to 2026-12-07: Big Echo parser, crawl fixes, shop search, resizable sheets): [docs/progress-archive.md](docs/progress-archive.md).
- Limited-time (year-end) prices (2026-12-07, owner OK'd the plan): rows carry `dates`; the app picks rows by the visit's
  day (slot start day), so いま, the plan and the comparison use the right table and normal prices return after the
  period. Jankara reads every date tab (2名以上 + 1名). Big Echo reads date-column tables (戸田公園五差路 layout), stores
  "特別料金・店頭で確認" periods (also from the shop info, 恵比寿南 layout), and empties a shop with a year-end table it
  can't place (a date or 年末 in a skipped table; the standard "ゴールデンウィークや年末年始など" line doesn't count).
  Period notices are read in their wordings (特別料金, 年末料金, 年末年始料金, 料金変更, "異なる場合", keyword before or
  after the dates). Card / plan / comparison say it in amber. 54 tests pass, each new rule's test failed with the rule
  broken on purpose.
  Data rebuilt 2026-12-07 from live pages (fetched that day): Jankara 214/214 priced, all with their 12/18〜1/3 rows;
  Big Echo 122 priced (99 with year-end prices by date), 177 pins with a year-end table we can't read, 43 other pins;
  the drop guard passes. Checked through price.js: 四条大宮 (jankara-187) weekday 280 → 490 every day 12/18–1/3 → 280
  from 1/4, 02:00 on 12/18 still the 12/17 night; 戸田公園五差路 400 on 12/7, 500 on 12/12, nothing after 1/3 until the
  next crawl; 恵比寿南 "11/27〜1/11は特別料金" and listed as such in the comparison. Screenshots (iPhone 13, Chromium,
  3 languages, no page errors): Jankara card in and before the period, Big Echo date-headed card, 恵比寿南 card, compare.
  Jankara's many ">20%" moves are December's own prices (weekend nights, e.g. すすきの 740 → 1,020), read from the
  pages; the log also compares dated rows with undated ones, which inflates the count.
  Not verified: the real phone (Safari layout, touch), a run on GitHub (needs the push), Big Echo layouts beyond the
  ones sampled.
- Weekly crawl fix (2026-12-14): run 49234186152 failed with "3 problem(s), nothing written" (everything else read
  fine: Jankara 212 priced, Big Echo 109 priced + year-end pins).
  - 南海通なんば店 (70) and なんば本店 (96) renamed their tab "12/18以降の料金": "M/D以降" and "M/Dから" now read as
    open-ended from that day (like "1/4〜"); "M/Dまで" stays the normal table, a label with no date still fails.
  - 八戸ノ里駅前店 (207): the shop list now says 24時間営業 but the year-end tab still says "30分 19時～閉店", so 閉店 has
    no time. Rows whose slot isn't two times are skipped and logged (時間帯を読めない), never guessed (fixture + test).
  - One unreadable Jankara page no longer stops the save: the shop becomes a pin (prices [], price_error, price_url) with
    a warning, as at Big Echo. Refused/failed fetches stay errors (keepLastGood). run.js's row checks moved to
    common.js `priceProblems`, which Jankara also runs, so a shop they'd reject becomes a pin first. The drop guard
    (`pricedDrop`) still fails the run past 10% fewer priced shops; it now counts only Big Echo's exact
    "年末年始の料金表を読み取れない" as explained (a Jankara error mentioning 年末年始 used to count too).
  - crawl.yml time limit 60 → 90 min (Jankara alone ~40 min with the date tabs).
  Checked: 57 tests pass; each new rule's test failed with the rule broken on purpose (以降, slot skip, drop guard's
  年末年始 rule, 10% limit). Live crawl of areas 10 and 12: 46/46 priced; 70 and 96 dated 12/18〜 (80 and 130 rows),
  207 dated 12/18〜1/3 with its two 閉店 rows skipped. With 以降 broken, 70 and 96 became pins and the area had 0 errors.
  That partial data/shops.json was not committed.
  The all-chains run by hand (49408165318, 12-14) then read Jankara 214/214, Big Echo 108 priced, Karaoke-kan 195, but
  failed on one new Manekineko shop, 狸小路4丁目店, whose page has no map or coordinates yet. Now a pin with no prices
  and no position is left out with a warning (common.js `dropUnplaced`; it counts as removed in the 10% check) and
  appears once its page has a map; no address lookup. A priced shop without a position, or one outside Japan, still
  blocks. Test failed with the rule broken on purpose.

- **UI redesign part 1, Base (2026-12-24, branch `claude/redesign-1-base-488b4b`, not pushed).** The app keeps its screens, in named
  colours (5 themes, light and dark), Nunito + Zen Maru Gothic, drawn icons and shared pieces (`ui.js`). Every panel and small sheet
  is one step back for ←, Escape, Android's Back and the edge swipe. New: `store.js`, `geo.js`, `scripts/check-ui.js`.
  Two bugs of the old app are gone: sheets no longer reopen scrolled down, and Escape goes one step, not all.
  Checked: 73 tests; `check-ui.js` 29 of 29, and each check failed once with its function broken on purpose; lowest text contrast 4.80
  (4.5 needed; the marks were 2.15 and 3.30); pictures in 3 languages, light and dark, 375 and 320 px, blue, violet and pink, and 1,200 px wide;
  longest name, 20 people, no shop, no location, no price now, empty area; Android emulator (touch, Back, edge swipe, keyboard, map tiles);
  values saved by the old version read back; offline after one visit.
  **Not verified on the owner's phone** (open until the owner has a phone to test with, see Next): iOS Safari, the iPhone's edge swipe, home-screen mode, touch feel.
  Not measured: screen readers. Typing on the emulator lost letters, but the same happened in the old version (the test tool).
- **UI redesign part 2, Home (2026-12-24, branch `claude/redesign-2-home-ccc41c`, not pushed).** The owner accepted part 1 on 2026-12-24,
  without a test on their iPhone. The app now opens on a board of tiles: cheapest now, map, free time, plan and the four chains, each opening
  its own thing. New: first-start sheet, settings (language, theme colour), loading shapes, and a message with a button when the shops
  don't load. The searched area is saved only when someone searches an area. The shop's × is on the plan sheet.
  Fixed on the way: an error page from the server was used although a good copy was saved; letters still loading at the first visit were not kept for offline
  use (already so in part 1); English "1 shops" / "1 ppl"; part 1 leftovers 1, 2, 3 (header and plan card) and `LANG_SHORT`.
  Checked: 77 tests; `check-ui.js` 47 of 47, each caught its planted fault; lowest contrast 4.80; 152 pictures (3 languages, light, dark,
  violet, 375 × 812 and 320 × 568); real map tiles; longest name, 20 people, location refused, no shop, empty area, no price now;
  Android emulator (touch, dragging the map, Back, keyboard). Audit 1.3: the plan's shop name shows 6 letters at 320 px (was 3), two lines on
  tall phones; 1.5: buttons 44 px at 320 px (was 40); 1.6: message and retry (was a blank page).
  **Not verified on the owner's phone** (open until the owner has a phone to test with, see Next): iOS Safari, safe areas, edge swipe, home-screen mode, touch feel, real GPS.
- **UI redesign part 3, Map and list (2026-12-24, branch `claude/redesign-3-map-list-b4d174`, not pushed).** The owner accepted part 2 on 2026-12-24,
  without a test on their iPhone. Map and comparison are one page: pins with prices, the list over the map in three sizes, time and kind above it,
  chains on the map, plan and filter in its header, ⓘ explains the marks. `kmap.sheet` is no longer read. New: `scripts/next-copy.js`.
  Fixed on the way: a page error when going back from a panel opened through the message's button (part 1); the search button covered the open
  shop's pin (audit 3.4); with a bar at the bottom of the phone the full list covered the chain chips (found on the emulator).
  Checked: 77 tests; `check-ui.js` 64 of 64, each caught its planted fault; numbers before and after in `docs/ui-functions.md` section 4; pictures in 3 languages, light and
  dark, 375 × 812 and 320 × 568, teal and pink, 1,200 px wide, real map tiles; longest name, 20 people, location refused, empty area, few prices, values
  saved by the old version; Android emulator (touch, dragging the grip, scrolling, Back, edge swipe). Pinch by two simulated fingers in Chromium only.
  **Not verified on the owner's phone:** iOS Safari, dragging and pinching by hand, safe areas, edge swipe, real GPS.
  The owner accepted part 3 on 2026-12-24 without a phone test; the softened map pictures stay.

## Next
- iPhone test of the redesign: open until the owner has a phone to test with (2026-12-24). To try for parts 1 to 3: dragging the grip, pinching the
  map, the bottom edge, the edge swipe back, location; home-screen mode only after the merge (the copy has no manifest). `scripts/next-copy.js` stays for then; no test copy goes on `main` now.
- UI redesign leftovers after part 3 (numbers used in the report): 1 a group in a crowded place shows only its count, even with the cheapest shop in it
  (deep colour); 2 at 320 px in English the person type is cut ("Student me…"); 3 on phones up to 680 px high + and − are hidden while the list is half
  open (pinch works); 4 a plan saved for earlier today still shows its past time (part 5); 5 pins leave out ＊ † +1D (as drawn; ⓘ says so);
  6 opening all of Tokyo (451 shops) takes about 1.5 s on a slow phone.
- UI redesign leftovers after part 2: 3 the searched
  area is up to 68 px taller than before, so a shop or two more at the edge, and narrower on wide screens (part 6); 4 on phones up to 600 px
  high, places 2 and 3 are hidden on the deep tile, as in the drawing; 5 if Google or cdnjs hang instead of failing, the page stays blank until
  the browser gives up (part 6); 6 a whole but wrong data file would replace the saved copy, as before.
- UI redesign leftovers after part 1 (numbers used in the report): 3 outlines on the shop card's two icon buttons (part 4); 4 `planSummary` in app.js is unused, take out in part 5;
  5 the phone's bar and icon screen are still red (part 6);
  7 the old colour names in style.css go one part at a time, none after part 6; 8 offline the pins don't merge into bubbles: that add-on is not saved, as before.
- UI redesign (branch `ui-redesign`, local only, no app code changed): audit and function list in `docs/ui-functions.md`, three looks in
  `docs/ui-preview.html` (made-up prices, simplified price rules, drawn map). Checked in Chromium at 375 and 320 px, light and dark; not on a real
  phone. The owner picked look 2, the tile board (2026-12-23). Every screen in that look is in `docs/ui-board.html` (57 states,
  3 languages, light and dark, 5 theme colours); where each function lives: `docs/ui-functions.md` section 5; the plan: `docs/ui-plan.md`.
  The owner OK'd the plan (2026-12-23). The common rules and six briefs are in `docs/briefs/redesign-*.md`; every function F1–F73 has a
  part (checked by script). The owner OK'd the briefs and the start of part 1 (2026-12-23). **Parts 1 (Base), 2 (Home) and 3 (Map and list) are built** (see Done); part 4 (Shop page) needs the owner's yes. Of the drawing, not checked: a real phone, iOS Safari, real map
  tiles, the phone's keyboard; F18, F71 and F73 can't be drawn and are tested in the app.
- Year-end prices: pushed 2026-12-07 (69e6d1f); the live site serves the new code and data (checked: files, and a
  screenshot of the live 四条大宮 card on a fake 12/20). Test on the phone: 四条大宮駅前店 (Jankara) card, and the plan
  set to 12/20; 恵比寿南 (Big Echo) card. The 12-14 crawl failed (fixed, see Done); the all-chains run by hand on
  2026-12-17 (50050976224) passed: data 74bcf35, live site checked (1,582 shops, 70/96/207 with year-end rows).
  "12/18以降" tabs have no end date: those shops show year-end prices until a later crawl reads a new tab.
  /ponytail-review on the diff before the device test. After 2027-01-11 most Big Echo pages should return to normal
  tables: check the first January crawl.
- Karaoke-kan: the 12-17 crawl warned that 190 of 195 shops' price images changed (new and gone image URLs). The
  hand-entered prices may no longer match (year-end images?). Checked 9 shops on 2026-12-17:
  - 17, 100, 167, 190, 1: the page no longer shows the price sheets. Instead it shows a notice image, "{from}〜{to}
    までの料金につきましては、店舗に直接お問い合わせください", with a period per shop: 17 and 100 12/4〜1/3, 167 12/1〜1/11,
    190 11/27〜1/7, 1 11/27〜1/11. The old sheets still exist at their URLs (hidden), except 167's, which changed.
    So the app shows normal prices that these shops say don't hold now (some since 11/27).
  - 222 松本公園通り店: same sheets, re-saved. One cell differs: night free time 金・土・祝前日 学生 is ¥2,280 on the
    sheet, ¥2,080 in manual-prices.json.
  - 230, 75: unchanged (the crawl didn't warn about 230, 75, 76, 231, 220).
  Done 2026-12-18; owner OK'd the periods and 222, pushed (debfb92) and checked on the live site (data: 189 periods,
  182 11/29〜1/11, 222 ¥2,280; the なんば戎橋本店 card in the browser shows the period line, no prices). A live Karaoke-kan crawl fingerprinted every shown image;
  189 of 195 shops show a year-end notice (18 different notices, 17 periods from 11/27〜12/30 to 12/11〜1/11), read
  twice by hand into `data/karaokekan-notices.json` (plus 5 student-offer images and an old summer notice with no
  prices). The crawler gives those shops `special_period`; manual.js dates their typed prices outside it, so the app
  says "{from}〜{to}は特別料金です。料金は店頭でご確認ください" and the prices return the day after. 182 なんば戎橋本店's
  notice says "〜2026年1月11日" (site typo): read as 2027-01-11. 222's ¥2,080 → ¥2,280 and its new image SHA-1s.
  No Karaoke-kan warnings left. Tests 61 (each new rule failed once broken). Screenshots (Chromium, ja) of
  なんば戎橋本店 on 12/18 (period line, no prices) and 1/12 (prices back).
  Not verified: the real phone. The card says "特別料金です", while Karaoke-kan only says to ask the shop.
- run.js ">20%" log: add `dates` to the comparison key so dated rows aren't compared with normal ones.
- Weekly crawl: the run by hand on 2026-11-21 passed (nothing refused, so keeping last run's records is still untried on
  GitHub). It logged >20% price moves at 3 Jankara shops (JR奈良店, 大街道店, 大街道二番町通り店) and 64 Big Echo shops, and
  4 Big Echo shops lost their prices (銀座数寄屋橋, 有楽町, 新有楽町, 四条烏丸). Compared with 8 live pages (2026-11-21):
  - JR奈良店 and 大街道店: real price changes, data matches the pages.
  - Big Echo ">20%" list is mostly false: run.js matches rows without plan and drink rule (国際通り店, 白河店 unchanged).
  - The 4 lost shops switched to 年末料金 priced by calendar date (from 11/20): correctly left as pins.
  - Jankara pages now have date tabs "12/3までの料金" and "12/4〜12/18の料金"; the parser reads both as one (15,578
    duplicate rows, identical today). price.js keeps the last row per slot, so differing December prices would show early.
  - Pre-existing wrong rows at 10 Big Echo shops (two different 30分 prices for one slot): pack tables read as 30分
    (白河店 3H/5H パック), ドリンクバー付 marked +1D because of the footnote (国際通り店 evening).
  - Fixed 2026-11-21 (all three): Big Echo packs and drink rule (27 of 450 saved pages change, 9 checked by hand), Jankara
    reads only the date tab the page opens on, run.js compares on plan and drink rule (650 Big Echo "moves" → 127).
    `data/shops.json` is not rebuilt (saved pages here are older than the data): the next crawl applies them. After it,
    check: the 10 shops have one 30分 price per slot, Jankara row counts are back to about half, the log's moves list.
  - Not changed: when a slot has both a +1D and a 込 price (国際通り店 daytime 220 / 300), the app shows the last one read.
- Manekineko Tokyo: 経堂農大通り店 stays a pin (its prices are per room). 新小岩駅前店's sheet was only valid to 11/19: re-read it.
- Manekineko: 287 of 726 price links changed in the 2026-11 crawl. See after the next monthly crawl (2026-12-07) whether
  that repeats, and how many of the hand-entered shops are warned about.
- Big Echo: steps 1–2, member-only and the one-drink fix were already live in the 2026-11-02 crawl (396 priced then, 393
  now). Still to spot-check on live pages: 0613, 1168, 1213, 1361 have no wrong "30分" rows, and +1D / 込 match the notes.
- Big Echo: about 25 more pages with one-off layouts (spaced "O P E N", times that change by day); left as pins.
