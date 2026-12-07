# Progress

## Done
- Jankara: all 213 shops priced by the crawler.
- Karaoke-kan: all 195 shops hand-entered from their price images (last batch 2026-11-01); the monthly crawl flags changed images.
- Manekineko: 164 shops hand-entered from their PDFs (7 Namba; 22 Osaka and 129 Tokyo published 2026-11-09, the last 6 Tokyo 2026-11-21); the other 562 are pins with a link. 千日前2号店 is hand-entered
  too but left the official site in the 2026-11 crawl, so it no longer shows.
- Manekineko one-click round (2026-11-08): `node scripts/manekineko-pdfs.js` moves the PDFs the owner clicked from Downloads
  into `manual/` and writes the list of what is left (`manual/manekineko-download-list.html`). Tried on real downloads 2026-11-08: file names match.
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
  can't place. Card / plan / comparison say it in amber. Commits b90c3b9, 37920c2, 4305e33, 8070fdf; tests pass (50).
  Not committed yet: the 恵比寿南 notice + unreadable-year-end-table rule (crawler/bigecho.js, run.js, test) — written,
  tests not run (the command permission check stopped answering).
  Live pages 2026-12-07 with the old reader: Big Echo 173 of 442 shops priced (390 on 11-22); 129 pages have no price
  tables at all, many of them with a 年末年始 PDF instead; dozens of other one-off year-end layouts (練馬, 銀座, 三鷹)
  stay pins. Jankara logged 2,505 rows over 20% vs 11-22: not checked yet.

## Next
- Year-end prices, to finish: run tests and commit the 恵比寿南 / unreadable-table rule; re-read with
  `node --use-system-ca crawler/run.js --brands=jankara,bigecho --cached` (fetches the Jankara date tabs, ~20 min);
  check the drop guard passes and spot-check 四条大宮 (12/20 price = weekend price), 戸田公園五差路, 恵比寿南; phone-size
  screenshots in 3 languages (`--shop=四条大宮 --time=2026-12-20T20:00+09:00`, `--shop=戸田公園`, `--shop=恵比寿南`);
  then the owner says when to push. Jankara's 2,505 ">20%" moves: check a few against live pages.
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
