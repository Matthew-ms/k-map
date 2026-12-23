import test from 'node:test';
import assert from 'node:assert/strict';

// Stand-in for the phone's storage; `broken` throws on every use, like private mode.
let data = {}, broken = false;
const guard = fn => (...a) => { if (broken) throw new Error('storage is off'); return fn(...a); };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: guard(k => data[k] ?? null), setItem: guard((k, v) => { data[k] = String(v); }) } });
const store = await import('../store.js');
const TYPES = ['student_member', 'student', 'member', 'senior', 'general'];
const fresh = (d = {}) => { data = d; broken = false; };
const at = (t, iso) => t.mock.timers.enable({ apis: ['Date'], now: new Date(iso) });

test('storage: nothing saved gives the defaults, and reading saves nothing', t => {
  at(t, '2026-12-23T20:10:00+09:00'); fresh();
  assert.deepEqual(store.loadMe(TYPES), { count: 1, customer: 'student_member' });
  assert.deepEqual(store.loadPlan(), { date: '2026-12-23', start: '20:30', mode: 'time', blocks: 4, freeKey: null, shopId: null });
  assert.deepEqual([store.loadLang(), store.loadView(), store.loadSheet()], [null, null, null]);
  assert.deepEqual(data, {});
});

test('storage: the five names and their exact text', () => {
  fresh();
  store.saveLang('zh-Hant');
  store.saveMe({ count: 3, customer: 'general' });
  store.savePlan({ date: '2026-12-26', start: '20:30', mode: 'free', blocks: 6, freeKey: 'k', shopId: 'jankara-187' });
  store.saveView({ center: { lat: 34.6695, lng: 135.5015 }, zoom: 15 });
  store.saveSheet(0.55);
  assert.deepEqual(data, {
    'kmap.lang': 'zh-Hant', // plain text, not JSON
    'kmap.identity': '{"count":3,"customer":"general"}',
    'kmap.plan': '{"date":"2026-12-26","start":"20:30","mode":"free","blocks":6,"freeKey":"k","shopId":"jankara-187"}',
    'kmap.view': '{"center":{"lat":34.6695,"lng":135.5015},"zoom":15}',
    'kmap.sheet': '0.55',
  });
});

test('storage: values saved by the live version come back', t => {
  at(t, '2026-12-23T20:10:00+09:00');
  const plan = { date: '2026-12-26', start: '19:00', mode: 'free', blocks: 6, freeKey: 'k', shopId: 'jankara-187' };
  fresh({ 'kmap.lang': 'en', 'kmap.identity': '{"count":3,"customer":"general"}', 'kmap.plan': JSON.stringify(plan),
    'kmap.view': '{"center":{"lat":35,"lng":139},"zoom":16}', 'kmap.sheet': '0.35' });
  assert.equal(store.loadLang(), 'en');
  assert.deepEqual(store.loadMe(TYPES), { count: 3, customer: 'general' });
  assert.deepEqual(store.loadPlan(), plan);
  assert.deepEqual(store.loadView(), { center: { lat: 35, lng: 139 }, zoom: 16 });
  assert.equal(store.loadSheet(), 0.35);
});

test('storage: the older party form is still read, an unknown price type is not', () => {
  fresh({ 'kmap.identity': '{"party":"group","customer":"senior"}' });
  assert.deepEqual(store.loadMe(TYPES), { count: 2, customer: 'senior' });
  fresh({ 'kmap.identity': '{"party":"solo","customer":"vip"}' });
  assert.deepEqual(store.loadMe(TYPES), { count: 1, customer: 'student_member' });
});

test('storage: a plan whose day has passed moves to the next half hour and keeps the rest', t => {
  at(t, '2026-12-23T23:40:00+09:00');
  const saved = { date: '2026-12-22', start: '19:00', mode: 'free', blocks: 6, freeKey: 'k', shopId: 'x' };
  fresh({ 'kmap.plan': JSON.stringify(saved) });
  assert.deepEqual(store.loadPlan(), { ...saved, date: '2026-12-24', start: '00:00' });
  assert.equal(data['kmap.plan'], JSON.stringify(saved)); // moved on screen only
  t.mock.timers.setTime(Date.parse('2026-12-23T20:30:00+09:00')); // on the half hour itself: the next one
  assert.equal(store.loadPlan().start, '21:00');
});

test('storage: storage that throws, or holds rubbish, gives the defaults', () => {
  fresh({ 'kmap.identity': '{half', 'kmap.view': 'x' });
  assert.deepEqual(store.loadMe(TYPES), { count: 1, customer: 'student_member' });
  assert.equal(store.loadView(), null);
  broken = true;
  assert.deepEqual(store.loadMe(TYPES), { count: 1, customer: 'student_member' });
  assert.equal(store.loadPlan().blocks, 4);
  assert.equal(store.loadLang(), null);
  for (const save of [store.saveLang, store.saveMe, store.savePlan, store.saveView, store.saveSheet]) save('x'); // must not throw
});

test('storage: the first start is when none of the seven names is there; storage that throws is not one', () => {
  fresh();
  assert.equal(store.firstStart(), true);
  for (const k of ['lang', 'identity', 'plan', 'view', 'sheet', 'theme', 'seen']) { fresh({ [`kmap.${k}`]: 'x' }); assert.equal(store.firstStart(), false, k); }
  fresh({ other: 'x' }); // another app on the same address
  assert.equal(store.firstStart(), true);
  broken = true;
  assert.equal(store.firstStart(), false);
  store.saveSeen(); store.saveTheme('teal'); // must not throw
  fresh();
  store.saveSeen(); store.saveTheme('teal');
  assert.deepEqual(data, { 'kmap.seen': 'true', 'kmap.theme': 'teal' });
});
