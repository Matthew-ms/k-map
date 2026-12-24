// Drives the app in a phone-sized browser and checks that its functions work (numbers: docs/ui-functions.md).
//   node scripts/check-ui.js            # every check, up to eight side by side
//   node scripts/check-ui.js F71 F72    # only the checks whose name holds one of these words
//   node scripts/check-ui.js --faults   # each check must pass, then fail with its function broken on purpose
// Fixed clock (Wed 2026-12-23 18:50 in Japan) and frozen shops (test/fixtures/ui-shops.json), so weekly data doesn't matter.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { ROOT, devices, launch, serve } from './browser.js';

const faults = process.argv.includes('--faults'), only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const FROZEN = { 'data/shops.json': 'test/fixtures/ui-shops.json' };
const NAMBA = { latitude: 34.6695, longitude: 135.5015 };
const checks = [];
// fault: [file, text, text that breaks the function], used by --faults.
const check = (name, fault, run) => checks.push({ name, fault, run });

// Files from other sites are fetched once and handed to every page; map pictures are blank.
const outside = new Map();
const patient = (url, o, tries = 3) => fetch(url, o).catch(e => { if (tries > 1) return patient(url, o, tries - 1); throw e; }); // one lost connection must not end the run
const fetchOnce = req => {
  const url = req.url();
  if (!outside.has(url)) outside.set(url, patient(url, { headers: { 'User-Agent': req.headers()['user-agent'] } }).then(async r => ({ status: r.status,
    headers: { 'content-type': r.headers.get('content-type') ?? '', 'access-control-allow-origin': '*' }, body: Buffer.from(await r.arrayBuffer()) })));
  return outside.get(url);
};
const browser = await launch();

