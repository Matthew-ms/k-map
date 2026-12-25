# UI redesign: audit and function list

Read from the code on 2026-12-23 (`app.js`, `i18n.js`, `price.js`, `index.html`, `sw.js`). Nothing here may be lost.
Tick a line only after trying it in the finished app. "Text" quotes are the Japanese keys in `i18n.js`.

## 1. Functions

### Always on screen
- [x] F1 Search button (magnifier) opens / closes search
- [x] F2 Filter button: 絞り込み, or 絞り込み（n） filled when filters are on; opens / closes filters
- [x] F3 Who button: "1名・学生会員"; opens / closes who is going
- [x] F4 Language button (globe); its label names the current language
- [x] F5 Plan card, no shop: "プラン · 店舗未選択" + "今日 20:30〜 2時間"; tap opens / closes the plan (Enter and Space too)
- [x] F6 Plan card, shop chosen: badge, name, time, total "約3,080円" or 料金を確認; × clears the shop
- [x] F7 Compare button names the count ("24店の料金を比較"); disabled at 0 shops; opens / closes the comparison

### Map
- [x] F8 OpenStreetMap tiles with the © credit (required by its licence)
- [x] F9 Drag, pinch, + and − buttons
- [x] F10 One pin per shop in the searched area: chain mark on chain colour; name as tooltip; tap opens the shop card
- [x] F11 Overlapping pins merge into a count bubble; tap zooms in; same building fans out
- [x] F12 The planned shop's pin is bigger
- [x] F13 Opening a shop zooms to street level (17) with a large pin on top, above the sheet
- [x] F14 このエリアで検索 appears after a zoom or a move over 10% of the screen, or for a shop outside the area; searches the visible area
- [x] F15 My location: blue dot, zoom to it, walking times everywhere (straight line × 1.25, 80 m a minute; over 4.8 km in km)
- [x] F16 Tapping the empty map or Escape closes the sheet and popovers
- [x] F17 Opens where the last search was; the first time at Namba / Shinsaibashi
- [x] F18 Plain pins when the clustering add-on does not load

### Who is going
- [x] F19 People 1–20 with − and + (− off at 1, + off at 20); "1名は1名料金、2名以上はグループ料金で計算"
- [x] F20 Price type: 学生会員 (default), 学生, 会員, シニア, 一般
- [x] F21 "この端末に保存されます"; saved, and every price, filter and total follows at once

### Language
- [x] F22 日本語, English, 繁體中文; saved; redraws the open sheet. Shop names and the shops' own remarks stay Japanese

### Filters (this visit only, applied as you tap)
- [x] F23 Chains, several at once, with the number in the area; chains not in the area are left out
- [x] F24 Machines: DAM系すべて, JOYSOUND系すべて; 14 single models folded behind "機種を選ぶ（14）"; the fold opens by itself and says "n件選択中" when one is picked
- [x] F25 Max price for 30 min right now: 指定なし, 200 / 300 / 500円以下, for the current people and type
- [x] F26 With a max price: "いま30分料金のない店舗（営業時間外など）は除外されます"
- [x] F27 リセット
- [x] F28 "12店を表示" closes the sheet; disabled at 0

### Search
- [x] F29 All 1,582 shops in Japan, by name, chain (also in the current language) or address; ignores width, case, kana type and spaces; all words must match
- [x] F30 Name matches first, then nearest; row shows badge, name, chain, city, walking time
- [x] F31 At most 30, then "ほかn店舗。もう少し詳しく入力してください"
- [x] F32 Keeps the last words; focus only when empty; Enter puts the keyboard away; the sheet is full height for the keyboard

### Comparison
- [x] F33 Price at いま (with the clock time) or at プランの時刻; the title says which
- [x] F34 30分 or フリータイム, each with its number of shops
- [x] F35 Chain chips with counts (全て + chains that have a price)
- [x] F36 Ranked list, cheapest first, then nearest: rank, badge, name, walking time, slot name and window (free time: until, and last entry), price, unit (/30分, /人)
- [x] F37 Tags: チェーン最安 (only when no chain is picked), 選択中
- [x] F38 Fold "いま料金のない店舗（n）" with a reason per shop: 特別料金期間・店頭で確認 / 料金は公式サイトで / 営業時間外など / 受付時間外など; tap opens the shop
- [x] F39 Notes: who, 1人あたり（円・税込）, marks, and that only the searched area is covered
- [x] F40 Row opens the shop card, with "← 比較に戻る"

