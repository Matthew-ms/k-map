import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whichDay, currentPrice, estimate, rankNow, dayTable } from '../price.js';
import { expandManual } from '../crawler/manual.js';
import { parseShopPage } from '../crawler/jankara.js';
import { parseShopPage as parseBigEcho } from '../crawler/bigecho.js';

// 2026-10-15 is a Thursday. 2026-11-03 (Tue) is 文化の日, so Mon 11-02 is a 祝前 (holiday eve).
const holidays = { '2026-11-03': '文化の日' };
const at = (ymd, hhmm) => new Date(`${ymd}T${hhmm}:00+09:00`);
const day = (slot, otherDay, ymd, hhmm) => whichDay({ slot, otherDay }, at(ymd, hhmm), holidays);

test('a hand-entered row priced only in the 平日 column is not offered on the other days', () => {
  const days = { night: ['fri+sat+sun+hol+eve', '金・祝前・土・日・祝'] };
  const shop = { prices: expandManual({ days, drinks_included: false, slots: [
    { period: '夜', name: '30分', plan: '30min', slot: '18:00-03:00', days: 'night', member: [539, null] },
    { period: '夜', name: '30分', plan: '30min', slot: '18:00-07:00', days: 'night', member: [null, 616] },
  ] }) };
  const yen = (ymd, hhmm) => currentPrice(shop, { plan: '30min', party: 'group', customer: 'member', now: at(ymd, hhmm), holidays })?.row.yen ?? null;
  assert.equal(yen('2026-10-15', '20:00'), 539); // Thu
  assert.equal(yen('2026-10-17', '20:00'), 616); // Sat: the weekend row, not the weekday one
  assert.equal(yen('2026-11-02', '20:00'), 616); // Mon, eve of 文化の日
  assert.equal(yen('2026-11-03', '20:00'), 616); // Tue, 文化の日
  assert.equal(yen('2026-10-16', '04:00'), null); // Fri 04:00 = Thursday night: only the weekend row runs that late
});

test('night slot 19:00–8:00 (休日=金土日祝祝前): the day type belongs to the evening it started', () => {
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-10-15', '20:00'), 'weekday'); // Thu evening
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-10-16', '20:00'), 'other'); // Fri evening
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-10-17', '02:00'), 'other'); // Sat 02:00 = Friday night
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-10-16', '02:00'), 'weekday'); // Fri 02:00 = Thursday night
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-11-02', '21:00'), 'other'); // Mon, eve of 文化の日
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-10-20', '07:59'), 'weekday'); // Tue morning = Monday night
  assert.equal(day('19:00-08:00', 'fri_sun_hol_eve', '2026-10-20', '08:00'), null); // slot over
});

test('night pack 22:00–10:00 (休日=金土祝前): Sunday night is 平日, Saturday night is not', () => {
  assert.equal(day('22:00-10:00', 'fri_sat_hol_eve', '2026-10-18', '23:00'), 'weekday'); // Sun night
  assert.equal(day('22:00-10:00', 'fri_sat_hol_eve', '2026-10-18', '01:00'), 'other'); // Sun 01:00 = Saturday night
});

test('day slot (休日=土日祝): holidays count, the eve does not', () => {
  assert.equal(day('10:00-19:00', 'weekend_holiday', '2026-11-03', '12:00'), 'other');
  assert.equal(day('10:00-19:00', 'weekend_holiday', '2026-11-02', '12:00'), 'weekday');
  assert.equal(day('10:00-19:00', 'weekend_holiday', '2026-10-17', '12:00'), 'other');
});

test('休日=日祝 table: Saturday has no price at all', () => {
  assert.equal(day('16:00-21:00', 'sun_holiday', '2026-10-17', '18:00'), null);
  assert.equal(day('16:00-21:00', 'sun_holiday', '2026-10-18', '18:00'), 'other');
  assert.equal(day('16:00-21:00', 'sun_holiday', '2026-10-16', '18:00'), 'weekday');
});

test('金日祝祝前 table: Saturday has no price either, Friday takes the special column', () => {
  assert.equal(day('16:00-21:00', 'fri+sun+hol+eve', '2026-12-12', '18:00'), null); // Sat
  assert.equal(day('16:00-21:00', 'fri+sun+hol+eve', '2026-12-11', '18:00'), 'other'); // Fri
  assert.equal(day('16:00-21:00', 'fri+sun+hol+eve', '2026-12-10', '18:00'), 'weekday'); // Thu
});