// Opens the app. saved: what the phone already holds (something, so no first-start sheet); size: [w, h]; at: the clock;
// context: more browser settings; answer: (request) => what to send instead of the real file, or nothing.
const SEEN = { 'kmap.seen': 'true' };
async function open(url, { saved = SEEN, answer, ready = true, size = [375, 812], at = '2026-12-23T18:50:00+09:00', real = false, context = {} } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo', geolocation: NAMBA, permissions: ['geolocation'], serviceWorkers: real ? 'allow' : 'block', ...context });
  ctx.setDefaultTimeout(real ? 20_000 : 5000); // the real network can be slow
  if (!real) await ctx.route(u => !u.href.startsWith(url), async r => (/tile\.openstreetmap/.test(r.request().url())
    ? r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    : r.fulfill(await fetchOnce(r.request()))));
  if (answer) await ctx.route('**/*', async r => { const a = await answer(r.request()); if (a === 'none') return r.abort(); return a ? r.fulfill(a) : r.fallback(); });
  await ctx.addInitScript(s => { if (location.protocol.startsWith('http') && !sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]); } }, saved);
  const page = await ctx.newPage();
  page.problems = [];
  page.on('pageerror', e => page.problems.push(`page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && page.problems.push(`console: ${m.text()}`));
  if (!real) await page.clock.install({ time: new Date(at) }); // it also empties the browser's list of loaded files, which the offline copy needs
  const broke = new Promise((_, no) => page.once('pageerror', e => no(new Error(`the app does not start: ${e.message}`))));
  broke.catch(() => {});
  await page.goto(url);
  if (ready) await Promise.race([broke, started(page)]);
  return page;
}
const started = page => page.waitForFunction(() => document.querySelector('#home') && !document.querySelector('#home').matches('.loading'));
const text = (page, sel) => page.locator(sel).first().innerText();
const saved = (page, k) => page.evaluate(k => localStorage.getItem(k), `kmap.${k}`);

// ---------- Checks ----------
const LAYER = '.layer:not(.leaving)', WHO = LAYER, LANG = LAYER, WHO_NOW = '#t-now .chip';
const openWho = page => page.click('#t-now');
const openList = async page => { await page.click('#t-free'); await page.click('[data-mode="30min"]'); }; // all chains, 30 minutes
const PLAN = (shopId, more) => ({ ...SEEN, 'kmap.plan': JSON.stringify({ date: '2026-12-23', start: '20:00', mode: 'time', blocks: 4, freeKey: null, shopId, ...more }) });

check('F3 F19 F20 who is going: opens, 1 to 20 people, five types', ['app.js', 'Math.min(20, ', 'Math.min(19, '], async o => {
  const page = await o();
  assert.equal(await text(page, WHO_NOW), '1名・学生会員');
  await openWho(page);
  const box = page.locator(WHO), minus = box.locator('[data-count="-1"]'), plus = box.locator('[data-count="1"]');
  assert.deepEqual(await box.locator('[data-customer]').allInnerTexts(), ['学生会員', '学生', '会員', 'シニア', '一般']);
  assert.equal(await box.locator('[data-customer][aria-pressed=true]').innerText(), '学生会員');
  assert.ok(await minus.isDisabled(), '− is off at 1');
  assert.match(await box.innerText(), /1名は1名料金、2名以上はグループ料金で計算/);
  for (let i = 1; i < 20; i++) await plus.click();
  assert.match(await box.innerText(), /20名/);
  assert.ok(await plus.isDisabled(), '＋ is off at 20');
});

check('F21 who is going: saved, and prices and totals follow at once', ['app.js', "  refresh(); // the max-price filter", '  // the max-price filter'], async o => {
  const page = await o({ saved: PLAN('jankara-222') });
  const total = () => text(page, '#t-plan .mid'), one = await total();
  await openWho(page);
  await page.locator(`${WHO} [data-customer="general"]`).click();
  const general = await total();
  await page.locator(`${WHO} [data-count="1"]`).click();
  assert.equal(new Set([one, general, await total()]).size, 3, 'three different totals');
  assert.match(await page.locator(WHO).innerText(), /この端末に保存されます/);
  assert.equal(await text(page, WHO_NOW), '2名・一般');
  assert.equal(await saved(page, 'identity'), '{"count":2,"customer":"general"}');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#t-now .chip')?.textContent === '2名・一般');
});

check('F4 F22 language: three, saved, redraws what is open, shop names stay', ['i18n.js', '  saveLang(l);\n', ''], async o => {
  const page = await o();
  await openList(page);
  const names = await page.locator('.row b').allInnerTexts();
  for (const [k, title, own] of [['en', 'Cheapest right now', 'English'], ['zh-Hant', '現在最便宜', '繁體中文']]) {
    await page.locator('#settings-btn').dispatchEvent('click'); // the list covers it
    assert.deepEqual(await page.locator(`${LANG} [data-lang]`).allInnerTexts(), ['日本語', 'English', '繁體中文']);
    await page.click(`${LANG} [data-lang="${k}"]`);
    assert.equal(await text(page, '#panel h2'), title);
    assert.deepEqual(await page.locator('.row b').allInnerTexts(), names);
    assert.equal(await page.evaluate(() => document.documentElement.lang), k);
    assert.equal(await text(page, `${LANG} [data-lang][aria-pressed=true]`), own);
    await page.keyboard.press('Escape');
    await waitTrail(page, 'compare');
  }
  assert.equal(await saved(page, 'lang'), 'zh-Hant');
  await page.reload();
  await started(page);
  assert.match(await text(page, '#t-map-btn'), /地圖 24家/);
});

check('F68 marks: ＊ † +1D beside the price, each explained', ['app.js', "m.drink && t('+1D", "false && t('+1D"], async o => {
  const page = await o();
  await openList(page);
  const prices = (await page.locator('.rr-price').allInnerTexts()).join(' '), notes = await text(page, '#panel ul.notes');
  for (const [mark, words] of [['＊', '＊1名料金の記載なし'], ['†', '†学生会員の料金がない店舗は'], ['+1D', '+1D：ドリンク1杯の注文']]) {
    assert.ok(prices.includes(mark), `${mark} beside a price`);
    assert.ok(notes.includes(words), `${mark} explained`);
  }
});

check('F71 prices follow the clock without a tap', ['app.js', 'setInterval(refresh, 60_000)', ''], async o => {
  const page = await o();
  await openList(page);
  const list = () => page.locator('#panel').innerText(), before = await list();
  assert.match(before, /昼/);
  await page.clock.fastForward('12:00'); // 19:02: evening prices
  await page.waitForFunction(() => /19:0\d/.test(document.querySelector('[data-at=now]').textContent));
  const after = await list();
  assert.match(after, /夜/);
  assert.notEqual(after, before);
});

check('F72 light and dark follow the phone while the app is open', ['style.css', '@media (prefers-color-scheme: dark)', '@media (prefers-color-scheme: never)'], async o => {
  const page = await o({ context: { colorScheme: 'light' } });
  const colours = () => page.evaluate(() => { const s = getComputedStyle(document.body); return s.color + s.backgroundColor; });
  const light = await colours();
  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await colours();
  assert.notEqual(dark, light);
  await page.emulateMedia({ colorScheme: 'light' });
  assert.equal(await colours(), light);
});

check('F72 reduced motion: nothing moves', ['style.css', 'transition: none !important; animation: none !important;', ''], async o => {
  const page = await o({ context: { reducedMotion: 'reduce' } });
  await openList(page);
  const moving = await page.evaluate(() => {
    const probe = document.createElement('i'); probe.style.transition = 'opacity 1s'; document.body.append(probe);
    return [...document.querySelectorAll('body *')].filter(e => { const s = getComputedStyle(e); return parseFloat(s.transitionDuration) > 0 || s.animationName !== 'none'; }).length;
  });
  assert.equal(moving, 0);
});

check('Saved: values of the live version come back, and stay as they are', ['store.js', "get('kmap.plan')", "get('kmap.plans')"], async o => {
  const old = { 'kmap.lang': 'en', 'kmap.identity': '{"party":"group","customer":"general"}', 'kmap.sheet': '0.55',
    'kmap.plan': '{"date":"2026-12-26","start":"20:30","mode":"time","blocks":6,"freeKey":null,"shopId":"jankara-51"}',
    'kmap.view': '{"center":{"lat":34.6695,"lng":135.5015},"zoom":15}' };
  const page = await o({ saved: old });
  assert.equal(await text(page, WHO_NOW), '2 ppl · General');
  assert.match(await text(page, '#t-plan'), /なんば店[\s\S]*Sat 12\/26 20:30〜 3 h/);
  assert.equal(await text(page, '#t-map-btn'), 'Map, 24 shops');
  assert.equal(await page.locator(LAYER).count(), 0, 'no first-start sheet');
  for (const k of ['lang', 'identity', 'plan', 'sheet', 'view']) assert.equal(await saved(page, k), old[`kmap.${k}`], k);
  assert.equal(await page.evaluate(() => localStorage.length), 5, 'nothing added');
});

// What is open, as the browser's history remembers it: "compare > card".
const trail = page => page.evaluate(() => (history.state?.trail ?? []).map(v => v.type).join(' > '));
const waitTrail = (page, want) => page.waitForFunction(w => (history.state?.trail ?? []).map(v => v.type).join(' > ') === w, want).catch(async () => assert.equal(await trail(page), want));
const panelOpen = page => page.locator('#panel').isVisible();

check('Back: ←, Escape and Back are the same one step, and the list is where it was', ['app.js', 'back ? open.scroll ?? 0 : 0', '0'], async o => {
  const page = await o();
  const scroll = () => page.evaluate(() => document.querySelector('#panel-body').scrollTop);
  for (const back of [() => page.click('#panel .back'), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await openList(page);
    assert.equal(await scroll(), 0, 'a new opening starts at the top');
    await page.locator('.row').nth(12).click();
    await waitTrail(page, 'compare > card');
    assert.equal(await text(page, '#panel .back'), '比較に戻る');
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H2', 'the title has the focus');
    await back();
    await waitTrail(page, 'compare');
    assert.ok(await scroll() > 100, 'the list is where it was');
    assert.ok(await page.evaluate(() => document.activeElement.matches('.row')), 'the focus is on the row again');
    await page.goBack();
    await waitTrail(page, '');
    assert.equal(await panelOpen(page), false);
  }
  await page.keyboard.press('Escape'); // nothing open: stays in the app
  assert.equal(await text(page, WHO_NOW), '1名・学生会員');
  await page.goBack(); // at home Back leaves the app
  assert.ok(!page.url().startsWith('http'), page.url());
});

check('Back: every panel is one step; × closes all; the empty map too', ['ui.js', "write('pushState')", "write('replaceState')"], async o => {
  const page = await o(), length = () => page.evaluate(() => history.length), before = await length();
  for (const [button, type] of [['#t-free', 'compare'], ['#t-plan', 'plan'], ['#filter-btn', 'filters'], ['#search-btn', 'search'], ['#t-now', 'who'], ['#settings-btn', 'settings'], ['#t-map-btn', 'map']]) {
    await page.click(button);
    await waitTrail(page, type);
    assert.equal(await length(), before + 1);
    await page.goBack();
    await waitTrail(page, '');
    assert.equal(await page.locator(`#panel:visible, ${LAYER}`).count(), 0, type);
  }
  await openList(page);
  await page.locator('.row').first().click();
  await page.click('#panel [data-home]');
  await waitTrail(page, '');
  await openList(page);
  await page.click('#map', { position: { x: 200, y: 30 } }); // the empty map: the sheet goes, the map stays
  await waitTrail(page, 'compare > map');
  assert.equal(await panelOpen(page), false);
  await page.locator('.leaflet-marker-icon .pin').first().dispatchEvent('click');
  await waitTrail(page, 'compare > map > card');
  await page.click('#panel [data-home]'); // × over the map page: back to the map
  await waitTrail(page, 'compare > map');
  await page.click('#map-back');
  await waitTrail(page, 'compare');
  assert.equal(await panelOpen(page), true);
});

