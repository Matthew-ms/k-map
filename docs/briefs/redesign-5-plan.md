# Part 5: Plan

Fifth of six. Branch `redesign-5-plan` from `redesign-4-shop`. Read [the common rules](redesign-common.md).

**Goal:** a full page for the visit, with the total first.

Functions: F6 (clearing the shop), F58–F67; states E9–E12.
Drawing: all "Plan" states.

## The page, top to bottom

1. ←, title, 今に戻す.
2. **Deep tile:** shop (opens its page) with × to clear it, walking time, total, "1人 … × n名", type. Without a shop: what is missing.
3. Amber lines: period, no prices with the official link, part of the time without a price and the sum of the rest, no free
   time.
4. Cheaper free time: name, price, until, how much less per person, 切り替える.
5. 時間で指定 / フリータイム.
6. Two tiles: when (date and time chips over the phone's own pickers), and length and people (steppers). In free-time mode the length
   goes and the free-time choices appear, those past last entry off and saying so. Then the price types.
7. Fold 計算の内訳: a line per slot, marks, "目安です…", price date.
8. Foot, pinned: "このプランの時間で比較（20:30）", or without a shop "20:30に安い店を選ぶ" (audit 4.1: no button to find one).

## Traps

- The figures come from `estimate` as today: move `planTotal`, `planHero`'s conditions and `planBreakdown`, change only markup.
  Compare before and after on the frozen data: every shop, both modes, 1 and 3 people, start 04:00, 14:00, 20:30, 23:30.
- The compare button opens the full list at the plan's time, in the plan's mode. If a list is already open further back, return to that
  one instead of stacking a second.
- "How much less" is per person, `perPerson` minus the free-time price; show nothing when either is missing.
- `kmap.plan` keeps {date, start, mode, blocks, freeKey, shopId}; `customer` and people stay in `kmap.identity`. Switching mode does not
  forget the length or the chosen free time.
- An emptied date or time picker gives `''`: ignore it. Input text under the chips stays 16 px. A date before today cannot be chosen. The
  minute clock must not close an open picker.
- Fixed word order goes: the drawing has no "から" sentence any more, so 「から」 leaves `i18n.js`; list it under removed texts.
- × here is now the only place that clears the shop besides the shop page. Remove the stopgap from part 2.

## Check especially

Audit 4.2 (701 px in 597: people and type repeated), 4.3 (opened scrolled past the shop name): the page starts at the top and the
total is on screen at 320 × 568. Change each field, reload, read `kmap.plan` back. On the emulator: the real date and time pickers.