### Shop card
- [x] F41 Back to the comparison or to search (when opened from there); ×. Since part 4 it is a page: one ← on the map strip goes to where it was opened from (it says where), no ×
- [x] F42 Chain badge and name, shop name, opening hours (long ones fold), walking time
- [x] F43 Google Maps link and official shop page link
- [x] F44 Amber period line: special prices (ask the shop) / limited-time prices now / limited-time prices coming
- [x] F45 1名 / 2名以上 (only when the shop has 1-person prices)
- [x] F46 Price type chips the shop has, mine marked （あなた）, or † for the closest type; Big Echo's student is called 学割
- [x] F47 Price right now, large: slot name, day kind or date, people and type
- [x] F48 Table: slot name, いま badge, time window, last entry (per day kind when they differ), 平日 and 休日 prices; the cell that applies now is marked
- [x] F49 Third day column as an extra line; "休日＝…" legend; Big Echo year-end tables with the date as heading
- [x] F50 A cell without a number shows the site's own text
- [x] F51 料金（円・税込）, ドリンク飲み放題 when every price includes drinks
- [x] F52 Machines
- [x] F53 お店からの注意（n） fold: shop notes, slot notes, the site's own headings
- [x] F54 Source line: "料金は…時点 · 最終確認 …", or typed-in with 料金表を開く; amber after 90 days
- [x] F55 この店にする / ✓ 選択中 (tap again clears it), with a message "「…」をプランに設定しました"
- [x] F56 空き状況・予約 link, or 電話で空き確認, or nothing when the shop has neither
- [x] F57 公式サイトで料金を見る for shops without prices (when there is a separate price page)

### Plan
- [x] F58 Shop name (opens its card), walking time, period line for the planned day
- [x] F59 Total first and large ("約3,080円"), "1人 … × n名", type
- [x] F60 Cheaper free-time hint with 切り替える
- [x] F61 時間で指定 / フリータイム
- [x] F62 Date (from today) and start time: chips over the phone's own pickers; 今に戻す
- [x] F63 Length in 30-minute steps, 30分 to 12時間
- [x] F64 Free-time choices: name, window, last entry, 受付終了 (disabled), slot note, price per person
- [x] F65 People and price type (same as F19, F20)
- [x] F66 How it was calculated: one line per slot (price × blocks), marks, "目安です…", price date
- [x] F67 "このプランの時間で比較（20:30）" opens the comparison at the plan's time

### Marks (everywhere a price shows)
- [x] F68 ＊ 2+ price shown for 1 person · † closest customer type · +1D one drink on top; each explained in words

### Sheets and app
- [x] F69 Phone sheets: drag the grip (25–78%) or tap it (35 / 55 / 78%); one saved size; search stays full. Since part 3: the list only (short, half, full), decided by the tile, not saved
- [x] F70 From 768 px wide the sheet is a side panel, without a grip. Since part 6: a 400 px column for everything, the map always beside it
- [x] F71 Prices follow the clock (every minute)
- [x] F72 Light and dark follow the phone; reduced motion respected
- [x] F73 Installable; opens offline with the last data

## 2. Empty, error and first-start states