check('Back: two quick taps open one, to and fro does not pile up, a reload starts at home', ['ui.js', 'if (at >= 0) {', 'if (false) {'], async o => {
  const page = await o();
  await openList(page);
  await page.evaluate(() => { const b = document.querySelector('.row'); b.click(); b.click(); });
  await waitTrail(page, 'compare > card');
  for (const [button, want] of [['#filter-btn', 'compare > card > filters'], ['#t-free', 'compare'], ['#filter-btn', 'compare > filters'], ['#t-free', 'compare'], ['#t-plan', 'compare > plan']]) {
    await page.locator(button).dispatchEvent('click'); // the sheet covers the foot buttons
    await waitTrail(page, want);
  }
  await page.locator('[data-compare-plan]').click(); // the comparison is open already: back to it, at the plan's time
  await waitTrail(page, 'compare');
  assert.match(await text(page, '#panel h2'), /12\/23.*の最安/);
  await page.locator('.row').first().click();
  await page.reload();
  await started(page);
  await waitTrail(page, '');
  assert.equal(await panelOpen(page), false);
  await page.click('#t-plan');
  await waitTrail(page, 'plan');
});

check('Small sheet: ×, dark area, Escape and Back close it; focus inside, then back on its button', ['ui.js', "e.inert = layers.length > 0 && e !== layers.at(-1)", 'e.inert = false'], async o => {
  const page = await o();
  for (const close of [p => p.click(`${LAYER} header button`), p => p.click(`${LAYER} .veil`, { position: { x: 100, y: 100 } }), p => p.keyboard.press('Escape'), p => p.goBack()]) {
    await openWho(page);
    assert.equal(await page.getAttribute(`${LAYER} section`, 'role'), 'dialog');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'だれと行く？');
    for (let i = 0; i < 12; i++) { // the browser's own bars are the only other stop
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('.layer')), 'focus left the sheet');
    }
    await close(page);
    await page.waitForFunction(() => !document.querySelector('.layer'));
    assert.equal(await page.evaluate(() => document.activeElement.id), 't-now');
    assert.equal(await page.locator('body > [inert]').count(), 0);
  }
  // Over an open list: only the small sheet goes, and the list followed the change behind it.
  await openList(page);
  const before = await page.locator('#panel').innerText();
  await page.locator('#t-now').dispatchEvent('click'); // behind the list
  await page.click(`${LAYER} [data-customer="general"]`);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.customer), 'general', 'the focus stays on the pressed chip');
  await page.keyboard.press('Escape');
  await waitTrail(page, 'compare');
  assert.notEqual(await page.locator('#panel').innerText(), before);
});

check('Redraw: the minute clock keeps scroll, focus, the open fold and the chip row', ['ui.js', 'if (folds[i]) d.open = true;', ''], async o => {
  const page = await o({ saved: { 'kmap.lang': 'en' }, size: [320, 812] });
  await openList(page);
  await page.click('#panel .fold summary');
  const state = () => page.evaluate(() => { const p = document.querySelector('#panel-body'); return { top: p.scrollTop, side: p.querySelector('.side').scrollLeft, open: p.querySelector('.fold').open, focus: document.activeElement.dataset.id }; });
  await page.evaluate(() => { const p = document.querySelector('#panel-body'); p.querySelector('.side').scrollLeft = 40; p.scrollTop = 300; p.querySelectorAll('.row')[6].focus({ preventScroll: true }); });
  const before = await state(), clock = await text(page, '[data-at=now]');
  assert.ok(before.top === 300 && before.side === 40 && before.open && before.focus, JSON.stringify(before));
  await page.clock.fastForward('02:00');
  await page.waitForFunction(c => document.querySelector('[data-at=now]').innerText !== c, clock);
  assert.deepEqual(await state(), before);
});

check('Pieces: page, message with a button, sliding marker, fading edge', ['ui.js', 'if (still) return el.remove();', ''], async o => {
  const page = await o();
  const got = await page.evaluate(async () => {
    const ui = await import('./ui.js'), out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    document.querySelector('.ch').click(); // something to grow out of
    const el = ui.openLayer('page', () => ({ title: 'T', body: ui.emptyState('E') + ui.warnLine('W') + ui.listRow({ attrs: '', title: 'R' }), foot: ui.mainButton('M') }));
    const box = el.querySelector('.page'), a = box.getAnimations()[0];
    Object.assign(out, { title: document.activeElement.textContent, back: el.querySelector('header .ib').ariaLabel, grow: a.animationName, ms: a.effect.getTiming().duration, from: getComputedStyle(el).getPropertyValue('--from-t'), behind: document.querySelector('#home').inert });
    ui.closeLayer(el); out.shrinks = el.isConnected; await wait(600); out.gone = !el.isConnected;
    let ran = 0; ui.say('<b>hi', { label: 'Undo', run: () => ran++ });
    out.message = document.querySelector('#toast').innerText.replace(/\s+/g, ' '); document.querySelector('#toast button').click(); out.ran = ran; out.empty = document.querySelector('#toast').innerHTML;
    return out;
  });
  assert.deepEqual({ ...got, from: undefined }, { title: 'T', back: '戻る', grow: 'grow', ms: 420, from: undefined, behind: true, shrinks: true, gone: true, message: '<b>hi Undo', ran: 1, empty: '' });
  assert.ok(parseFloat(got.from) > 600, `grows out of the tile, not from ${got.from}`);
  // The phone's own swipe already moved the picture: gone at once, no second movement.
  await page.keyboard.press('Escape'); await waitTrail(page, '');
  await openWho(page);
  assert.equal(await page.evaluate(() => { dispatchEvent(new PopStateEvent('popstate', { state: { trail: [] }, hasUAVisualTransition: true })); return document.querySelectorAll('.layer').length; }), 0);
  await page.reload(); await started(page);
  await waitTrail(page, '');
  await openList(page);
  const slide = await page.evaluate(() => { document.querySelector('[data-at=plan]').click(); const i = document.querySelector('.seg i'); return { moving: i.getAnimations().length, at: i.parentElement.style.getPropertyValue('--at') }; });
  assert.deepEqual(slide, { moving: 1, at: '1' });
  const edges = () => page.evaluate(() => { const s = document.querySelector('.side').style; return [s.getPropertyValue('--fade-l'), s.getPropertyValue('--fade-r')]; });
  assert.deepEqual(await edges(), ['0px', '28px']);
  await page.evaluate(() => { document.querySelector('.side').scrollLeft = 9999; });
  await page.waitForFunction(() => document.querySelector('.side').style.getPropertyValue('--fade-r') === '0px');
  assert.equal((await edges())[0], '28px');
});

