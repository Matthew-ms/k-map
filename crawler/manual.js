// Prices typed in by hand from a chain's official price sheet (data/manual-prices.json), for chains whose prices
// the crawler can't read (Manekineko: PDFs in a folder robots.txt closes to crawlers; Karaoke-kan: images).
// Merged on every run.
import { existsSync, readFileSync } from 'node:fs';
import { outsidePeriod } from './common.js';

const FILE = new URL('../data/manual-prices.json', import.meta.url);
const STALE_DAYS = 90;
const CUSTOMERS = ['student_member', 'student', 'member', 'senior', 'general'];

// One slot { slot, days, member: [weekday, other], … } → price rows like the crawlers produce.
// A cell is a number, null (not listed) or the sheet's own text ("-"). `last` (最終受付) and `drinks` may be set per
// slot; `last` may also be [weekday, other] when the two columns differ.
// A slot with no cell at all in the other column doesn't run on those days (`weekday_not`).
export function expandManual(entry) {
  const rows = [];
  for (const s of entry.slots) {
    const [other, label] = entry.days[s.days] ?? [];
    if (!other) throw new Error(`slot ${s.name} ${s.slot}: unknown days "${s.days}"`);
    const weekdayOnly = !CUSTOMERS.some(c => s[c]?.[1] != null);
    for (const customer of CUSTOMERS) {
      (s[customer] ?? []).forEach((cell, i) => {
        if (cell == null) return;
        const row = { party: 'group', period: s.period, name: s.name, plan: s.plan, slot: s.slot, day: i ? other : 'weekday',
          customer, yen: typeof cell === 'number' ? cell : null, drinks_included: s.drinks ?? entry.drinks_included };
        if (typeof cell === 'string') row.text = cell;
        if (i) row.day_label = label;
        else if (weekdayOnly) row.weekday_not = other;
        const last = Array.isArray(s.last) ? s.last[i] : s.last;
        if (last) row.last_entry = last;
        if (s.note) row.slot_note = s.note;
        rows.push(row);
      });
    }
  }
  return rows;
}

// Puts hand-entered prices onto their shops. Returns warnings (unknown shop ids, entries due for a re-check).
export function applyManual(shops) {
  if (!existsSync(FILE)) return [];
  const manual = JSON.parse(readFileSync(FILE, 'utf8'));
  const byId = new Map(shops.map(s => [s.id, s]));
  const warnings = [];
  for (const [id, entry] of Object.entries(manual)) {
    if (id.startsWith('_')) continue;
    const shop = byId.get(id);
    if (!shop) { warnings.push(`manual prices for unknown shop ${id}`); continue; }
    Object.assign(shop, {
      // A stated special period (Karaoke-kan's year-end notice in place of its price sheets): the typed prices hold
      // before and after it, not during it.
      prices: shop.special_period ? outsidePeriod(expandManual(entry), shop.special_period) : expandManual(entry),
      notes: entry.notes ?? [],
      prices_as_of: entry.checked_on,
      price_url: shop.price_url ?? entry.source, // the live link: if it differs from manual.source, the sheet was replaced
      manual: { checked_on: entry.checked_on, source: entry.source },
    });
    if (shop.price_url !== entry.source) warnings.push(`${shop.name} (${id}): price sheet link changed — re-read ${shop.price_url}`);
    const age = (Date.now() - Date.parse(entry.checked_on)) / 864e5;
    if (age > STALE_DAYS) warnings.push(`${shop.name} (${id}): hand-entered prices are ${Math.floor(age)} days old — re-check ${entry.source}`);
  }
  return warnings;
}
