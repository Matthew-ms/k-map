import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseShopPage, tabDates, otherTabs } from '../crawler/jankara.js';

const fixture = id => readFileSync(new URL(`./fixtures/jankara-${id}.html`, import.meta.url), 'utf8');
const find = (prices, q) => prices.filter(p => Object.entries(q).every(([k, v]) => p[k] === v)).map(p => p.yen);

test('269 (道頓堀だるま店): group vs solo tables, night day types, rooms', () => {
  const r = parseShopPage(fixture(269), '24h');
  assert.equal(r.prices_as_of, '2026-10-15');
  assert.deepEqual(find(r.prices, { party: 'group', plan: '30min', slot: '08:00-10:00', day: 'weekday' }), [95, 270, 145, 145, 500]);
  assert.deepEqual(find(r.prices, { party: 'solo', plan: '30min', slot: '08:00-10:00', day: 'weekday' }), [125, 300, 175, 175, 530]);
  assert.deepEqual(find(r.prices, { plan: 'night_pack', day: 'fri_sat_hol_eve', customer: 'general' }), [3760]);
  assert.equal(find(r.prices, { plan: '30min', slot: '19:00-08:00', day: 'fri_sun_hol_eve', customer: 'general' })[0], 700);
  assert.deepEqual([r.rooms.total, r.rooms.concept, r.rooms.featured.length], [20, 3, 3]);
  assert.deepEqual(r.rooms.featured[0], { no: '301', type: 'マットルーム', capacity: '1-3', machine: 'JOYSOUND MAX GO', surcharge: '30分毎＋80円/フリータイム＋400円' });
  assert.equal(r.kids_room, true);
});

test('45 (アメリカ村店): 開店/閉店 slots resolve from hours', () => {
  const slots = new Set(parseShopPage(fixture(45), '11:00-5:00').prices.filter(p => p.plan === '30min').map(p => p.slot));
  assert.deepEqual([...slots].sort(), ['11:00-19:00', '19:00-05:00']);
});

test('45: a cell without a number keeps the site text, never a made-up price', () => {
  const short = parseShopPage(fixture(45), '11:00-5:00').prices.filter(p => p.name === 'ショートフリータイム' && p.yen === null);
  assert.ok(short.length > 0);
  assert.ok(short.every(p => p.text === '-' && p.period === '昼'));
});

test('18 (JR奈良店): of the date tabs ("12/3まで" / "12/4〜12/18"), only the one the page opens on is read', () => {
  const html = fixture(18);
  const at = html.indexOf('id="tab2"');
  // Make the December tab differ, as it will once Jankara posts other prices for it.
  const dec = html.slice(0, at) + html.slice(at).replace(/class="fontPrice">[^<]*</, 'class="fontPrice">9,999<');
  const r = parseShopPage(dec, '24h');
  assert.equal(r.prices.filter(p => p.yen === 9999).length, 0);
  assert.equal(r.prices.length, new Set(r.prices.map(p => JSON.stringify(p))).size); // no row twice
  assert.deepEqual(find(r.prices, { party: 'group', plan: '30min', slot: '10:00-19:00', day: 'weekday' }), [210, 290, 220, 220, 300]);
  assert.deepEqual(find(r.prices, { party: 'solo', plan: '30min', slot: '08:00-10:00', day: 'weekend_holiday' }), [240, 440, 250, 250, 450]);
});

test('187 (四条大宮駅前店): 夕方フリータイム 金日祝祝前 leaves Saturday out', () => {
  const r = parseShopPage(fixture(187), '11:00-5:00');
  assert.deepEqual(find(r.prices, { party: 'group', name: '夕方フリータイム', customer: 'general' }), [1470, 2380]);
  assert.equal(r.prices.find(p => p.name === '夕方フリータイム' && p.yen === 2380).day, 'fri+sun+hol+eve');
});

test('a price row the site left without a day label is skipped and reported, not guessed (187, 2026-12-07)', () => {
  const html = `<div class="price_table_area"><table>
    <tr class="price_name"><th class="price_title">昼</th><th class="attribute">一般</th></tr>
    <tr><td class="price_time">夕方フリータイム <p>16時～21時</p></td><td class="wd">平日</td><td class="price">¥<span class="fontPrice">1,470</span></td></tr>
    <tr><td class="hd"></td><td class="price">¥<span class="fontPrice">2,930</span></td></tr></table></div>`;
  const r = parseShopPage(html, '11:00-5:00');
  assert.deepEqual(find(r.prices, { customer: 'general' }), [1470]);
  assert.match(r.skipped.join(), /夕方フリータイム.*曜日なし/);
});