check('Offline: after one visit the app, its icons and its letters are there without a network', ['index.html', '/\\/\\/fonts\\./', '/nothing/'], async o => {
  // Letters still on their way when the worker takes over were saved by nobody: slow them down so that always happens.
  const page = await o({ real: true, answer: async r => { if (r.url().includes('.woff2') && !r.serviceWorker()) await new Promise(ok => setTimeout(ok, 1500)); } });
  const savedFonts = () => page.evaluate(async () => { const n = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes('//fonts.')) n.push(r.url); return n; });
  await page.waitForFunction(() => document.fonts.status === 'loaded' && performance.getEntriesByType('resource').filter(r => r.name.includes('.woff2')).length > 5, null, { timeout: 20000 }); // the real network
  const used = await page.evaluate(() => new Set(performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('//fonts.'))).size);
  for (let i = 0; i < 60 && (await savedFonts()).length < used; i++) await new Promise(r => setTimeout(r, 100));
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#t-map-btn')?.textContent.includes('24'));
  await openList(page);
  assert.ok(await page.locator('#panel .row').count() > 0); // the real clock: how many depends on the hour
  assert.ok(await page.locator('#search-btn svg path').count() > 0);
  await page.waitForFunction(() => ['Nunito', 'Zen Maru Gothic'].every(n => [...document.fonts].some(f => f.status === 'loaded' && f.family.includes(n))));
});

// ---------- Home (part 2) ----------
const figures = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.tile:not(#t-map)')].map(e => [e.id || e.dataset.chain, e.innerText.replace(/\s+/g, ' ')])));
const rowsOf = page => page.locator('#panel .row').evaluateAll(l => l.map(e => ({ name: e.querySelector('b').innerText, price: e.querySelector('.rr-price').innerText.split('/')[0].replace(/[円\s]/g, '') })));
const flat = s => s.replace(/[円\s]/g, '');

check('F3 F7 F36 tiles: the same prices, marks and order as the list', ['app.js', 'ranked.slice(1, 3)', 'ranked.slice(2, 4)'], async o => {
  const page = await o(), t = await figures(page);
  assert.match(t['t-now'], /1名・学生会員/);
  const next = await page.locator('.next > span').evaluateAll(l => l.map(e => ({ name: e.querySelector('.name').innerText, price: e.innerText.split('\n').slice(2).join('').replace(/\s/g, '') })));
  const best = { name: await text(page, '#t-now .shop-line .name'), price: flat(await text(page, '.huge') + await text(page, '#t-now .shop-line .d1')) };
  const free = { name: await text(page, '#t-free .name'), price: flat(await text(page, '#t-free .mid') + await text(page, '#t-free .d1')) };
  await page.click('#t-free');
  assert.deepEqual((await rowsOf(page))[0], free);
  await page.click('[data-mode="30min"]');
  assert.deepEqual((await rowsOf(page)).slice(0, 3), [best, ...next]);
  await page.goBack(); await waitTrail(page, '');
  await page.click('.ch[data-chain="jankara"]');
  assert.equal(`${(await rowsOf(page))[0].price}〜`, await page.locator('.ch[data-chain="jankara"] .from').innerText());
});

check('F7 each tile opens its own thing, and Back returns to it', ['app.js', "openList({ mode: '30min', brand })", "openList({ mode: '30min', brand: null })"], async o => {
  const page = await o();
  assert.equal(await text(page, '#t-map-btn'), '地図 24店');
  const list = () => page.evaluate(() => [...document.querySelectorAll('#panel .cmp-head [aria-pressed=true]')].map(b => b.innerText.replace(/\s+/g, ' ')).join(' | '));
  for (const [tile, trail, chosen] of [['#t-now', 'who'], ['#t-map-btn', 'map'], ['#t-free', 'compare', /^いま 18:50 \| フリータイム · \d+店 \| 全て \d+$/], ['#t-plan', 'plan'],
    ['.ch[data-chain="jankara"]', 'compare', /^いま 18:50 \| 30分 · \d+店 \| ジ ?ジャンカラ 13$/], ['.ch[data-chain="karaokekan"]', 'compare', /\| 館 ?カラオケ館 0$/]]) {
    await page.click(tile);
    await waitTrail(page, trail);
    if (chosen) assert.match(await list(), chosen);
    await page.goBack();
    await waitTrail(page, '');
    assert.ok(await page.evaluate(q => document.activeElement === document.querySelector(q), tile), `focus back on ${tile}`);
  }
  await page.click('#t-free'); await page.click('[data-at=plan]'); await page.goBack(); await waitTrail(page, '');
  await page.click('#t-free');
  assert.match(await list(), /^いま 18:50/, 'a tile always starts at now');
});

check('F1 F2 search and filter: open and close, the count on the button', ['app.js', "active ? `<span class=\"count\">", "false ? `<span class=\"count\">"], async o => {
  const page = await o();
  for (const [b, type] of [['#search-btn', 'search'], ['#filter-btn', 'filters']]) {
    await page.click(b); await waitTrail(page, type);
    await page.click(b); await waitTrail(page, '');
    assert.equal(await panelOpen(page), false);
  }
  assert.equal(await page.getAttribute('#filter-btn', 'aria-label'), '絞り込み');
  await page.click('#filter-btn'); await page.click('[data-brand="jankara"]'); await page.click('[data-machine="DAM"]'); await page.click('[data-done]');
  await waitTrail(page, '');
  assert.equal(await text(page, '#filter-btn'), '2');
  assert.equal(await page.getAttribute('#filter-btn', 'aria-label'), '絞り込み（2）');
  assert.ok(await page.locator('.ch[data-chain="bigecho"]').isDisabled(), 'a chain with no shop is off');
  assert.equal(await text(page, '#area-name'), '大阪市中央区', 'the name does not follow the filters');
});

check('F5 F6 plan tile: time, then shop, time and total; × is on the plan', ['app.js', 'if (b.dataset.clear !== undefined)', 'if (false)'], async o => {
  const empty = await o();
  assert.match((await figures(empty))['t-plan'], /^プラン 今日 19:00〜 2時間 店を選ぶと合計が出ます$/);
  for (const key of ['Enter', ' ']) { await empty.focus('#t-plan'); await empty.keyboard.press(key); await waitTrail(empty, 'plan'); await empty.goBack(); await waitTrail(empty, ''); }
  const page = await o({ saved: PLAN('jankara-222') });
  assert.match((await figures(page))['t-plan'], /^プラン 約[\d,]+円 ジ \S+ 今日 20:00〜 2時間$/);
  const total = flat(await text(page, '#t-plan .mid'));
  await page.click('#t-plan');
  assert.equal(flat(await text(page, '#panel .total')), total);
  await page.click('[data-clear]');
  assert.match(await text(page, '#panel'), /店舗が未選択です/);
  assert.equal(JSON.parse(await saved(page, 'plan')).shopId, null);
  assert.match((await figures(page))['t-plan'], /店を選ぶと合計が出ます/);
  const bare = await o({ saved: PLAN('bigecho-0652') }); // a shop without prices
  assert.match((await figures(bare))['t-plan'], /料金を確認/);
});

check('F21 people from 1 to 2 and type to 一般 change every tile behind the sheet', ['app.js', "me.customer = b.dataset.customer;\n  else return false;", "me.customer;\n  else return false;"], async o => {
  const page = await o({ saved: PLAN('jankara-222') }), before = await figures(page), area = await text(page, '#t-map-btn');
  await openWho(page);
  await page.click(`${WHO} [data-count="1"]`);
  const two = await figures(page);
  await page.click(`${WHO} [data-customer="general"]`);
  const general = await figures(page);
  assert.notEqual(two['t-plan'], before['t-plan']);
  for (const k of ['t-now', 't-free', 't-plan', 'jankara', 'manekineko']) assert.notEqual(general[k], two[k], k);
  assert.equal(await text(page, '#t-map-btn'), area);
});

check('F17 the same shops as the old app, worked out from the map page, and nothing saved by a start', ['app.js', "y: $('map-wrap').clientHeight", "y: $('t-map').clientHeight"], async o => {
  for (const [lat, lng, zoom] of [[34.6695, 135.5015, 15], [34.6664, 135.5010, 16], [34.7000, 135.4980, 13]]) {
    const view = JSON.stringify({ center: { lat, lng }, zoom }), page = await o({ saved: { 'kmap.view': view } });
    const [n, most, least] = await page.evaluate(async ([lat, lng, zoom]) => {
      const { boundsAt, inBounds } = await import('./geo.js'), shops = await (await fetch('data/shops.json')).json();
      const inside = y => shops.filter(s => inBounds(boundsAt({ lat, lng }, zoom, { x: 359, y }), s)).length; // the old map was 359 × 676
      return [+document.querySelector('#t-map-btn').innerText.match(/\d+/)[0], inside(676 + 80), inside(676)];
    }, [lat, lng, zoom]);
    assert.ok(least > 5 && n >= least && n <= most, `${n} shops, the old app ${least}`);
    assert.equal(await saved(page, 'view'), view);
  }
  const page = await o();
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ['kmap.seen'], 'a start saves nothing');
  assert.equal(await text(page, '#area-name'), '大阪市中央区');
  await page.click('#t-map-btn');
  await waitTrail(page, 'map');
  assert.equal(await page.locator('#area-btn').isVisible(), false);
  await page.waitForTimeout(500); await page.clock.runFor(1000);
  const m = await page.locator('#map').boundingBox();
  await page.mouse.move(m.x + 180, m.y + 200); await page.mouse.down(); await page.mouse.move(m.x + 180, m.y + 500, { steps: 6 }); await page.mouse.up();
  await page.clock.runFor(1000);
  await page.locator('#area-btn').waitFor();
  assert.equal(await saved(page, 'view'), null, 'moving alone saves nothing');
  await page.click('#area-btn');
  const v = JSON.parse(await saved(page, 'view'));
  assert.ok(v.center.lat > 34.67 && v.zoom === 15, JSON.stringify(v));
  const there = await text(page, '#map-title');
  assert.notEqual(there, '地図 24店');
  await page.reload(); await started(page);
  assert.equal(await text(page, '#t-map-btn'), there);
});

