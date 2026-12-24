# Design rules

Settle these at kickoff, before building screens. Each rule carries its reason,
so a later change does not quietly undo it. Delete any rule that does not fit
this platform, and add project rules at the end, each with its reason.

To redesign a UI that already exists, follow the method in
C:\Users\matth\claude-workflow\docs\ui-redesign-playbook.md
(audit by measuring → mock-ups → "build it" → one screen per checkpoint).

## Layout

- **Phone first.** Base styles are the phone layout (check at 375 × 812);
  wider screens get a centred column, nothing more. Designing wide first is
  how a form ends up scrolling past its own Save button.
- **The most important figure first, and large.** The one value every record
  needs goes at the top, not under a plain dropdown.
- **The primary action is always on screen.** Pin it to the foot of the sheet,
  and let it name what it will do ("Add ¥1,280", "Import 3 rows"). A count or
  amount in the button is the last check before the tap.
- **Fold what most people never use** behind a "More" row that says what it
  holds ("More · 2 tags"), so shutting it never hides a value. Open it from the
  start when the record already uses any of it.
## Controls

- **Chips over dropdowns** for short option sets, showing each option as
  itself. Browser dropdowns look different from the rest of the app.
- **Lay the native picker invisibly over a chip** when the list is long. The
  phone's own picker opens on tap and nothing has to be built.
- **A segmented control for "pick one of two to four"**, with no gap between
  segments.
- **Switches for settings that take effect immediately** (`role="switch"`).
  Checkboxes imply a form to submit.
- **44 px minimum touch target, 16 px minimum font on inputs.** Smaller input
  text makes iOS zoom on focus.

## Colour

Keep **separate colour channels**, and never let one carry another's meaning:

1. **Action** (buttons, what is chosen): the theme colour (`--action`). Prices and いま are ink.
2. **Worry** (warnings): amber, used only where a state needs attention, and
   always written out.
3. **Identity** (which chain): Jankara red, Big Echo blue, Manekineko amber,
   Karaoke-kan green, on pins and chain badges only, never used to signal a state.

Ordinary things use calm colours. If every normal row shouts, nothing is left
for a real warning.

## Motion

- **Two easings only:** one with no overshoot for large things (sheets,
  panels), one slightly springy for small things (chips, a tap).
- **All motion is optional:** one `prefers-reduced-motion` block, and nothing
  animated carries information that is not also written down.

## Words

- **Name the thing, not the kind.** A record with no name is titled by its
  category ("Groceries"), not by its type ("Expense").
- **Say the consequence, not the mechanism.** "This will not move a balance"
  beats an error code.

## Data behind the UI

- **Store what the user chose, never a default that can be worked out.** Store
  nothing until they choose, and work out the default when showing it. A stored
  default freezes today's answer; a worked-out one lets a better default reach
  everything nobody chose.

## The new look: tile board (picked 2026-12-23; parts 1 to 5 of 6 built 2026-12-24)

Until its part of `docs/ui-plan.md` is built, a screen follows the rules above; after that, this section wins. Drawing:
`docs/ui-board.html`. Style list: C:\Users\matth\claude-workflow\ui\STYLE.md (whole-app style S2).

- **Look:** home is a board of tiles; the deep tile holds the cheapest price now, because that is the question people open
  the app with. A tile grows into its screen.
- **No two tiles open the same thing:** cheapest now → who is going, map → map, free time and chains → the full list, plan →
  plan. Three tiles leading to one half-map page was needless (owner, 2026-12-23).
- **Map and list are one screen**, the list a sheet over the map (short, half, full), so ranking and place are read
  together. No sideways swipe: that already moves the map. The tile decides the size (map tile: short, the others: full); back from a shop, size,
  scroll place and map are as they were.
- **Pins:** chain mark and price, white; the cheapest one deep; the planned shop bigger with a ring; no price: quieter. A label that would cover another
  leaves its price out (planned shop first, then the cheapest). A group says how many shops and the lowest price.
