# Progress archive

Finished work moved word for word from PROGRESS.md on 2026-12-24.

- Big Echo parser step 1 (2026-11-01, pushed): reads "週末（土・日・祝日）" / "【平日】" day labels and the time in a
  30分 table's first row; reads the drink rule from the heading; skips conditional 30分 tables (限定, 学生パスポート);
  reports rows it drops. On the saved pages: 11 more shops priced, wrong "30分" rows removed at 0613, 1168, 1213, 1361.
  `data/shops.json` is not rebuilt: the saved pages are older than the data, so the next weekly crawl applies it.
- Big Echo parser step 2 (2026-11-01): 30分 tables with the days in the heading and one column per drink plan.
  On the saved pages: 7 more shops priced (0585, 0916, 0926, 1221, 1344, 1428, 1449), 0667 gains its 日・祝 night rows.
- Big Echo member-only shops (2026-11-01): shops listing only 会員 prices keep them (52 on the saved pages; 一般 sees no
  price there). One-drink rule now read in all its spellings (ワンドリンク, ワンオーダー, 1オーダー) with who the notes spare:
  ~800 live rows were showing one-drink prices as drinks included, or the reverse.

- Weekly crawl fix (2026-11-21): the 2026-11-09 and 2026-11-16 runs failed (Jankara answered 403 on its shop list, then
  429 on 2 shop pages), so data stayed at 2026-11-02. Now refused pages are retried longer and a still-refused shop keeps
  last run's record. Checked: tests (incl. one that failed with the logic broken on purpose) and the retry / give-up
  timing against a local test server. Not verified: a real run on GitHub, and whether Jankara's refusals stop.
- Shop search and zoom to shop (2026-11-22): a magnifier button in the header searches all 1,577 shops by name, chain or
  address (width, kana type and spaces don't matter; kana doesn't find kanji: no readings in the data). Opening any shop
  card (pin, search, comparison, plan) zooms the map to street level (17) with that shop's pin large on top; a shop
  outside the searched area brings up このエリアで検索. Narrow phones lose the header logo to fit the button. Checked in
  Chromium (iPhone 13, 3 languages, screenshots; zoom/area/redraw check failed with the zoom switched off). Not verified on
  the real phone: keyboard over the search sheet, the zoom animation, touch feel. Map tiles don't load in the local
  headless browser, so the street view around the pin was not seen.
- Resizable sheets (2026-11-25): on phones every sheet but search has a grip; drag it (25–78% of the screen) or tap it
  to step 35/55/78%. The size is a ceiling saved on the device, shared by all sheets; under half height the comparison's
  controls scroll with the list. Checked in Chromium (iPhone 13): drag, clamp, tap steps, saved after reload, list scrolls,
  pin stays above the sheet after a resize (check failed with dragging broken on purpose); screenshots in 3 languages.
  Not verified on the real phone: touch drag feel, iOS pull-to-refresh near the grip, home-screen mode.

- Weekly crawl diagnosis (2026-12-07): the 2026-11-30 and 2026-12-07 runs failed, so data is still from 2026-11-22
  (and the monthly Manekineko / Karaoke-kan refresh of 12-07 did not happen). Causes: year-end changes on both sites.
  - Jankara (12-07): 187 and 96 had a 夕方フリータイム row with an empty day cell (now 金日祝祝前, no Saturday); Super
    Jankara 105 wrote "15時～22時【金土日祝祝前】15時～21時" as one slot. Fixed and tested (commit 4ec2814): blank rows are
    skipped and logged, 金日祝祝前 leaves Saturday without a price (like 日祝), the 【…】 part becomes the slot note.
  - Big Echo (11-30): shops with prices fell 390 → 261, which trips the drop guard. Three kinds of page: year-end tables
    with date columns ("12/1~12/4・12/6~12/11", e.g. ?p=5087), normal tables with "11/27~1/4迄特別料金 詳細は店員に"
    (?p=5211), and prices removed (?p=5175). Not fixed yet: needs the date-limited price feature.
  - Jankara's second tab ("12/18〜1/3の料金") loads from /shop/{id}/?date=20261218&tab=2 (group) and
    ?hk_tab=2&date=…&tab=1 (1名); at 187 it charges the weekend price every day.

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

Moved word for word after part 6 of the UI redesign (2026-12-24):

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
- **UI redesign part 4, Shop page (2026-12-24, branch `claude/redesign-4-shop-785bd6`, not pushed).** A shop opens as a page: map strip with its pin on top,
  the price right now and the free time that can still be entered as two tiles, then people, price types, table, machines, notes, source; この店にする and booking stay
  at the foot. The price functions were moved, not rewritten. Icon buttons have no outlines any more (part 1 leftover 3). Offline copy: v16.
  Checked: prices before and after, 143,860 states of the card over all 1,582 shops, no price, time or name differs (`docs/ui-functions.md` section 4); 77 tests;
  `check-ui.js` 77 of 77, each caught its planted fault; lowest contrast 4.80; pictures in 3 languages, light and dark, 375 × 812, 320 × 568 (violet), 1,200 px wide;
  longest name, 20 people, long hours, text instead of prices, third day column, no prices; values saved by the old version; Android emulator (touch, dragging the strip,
  scrolling, price types, choosing, Back, edge swipe, keyboard, a shop outside the area). Found on the way: part of the hours row did not take taps (36 of 44 px).
  **Not verified on the owner's phone:** iOS Safari, safe areas, edge swipe, that iPhones don't turn numbers into phone links, touch feel. Not measured: screen readers.
  The owner accepted part 4 on 2026-12-24 without a phone test.
- **UI redesign part 5, Plan (2026-12-24, branch `claude/redesign-5-plan-6421f4`, not pushed; waits for the owner's yes).** The plan opens as a page: shop and
  total on the deep tile, warnings, a cheaper free time with a one-tap switch, then time or free time, when, length and people, price type, 計算の内訳 folded; the
  comparison button stays at the foot. The price functions were moved, not rewritten. Offline copy: v17. Part 1 leftover 4 (`planSummary`) is out. Part 3 leftover 4: a start
  more than 30 minutes ago gets the amber line 開始時刻を過ぎています。; the saved plan is never changed by itself.
  Fixed on the way: a free time marked 未実施 was called "past last entry" (93 shops, mostly Saturdays); the shop's name took taps on 37 of 44 px.
  Checked: totals before and after, 100,192 states, no price differs (`docs/ui-functions.md` section 4); 77 tests; `check-ui.js` 95 of 95, each caught its planted
  fault; lowest contrast 4.58; pictures in 3 languages, light and dark, 375 × 812, 320 × 568 (violet), 1,200 px wide; longest name, 20 people, no shop, no
  prices, part without a price; values saved by the old version; Android emulator (the phone's date and time pickers, Clear, steppers, compare, choosing, Back, edge swipe).
  **Not verified on the owner's phone:** iOS Safari and its date and time wheels, safe areas, edge swipe, home-screen mode, touch feel. Not measured: screen readers.