test('currentPrice on 269 (道頓堀だるま店), incl. 1名 fallback to the group price', () => {
  const shop = { prices: parseShopPage(readFileSync(new URL('./fixtures/jankara-269.html', import.meta.url), 'utf8'), '24h').prices };
  const price = (party, customer, ymd, hhmm) => currentPrice(shop, { party, customer, now: at(ymd, hhmm), holidays })?.row;
  assert.equal(price('group', 'general', '2026-10-15', '12:00').yen, 500);
  assert.equal(price('solo', 'student_member', '2026-10-15', '12:00').yen, 220);
  const night = price('solo', 'student_member', '2026-10-16', '20:00'); // no 1名 row at night → 2名以上 price, marked
  assert.deepEqual([night.yen, night.fallback], [310, true]);
});

test('estimate: 30分 blocks are priced by the slot running when each block starts', () => {
  const shop = { prices: parseShopPage(readFileSync(new URL('./fixtures/jankara-269.html', import.meta.url), 'utf8'), '24h').prices };
  // Thu 18:00, 2 hours, 1名・学生会員: 2 × 昼 220 + 2 × 夜 240 (no 1名 night row → 2名以上 price)
  const e = estimate(shop, { party: 'solo', customer: 'student_member', start: at('2026-10-15', '18:00'), mode: 'time', blocks: 4, holidays });
  assert.equal(e.perPerson, 220 * 2 + 240 * 2);
  assert.deepEqual(e.segs.map(s => [s.count, s.yen]), [[2, 220], [2, 240]]);
});

test('estimate: free time respects 最終受付 and its 土日祝 variant', () => {
  const shop = { prices: parseShopPage(readFileSync(new URL('./fixtures/jankara-269.html', import.meta.url), 'utf8'), '24h').prices };
  const pick = (ymd, hhmm) => estimate(shop, { party: 'solo', customer: 'student_member', start: at(ymd, hhmm), mode: 'free', holidays }).pick;
  assert.equal(pick('2026-10-15', '15:00').entry.name, '昼フリータイム'); // last entry 16時, cheapest
  assert.equal(pick('2026-10-15', '17:00').entry.name, '夕方フリータイム'); // 昼 is past last entry
  const sat = estimate(shop, { party: 'solo', customer: 'student_member', start: at('2026-10-17', '15:30'), mode: 'free', holidays });
  assert.ok(sat.options.find(o => o.entry.name === '昼フリータイム').late); // 土日祝 last entry is 15時
});

test('estimate: a saved free-time choice past its last entry falls back to one that can still start', () => {
  const shop = { prices: parseShopPage(readFileSync(new URL('./fixtures/jankara-269.html', import.meta.url), 'utf8'), '24h').prices };
  const e = estimate(shop, { party: 'solo', customer: 'student_member', start: at('2026-10-15', '17:00'), mode: 'free', freeKey: '昼|昼フリータイム|10:00-19:00', holidays });
  assert.equal(e.pick.entry.name, '夕方フリータイム');
  assert.equal(e.perPerson, 1390);
});

test('139 (新瑞橋駅前店): 3時間パック is a free-time option, but only for stays up to 3 hours', () => {
  const shop = { prices: parseShopPage(readFileSync(new URL('./fixtures/jankara-139.html', import.meta.url), 'utf8'), '8:00-5:00').prices };
  const pack = shop.prices.find(p => p.plan === 'pack');
  assert.deepEqual([pack.period, pack.name, pack.slot, pack.last_entry], ['昼', '3時間パック', '10:00-21:00', '18:00']);
  const opts = estimate(shop, { party: 'group', customer: 'general', start: at('2026-10-15', '12:00'), mode: 'free', holidays }).options;
  assert.ok(opts.some(o => o.entry.plan === 'pack'));
  const long = estimate(shop, { party: 'group', customer: 'general', start: at('2026-10-15', '12:00'), mode: 'time', blocks: 8, holidays });
  assert.notEqual(long.cheaperFree?.entry.plan, 'pack'); // 4 hours don't fit in a 3-hour pack
});