| # | State | What it shows today |
|---|---|---|
| E1 | First start | Namba, 1名・学生会員, plan at the next half hour, no shop. No introduction. Since part 2: a sheet asks language, people and type once |
| E2 | No account | The app has no sign-in, so there is no signed-out state |
| E3 | No shop in the area or filters | Compare button "0店…" disabled; 条件に合う店舗がありません。 Since part 2 the tiles say so; an empty area says この範囲に店舗がありません and what to do |
| E4 | No price for this kind now / at the plan's time | いま使えるこのプランの料金がありません。 / この時間に使えるこのプランの料金がありません。 Tiles: –, 受付できるものなし |
| E5 | Search: nothing typed / nothing found | 全国1,582店舗から探せます / 見つかりませんでした。漢字の地名や住所の一部（例：梅田、中央区）でも探せます Since part 6, with nothing typed and a known location, also the six nearest shops (近くの店舗) |
| E6 | Shop without prices | 料金表は公式サイトで画像・PDF… / アプリで読み取れない… Since part 4 without price tiles or a table |
| E7 | Special-price period | …は特別料金です。料金は店頭でご確認ください。 |
| E8 | No 30-min price now / none today | いまの時間帯の30分料金は掲載されていません / 今日の料金は掲載されていません。 Free time tile: 受付できるものなし. Since part 4, with nothing listed today the second sentence stands alone, without tiles |
| E9 | Plan without a shop | 店舗が未選択です。地図のピンから店舗を開き「この店にする」を押してください。 Since part 5 the visit, 店を選ぶと合計が出ます and the button 「20:30に安い店を選ぶ」 |
| E10 | Plan: shop without prices | この店舗の料金はアプリに掲載していません… + official link |
| E11 | Plan: part of the time has no price | 計算できません + 掲載分のみ：1人 … |
| E12 | Plan: no free time / past last entry / no shop yet | この開始時刻から使えるフリータイムがありません（最終受付を過ぎています）。 / この開始時刻に使えるフリータイムの掲載がありません。 / 店舗を選ぶと、使えるフリータイムが表示されます。 Since part 5 each is said once, and a free time the sheet marks 未実施 (not offered) is no longer called "past last entry" |
| E13 | Location not supported / refused | この端末では位置情報を使えません / 位置情報を取得できませんでした。… |
| E14 | Prices typed in over 90 days ago | 確認から…日経っています。… |
| E15 | Data or map library does not load, nothing saved yet | **Nothing at all**: empty buttons or a blank page (see audit 1.6). Since part 2: データを読み込めませんでした with もう一度読み込む; without the map library everything else works. Since part 6 also when Google or cdnjs hang instead of failing; the map comes when it is there |

## 3. Stored on the phone (keep the keys and shapes)

`kmap.lang` · `kmap.identity` {count, customer} (reads the older `party` too) · `kmap.plan` {date, start, mode, blocks,
freeKey, shopId} · `kmap.view` {center, zoom} · `kmap.sheet` (share of the screen height; since part 3 no longer read or written, the value stays on the phone) ·
`kmap.theme` (new in part 1: teal / violet / pink / gray, plain text, blue too; anything else is the default, red since 2026-12-25) · `kmap.seen` (new in part 2: `true` once the first-start sheet was closed)

## 4. Audit, measured

375 × 812, Chromium, Japanese, 2026-12-23 20:10, 1名・学生会員, live data of that day. Map tiles do not load there.

**1. Map (home)**
1. No price anywhere on the map: 24 shops are chain marks or count bubbles.
2. 680 of 1,582 shops have prices; a pin without prices looks the same as one with.
3. With a shop chosen, the plan card cuts its name to 3 letters ("なんば…") and the time to "20:30〜 2…".
4. White mark on Manekineko's amber: contrast 2.15 (4.5 needed); on Karaoke-kan's green 3.30.
5. At 320 px wide the search and language buttons shrink to 40 px.
6. Bug: if the shop data fails to load and nothing is saved, the buttons stay empty; if the map library fails, the page is blank. No message.
7. The location message wraps to 4 lines in a box half the screen wide.

**2. Comparison**
1. Controls take 225 px in three rows; 5 of 20 shops show (2 of 20 at 320 × 568).
2. 64% of its letters are 12 px or smaller; "+1D" is 9 px.
3. 19 of 20 prices carry ＊, † or +1D; the explanation is 1,765 px down.
4. It covers the map down to a 119 px strip, so ranking and place are never seen together.
5. Bug: it reopens where it was scrolled to (900 px down), so the cheapest shop is off screen.

**3. Shop card**
1. The price right now starts at 429 px, under six other things (DESIGN.md says first).
2. Price types: a 434 px row in a 200 px gap; only one of five shows.
3. Height 1,050 px in 597; free time usable now sits among closed slots.
4. このエリアで検索 covers the shop's own pin.

**4. Plan**
1. No shop: 40 px of amber text, no button to find one.
2. With a shop: 701 px in 597; people and type (148 px) repeat the header's.
3. It can open scrolled past the shop name (same bug as 2.5).

**5. Filters and search**
1. Filters fit; with models open 904 px in 597. Chains are listed in data order, not by a fixed order.
2. Empty search: one 12 px line in a 633 px sheet.