test('105 (河原町本店プレミアム): "15時～22時【金土日祝祝前】15時～21時" is the slot plus a day remark', () => {
  const rows = parseShopPage(fixture(105), '10:00-5:00').prices.filter(p => p.party === 'group' && p.name === '夕方フリータイム');
  assert.ok(rows.length > 0);
  assert.ok(rows.every(p => p.slot === '15:00-22:00' && p.slot_note === '【金土日祝祝前】15時～21時' && p.last_entry === '19:00'));
});

test('207 (八戸ノ里駅前店): "19時～閉店" in a 24時間営業 shop has no end time, so its rows are skipped, not guessed (2026-12-14)', () => {
  const tab = { scope: '#tab2', dates: ['2026-12-18~2027-01-03'] };
  const r = parseShopPage(fixture('207-tab2'), '24h', tab);
  assert.ok(r.prices.length > 0);
  assert.ok(r.prices.every(p => p.slot && !('slot_text' in p)));
  assert.ok(r.prices.some(p => p.plan === '30min' && p.slot === '08:00-19:00'));
  assert.ok(!r.prices.some(p => p.plan === '30min' && p.slot_note === '※金土祝前は19時〜8時'));
  assert.match(r.skipped.join(), /30分 19時～閉店 平日（時間帯を読めない）/);
  // With an hours range, 閉店 resolves as before
  assert.ok(parseShopPage(fixture('207-tab2'), '11:00-5:00', tab).prices.some(p => p.slot === '19:00-05:00'));
});

test('date tab labels: "12/18〜1/3" gets its dates across the new year, "12/17まで" stays the normal table', () => {
  assert.deepEqual(tabDates('12/18〜1/3の料金', '2026-12-07'), ['2026-12-18~2027-01-03']);
  assert.deepEqual(tabDates('1/4〜の1名様料金', '2026-12-07'), ['2027-01-04~']);
  assert.equal(tabDates('12/17までの料金', '2026-12-07'), null);
  assert.throws(() => tabDates('年末年始料金', '2026-12-07'));
  // 南海通なんば店 / なんば本店 (2026-12-14): "以降" and "から" are open-ended from that day
  assert.deepEqual(tabDates('12/18以降の料金', '2026-12-14'), ['2026-12-18~']);
  assert.deepEqual(tabDates('12/18からの料金', '2026-12-14'), ['2026-12-18~']);
  assert.deepEqual(tabDates('12/18から1/3の料金', '2026-12-14'), ['2026-12-18~2027-01-03']);
});

test('187: the 12/18〜1/3 tabs (2名以上 and 1名) are found and read with their dates', () => {
  const tabs = otherTabs(fixture(187), 'https://jankara.ne.jp/shop/187/');
  assert.deepEqual(tabs.map(t => [t.url, t.scope]), [
    ['https://jankara.ne.jp/shop/187/?date=20261218&tab=2', '#tab2'],
    ['https://jankara.ne.jp/shop/187/?hk_tab=2&date=20261218&tab=1', '.HitokaraPriceTab-content[data-hk-content="2"]'],
  ]);
  assert.ok(tabs.every(t => t.dates[0].endsWith('~2027-01-03')));
  const group = parseShopPage(fixture('187-tab2'), '11:00-5:00', tabs[0]);
  const solo = parseShopPage(fixture('187-hk2'), '11:00-5:00', tabs[1]);
  assert.ok(group.prices.length && group.prices.every(p => p.party === 'group' && p.dates === tabs[0].dates));
  assert.ok(solo.prices.length && solo.prices.every(p => p.party === 'solo'));
  // Year-end: the weekday 30分 at 8時 costs the weekend price
  assert.deepEqual(find(group.prices, { plan: '30min', slot: '08:00-10:00', day: 'weekday' }), [190, 460, 200, 220, 490]);
  assert.deepEqual(find(solo.prices, { plan: '30min', slot: '08:00-10:00', day: 'weekday' }), [290, 560, 300, 320, 590]);
  // The page itself (tab "12/17まで") stays undated
  assert.ok(parseShopPage(fixture(187), '11:00-5:00').prices.every(p => !p.dates));
});