test('Big Echo なんば戎橋店: 学生会員 falls back to 学割 (marked), 会員 pays a separate drink', () => {
  const shop = { prices: parseBigEcho(readFileSync(new URL('./fixtures/bigecho-1303.html', import.meta.url), 'utf8'), '10:00-5:00').prices };
  const now = at('2026-10-15', '12:00'); // Thursday daytime
  const student = currentPrice(shop, { party: 'group', customer: 'student_member', now, holidays }).row;
  assert.deepEqual([student.yen, student.substitute, student.drinks_included], [150, 'student', true]);
  const member = currentPrice(shop, { party: 'group', customer: 'member', now, holidays }).row;
  assert.deepEqual([member.yen, member.drinks_included], [250, false]);
  const solo = currentPrice(shop, { party: 'solo', customer: 'member', now, holidays }).row; // ひとりカラオケ(会員の場合)
  assert.equal(solo.yen, 290);
  const night = currentPrice(shop, { party: 'group', customer: 'general', now: at('2026-10-16', '20:00'), holidays }).row; // Fri evening
  assert.equal(night.yen, 800); // 金～日・祝前日・祝日 column
});

test('rankNow: cheapest option per shop right now, shops ordered by price', async () => {
  const { rankNow } = await import('../price.js');
  const j269 = { id: 'j269', prices: parseShopPage(readFileSync(new URL('./fixtures/jankara-269.html', import.meta.url), 'utf8'), '24h').prices };
  const be = { id: 'be', prices: parseBigEcho(readFileSync(new URL('./fixtures/bigecho-1303.html', import.meta.url), 'utf8'), '10:00-5:00').prices };
  const pin = { id: 'pin', prices: [] };
  const now = at('2026-10-15', '12:00'); // Thursday noon
  const r30 = rankNow([j269, be, pin], { mode: '30min', party: 'group', customer: 'general', now, holidays });
  assert.deepEqual(r30.ranked.map(x => [x.shop.id, x.main.row.yen]), [['be', 360], ['j269', 500]]);
  assert.deepEqual(r30.none, [{ shop: pin, reason: 'no_prices' }]);
  const free = rankNow([j269], { mode: 'free', party: 'group', customer: 'general', now: at('2026-10-15', '17:00'), holidays });
  assert.equal(free.ranked[0].main.entry.name, '夕方フリータイム'); // 昼フリータイム is past its 16時 last entry
  const late = rankNow([j269], { mode: 'free', party: 'group', customer: 'general', now: at('2026-10-15', '04:30'), holidays });
  assert.ok(late.none.length + late.ranked.length === 1);
});

test('3 day columns (月～木 / 金・祝前 / 土日祝) and a lone 月～金 column pick the right price on each day', async () => {
  const { slotTable, rankNow } = await import('../price.js');
  const row = (day, yen, extra = {}) => ({ party: 'group', period: '夜', name: '30分', plan: '30min', slot: '18:00-05:00', day, customer: 'general', yen, drinks_included: true, ...extra });
  const shop = { id: 'x', brand: 'bigecho', prices: [
    row('weekday', 800, { weekday_days: 'mon+tue+wed+thu' }), row('sun+sat+hol', 950, { day_label: '土・日・祝日' }), row('fri+eve', 980, { day_label: '金、祝前' }),
    { ...row('weekday', 500, { weekday_days: 'mon+tue+wed+thu+fri' }), period: '昼', name: '平日昼', slot: '10:00-18:00' },
  ] };
  const price = (ymd, hhmm) => rankNow([shop], { mode: '30min', party: 'group', customer: 'general', now: at(ymd, hhmm), holidays }).ranked[0]?.main.row.yen ?? null;
  assert.equal(price('2026-10-15', '20:00'), 800); // Thu
  assert.equal(price('2026-10-16', '20:00'), 980); // Fri
  assert.equal(price('2026-10-17', '20:00'), 950); // Sat: the 土日祝 column, not 平日
  assert.equal(price('2026-10-17', '02:00'), 980); // Sat 02:00 = Friday night
  assert.equal(price('2026-11-02', '20:00'), 980); // Mon, eve of 文化の日
  assert.equal(price('2026-11-03', '20:00'), 950); // 文化の日
  assert.equal(price('2026-10-16', '12:00'), 500); // the 月～金 day slot on a Friday
  assert.equal(price('2026-10-17', '12:00'), null); // …and not on Saturday
  assert.equal(slotTable(shop, 'group').find(e => e.period === '夜').otherCols.length, 2);
});