**6. Whole app**
1. Everything is black, white or grey, so buttons, chosen chips and count bubbles look alike (STYLE T3, T4).
2. The phone's own font (T8); ×, ↗, ☎, ▾ are letters, not drawn icons (T5).
3. Outlines on every chip, button and card (K6).
4. The phone's bar and splash screen are Jankara red (#e60012), a colour the app no longer uses for itself.

**After part 3 (2026-12-24, same time of day and size, data of that day)**
- 1.1, 1.2: prices on the pins, and the lowest price on a group; a shop without a price is quieter and has none.
- 2.1: 9 of 20 shops show in the full list (was 5), 5 of 20 at 320 × 568 (was 2). 2.2: 25% of the letters are 12 px or smaller (was 64%).
- 2.3: ⓘ 料金の見方 is at the list's top edge (was 1,765 px down). 2.4: 506 px of map above the short list, 334 px above the half one (was 119).
- 2.5: a new opening starts at the top; back from a shop it is where it was.
- **Merging distance, 56 px** (`CLUSTER`): labels covering each other in 36 views (6 cities × 6 zooms, 375 × 812): at 40 px 6 in Japanese and
  18 in English, 48: 2 and 12, 56: 0 and 0, 64: 1 and 3.
- **Speed**, browser slowed 4 times, time until painted: opening the list 448 ms with 26 shops, 1,385–1,823 ms with 451 (Tokyo, was 2,245);
  a choice above the list 62–141 and 60–282 ms (was 628–1,092 with 451); dragging the list 20–24 ms a frame, the slowest 147.

**After part 4 (2026-12-24): from the top of the screen to the price right now**

| Shop | 375 × 812 | 320 × 568 |
|---|---|---|
| Normal | 431 → 290 px | 377 → 231 px |
| Long hours and a period line | 505 → 389 px | 488 → 330 px |

- 3.2: every price type shows; the row wraps. 3.4: the shop's pin is in the middle of the strip, never under a button.
- 3.3: the page is longer, 1,154 px in 553 (was 998 in 597), but what can be used now (30分 and free time) comes first.
- **Prices before and after:** 1,582 shops at 5 times, 3 languages, 1 and 2 people, 5 types, every tap: 143,860 states of the card. No price, time
  window or name differs. Two explained differences: 35,960 states have no tiles because nothing is listed that day (the line says so);
  836 explain a mark that a tile's price carries.

**After part 5 (2026-12-24): the plan page**
- 4.1: without a shop the page names the visit and its button leads to the list at that time.
- 4.2: the total ends at 161 px (375 × 812) and 149 px (320 × 568), always on screen. The page is 687 px in 684 with a total, 768 in 684 with
  free times (was 701 in 597); at 320 × 568 678 px in 440. 4.3: it always opens at the top.
- The shop's name took taps on 37 of its 44 px (the large total's box lay over it): fixed, checked at its lower edge.
- **Totals before and after:** 100,192 states of the plan (42 frozen shops and none, 3 languages, 4 days; all 1,582 shops, 2 days; 4 start times, lengths
  and free time, 1 and 3 people). No total, price each, choice, window or line of the calculation differs. Explained differences, in words only:
  the line 開始時刻を過ぎています (6,192), a warning said twice before (7,268), the new wording of the cheaper free time with the same price (7,448),
  no shop (1,184), and 226 states that said "past last entry" about a free time the shop does not offer that day (未実施).

**After part 6 (2026-12-24): all 25 points once more, in the finished app** (live data of the day; 375 × 812 unless it says otherwise)