check('One map: in the tile, on the map page, beside the board; © stays, no touch in the tile', ['app.js', '  mapBox.inert = tile;\n', ''], async o => {
  const page = await o(), where = () => page.evaluate(() => ({ in: document.querySelector('#map').parentElement.id, maps: document.querySelectorAll('.leaflet-container').length, inert: document.querySelector('#map').inert, area: !document.querySelector('#area-btn').hidden,
    fits: document.querySelector('#map').clientHeight === document.querySelector('#map').parentElement.clientHeight }));
  const osm = () => page.locator('.leaflet-control-attribution a[href*="openstreetmap.org/copyright"]').isVisible();
  assert.deepEqual(await where(), { in: 't-map', maps: 1, inert: true, area: false, fits: true });
  assert.ok(await osm(), '© OpenStreetMap in the tile');
  assert.equal(await page.locator('.leaflet-control-zoom').isVisible(), false);
  for (let i = 0; i < 2; i++) {
    await page.click('#t-map-btn');
    await waitTrail(page, 'map');
    assert.deepEqual(await where(), { in: 'map-wrap', maps: 1, inert: false, area: false, fits: true });
    assert.ok(await osm());
    assert.equal(await page.evaluate(() => document.activeElement.id), 'map-title');
    await page.click('#map-back');
    await page.waitForFunction(() => document.querySelector('#map').parentElement.id === 't-map');
  }
  await page.clock.runFor(2000);
  assert.deepEqual(await where(), { in: 't-map', maps: 1, inert: true, area: false, fits: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelector('#map').parentElement.id === 'map-wrap');
  const box = await page.locator('#map').boundingBox();
  assert.ok(box.x === 400 && box.width > 800, JSON.stringify(box));
  assert.equal(await page.locator('#t-map').isVisible(), false, 'no map tile beside the map');
  await openList(page);
  assert.deepEqual(await page.locator('#panel').evaluate(e => [e.offsetLeft, e.offsetWidth]), [0, 400]);
});

check('Minute clock: the board keeps the focus, an opened pin group stays open', ['app.js', 'if (now !== drawn)', 'if (true)'], async o => {
  const page = await o({ saved: { 'kmap.view': '{"center":{"lat":34.6664,"lng":135.5010},"zoom":19}' } });
  await page.focus('#t-free');
  await page.clock.fastForward('01:00');
  assert.equal(await page.evaluate(() => document.activeElement.id), 't-free');
  await page.click('#t-map-btn');
  await page.evaluate(() => { const m = L.marker; window.kept = document.querySelector('.leaflet-marker-icon') ?? document.querySelector('.leaflet-marker-pane'); });
  const same = () => page.evaluate(() => kept.isConnected);
  assert.ok(await page.locator('.leaflet-marker-icon').count() > 0, 'pins in view');
  await page.clock.fastForward('02:00');
  assert.ok(await same(), 'the pins were not drawn again');
});

check('F15 walking times on the tiles after 現在地', ['app.js', "    map?.me(userPos);\n    renderHome();\n", "    map?.me(userPos);\n"], async o => {
  const page = await o();
  assert.doesNotMatch(await text(page, '#t-now'), /徒歩/);
  await page.click('#t-map-btn'); await page.click('#loc-btn');
  await page.waitForFunction(() => document.querySelector('.me-dot'));
  await page.click('#map-back');
  assert.match(await text(page, '#t-now'), /徒歩約\d+分/);
  assert.match(await text(page, '#t-free'), /徒歩約\d+分/);
});

check('E1 first start: language and who, one button; asked once, saves only that it was seen', ['app.js', 'if (isNew) askFirst();', ''], async o => {
  const page = await o({ saved: {} }), keys = () => page.evaluate(() => Object.keys(localStorage).sort());
  assert.deepEqual(await keys(), []);
  const box = page.locator(LAYER);
  assert.deepEqual([await box.locator('h2').innerText(), await box.locator('[data-lang]').count(), await box.locator('[data-customer]').count(), await box.locator('.main').innerText()], ['K-map', 3, 5, 'いまの料金を見る']);
  await page.keyboard.press('Escape'); await page.click(`${LAYER} .veil`, { position: { x: 50, y: 20 } });
  assert.equal(await box.count(), 1, 'only the button closes it');
  assert.equal(await box.locator('header button').count(), 0, 'no ×');
  await page.click(`${LAYER} [data-start]`);
  await page.waitForFunction(() => !document.querySelector('.layer'));
  assert.deepEqual(await keys(), ['kmap.seen']);
  await page.reload(); await started(page);
  assert.equal(await box.count(), 0);
  const other = await o({ saved: {} }), price = await text(other, '#t-now');
  await other.click(`${LAYER} [data-lang="en"]`); await other.click(`${LAYER} [data-count="1"]`); await other.click(`${LAYER} [data-customer="general"]`);
  assert.equal(await text(other, `${LAYER} .main`), "See today's prices");
  assert.notEqual(await text(other, '#t-now'), price, 'the board behind it follows');
  assert.equal(await saved(other, 'identity'), '{"count":2,"customer":"general"}');
});

check('F4 F22 settings: language and theme act at once, saved only when tapped', ['app.js', 'saveTheme(document.documentElement.dataset.theme = b.dataset.pick)', '(document.documentElement.dataset.theme = b.dataset.pick)'], async o => {
  const page = await o(), colour = () => page.evaluate(() => getComputedStyle(document.querySelector('.deep')).backgroundColor), blue = await colour();
  await page.click('#settings-btn');
  assert.equal(await text(page, `${LAYER} [data-pick][aria-pressed=true]`), '青');
  assert.equal(new Set(await page.locator('.swatch').evaluateAll(l => l.map(e => getComputedStyle(e).backgroundColor))).size, 5);
  assert.deepEqual([await saved(page, 'theme'), await saved(page, 'lang')], [null, null]);
  await page.click('[data-pick="violet"]');
  const violet = await colour();
  assert.notEqual(violet, blue);
  await page.click('[data-lang="en"]');
  assert.equal(await text(page, `${LAYER} h2`), 'Settings', 'stays open, in the new language');
  assert.deepEqual([await saved(page, 'theme'), await saved(page, 'lang')], ['violet', 'en']);
  await page.reload(); await started(page);
  assert.equal(await colour(), violet);
  await page.click('#settings-btn'); await page.click('[data-pick="blue"]');
  assert.equal(await colour(), blue);
});

check('E3 E4 tiles say why they are empty, and the list too', ['app.js', "inArea.length ? [t('条件に", "true ? [t('条件に"], async o => {
  const sea = await o({ saved: { 'kmap.view': '{"center":{"lat":30,"lng":140},"zoom":15}' } }), t = await figures(sea);
  assert.match(t['t-now'], /この範囲に店舗がありません 地図を動かして「このエリアで検索」を押してください。/);
  assert.match(t['t-free'], /受付できるものなし/);
  assert.equal(t.jankara.replace(/\s/g, ''), 'ジ–0店');
  assert.equal(await text(sea, '#area-name'), 'K-map');
  assert.equal(await sea.locator('.ch:disabled').count(), 4);
  await sea.click('#t-free');
  assert.match(await text(sea, '#panel .empty'), /この範囲に店舗がありません/);
  const none = await o();
  await none.click('#filter-btn'); await none.click('[data-brand="karaokekan"]'); await none.click('[data-cap="200"]'); await none.keyboard.press('Escape');
  await waitTrail(none, '');
  assert.match((await figures(none))['t-now'], /条件に合う店舗がありません。/);
  await none.click('#t-free');
  assert.match(await text(none, '#panel .empty'), /条件に合う店舗がありません。/);
  const closed = await o();
  await closed.click('#filter-btn'); await closed.click('[data-brand="karaokekan"]'); await closed.keyboard.press('Escape'); // one shop, without a price now
  await waitTrail(closed, '');
  const c = await figures(closed);
  assert.match(c['t-now'], /いま使えるこのプランの料金がありません。/);
  assert.equal(c.karaokekan.replace(/\s/g, ''), '館–1店');
});

const DATA = /data\/(shops|holidays)\.json/;
check('E15 loading: grey shapes from the page itself, only after 0.3 s', ['style.css', 'appear .2s .3s backwards, shine', 'shine'], async o => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    let go; const gate = new Promise(r => (go = r));
    const page = await o({ ready: false, context: { reducedMotion }, answer: async r => { if (DATA.test(r.url())) await gate; } });
    const s = await page.evaluate(() => { const e = [...document.querySelectorAll('.tile')], c = getComputedStyle(e[0]); return { n: e.length, name: c.animationName, delay: c.animationDelay, tall: e.every(x => x.offsetHeight > 40), inert: document.querySelector('#home').inert }; });
    assert.ok(s.n === 8 && s.tall && s.inert && s.name.startsWith('appear') && s.delay.startsWith('0.3s'), JSON.stringify(s));
    go();
    await started(page);
    assert.equal(await page.evaluate(() => document.querySelector('#home').inert), false);
  }
});