test('plan names: decoration, times, days and last entry go; what makes the plan special stays', async () => {
  const { slotName, nameNote } = await import('../price.js');
  const e = (name, plan = 'free_time', period = '昼', slot = '10:00-19:00') => ({ name, plan, period, slot });
  assert.equal(slotName(e('期間限定 おはカラフリータイム 最終受付12:00')), 'おはカラフリータイム');
  assert.equal(nameNote(e('期間限定 おはカラフリータイム 最終受付12:00')), null); // last entry is read into last_entry
  assert.equal(slotName(e('★昼3時間パック★', 'pack')), '昼3時間パック');
  assert.equal(slotName(e('会員様限定早割3時間パック までのご入室', 'pack')), '会員限定早割3時間パック');
  assert.equal(slotName(e('金・土・日・祝前日・祝日は23:00~', 'free_time', '夜', '22:00-05:00')), '夜フリータイム');
  assert.equal(nameNote(e('金・土・日・祝前日・祝日は23:00~', 'free_time', '夜', '22:00-05:00')), '金・土・日・祝前日・祝日は23:00~'); // a real condition: kept as a note
  assert.ok(nameNote(e('学生様必見! アムザ1000飲食店ご利用後 ロングフリータイム', 'free_time', '夜')));
  assert.equal(slotName(e('30分', '30min', '夜')), '夜 30分');
});

test('limited-time prices: dated rows win on their dates, the normal rows come back after', () => {
  const r = (yen, extra = {}) => ({ party: 'group', period: '夜', name: '30分', plan: '30min', slot: '19:00-05:00', day: 'weekday', customer: 'general', yen, ...extra });
  const shop = { prices: [r(500), r(800, { dates: ['2026-12-18~2027-01-03'] })] };
  const yen = (ymd, hhmm) => currentPrice(shop, { party: 'group', customer: 'general', now: at(ymd, hhmm), holidays: {} })?.row.yen ?? null;
  assert.equal(yen('2026-12-17', '20:00'), 500);
  assert.equal(yen('2026-12-18', '20:00'), 800);
  assert.equal(yen('2026-12-18', '02:00'), 500); // 02:00 on 12/18 is the night of 12/17
  assert.equal(yen('2027-01-04', '02:00'), 800); // the night of 1/3
  assert.equal(yen('2027-01-04', '20:00'), 500); // over: back to normal by itself
  // A page that only says "11/27~1/4 special prices, ask staff": its normal rows start after, nothing before.
  const ask = { prices: [r(500, { dates: ['2027-01-05~'] })] };
  assert.equal(currentPrice(ask, { party: 'group', customer: 'general', now: at('2026-12-20', '20:00'), holidays: {} }), null);
  assert.equal(currentPrice(ask, { party: 'group', customer: 'general', now: at('2027-01-05', '20:00'), holidays: {} }).row.yen, 500);
});

test('after midnight: last night\'s prices stand apart from a day whose own prices differ', () => {
  const r = (yen, extra = {}) => ({ party: 'group', period: '夜', name: '30分', plan: '30min', slot: '19:00-05:00', day: 'weekday', customer: 'general', yen, ...extra });
  const shop = { prices: [r(500), r(800, { dates: ['2026-12-18~2027-01-03'] })] };
  const look = (ymd, hhmm) => { const { night, rows } = dayTable(shop, 'group', at(ymd, hhmm)); return [night.map(e => e.weekday.general.yen), rows.map(e => [e.weekday.general.yen, e.runs])]; };
  assert.deepEqual(look('2026-12-18', '02:00'), [[500], [[800, false]]]); // the night of 12/17 still runs; 800 starts this evening
  assert.deepEqual(look('2026-12-18', '20:00'), [[], [[800, true]]]);
  assert.deepEqual(look('2026-12-19', '02:00'), [[], [[800, true]]]); // the same prices on both days: one table
  assert.deepEqual(look('2027-01-04', '02:00'), [[800], [[500, false]]]);
  assert.deepEqual(look('2027-01-04', '06:00'), [[], [[500, false]]]); // the night is over
});

test('comparison: a shop in its "special prices, ask staff" period is listed as such, not as closed', () => {
  const sp = { special_period: { from: '2026-11-27', to: '2027-01-04', text: '11/27~1/4迄特別料金' } };
  const shops = [{ id: 'a', prices: [], ...sp }, { id: 'b', prices: [] }];
  const r = rankNow(shops, { mode: '30min', party: 'group', customer: 'general', now: at('2026-12-20', '20:00'), holidays: {} });
  assert.deepEqual(r.none.map(x => x.reason), ['special', 'no_prices']);
  const after = rankNow(shops, { mode: '30min', party: 'group', customer: 'general', now: at('2027-01-05', '20:00'), holidays: {} });
  assert.deepEqual(after.none.map(x => x.reason), ['no_prices', 'no_prices']);
});