| Point | Before | Now |
|---|---|---|
| 1.1 prices on the map | none | 7 of 7 pins and groups that have room |
| 1.2 pins without prices | look the same | smaller and paler |
| 1.3 the plan's shop name | 3 letters | whole, also at 320 px |
| 1.4 marks on amber / green | 2.15 / 3.30 | 7.82 / 5.16 |
| 1.5 buttons at 320 px | 40 px | 44 px |
| 1.6 data or map does not load | blank page | message and a button; the rest works |
| 1.7 the location message | 4 lines, half width | 2 lines, 343 px |
| 2.1 shops in sight in the list | 5 of 20 (2 at 320 × 568) | 9 of 20 (5) |
| 2.2 letters of 12 px or less | 64%, "+1D" 9 px | 24%, "+1D" 12 px |
| 2.3 what the marks mean | 1,765 px down | ⓘ at 180 px |
| 2.4 map above the list | 119 px | 506 short, 334 half |
| 2.5 where the list opens | 900 px down | at the top |
| 3.1 price now on a shop | starts at 429 px | tile starts at 257 px (201 at 320 × 568) |
| 3.2 price types in sight | 1 of 5 | 5 of 5 |
| 3.3 shop card height | 1,050 in 597 | 1,018 in 553, what can be used now first |
| 3.4 a button over the shop's pin | yes | no |
| 4.1 plan without a shop | no button | "20:30に安い店を選ぶ" |
| 4.2 plan height | 701 in 597 | 719 in 684; the total ends at 161 px |
| 4.3 where the plan opens | past the name | at the top |
| 5.1 filters | 904 in 597 with models open, chains in data order | 417 closed, 825 in 587 with models open, fixed order |
| 5.2 empty search | one 12 px line | that line and the six nearest shops |
| 6.1 buttons and what is chosen | black, white, grey | the theme colour |
| 6.2 letters as icons | × ↗ ☎ ▾, the phone's font | drawn icons, Nunito and Zen Maru Gothic |
| 6.3 outlined parts | every chip, button and card | none |
| 6.4 the phone's bar and opening screen | #e60012 | the page's colour; #105698 |

- **Totals and hints before and after:** 163,200 states of the plan. 37,398 lost the line that said 0円 (342 shops), 12,606 hints now carry their marks; nothing else differs.
- **Filters and search before and after:** 4,873 states, the same shops in the same order.
- **Saved values:** made by using the live version, then every screen of the new app was opened: nothing differs. After changing everything, nothing is
  gone, shapes are the same, only `kmap.theme` is new, and the live version still opens with them.
- **Update from the live version:** the new version shows at the first reload, old and new files don't mix, the settings stay, offline works.

## 5. Where each function lives in the new look (2026-12-23)

Drawn in `docs/ui-board.html`. "Tried" means tried in the drawing by script (80 checks, all pass; 5 faults put in on
purpose were all caught; 84 checks after the tile change). It says nothing about the app: section 1 stays unticked until the app itself is tried.

| Function | Where it is now | Drawing |
|---|---|---|
| F1, F2 | Magnifier and filter icons at the top of home; filter also above the list. The count is a badge, the word is the label for screen readers | Tried |
| F3 | The "cheapest now" tile opens it; also under the list's title | Tried |
| F4, F22 | Settings (gear) and the first-start sheet | Tried |
| F5, F6 | Plan tile | Tried. × is on the plan page, not on the tile |
| F7 | "地図 22店" on the map tile; the free time and chain tiles open the full list. At 0 shops they still open, and the screen says why it is empty | Tried |
| F8–F12, F14–F16 | Map tile, and the map behind the list | Tried. Pinch not drawn, stays Leaflet's own |
| F13 | Map strip on top of the shop page, the shop's pin large | Tried |
| F17 | Opens on home; the map keeps the last area | Start screen tried. Remembering the area: test in part 2 |
| F18 | Same as today | **Not drawable** (needs the real map library). Build and test in part 3 |
| F19–F21 | "Who is going" sheet, first start, plan page | Tried |
| F23–F28 | Filter sheet | Tried |
| F29–F32 | Search sheet | Tried. Enter / phone keyboard not tried |
| F33–F40 | List over the map: short, half, full | Tried |
| F41–F57 | Shop page | Tried |
| F58–F67 | Plan page | Tried |
| F68 | Beside every price as now; ⓘ "料金の見方" explains them from the top of the list | Tried |
| F69 | The list only: drag, or tap to step. It opens full from a tile and short from the map tile, so no size is saved. Shop and plan are full pages; the other sheets fit their contents | Tried |
| F70 | From 768 px: 400 px column beside the map | Tried at 1,280 px |
| F71, F73 | Same as today | **Not drawable** (the clock stands still, no saved copy). Test in part 6 |
| F72 | Light and dark | Looked at. The phone's reduced-motion setting is tested in the app |

| State | Where | Drawing |
|---|---|---|
| E1 | New first-start sheet: language and who is going | Tried |
| E2 | Does not apply: no sign-in | – |
| E3–E13 | On the screen they belong to, each with a way out where there is one | Tried. "Location not supported" uses the same message box as "refused" |
| E14 | Shop page, amber line at the source | Tried |
| E15 | New screens: "データを読み込めませんでした" with a retry button; the list still works when only the map fails | Tried |
