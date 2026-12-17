import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepLastGood, pricedDrop, priceProblems, dropUnplaced } from '../crawler/common.js';

const shop = (id, fetched_at = '2026-11-02') => ({ id: `jankara-${id}`, brand: 'jankara', source_url: `https://jankara.ne.jp/shop/${id}/`, fetched_at });
const prev = Array.from({ length: 20 }, (_, i) => shop(i + 1));
const refused = id => `https://jankara.ne.jp/shop/${id}/ (店): https://jankara.ne.jp/shop/${id}/: HTTP 429`;
const fresh = ids => ids.map(id => ({ ...shop(id), fetched_at: '2026-11-16' }));
const now = '2026-11-16';

test('a refused shop page keeps last run\'s record and the run goes on', () => {
  const r = keepLastGood('jankara', { shops: fresh([1, 2, 3]), errors: [refused(4), refused(5)] }, prev, now);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.shops.map(s => s.id).slice(3), ['jankara-4', 'jankara-5']);
  assert.equal(r.shops[3].fetched_at, '2026-11-02'); // still says how old it is
  assert.equal(r.kept, 2);
  assert.match(r.warnings[0], /kept the record from the last good run \(2026-11-02\)/);
});

test('a refused shop list keeps the whole chain; other failures still block', () => {
  const r = keepLastGood('jankara', { shops: [], errors: ['jankara: https://jankara.ne.jp/shop/: HTTP 403'] }, prev, now);
  assert.deepEqual(r.errors, []);
  assert.equal(r.shops.length, 20);
  // a parse error, a 404, an unknown shop: not a refusal, so still a problem
  for (const e of ['https://jankara.ne.jp/shop/4/ (店): no price table', 'https://jankara.ne.jp/shop/4/ (店): https://jankara.ne.jp/shop/4/: HTTP 404', refused(99)])
    assert.deepEqual(keepLastGood('jankara', { shops: [], errors: [e] }, prev, now).errors, [e]);
});

test('records over 28 days old, or more than 10% of pages refused, block the write', () => {
  const old = [shop(1, '2026-10-18'), ...prev.slice(1)];
  assert.equal(keepLastGood('jankara', { shops: [], errors: [refused(1)] }, old, now).errors.length, 1);
  assert.equal(keepLastGood('jankara', { shops: [], errors: [refused(2)] }, old, now).errors.length, 0); // 2026-11-02 is fine
  const r = keepLastGood('jankara', { shops: fresh([1]), errors: [2, 3, 4].map(refused) }, prev, now); // 3 of 20 > 10%
  assert.equal(r.errors.length, 4);
  assert.equal(r.shops.length, 1);
});

test('shops turned into pins (page not readable) count as lost: more than 10% of them fails the run', () => {
  const priced = { prices: [{}] };
  const pin = msg => ({ prices: [], price_error: msg });
  const was = Array(100).fill(priced);
  const run = (pins, msg = 'unknown date tab "12/18以降の料金"') => pricedDrop(was, [...Array(100 - pins).fill(priced), ...Array(pins).fill(pin(msg))]);
  assert.equal(run(10), null); // 10%: goes on
  assert.match(run(11), /fell from 100 to 89/);
  // A Jankara message that merely mentions 年末年始 is still lost; Big Echo's stated year-end reason is not
  assert.match(run(11, 'unknown date tab "年末年始料金"'), /fell from 100 to 89/);
  assert.equal(run(11, '年末年始の料金表を読み取れない'), null);
  assert.equal(pricedDrop(was, [...Array(80).fill(priced), ...Array(20).fill({ prices: [], special_period: {} })]), null);
});

test('a pin whose page gives no position is left out with a warning; a priced shop is not (狸小路4丁目店, 2026-12-14)', () => {
  const pin = { source_url: 'u', name: '狸小路4丁目店', lat: null, lng: null, prices: [] };
  const r = dropUnplaced([pin, { ...pin, name: 'ok', lat: 43.05, lng: 141.35 }, { ...pin, name: 'priced', prices: [{}] }]);
  assert.deepEqual(r.shops.map(s => s.name), ['ok', 'priced']); // priced without a position still fails run.js's check
  assert.match(r.warnings[0], /狸小路4丁目店.*no map position/);
});

test('price checks: a row with no slot is reported (Jankara then makes the shop a pin)', () => {
  const ok = { party: 'group', plan: '30min', customer: 'general', slot: '08:00-19:00', period: '朝', name: '30分', yen: 200 };
  assert.deepEqual(priceProblems([ok]), []);
  assert.deepEqual(priceProblems([ok, { ...ok, slot: null }]), ['unparsed slot in 30min 30分']);
});