check('E15 the shop data does not load: said so, with a button that tries again', ['app.js', 'if (!r.ok) throw new Error(r.status);', ''], async o => {
  for (const [what, file, bad] of [['404', /shops\.json/, { status: 404, body: '[{"id":"x"}]' }], ['half a file', /shops\.json/, { status: 200, body: '[{"id":"jankara-1","na' }], ['no connection', /shops\.json/, 'none'], ['no holidays', /holidays\.json/, { status: 404, body: '{}' }]]) {
    let broken = true;
    const page = await o({ ready: false, answer: r => broken && file.test(r.url()) && bad });
    await page.waitForSelector('#fail .main').catch(() => assert.fail(`${what}: no message`));
    assert.match(await text(page, '#fail'), /データを読み込めませんでした[\s\S]*通信を確認して、もう一度お試しください。/);
    assert.equal(await page.locator('#home').isVisible(), false);
    await page.click('#fail .main'); // still broken
    await page.waitForSelector('#fail .main');
    broken = false;
    await page.click('#fail .main');
    await started(page);
    assert.equal(await text(page, '#t-map-btn'), '地図 24店', what);
    assert.equal(await page.locator('#fail').isVisible(), false);
  }
});

check('E15 only the map library fails: everything else works, and the map\'s place says so', ['app.js', 'window.L ? makeMap() : null', 'makeMap()'], async o => {
  const page = await o({ answer: r => /leaflet.*\.js/.test(r.url()) && 'none' });
  assert.match(await text(page, '#t-map .no-map'), /地図を読み込めませんでした/);
  assert.equal(await text(page, '#t-map-btn'), '地図 24店');
  await page.click('#t-map-btn'); await page.click('#loc-btn');
  await page.click('#map-back'); await waitTrail(page, '');
  assert.match(await text(page, '#t-now'), /徒歩約/);
  await openList(page);
  assert.ok(await page.locator('#panel .row').count() > 10);
  await page.locator('#panel .row').first().click(); await waitTrail(page, 'compare > card');
  await page.click('[data-choose]'); await page.click('#toast button'); await waitTrail(page, 'compare > card > plan');
  assert.match(await text(page, '#panel .total'), /円/);
  await page.click('#panel [data-home]'); await waitTrail(page, '');
  await page.click('#search-btn'); await page.fill('.search-input', '難波'); await page.locator('.search-results .row').first().click();
  await waitTrail(page, 'search > card');
});

