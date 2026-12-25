# Progress

## Done
- Jankara: all 213 shops priced by the crawler.
- Karaoke-kan: all 195 shops hand-entered from their price images (last batch 2026-11-01); the monthly crawl flags changed images.
- Manekineko: 164 shops hand-entered from their PDFs (7 Namba; 22 Osaka and 129 Tokyo published 2026-11-09, the last 6 Tokyo 2026-11-21); the other 562 are pins with a link. 千日前2号店 is hand-entered
  too but left the official site in the 2026-11 crawl, so it no longer shows.
- Manekineko one-click round (2026-11-08): `node scripts/manekineko-pdfs.js` moves the PDFs the owner clicked from Downloads
  into `manual/` and writes the list of what is left (`manual/manekineko-download-list.html`). Tried on real downloads 2026-11-08: file names match.
- Older finished work (2026-11-01 to 2026-12-14, also year-end prices and the weekly crawl fix: Big Echo parser, crawl fixes, shop search, resizable sheets): [docs/progress-archive.md](docs/progress-archive.md).
- **UI redesign parts 1 to 5** (base, home, map and list, shop page, plan; 2026-12-24): [docs/progress-archive.md](docs/progress-archive.md). The owner accepted parts 1 to 4
  without a phone test; none was made on a real phone.
- **UI redesign part 6, the rest (2026-12-24; all six parts pushed the same day with the owner's yes, `main` at 6511839, and checked on the live site: published code files same as ours, home, map, list and a shop opened at phone size, no errors).** Filters and search are small sheets;
  search shows the six nearest shops when the location is known. From 768 px everything is one column and the map always stays beside it. The phone's bar follows the
  theme, the opening screen is blue, the pins merge offline too. The app starts while Google or cdnjs hang; the map comes when it is there. The plan has no 0円 when
  nothing has a price, and a cheaper free time shows and explains its marks. The old panels and their styles are gone. Offline copy: v18; a new version now needs one
  number in `sw.js` and `index.html` (README).
  Fixed on the way: after an update old and new files could mix for 10 minutes; a real keyboard could not type in the search box (also in the live version); on wide screens the
  map vanished after going back home; a zoom or drag right after the map opened offered no new search; a page address without its last slash failed offline.
  Checked: 82 tests; `check-ui.js` 107 of 107, each caught its planted fault; every function F1–F73 and every state but E2 (no sign-in) tried again in the finished app; the 25 audit
  points, prices, filters, saved values and the update before and after (`docs/ui-functions.md` section 4); pictures in 3 languages, light and dark, 375 × 812, 320 × 568, 768 to
  1,280 px wide, teal and pink; awkward cases; Android emulator (keyboard, Back, turning the phone).
  **Not verified on the owner's phone:** iOS Safari and its keyboard, safe areas, edge swipe, date and time wheels, dragging and pinching by hand, home-screen mode, real GPS. Not measured: screen readers.
  The offline check (F73) uses the real network and failed once in many runs, with a time-out; the cause was not found, a slow network is likely.

- **Shop page after midnight (2026-12-24, pushed with the owner's yes).** Until the night is over, last night's prices stand on a card of their own with their date
  whenever today's table differs; いま marks only what really applies; the 30分 tile names the date its price belongs to (it named the next day). Year-end only: 1 to 5 shops a
  night (4 or 5 Big Echo shops, Jankara jankara-274). Checked: all 1,582 shops at 20:10 and at 2:00 on 12/18, 12/25 and 1/4 against price.js: 1,038 table views marked a wrong row before, 0 now;
  nothing differs at 20:10. 83 tests, 108 screen checks. Offline copy: v19. Not on a real phone.

- **Red by default (2026-12-25, branch `red-default`, not pushed; on trial).** The icon was Jankara's red on a blue opening screen, in a blue app. Now icon, opening screen and deep tile are one red (#bb061e),
  a phone that never chose a colour gets the red theme, and the loading shapes show it at once. Blue stays in the settings. Checked: 83 tests, 109 screen checks (contrast 4.66 or more), pictures light and dark.
  Not verified: a real phone's opening screen, and when an installed app takes the new icon. Offline copy: v20.

## Next
- UI redesign: `docs/ui-preview.html` (the three looks) is no longer needed and could be deleted
  with the owner's OK; `scripts/next-copy.js` stays until the iPhone test.
- UI redesign leftovers, all six parts (numbers used in the report): 1 a free time marked 未実施 can still be tapped, as before; 2 fixed 2026-12-24, see Done; 3 a shop outside the searched area has no price on its pin, as
  before; 4 a group in a crowded place shows only its count, even with the cheapest shop in it (deep colour); 5 at 320 px in English the person type is cut ("Student me…"); 6 on phones
  up to 680 px high + and − are hidden while the list is half open (pinch works); 7 pins leave out ＊ † +1D (as drawn; ⓘ says so); 8 opening all of Tokyo (451 shops) takes about
  1.5 s on a slow phone; 9 on phones up to 600 px high, places 2 and 3 are hidden on the deep tile, as in the drawing; 10 a whole but wrong data file would replace the saved copy, as
  before; 11 the message "「…」をプランに設定しました" stays up to 8 seconds even when the shop is taken out again at once.
- iPhone test of the redesign: open until the owner has a phone to test with (2026-12-24). To try: the keyboard in search, the date and time wheels on the plan, dragging the grip,
  pinching the map, the bottom edge, the edge swipe back, location; home-screen mode, the bar's colour and offline only after the merge (the copy has no manifest).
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
- Manekineko hand-entered prices may be out of date (found 2026-12-25): the 12-20 crawl warned that 163 of the 164 shops (134 Tokyo, 29 Osaka, all 7 Namba) link to a different price sheet
  than the one typed in; whether the prices differ is unknown, and the shop page doesn't say so. Offered: a "newer price sheet" warning on those pages; owner: not now (2026-12-25). To do: the owner
  downloads the new sheets by hand (Namba first, the rest after New Year), then re-read.
- Big Echo: 28 shops have two different 30分 prices for one slot (data of 2026-12-20): compare with the live pages; some may be the +1D / 込 pair.
- Manekineko: 287 of 726 price links changed in the 2026-11 crawl. See after the next monthly crawl (2026-12-07) whether
  that repeats, and how many of the hand-entered shops are warned about.
- Big Echo: steps 1–2, member-only and the one-drink fix were already live in the 2026-11-02 crawl (396 priced then, 393
  now). Still to spot-check on live pages: 0613, 1168, 1213, 1361 have no wrong "30分" rows, and +1D / 込 match the notes.
- Big Echo: about 25 more pages with one-off layouts (spaced "O P E N", times that change by day); left as pins.
