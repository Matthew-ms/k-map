# Part 4: Shop

Fourth of six. Branch `redesign-4-shop` from `redesign-3-map-list`. Read [the common rules](redesign-common.md).

**Goal:** a full page for one shop, with the price right now first.

Functions: F13, F41–F57; states E6–E8, E14.
Drawing: all "Shop" states.

## The page, top to bottom

1. **Map strip** (about a quarter of the height): the one map moves here, at zoom 17 or closer, the shop's pin large, in the middle
   and never under a button (audit 3.4). On it ←, Google Maps, the shop's official page. A shop outside the searched area shows
   このエリアで検索; pressing it searches there and goes to the map with the short list.
2. Chain, walking time, opening hours (long ones fold), name.
3. Amber period line, when there is one.
4. **Two tiles:** 30 min now, large, with slot, day kind or date; and the cheapest free time that can still be entered now, from
   `freeOptions`, with until and last entry, or that there is none. The second tile is new; it follows the chips below.
5. 1 / 2+ people, only for shops with 1-person prices; price types the shop has, wrapping so all show (audit 3.2: only one of five
   showed), mine marked, † on the closest.
6. Table, 平日 and 休日, with the third day column, legend, date heading, site's own text and the marked cell, as today.
7. Price and drink line, machines, notes fold, source line.
8. Foot, pinned: この店にする / 選択中, and booking or phone, or nothing.

## Traps

- The rules in `myColumn`, `slotHead`, `holidayLine`, `nowHero`, `cardTable`, `periodLine`, `manualNote` hold many real cases.
  **Move them, do not write them again**; change only the markup. Compare before and after for **every** priced shop in
  `data/shops.json`, 1 and 2 people, at four times (weekday 20:10, Saturday 14:00, 2026-12-31 23:30, 02:00): same names, windows,
  prices, marks and texts. This is the main check of this part.
- Choosing a type or 1 / 2+ here is for looking only; it does not change who is going.
- A shop with no prices shows its reason, the link, and no tiles or table. With a special period it shows only the amber line.
- 料金表を開く, official pages, Google Maps and booking are real links; the drawing uses buttons there.
- この店にする says so in the message, which has a button to the plan. A second tap clears the shop.
- ← goes to where you came from: list, search with its words, plan, or home. The words 比較に戻る and 検索に戻る become the arrow's label,
  so a screen reader still hears where it leads.
- Opened from a pin group: coming back finds the group still open.

## Check especially

Audit 3.1: the price now started at 429 px; give the new number for a normal shop, for one with long hours and a period line, and
at 320 × 568. Audit 3.3: 1,050 px of content; what can be used now comes first. Dates and phone numbers are not turned into links by
the iPhone (`format-detection`).