- **The map's pictures** are softened (less colour; turned dark in dark mode) so pins and prices stand out: `--tiles`, the owner's choice (2026-12-24).
- **Shop page:** the map strip with ← and the two links, then name, warning line, price right now (deep tile) beside the free time that can still be entered,
  then people, price types and the table. The first screen answers "how much is it now". No outlines; the links are icon buttons on the map.
- **Plan page:** the total first and large on the deep tile, under it what stands in the way (amber) and a cheaper free time with a one-tap switch, then the
  choices. The total must stay on screen at 320 × 568, because every choice below changes it. How it was worked out is folded; the row names its marks.
- **The app never changes a saved plan by itself:** a start that has passed is said in amber, because a total that moves alone can't be trusted.
- **No tiles when nothing is listed today:** two empty tiles above "今日の料金は掲載されていません" would say the same thing twice.
- **Tapping the empty map in the strip does nothing,** because a finger that means to move the map would close the shop.
- **Safe areas:** anything measured from the bottom adds the phone's bar once and never grows past the chain chips.
- **Typeface:** Nunito for figures and Latin, Zen Maru Gothic for Japanese, the phone's own font for Chinese.
- **Colour jobs:** theme colour = buttons and what is chosen; amber = warnings, always written out; chain colours = pins,
  badges and a pale tint on the chain tiles. Prices are ink. Marks on amber and green are dark: white there measured
  2.15 and 3.30.
- **Theme colour:** blue by default (on trial), or teal, violet, pink, grey. A fixed set, because every shade is worked out
  from one hue and was checked for contrast (lowest 4.58, needed 4.5). No red, amber or green: those already mean something.
- **Shapes:** corners 18 px on tiles, 14 px on fields and chips; no outlines, except the ring on a chosen chip.
- **Where it lives:** every colour, corner, gap and letter size has a name at the top of `style.css`; screens use only names. A theme is
  one hue and one strength there. Every control (chip, stepper, sliding choice, button, warning line, fold, list row, small sheet, page)
  exists once, in `ui.js`: use it, don't write a second one. `node scripts/check-ui.js` measures contrast, tap sizes and input text.
- **Button rank:** one filled button per sheet. A link to another site is the pale second kind, so この店にする stays the only filled one.
- **Going back:** every page, panel and small sheet is one step in the browser's history (`nav` in `ui.js`), so ←, Escape, Android's Back
  and the iPhone's edge swipe do the same. × on a panel closes everything. A reload starts at home.
- **Exceptions to STYLE.md:** S2 has no way between subjects except through home; here the list has its own plan and filter
  buttons, because people compare and plan back and forth.
- **Home fits one screen** down to 320 × 568, in every language. When it gets low, places 2 and 3 on the deep tile go first; a long shop name takes
  two lines only from 721 px of height. Tiles change their contents, never themselves, so a finger on one survives the minute clock.
- **Nothing to show is always said** on the tile itself (–, 受付できるものなし, この範囲に店舗がありません), with what to do when there is something to do.
- **Finds used:** none.

## Before calling a screen done

- [ ] Measured at phone size (by script, not by eye): fits, primary action on
      screen.
- [ ] The most important figure or action is first.
- [ ] No browser dropdown, date box or checkbox where the app has its own
      control.
- [ ] Every target at least 44 px; every input at least 16 px.
- [ ] Colours stay in their channel (action, worry, identity).
- [ ] Works with reduced motion.
- [ ] Empty state and long text tried.
- [ ] The stored result was read back, not only the screen.
- [ ] What was not verified is written down.
- [ ] Any new rule is added below, with its reason.

## Project-specific rules

- The K-map UI rules, each with its reason, are in CLAUDE.md under "UI rules
  (redesign 2026-10)". They win where they are more specific than this file.
- Dates and times are chips with the phone's own picker laid invisibly over
  them, not ‹ › steppers — the plan sheet was redesigned that way in 2026-10.
