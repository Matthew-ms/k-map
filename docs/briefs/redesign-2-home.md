# Part 2: Home

Second of six. Branch `redesign-2-home` from `redesign-1-base`. Read [the common rules](redesign-common.md).

**Goal:** the app opens on the board of tiles, says who is going and what is cheapest now, and never shows a blank page.

Functions: F1–F7, F17, F19–F22; states E1, E15. (E3 and E4 on the tiles.)
Drawing: all "Board" states; "Who is going" and "Settings" under "Small sheets".

## 1. Tiles

| Tile | Shows | Opens |
|---|---|---|
| Cheapest now (deep, wide) | price per 30 min, 2nd and 3rd place, shop, walking time, +1D, chip "1名・学生会員" | who is going |
| Map (wide) | the area with pins, "地図 22店" | map |
| Free time | the cheapest that can still be entered, shop, until when | list, free time |
| Plan | total and shop, or the time and "pick a shop" | plan |
| Four chains | mark, cheapest price now "300〜", number of shops | list, that chain |

- Top bar: area name, search, filter with its count, settings. The name is the commonest city or ward among the shops **in the
  area** (before filters); "K-map" when there are none.
- Prices come from `rankNow` over `shown`, exactly as the comparison's: same rounding, marks, order.
- Every tile has a line for "nothing": no shop in the area, none matches the filters, no price now, no free time to enter, a chain
  with shops but no price (–), a chain with no shop (off).
- Fits without scrolling at 375 × 812, 360 × 640 and 320 × 568, in all three languages, with the longest shop name.
- The × that clears the shop leaves the plan card. **Until part 5 it must stay reachable:** put it on today's plan sheet.

## 2. Same shops as before (trap)

Today's area is what the map shows on screen. In a tile the map is about a third as tall, so asking it for its bounds would drop
most shops. The area is worked out with `geo.js` from the saved centre and zoom and the size of the **map page**, not the tile. Check:
with the same `kmap.view`, home and today's live app find the same shops, give or take the edge.

Saving: today every start writes `kmap.view`, even with nothing chosen. Write it only when someone searches an area. Otherwise
the first-start sheet would never come back for someone who left before closing it.

## 3. One map

There is one Leaflet map. Its box moves between the tile, the map page and (from part 4) the shop page, then `invalidateSize()`.
Moving it is not "the user moved the map": use `quietly`, no このエリアで検索.
From 768 px wide the board is a 400 px column and the map stays beside it, so there is no map tile there; old sheets open over the
column. Part 6 finishes wide screens.
In the tile it does not react to touch; a button covers it. **© OpenStreetMap stays visible in the tile too**, as its licence
requires; the drawing leaves it out there.

## 4. The map page, for now

The old header and bottom bar go. The map tile opens today's framed map with ← ; free time and the chains open today's
comparison sheet over it, with free time or the chain already chosen. Pins, sheets and grip stay as today until part 3.

## 5. Who, settings, first start

- **Who is going**: people 1–20, five types, the two notes. The tile's price and order change behind the sheet at each tap.
- **Settings** (gear): language, theme colour. Both act at once and are saved only when tapped.
- **First start**: language, people, type, one button "いまの料金を見る". Shown when none of the seven `kmap.*` keys exists;
  check that **before** anything is saved. Closing writes `kmap.seen` only. No × and no closing beside it: the one button.

## 6. Loading and failing

- Grey shapes in place of the tiles, only after 0.3 s, written in `index.html` so they show before the code arrives.
- Shop data does not load and none is saved: warning, "データを読み込めませんでした", retry button. A bad answer (404, half a file) counts
  as not loaded.
- Only the map library fails (`L` missing): home, list, shop, plan, search and walking times still work, and the map's place
  says so. So nothing outside the map's own code may use `L.`; distance comes from `geo.js`.

## Check especially

Audit 1.3 (the plan cut the shop name to 3 letters), 1.5 (buttons 40 px at 320), 1.6 (blank page). Changing people from 1 to 2 and type to
一般 changes every tile. Start with values saved by today's app: no first-start sheet, same people, plan and area.