check('geo.js: the area is the one Leaflet reports', ['geo.js', 'size.y / 2', 'size.y / 3'], async o => {
  const page = await o();
  const rows = await page.evaluate(async () => {
    const { boundsAt } = await import('./geo.js'), out = [];
    for (const [w, h, lat, lng, z] of [[359, 676, 34.6695, 135.5015, 15], [320, 400, 43.06, 141.35, 13], [900, 700, 26.21, 127.68, 17]]) {
      const box = document.createElement('div'); box.style.cssText = `position:fixed;width:${w}px;height:${h}px`; document.body.append(box);
      const m = L.map(box, { zoomControl: false }).setView([lat, lng], z), a = m.getBounds(), b = boundsAt({ lat, lng }, z, { x: w, y: h }), px = 360 / (256 * 2 ** z);
      out.push(Math.max(...[[a.getSouth(), b.south], [a.getNorth(), b.north], [a.getWest(), b.west], [a.getEast(), b.east]].map(([p, q]) => Math.abs(p - q) / px)));
      m.remove(); box.remove();
    }
    return out;
  });
  for (const px of rows) assert.ok(px <= 1.5, `off by ${px} px`);
});

// Nothing sticks out sideways, everything to tap is 44 px, inputs are 16 px. The map's credit link is exempt (inline text).
const measure = page => page.evaluate(() => {
  const bad = [], name = e => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${e.className} "${(e.innerText || e.ariaLabel || '').slice(0, 20)}"`;
  const home = document.querySelector('#home');
  if (home.scrollHeight > home.clientHeight) bad.push(`home is ${home.scrollHeight} px tall in ${home.clientHeight}`);
  for (const tile of document.querySelectorAll('#board .tile:not(#t-map)')) { // whole inside its tile; only a shop's name may be shortened, never to a few letters
    const t = tile.getBoundingClientRect();
    if (!t.width) continue;
    if (tile.scrollHeight > tile.clientHeight + 1) bad.push(`${name(tile)} is cut at the foot`);
    for (const e of tile.querySelectorAll('span, b, sup')) { const b = e.getBoundingClientRect(); if (b.width && !e.closest('.name') && (b.left < t.left || b.right > t.right + .5 || b.bottom > t.bottom + .5)) bad.push(`${name(e)} sticks out of ${tile.id || 'its chain tile'}`); }
    for (const e of tile.querySelectorAll('.name')) if (e.clientWidth && e.clientWidth < 48 && e.scrollWidth > e.clientWidth) bad.push(`${name(e)} has only ${e.clientWidth} px`);
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} px wide`);
  for (const e of document.querySelectorAll('#panel-body, [role=dialog] *')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'auto' && !e.matches('.chip-row, .chips-toggle')) bad.push(`${name(e)} scrolls sideways`);
  for (const e of document.querySelectorAll('button, a[href], input, summary, [role=button]')) {
    const b = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!b.width || s.visibility === 'hidden' || e.closest('.leaflet-control-attribution, [hidden], [inert]') || s.display === 'inline') continue;
    if (b.width < 43.5 || b.height < 43.5) bad.push(`${name(e)} is ${Math.round(b.width)} × ${Math.round(b.height)}`);
    if (e.matches('input') && parseFloat(s.fontSize) < 16) bad.push(`${name(e)} text is ${s.fontSize}`);
  }
  return bad;
});
const SCREENS = { home: null, map: p => p.click('#t-map-btn'), compare: openList, plan: p => p.click('#t-plan'), filters: p => p.click('#filter-btn'),
  search: p => p.click('#search-btn'), who: openWho, settings: p => p.click('#settings-btn'),
  card: async p => { await openList(p); await p.locator('.row').first().click(); } };
for (const [w, h] of [[375, 812], [360, 640], [320, 568]]) for (const lang of ['ja', 'en', 'zh-Hant'])
  check(`Layout ${w} × ${h} ${lang}: no sideways scroll, 44 px to tap, 16 px inputs`, ['style.css', '--tap: 44px', '--tap: 40px'], async o => {
    const page = await o({ size: [w, h], saved: { ...PLAN('jankara-255', { date: '2026-12-26', mode: h === 640 ? 'time' : 'free' }), 'kmap.lang': lang, 'kmap.identity': `{"count":${h === 640 ? 20 : 1},"customer":"student_member"}` } }), bad = []; // the longest shop name, a plan on another day
    for (const [k, go] of Object.entries(SCREENS)) {
      if (go) { await page.reload(); await started(page); await go(page); }
      for (const b of await measure(page)) bad.push(`${k}: ${b}`);
    }
    assert.deepEqual([...new Set(bad)], []);
  });

