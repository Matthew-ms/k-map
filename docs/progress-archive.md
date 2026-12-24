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