// Contrast of every text on screen, and of every named pair, from the browser's own computed colours: 4.5 or more.
const contrasts = page => page.evaluate(() => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const paint = layers => { ctx.clearRect(0, 0, 1, 1); for (const c of layers) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data]; };
  const light = ([r, g, b]) => [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const ratio = (layers, colour) => { const a = light(paint(layers)), b = light(paint([...layers, colour])); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
  const out = [], probe = document.createElement('i'); document.body.append(probe);
  const named = v => { probe.style.color = v.startsWith('--') ? `var(${v})` : v; return getComputedStyle(probe).color; };
  for (const [fg, ...bgs] of [['--ink', '--ground'], ['--ink', '--surface'], ['--ink', '--ground', '--tint'], ['--ink', '--surface', '--soft'], ['--muted', '--ground'], ['--muted', '--surface'],
    ['--muted', '--ground', '--tint'], ['--muted', '--surface', '--tint'], ['--action', '--ground'], ['--action', '--surface'], ['--on-action', '--action'], ['--action-ink', '--ground', '--soft'],
    ['--action-ink', '--surface', '--soft'], ['--warn-ink', '--ground'], ['--warn-ink', '--surface'], ['--warn-ink', '--ground', '--warn-bg'], ['--warn-ink', '--surface', '--warn-bg'],
    ['--win-ink', '--win'], ['--win-muted', '--win'], ['--pin-ink', '--pin'], ['--ground', '--ink']]) out.push([ratio(bgs.map(named), named(fg)), `${fg} on ${bgs.join(' + ')}`]);
  probe.remove();
  for (const e of document.querySelectorAll('body *')) {
    if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.getClientRects().length || e.closest('script, style, :disabled, .leaflet-control-attribution')) continue;
    const layers = [];
    for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; layers.unshift(c); if (paint([c])[3] === 255) break; }
    out.push([ratio(layers, getComputedStyle(e).color), `${e.className || e.tagName} "${e.textContent.trim().slice(0, 16)}"`]);
  }
  return out;
});
const lowest = {}; // per theme, printed at the end
for (const theme of ['blue', 'teal', 'violet', 'pink', 'gray'])
  check(`Contrast ${theme}: every text at least 4.5, light and dark`, ['style.css', '--muted: oklch(.48', '--muted: oklch(.6'], async o => {
    const page = await o({ saved: { 'kmap.theme': theme, 'kmap.plan': JSON.stringify({ date: '2026-12-24', start: '20:00', mode: 'time', blocks: 4, freeKey: null, shopId: 'jankara-222' }) }, context: { reducedMotion: 'reduce' } });
    const bad = [];
    let low = 99;
    for (const [k, go] of Object.entries(SCREENS)) {
      if (go) { await page.reload(); await started(page); await go(page); }
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        for (const [r, what] of await contrasts(page)) { low = Math.min(low, r); if (r < 4.5) bad.push(`${r.toFixed(2)} ${colorScheme} ${k}: ${what}`); }
      }
    }
    lowest[theme] = low.toFixed(2);
    assert.deepEqual([...new Set(bad)], []);
  });

check('Theme: kmap.theme picks it before the first paint, an unknown one is blue', ['index.html', "localStorage.getItem('kmap.theme')", 'null'], async o => {
  const look = async theme => {
    const page = await o({ saved: theme ? { 'kmap.theme': theme } : SEEN });
    assert.equal(await saved(page, 'theme'), theme ?? null); // never written by itself
    return page.evaluate(() => getComputedStyle(document.querySelector('.deep')).backgroundColor);
  };
  const seen = [];
  for (const theme of [undefined, 'teal', 'violet', 'pink', 'gray']) seen.push(await look(theme));
  assert.equal(new Set(seen).size, 5, 'five different colours');
  assert.equal(await look('green'), seen[0]);
  assert.equal(await look('blue'), seen[0]);
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.indexOf('kmap.theme') < html.indexOf('rel="stylesheet"'), 'set before any stylesheet');
});

check('Letters: Nunito and Zen Maru Gothic, the phone\'s own font for Chinese, figures of one width', ['index.html', 'family=Nunito:wght@600;800;900&', ''], async o => {
  const page = await o();
  await page.evaluate(() => document.fonts.ready);
  const look = () => page.evaluate(() => { const s = getComputedStyle(document.body), used = f => [...document.fonts].some(x => x.family.replaceAll('"', '') === f && x.status === 'loaded');
    const w = t => { const e = document.createElement('b'); e.textContent = t; document.body.append(e); const x = e.getBoundingClientRect().width; e.remove(); return x; };
    return { family: s.fontFamily, nunito: used('Nunito'), zen: used('Zen Maru Gothic'), ones: w('1111'), eights: w('8888') }; });
  const ja = await look();
  assert.ok(ja.nunito && ja.zen, 'both fonts loaded');
  assert.equal(ja.ones, ja.eights);
  await page.click('#settings-btn'); await page.click('[data-lang="zh-Hant"]');
  const zh = await look();
  assert.match(zh.family, /^Nunito, "PingFang TC"/);
  assert.doesNotMatch(zh.family, /Zen Maru/);
});

// ---------- Run ----------
const wanted = checks.filter(c => !only.length || only.some(w => c.name.includes(w)));

async function run(c, broken) {
  if (broken) assert.ok((await readFile(join(ROOT, c.fault[0]), 'utf8')).replaceAll('\r\n', '\n').includes(c.fault[1]), `${c.name}: its fault no longer fits ${c.fault[0]}`);
  const server = await serve({ swap: FROZEN, patch: broken ? c.fault : undefined }), pages = [];
  try {
    await c.run(async opts => { const p = await open(server.url, opts); pages.push(p); return p; });
    for (const p of pages) assert.deepEqual(p.problems, []);
  } finally { await Promise.all(pages.map(p => p.context().close())); server.close(); }
}
let failed = 0, next = 0;
const began = Date.now();
try { await run({ run: o => o() }); } catch (e) { console.error(e.message); process.exit(1); } // one start first: a broken app would make every check wait
await Promise.all(Array.from({ length: Math.max(2, Math.min(8, availableParallelism() - 2)) }, async () => {
  while (next < wanted.length) {
    const c = wanted[next++];
    const error = await run(c).then(() => null, e => e);
    const caught = faults && !error && await run(c, true).then(() => null, e => e); // it must pass whole first, or "caught" proves nothing
    const good = !error && (!faults || (caught && !/no longer fits/.test(caught.message)));
    if (!good) failed++;
    const lines = (e, n) => `\n    ${e.message.split('\n').slice(0, n).join('\n    ')}`;
    console.log(`${good ? '✔' : '✖'} ${c.name}${error ? lines(error, 25) : !faults ? '' : caught ? ` — caught:${lines(caught, 1)}` : ' — fault NOT caught'}`);
  }
}));
await browser.close();
if (Object.keys(lowest).length && !faults) console.log(`Lowest contrast: ${Object.entries(lowest).map(x => x.join(' ')).join(', ')}`);
console.log(`${wanted.length - failed} of ${wanted.length} ${faults ? 'faults caught' : 'checks passed'} in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(failed ? 1 : 0);
