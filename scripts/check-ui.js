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
async function open(url, { saved = SEEN, answer, ready = true, size = [375, 812], at = '2026-12-23T18:50:00+09:00', real = false, until, context = {} } = {}) {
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
  await page.goto(url, { waitUntil: until });
  if (ready) await Promise.race([broke, started(page)]);
  return page;
}
const started = page => page.waitForFunction(() => document.querySelector('#home') && !document.querySelector('#home').matches('.loading') && document.querySelector('.leaflet-container, .no-map')); // the map comes a moment after the shops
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
    assert.equal(await text(page, '#map-title'), title);
    assert.deepEqual(await page.locator('.row b').allInnerTexts(), names);
    assert.equal(await page.evaluate(() => document.documentElement.lang), k);
    assert.equal(await text(page, `${LANG} [data-lang][aria-pressed=true]`), own);
    await page.keyboard.press('Escape');
    await waitTrail(page, 'map');
  }
  assert.equal(await saved(page, 'lang'), 'zh-Hant');
  await page.reload();
  await started(page);
  assert.match(await text(page, '#t-map-btn'), /地圖 24家/);
});

check('F68 marks: ＊ † +1D beside the price, each explained', ['app.js', "m.drink && t('+1D", "false && t('+1D"], async o => {
  const page = await o();
  await openList(page);
  const prices = (await page.locator('.rr-price').allInnerTexts()).join(' '), open = page.click('#list-info'), notes = (await open, await text(page, `${LAYER} ul.notes`));
  for (const [mark, words] of [['＊', '＊1名料金の記載なし'], ['†', '†学生会員の料金がない店舗は'], ['+1D', '+1D：ドリンク1杯の注文']]) {
    assert.ok(prices.includes(mark), `${mark} beside a price`);
    assert.ok(notes.includes(words), `${mark} explained`);
  }
});

check('F71 prices follow the clock without a tap', ['app.js', 'setInterval(refresh, 60_000)', ''], async o => {
  const page = await o();
  await openList(page);
  const list = () => page.locator('#list').innerText(), before = await list();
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

// What is open, as the browser's history remembers it: "map > card".
const trail = page => page.evaluate(() => (history.state?.trail ?? []).map(v => v.type).join(' > '));
const waitTrail = (page, want) => page.waitForFunction(w => (history.state?.trail ?? []).map(v => v.type).join(' > ') === w, want).catch(async () => assert.equal(await trail(page), want));
const panelOpen = async page => await page.locator(LAYER).count() > 0;

check('Back: ←, Escape and Back are the same one step, and the list is where it was', ['app.js', 'back ? top.scroll ?? 0 : 0', '0'], async o => {
  const page = await o();
  const scroll = () => page.evaluate(() => document.querySelector('#list-body').scrollTop);
  for (const back of [() => page.click('#shop-back'), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await openList(page);
    assert.equal(await scroll(), 0, 'a new opening starts at the top');
    await page.locator('#list .row').nth(12).click();
    await waitTrail(page, 'map > card');
    assert.equal(await page.getAttribute('#shop-back', 'aria-label'), '比較に戻る');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'shop-name', 'the title has the focus');
    await back();
    await waitTrail(page, 'map');
    assert.ok(await scroll() > 100, 'the list is where it was');
    assert.ok(await page.evaluate(() => document.activeElement.matches('.row')), 'the focus is on the row again');
    await page.goBack();
    await waitTrail(page, '');
    assert.equal(await panelOpen(page), false);
  }
  await openList(page); // a shop is where it was, too
  await page.locator('#list .row').nth(12).click(); await waitTrail(page, 'map > card');
  await page.click('[data-choose]');
  await page.evaluate(() => { document.querySelector('#shop-body').scrollTop = 120; });
  await page.click('#toast button'); await waitTrail(page, 'map > card > plan');
  await page.goBack(); await waitTrail(page, 'map > card');
  assert.equal(await page.evaluate(() => document.querySelector('#shop-body').scrollTop), 120);
  await page.goBack(); await waitTrail(page, 'map'); await page.goBack(); await waitTrail(page, '');
  await page.click('#search-btn'); await page.fill('.search-input', '店'); await settle(page); // a panel is where it was, too (a click on a row that still moves would scroll it)
  await page.evaluate(() => { document.querySelector('.layer-body').scrollTop = 300; });
  await page.locator('.search-results .row').nth(8).click(); await waitTrail(page, 'search > card');
  await page.click('#shop-back'); await waitTrail(page, 'search');
  assert.equal(await page.evaluate(() => document.querySelector('.layer:not(.leaving) .layer-body').scrollTop), 300);
  await page.goBack(); await waitTrail(page, '');
  await page.keyboard.press('Escape'); // nothing open: stays in the app
  assert.equal(await text(page, WHO_NOW), '1名・学生会員');
  await page.goBack(); // at home Back leaves the app
  assert.ok(!page.url().startsWith('http'), page.url());
});

check('Back: every panel is one step; × closes all; the empty map too', ['ui.js', "write('pushState')", "write('replaceState')"], async o => {
  const page = await o(), length = () => page.evaluate(() => history.length), before = await length();
  for (const [button, type] of [['#t-free', 'map'], ['#t-plan', 'plan'], ['#filter-btn', 'filters'], ['#search-btn', 'search'], ['#t-now', 'who'], ['#settings-btn', 'settings'], ['#t-map-btn', 'map']]) {
    await page.click(button);
    await waitTrail(page, type);
    assert.equal(await length(), before + 1);
    await page.goBack();
    await waitTrail(page, '');
    assert.equal(await page.locator(LAYER).count(), 0, type);
  }
  await openList(page);
  await page.locator('.leaflet-marker-icon .pin:not(.group)').first().dispatchEvent('click');
  await waitTrail(page, 'map > card');
  await page.click('#map', { position: { x: 90, y: 150 } }); // the strip's empty map: nothing goes
  await page.waitForTimeout(200);
  await waitTrail(page, 'map > card');
  await page.click('#shop-back'); await waitTrail(page, 'map');
  await page.locator('#list .row').first().click();
  await waitTrail(page, 'map > card');
  await page.click('[data-choose]'); await page.click('#toast button'); await waitTrail(page, 'map > card > plan');
  await page.click('#plan-back');
  await waitTrail(page, 'map > card');
  await page.click('#shop-back'); await waitTrail(page, 'map');
  await page.click('#map-back');
  await waitTrail(page, '');
});

check('Back: two quick taps open one, to and fro does not pile up, a reload starts at home', ['ui.js', 'if (at >= 0) {', 'if (false) {'], async o => {
  const page = await o();
  await openList(page);
  await page.evaluate(() => { const b = document.querySelector('.row'); b.click(); b.click(); });
  await waitTrail(page, 'map > card');
  for (const [button, want] of [['#filter-btn', 'map > card > filters'], ['#t-free', 'map'], ['#filter-btn', 'map > filters'], ['#t-free', 'map'], ['#t-plan', 'map > plan']]) {
    await page.locator(button).dispatchEvent('click'); // the sheet covers the foot buttons
    await waitTrail(page, want);
  }
  await page.locator('[data-compare-plan]').click(); // the comparison is open already: back to it, at the plan's time
  await waitTrail(page, 'map');
  assert.match(await text(page, '#map-title'), /12\/23.*の最安/);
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
  const before = await page.locator('#list').innerText();
  await page.locator('#t-now').dispatchEvent('click'); // behind the list
  await page.click(`${LAYER} [data-customer="general"]`);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.customer), 'general', 'the focus stays on the pressed chip');
  await page.keyboard.press('Escape');
  await waitTrail(page, 'map');
  assert.notEqual(await page.locator('#list').innerText(), before);
});

check('Redraw: the minute clock keeps scroll, focus, the open fold and the chip row', ['ui.js', 'if (folds[i]) d.open = true;', ''], async o => {
  const page = await o({ saved: { 'kmap.lang': 'en' }, size: [320, 812] });
  await openList(page);
  await page.click('#list .fold summary');
  const state = () => page.evaluate(() => { const p = document.querySelector('#list-body'); return { top: p.scrollTop, side: document.querySelector('#chains .side').scrollLeft, open: p.querySelector('.fold').open, focus: document.activeElement.dataset.id }; });
  await page.evaluate(() => { const p = document.querySelector('#list-body'); document.querySelector('#chains .side').scrollLeft = 40; p.scrollTop = 300; p.querySelectorAll('.row')[6].focus({ preventScroll: true }); });
  const before = await state(), clock = await text(page, '[data-at=now]');
  assert.ok(before.top === 300 && before.side === 40 && before.open && before.focus, JSON.stringify(before));
  await page.clock.fastForward('02:00');
  await page.waitForFunction(c => document.querySelector('[data-at=now]').innerText !== c, clock);
  assert.deepEqual(await state(), before);
});

check('Pieces: small sheet, message with a button, sliding marker, fading edge', ['ui.js', 'if (still) return el.remove();', ''], async o => {
  const page = await o();
  const got = await page.evaluate(async () => {
    const ui = await import('./ui.js'), out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    const el = ui.openLayer('small', () => ({ title: 'T', body: ui.emptyState('E') + ui.warnLine('W') + ui.listRow({ attrs: '', title: 'R' }), foot: ui.mainButton('M') }));
    const box = el.querySelector('.pop'), a = box.getAnimations()[0];
    Object.assign(out, { title: document.activeElement.textContent, back: el.querySelector('header .ib').ariaLabel, rises: a.animationName, ms: a.effect.getTiming().duration, behind: document.querySelector('#home').inert });
    ui.closeLayer(el); out.sinks = el.isConnected; await wait(600); out.gone = !el.isConnected;
    let ran = 0; ui.say('<b>hi', { label: 'Undo', run: () => ran++ });
    out.message = document.querySelector('#toast').innerText.replace(/\s+/g, ' '); document.querySelector('#toast button').click(); out.ran = ran; out.empty = document.querySelector('#toast').innerHTML;
    return out;
  });
  assert.deepEqual(got, { title: 'T', back: '閉じる', rises: 'rise', ms: 340, behind: true, sinks: true, gone: true, message: '<b>hi Undo', ran: 1, empty: '' });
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

check('F73 Offline: can be installed; after one visit the app, its icons and its letters are there without a network', ['index.html', '/\\/\\/fonts\\./', '/nothing/'], async o => {
  // Letters still on their way when the worker takes over were saved by nobody: slow them down so that always happens.
  const page = await o({ real: true, answer: async r => { if (r.url().includes('.woff2') && !r.serviceWorker()) await new Promise(ok => setTimeout(ok, 1500)); } });
  const savedFonts = () => page.evaluate(async () => { const n = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes('//fonts.')) n.push(r.url); return n; });
  await page.waitForFunction(() => document.fonts.status === 'loaded' && performance.getEntriesByType('resource').filter(r => r.name.includes('.woff2')).length > 5, null, { timeout: 20000 }); // the real network
  const used = await page.evaluate(() => new Set(performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('//fonts.'))).size);
  for (let i = 0; i < 60 && (await savedFonts()).length < used; i++) await new Promise(r => setTimeout(r, 100));
  const chrome = await page.context().newCDPSession(page), { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map(e => e.errorId).filter(id => id !== 'in-incognito'), [], 'can be installed'); // the browser here is always a private one
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#t-map-btn')?.textContent.includes('24'));
  await openList(page);
  assert.ok(await page.locator('#list .row').count() > 0); // the real clock: how many depends on the hour
  assert.ok(await page.locator('#search-btn svg path').count() > 0);
  assert.ok(await page.locator('#map .pin.group').count() > 0, 'F73 the pins still merge, so the clustering add-on is there too');
  await page.waitForFunction(() => ['Nunito', 'Zen Maru Gothic'].every(n => [...document.fonts].some(f => f.status === 'loaded' && f.family.includes(n))));
});

// ---------- Home (part 2) ----------
const figures = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.tile:not(#t-map)')].map(e => [e.id || e.dataset.chain, e.innerText.replace(/\s+/g, ' ')])));
const rowsOf = page => page.locator('#list .row:has(.rr-price)').evaluateAll(l => l.map(e => ({ name: e.querySelector('b').innerText, price: e.querySelector('.rr-price').innerText.split('/')[0].replace(/[円\s]/g, '') })));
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
  const list = () => page.evaluate(() => [...document.querySelectorAll('#map-page :is(#when, #chains) [aria-pressed=true]')].map(b => b.innerText.replace(/\s+/g, ' ')).join(' | '));
  for (const [tile, trail, chosen] of [['#t-now', 'who'], ['#t-map-btn', 'map'], ['#t-free', 'map', /^いま 18:50 \| フリータイム \d+店 \| 全て \d+$/], ['#t-plan', 'plan'],
    ['.ch[data-chain="jankara"]', 'map', /^いま 18:50 \| 30分 \d+店 \| ジ ?ジャンカラ 13$/], ['.ch[data-chain="karaokekan"]', 'map', /\| 館 ?カラオケ館 0$/]]) {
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
    await page.click(`${LAYER} header button`); await waitTrail(page, '');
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

check('F5 F6 plan tile: time, then shop, time and total; × is on the plan', ['app.js', 'if (d.clear !== undefined) plan.shopId = null;', 'if (false) return;'], async o => {
  const empty = await o();
  assert.match((await figures(empty))['t-plan'], /^プラン 今日 19:00〜 2時間 店を選ぶと合計が出ます$/);
  for (const key of ['Enter', ' ']) { await empty.focus('#t-plan'); await empty.keyboard.press(key); await waitTrail(empty, 'plan'); await empty.goBack(); await waitTrail(empty, ''); }
  const page = await o({ saved: PLAN('jankara-222') });
  assert.match((await figures(page))['t-plan'], /^プラン 約[\d,]+円 ジ \S+ 今日 20:00〜 2時間$/);
  const total = flat(await text(page, '#t-plan .mid'));
  await page.click('#t-plan');
  assert.equal(flat(await text(page, '#plan-page .total')), total);
  await page.click('[data-clear]');
  assert.match(await text(page, '#plan-page'), /店を選ぶと合計が出ます/);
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
  await page.click('#map-back'); await waitTrail(page, '');
  const there = await text(page, '#t-map-btn');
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
  assert.deepEqual(await page.locator('#list').evaluate(e => [e.offsetLeft, e.offsetWidth, e.offsetHeight > 500]), [0, 400, true]);
});

check('Minute clock: the board keeps the focus, an opened pin group stays open', ['app.js', 'if (now !== drawn)', 'if (true)'], async o => {
  const page = await o({ saved: { 'kmap.view': '{"center":{"lat":34.6664,"lng":135.5010},"zoom":19}' } });
  await page.focus('#t-free');
  await page.clock.fastForward('01:00');
  assert.equal(await page.evaluate(() => document.activeElement.id), 't-free');
  await page.click('#t-map-btn');
  await page.clock.runFor(1000); // the tile's bubbles have gone
  await page.evaluate(() => { window.kept = document.querySelector('.leaflet-marker-icon') ?? document.querySelector('.leaflet-marker-pane'); });
  const same = () => page.evaluate(() => kept.isConnected);
  assert.ok(await page.locator('.leaflet-marker-icon').count() > 0, 'pins in view');
  await page.clock.fastForward('02:00');
  assert.ok(await same(), 'the pins were not drawn again');
});

check('F15 walking times on the tiles after 現在地', ['app.js', "    map?.me(userPos);\n    refresh();\n", "    map?.me(userPos);\n"], async o => {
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
  const page = await o(), colour = () => page.evaluate(() => getComputedStyle(document.querySelector('.deep')).backgroundColor), red = await colour();
  await page.click('#settings-btn');
  assert.equal(await text(page, `${LAYER} [data-pick][aria-pressed=true]`), '赤');
  assert.equal(new Set(await page.locator('.swatch').evaluateAll(l => l.map(e => getComputedStyle(e).backgroundColor))).size, 6);
  assert.deepEqual([await saved(page, 'theme'), await saved(page, 'lang')], [null, null]);
  await page.click('[data-pick="violet"]');
  const violet = await colour();
  assert.notEqual(violet, red);
  await page.click('[data-lang="en"]');
  assert.equal(await text(page, `${LAYER} h2`), 'Settings', 'stays open, in the new language');
  assert.deepEqual([await saved(page, 'theme'), await saved(page, 'lang')], ['violet', 'en']);
  await page.reload(); await started(page);
  assert.equal(await colour(), violet);
  await page.click('#settings-btn'); await page.click('[data-pick="red"]');
  assert.equal(await colour(), red);
});

check('E3 E4 tiles say why they are empty, and the list too', ['app.js', "inArea.length ? [t('条件に", "true ? [t('条件に"], async o => {
  const sea = await o({ saved: { 'kmap.view': '{"center":{"lat":30,"lng":140},"zoom":15}' } }), t = await figures(sea);
  assert.match(t['t-now'], /この範囲に店舗がありません 地図を動かして「このエリアで検索」を押してください。/);
  assert.match(t['t-free'], /受付できるものなし/);
  assert.equal(t.jankara.replace(/\s/g, ''), 'ジ–0店');
  assert.equal(await text(sea, '#area-name'), 'K-map');
  assert.equal(await sea.locator('.ch:disabled').count(), 4);
  await sea.click('#t-free');
  assert.match(await text(sea, '#list .empty'), /この範囲に店舗がありません/);
  const none = await o();
  await none.click('#filter-btn'); await none.click('[data-brand="karaokekan"]'); await none.click('[data-cap="200"]'); await none.keyboard.press('Escape');
  await waitTrail(none, '');
  assert.match((await figures(none))['t-now'], /条件に合う店舗がありません。/);
  await none.click('#t-free');
  assert.match(await text(none, '#list .empty'), /条件に合う店舗がありません。/);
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
    const s = await page.evaluate(() => { const e = [...document.querySelectorAll('#board .tile')], c = getComputedStyle(e[0]); return { n: e.length, name: c.animationName, delay: c.animationDelay, tall: e.every(x => x.offsetHeight > 40), inert: document.querySelector('#home').inert }; });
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

check('E15 only the map library fails: everything else works, and the map\'s place says so', ['app.js', 'if (!ok) return mapMissing();', ''], async o => {
  const page = await o({ answer: r => /leaflet.*\.js/.test(r.url()) && 'none' });
  assert.match(await text(page, '#t-map .no-map'), /地図を読み込めませんでした/);
  assert.equal(await text(page, '#t-map-btn'), '地図 24店');
  await page.click('#t-map-btn'); // no map to show: the list opens full
  await page.click('#list-grip'); await page.click('#loc-btn');
  await page.click('#map-back'); await waitTrail(page, '');
  assert.match(await text(page, '#t-now'), /徒歩約/);
  await openList(page);
  assert.ok(await page.locator('#list .row').count() > 10);
  await page.locator('#list .row').first().click(); await waitTrail(page, 'map > card');
  await page.click('[data-choose]'); await page.click('#toast button'); await waitTrail(page, 'map > card > plan');
  assert.match(await text(page, '#plan-page .total'), /円/);
  await page.click('#plan-back'); await waitTrail(page, 'map > card');
  assert.match(await text(page, '#strip .no-map'), /地図を読み込めませんでした/);
  await page.click('#shop-back'); await waitTrail(page, 'map');
  await page.click('#map-back'); await waitTrail(page, '');
  await page.click('#search-btn'); await page.fill('.search-input', '難波'); await page.locator('.search-results .row').first().click();
  await waitTrail(page, 'search > card');
});

// A server that hangs is worse than one that fails: nothing arrives and nothing is said for minutes.
const HELD = /googleapis|gstatic|cdnjs/;
check('E15 Google or cdnjs hang: the shops show at once, the map place says so after a while, and a late map still comes', ['index.html', '  <script type="module"', '  <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>\n  <script type="module"'], async o => {
  const holding = async (which, size) => { // which: the addresses that hang until let go
    let letGo; const wait = new Promise(ok => (letGo = ok)), began = Date.now();
    const page = await o({ ready: false, size, until: 'commit', answer: async r => { if (which.test(r.url())) await wait; } });
    await page.waitForFunction(() => /地図 24店/.test(document.querySelector('#t-map-btn')?.textContent) && document.querySelector('#home').getClientRects().length, null, { timeout: 4000 });
    assert.ok(Date.now() - began < 4000);
    return [page, letGo];
  };
  const [page, letGo] = await holding(HELD);
  assert.match(await text(page, '#t-now'), /円/);
  assert.equal(await page.locator('.no-map').count(), 0, 'not called missing while it may still come');
  await openList(page);
  await page.locator('#list .row').first().click(); await waitTrail(page, 'map > card');
  await page.clock.fastForward('00:09');
  await page.waitForFunction(() => /地図を読み込めませんでした/.test(document.querySelector('#strip').textContent));
  letGo();
  await page.locator('#strip .pin.open').waitFor(); // it goes to the shop that is open
  assert.equal(await page.locator('.no-map').count(), 0);
  await page.click('#shop-back'); await waitTrail(page, 'map'); await page.click('#map-back'); await waitTrail(page, '');
  await page.waitForFunction(() => document.querySelector('#t-map .leaflet-container .pin'));
  await page.click('#t-map-btn'); await waitTrail(page, 'map');
  assert.equal(await page.evaluate(() => document.querySelector('#map-page').dataset.size), '0', 'the short list again, now there is a map');
  assert.ok(await page.locator('#zoom-in').isVisible());
  const [plain, free] = await holding(/markercluster/); // only the add-on hangs: plain pins
  await plain.clock.fastForward('00:09');
  await plain.waitForFunction(() => document.querySelectorAll('#t-map .pin').length === 24);
  free();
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

// ---------- Map and list (part 3) ----------
const PINS = '#map .leaflet-marker-icon .pin';
const settle = async page => { await page.clock.runFor(1500); await page.waitForTimeout(450); }; // the app's clock, then the browser's own movements
const openMap = async page => { await page.click('#t-map-btn'); await waitTrail(page, 'map'); await settle(page); };
const pinList = page => page.locator(PINS).evaluateAll(l => l.map(e => ({ text: e.innerText.replace(/\s+/g, ''), chain: e.querySelector('.mark')?.dataset.chain, price: e.querySelector('b')?.innerText, label: e.parentElement.ariaLabel ?? e.parentElement.getAttribute('aria-label'), top: e.matches('.top'), quiet: e.matches('.quiet'), group: e.matches('.group') })));
const size = page => page.evaluate(() => ({ at: document.querySelector('#map-page').dataset.size, list: Math.round(document.querySelector('#list').getBoundingClientRect().height), stage: document.querySelector('#stage').clientHeight }));
const drag = async (page, dy, x = 60) => { const g = await page.locator('#list-grip').boundingBox(); await page.mouse.move(g.x + x, g.y + 20); await page.mouse.down(); await page.mouse.move(g.x + x, g.y + 20 + dy, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(450); };
const mapAt = page => page.evaluate(() => { const p = document.querySelector('#map .leaflet-map-pane').getBoundingClientRect(), t = document.querySelector('#map .leaflet-tile')?.src.match(/\/(\d+)\/\d+\/\d+\.png/)?.[1]; return `${Math.round(p.x)},${Math.round(p.y)} z${t}`; });
const SPOT = (lat, lng, zoom) => ({ ...SEEN, 'kmap.view': JSON.stringify({ center: { lat, lng }, zoom }) });

check('F8 F9 OpenStreetMap pictures and credit above the list; + and − ; dragging the map', ['app.js', 'lmap.setZoom(lmap.getZoom() + by)', 'lmap.getZoom()'], async o => {
  const page = await o({ context: { reducedMotion: 'reduce' } });
  await openMap(page);
  assert.match(await page.locator('#map .leaflet-tile').first().getAttribute('src'), /^https:\/\/tile\.openstreetmap\.org\/15\/\d+\/\d+\.png$/);
  const osm = '.leaflet-control-attribution a[href="https://www.openstreetmap.org/copyright"]';
  for (const h of ['0', '1']) { // short, half: not covered by the list
    assert.equal((await size(page)).at, h);
    assert.ok(await page.evaluate(q => { const e = document.querySelector(q), b = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)); }, osm), `© seen at size ${h}`);
    await page.click('#list-grip'); await page.waitForTimeout(450);
  }
  await page.click('#list-grip'); await page.waitForTimeout(450); // full → short
  assert.deepEqual([await page.getAttribute('#zoom-in', 'aria-label'), await page.getAttribute('#zoom-out', 'aria-label')], ['拡大', '縮小']);
  await page.click('#zoom-in'); await settle(page);
  assert.match(await mapAt(page), /z16$/);
  await page.click('#zoom-out'); await settle(page); await page.click('#zoom-out'); await settle(page);
  assert.match(await mapAt(page), /z14$/);
  for (let i = 0; i < 6 && await page.locator('#zoom-in').isEnabled(); i++) { await page.click('#zoom-in'); await settle(page); }
  assert.ok(await page.locator('#zoom-in').isDisabled(), 'off at the closest');
  const before = await mapAt(page), m = await page.locator('#map').boundingBox();
  await page.mouse.move(m.x + 150, m.y + 200); await page.mouse.down(); await page.mouse.move(m.x + 200, m.y + 260, { steps: 5 }); await page.mouse.up();
  assert.notEqual(await mapAt(page), before);
});

check('F10 F12 pins: mark and price as in the list, the cheapest deep, no price quieter, the planned shop bigger, none covers another', ['app.js', 'Math.abs(o.x - i.x) >= (o.w + i.full + grown) / 2 + 2', 'true'], async o => {
  for (const [lang, zoom] of [['ja', 15], ['en', 15], ['zh-Hant', 14], ['ja', 16], ['en', 17]]) {
    const page = await o({ saved: { ...PLAN('jankara-222'), ...SPOT(34.6680, 135.5015, zoom), 'kmap.lang': lang } });
    await openMap(page);
    const covers = () => page.locator(PINS).evaluateAll(l => l.flatMap((e, i) => l.slice(i + 1).filter(f => { const p = e.getBoundingClientRect(), q = f.getBoundingClientRect(); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > .5 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > .5; }).map(f => `${e.innerText} / ${f.innerText}`)));
    await page.click('[data-mode="free"]');
    assert.deepEqual(await covers(), [], `${lang} at zoom ${zoom}, free time`);
    await page.click('[data-mode="30min"]');
    const pins = await pinList(page), cover = await covers();
    assert.deepEqual(cover, [], `${lang} at zoom ${zoom}`);
    assert.ok(pins.filter(p => p.price).length >= 3, `prices: ${pins.map(p => p.text)}`);
    assert.ok(pins.filter(p => p.top).length <= 1, 'one cheapest');
    const rows = Object.fromEntries(await page.locator('#list .row:has(.rr-price)').evaluateAll(l => l.map(e => [e.querySelector('b').innerText, e.querySelector('.rr-price strong').innerText.replace(/[^\d,]/g, '')])));
    for (const p of pins.filter(p => !p.group)) { const name = p.label.split(' · ')[0]; assert.equal(p.quiet, !(name in rows), `${name} quiet`); if (p.price) assert.equal(p.price, rows[name], name); }
  }
  const page = await o({ saved: { ...PLAN('jankara-222'), ...SPOT(34.6680, 135.5015, 18) } }); // among many
  await openMap(page);
  const wide = await page.evaluate(() => [...document.querySelectorAll('#map .pin .mark')].map(e => [!!e.closest('.mine:not(.group)'), e.offsetWidth]));
  for (const [mine, w] of wide) assert.equal(w, mine ? 28 : w < 22 ? 18 : 22);
  assert.match(await page.locator(`.leaflet-marker-icon[title]`).first().getAttribute('title'), /店/, 'the name as tooltip');
});

check('F11 groups: count and lowest price; a tap zooms in; one building fans out, and is open again after a shop', ['app.js', 'g?.spiderfy?.()', 'null'], async o => {
  const page = await o({ context: { reducedMotion: 'reduce' } });
  await openMap(page);
  const groups = (await pinList(page)).filter(p => p.group);
  assert.ok(groups.length >= 3 && groups.every(g => /^\d+店([\d,]+〜)?$/.test(g.text)), JSON.stringify(groups));
  assert.ok(groups.some(g => g.price && /^\d+店舗（拡大） · [\d,]+円/.test(g.label)), JSON.stringify(groups));
  const total = pins => pins.reduce((n, p) => n + (p.group ? parseInt(p.text) : 1), 0);
  assert.ok(total(await pinList(page)) >= 24, 'every shop is somewhere');
  const zoomed = await mapAt(page);
  await page.locator(`${PINS}.group`).last().click(); await settle(page);
  assert.notEqual(await mapAt(page), zoomed);
  // two shops in one building (道頓堀): the closest zoom still groups them
  const same = await page.evaluate(async () => { const l = await (await fetch('data/shops.json')).json(); return l.flatMap((a, i) => l.slice(i + 1).filter(b => Math.hypot(a.lat - b.lat, a.lng - b.lng) < 5e-5).map(b => [a, b]))[0]; });
  assert.ok(same, 'the frozen shops hold two in one building');
  const p2 = await o({ context: { reducedMotion: 'reduce' }, saved: SPOT(same[0].lat, same[0].lng, 16) }); // opening a shop zooms to 17, which shuts it
  await openMap(p2);
  const names = () => p2.locator('.leaflet-marker-icon[title]').evaluateAll(l => l.map(e => e.title));
  const both = async () => { const n = await names(); return same.every(s => n.includes(s.name)); };
  assert.equal(await both(), false);
  await p2.locator(`${PINS}.group`).first().click(); await settle(p2);
  assert.ok(await both(), 'fanned out');
  const place = await mapAt(p2);
  await p2.clock.fastForward('02:00');
  assert.ok(await both(), 'still open after the minute clock');
  await p2.locator(`.leaflet-marker-icon[title="${same[0].name}"]`).click(); await waitTrail(p2, 'map > card'); await settle(p2);
  await p2.goBack(); await waitTrail(p2, 'map'); await settle(p2);
  assert.equal(await mapAt(p2), place, 'the map is where it was');
  assert.ok(await both(), 'open again');
});

check('F13 a shop from the list: street level, its pin large and in sight; Back restores size, scroll and map', ['app.js', 'map.show(before)', 'null'], async o => {
  const page = await o();
  await openMap(page);
  await page.click('#list-grip'); await page.waitForTimeout(450);
  await page.click('#zoom-in'); await settle(page); // not where the last search left it
  await page.evaluate(() => { document.querySelector('#list-body').scrollTop = 500; });
  const state = async () => [await mapAt(page), await size(page), await page.evaluate(() => document.querySelector('#list-body').scrollTop)], before = await state();
  await page.locator('#list .row').nth(9).click(); await waitTrail(page, 'map > card'); await settle(page);
  const pin = await page.evaluate(() => { const b = document.querySelector('.pin.open').getBoundingClientRect(), m = document.querySelector('#strip').getBoundingClientRect(); return { free: Math.abs((b.top + b.bottom - m.top - m.bottom) / 2) < 3 && Math.abs((b.left + b.right - m.left - m.right) / 2) < 3, w: b.height, b, m }; });
  assert.ok(pin.free && pin.w >= 36, JSON.stringify(pin));
  const tiny = await o({ size: [320, 568] });
  await openMap(tiny); await tiny.locator('#list .row').first().click(); await waitTrail(tiny, 'map > card'); await settle(tiny);
  const [p, c, s] = await tiny.evaluate(() => ['.pin.open', '#map .leaflet-control-attribution', '#shop-back'].map(q => document.querySelector(q).getBoundingClientRect().toJSON()));
  assert.ok(p.bottom <= c.top && p.left >= s.right, `the pin beside the arrow and above the credit: ${JSON.stringify([p, c, s])}`);
  assert.match(await mapAt(page), /z17$/);
  await page.goBack(); await waitTrail(page, 'map'); await settle(page);
  assert.deepEqual(await state(), before);
  assert.equal(await page.locator('.pin.open').count(), 0);
  await page.click('#map-back'); await waitTrail(page, '');
  await page.click('#t-free');
  assert.deepEqual([(await size(page)).at, await page.evaluate(() => document.querySelector('#list-body').scrollTop)], ['2', 0], 'a new opening: its own size, at the top');
});

check('F14 このエリアで検索: after a zoom, a far move, or a shop outside; not after a small one', ['app.js', 'size.y) * 0.1', 'size.y) * 0'], async o => {
  const page = await o({ context: { reducedMotion: 'reduce' } }), shownNow = () => page.locator('#area-btn').isVisible();
  await openMap(page);
  const move = async (dx, dy) => { const m = await page.locator('#map').boundingBox(); await page.mouse.move(m.x + 150, m.y + 200); await page.mouse.down(); await page.mouse.move(m.x + 150 + dx, m.y + 200 + dy, { steps: 6 }); await page.waitForTimeout(80); await page.mouse.up(); await settle(page); };
  assert.equal(await shownNow(), false);
  await move(12, 8);
  assert.equal(await shownNow(), false, 'a small move');
  await move(0, 150);
  assert.equal(await shownNow(), true, 'a far move');
  await move(0, 200); await move(0, 200);
  const ids = () => page.locator('#list .row').evaluateAll(l => l.map(e => e.dataset.id).sort().join()), was = await ids();
  await page.click('#area-btn');
  assert.equal(await shownNow(), false);
  assert.notEqual(await ids(), was, 'another set of shops');
  await page.click('#zoom-in'); await settle(page);
  assert.equal(await shownNow(), true, 'a zoom');
  await page.click('#map-back'); await waitTrail(page, '');
  for (const lang of ['ja', 'en', 'zh-Hant']) for (const width of [320, 375]) { // a shop outside the searched area: the button under its pin
    const far = await o({ size: [width, 667], saved: { ...SEEN, 'kmap.lang': lang }, context: { reducedMotion: 'reduce' } });
    await far.click('#search-btn'); await far.fill('.search-input', '武庫川'); await far.locator('.search-results .row').first().click(); await waitTrail(far, 'search > card'); await settle(far);
    assert.equal(await far.locator('#area-btn').isVisible(), true, 'a shop outside');
    const [pin, button, back, links, credit] = await far.evaluate(() => ['.pin.open', '#area-btn', '#shop-back', '#shop-links', '#map .leaflet-control-attribution'].map(q => document.querySelector(q).getBoundingClientRect().toJSON()));
    assert.ok(pin.bottom <= button.top && pin.top >= 0 && pin.left >= back.right && pin.right <= links.left && button.right <= credit.left, `${lang} ${width}: ${JSON.stringify([pin, button, back, links, credit])}`);
  }
});

check('F14 a zoom or a drag right after the map opens counts too', ['app.js', '(quietUntil = 0)', 'null'], async o => {
  for (const by of ['zoom', 'drag']) {
    const page = await o({ context: { reducedMotion: 'reduce' } });
    await page.evaluate(() => document.querySelector('#t-map-btn').click()); // at once: the app looks away for 0.7 s after it moved the map itself
    if (by === 'zoom') await page.evaluate(() => document.querySelector('#zoom-out').click());
    else { await page.mouse.move(150, 300); await page.mouse.down(); await page.mouse.move(150, 480, { steps: 4 }); await page.waitForTimeout(80); await page.mouse.up(); }
    await page.waitForSelector('#area-btn:not([hidden])', { timeout: 1500 });
  }
});

check('F15 E13 my location: dot, closer, walking times in the list, nearer first at one price; both refusals say so', ['app.js', "say(t('この端末では位置情報を使えません'))", "null"], async o => {
  const page = await o({ context: { reducedMotion: 'reduce' } });
  await openMap(page);
  assert.doesNotMatch(await page.locator('#list').innerText(), /徒歩/);
  await page.click('#loc-btn'); await page.waitForSelector('.me-dot'); await settle(page);
  assert.match(await mapAt(page), /z16$/);
  const rows = await page.locator('#list .row:has(.rr-price)').evaluateAll(l => l.map(e => [+e.querySelector('.rr-price strong').innerText.replace(/\D/g, ''), +(e.innerText.match(/徒歩約(\d+)分/)?.[1] ?? NaN)]));
  assert.ok(rows.length > 10 && rows.every(([, m]) => m > 0), JSON.stringify(rows));
  rows.slice(1).forEach(([p, m], i) => assert.ok(p > rows[i][0] || (p === rows[i][0] && m >= rows[i][1]), JSON.stringify(rows)));
  const dot = await page.locator('.me-dot').boundingBox(), list = await page.locator('#list').boundingBox();
  assert.ok(dot.y + dot.height < list.y, 'the dot is above the list');
  const no = await o({ context: { permissions: [] } });
  await openMap(no); await no.click('#loc-btn');
  await no.waitForFunction(() => /位置情報を取得できませんでした。ブラウザの設定で/.test(document.querySelector('#toast').innerText));
  const old = await o();
  await old.evaluate(() => Object.defineProperty(navigator, 'geolocation', { value: undefined }));
  await openMap(old); await old.click('#loc-btn');
  assert.match(await text(old, '#toast'), /この端末では位置情報を使えません/);
});

check('F16 the empty map tapped: the list goes short; Escape: one step back', ['app.js', "if (!shopView && !planOnTop()) sizeList(SHORT);", "if (!shopView && !planOnTop()) null;"], async o => {
  const page = await o();
  await openMap(page);
  await page.click('#list-grip'); await page.waitForTimeout(450);
  assert.equal((await size(page)).at, '1');
  await page.click('#map', { position: { x: 20, y: 180 } });
  await page.waitForFunction(() => document.querySelector('#map-page').dataset.size === '0');
  await waitTrail(page, 'map');
  await page.keyboard.press('Escape'); await waitTrail(page, '');
});

check('F18 without the clustering add-on: plain pins, all of them, with prices where there is room', ['app.js', 'L.markerClusterGroup ? L.markerClusterGroup', 'true ? L.markerClusterGroup'], async o => {
  const page = await o({ answer: r => /markercluster.*\.js/.test(r.url()) && 'none' });
  await openMap(page);
  const pins = await pinList(page);
  assert.equal(pins.length, 24);
  assert.ok(pins.every(p => !p.group && p.chain) && pins.filter(p => p.price).length >= 2, JSON.stringify(pins));
  await page.locator(PINS).first().dispatchEvent('click'); await waitTrail(page, 'map > card');
  await page.goBack(); await waitTrail(page, 'map');
  assert.equal((await pinList(page)).length, 24);
});

check('F10 pins follow time, kind, chain, people and the clock, without being drawn again', ['app.js', "        drawn = now; list = shops;", "        drawn = Math.random(); list = shops;"], async o => {
  const page = await o({ saved: { ...SPOT(34.6680, 135.5015, 16), 'kmap.plan': JSON.stringify({ date: '2026-12-26', start: '13:00', mode: 'time', blocks: 4, freeKey: null, shopId: null }) } });
  await openMap(page);
  const look = async () => (await pinList(page)).map(p => p.text).sort().join(' '), seen = [await look()];
  await page.evaluate(() => { window.first = [...document.querySelectorAll('#map .leaflet-marker-icon')]; });
  const step = async (what, act, more = true) => { await act(); const now = await look(); assert.notEqual(now, seen.at(-1), what); seen.push(now); if (more) assert.ok(await page.evaluate(() => first.every(e => e.isConnected)), `${what}: the same pins`); };
  await step('free time', () => page.click('[data-mode="free"]'));
  await step("plan's time", () => page.click('[data-at="plan"]'));
  await step('30 min', () => page.click('[data-mode="30min"]'));
  await step('now', () => page.click('[data-at="now"]'));
  await step('people', async () => { await page.click('#map-who'); await page.click(`${WHO} [data-customer="general"]`); await page.keyboard.press('Escape'); await waitTrail(page, 'map'); });
  await step('the clock', () => page.clock.fastForward('12:00')); // 19:02: evening prices
  await step('chain', async () => { await page.click('#chains [data-brand="jankara"]'); await settle(page); }, false);
  assert.ok((await pinList(page)).every(p => p.group || p.chain === 'jankara'));
  await step('filter', async () => { await page.click('#chains [data-brand=""]'); await page.click('#map-filter'); await page.click(`${LAYER} [data-brand="manekineko"]`); await page.click('[data-done]'); await waitTrail(page, 'map'); await settle(page); }, false);
  assert.ok((await pinList(page)).every(p => p.group || p.chain === 'manekineko'));
  assert.equal(await text(page, '#map-filter'), '1');
  await page.click('#map-back'); await waitTrail(page, ''); await settle(page);
});

check('F33 F34 F35 time, kind and chain: title, counts, chips; filter and plan from here', ['app.js', "count = m => t('{n}店', { n: rank(m, at)", "count = m => t('{n}店', { n: rank(mode, at)"], async o => {
  const page = await o({ saved: PLAN('jankara-222', { date: '2026-12-26', start: '20:30' }) });
  await openMap(page);
  const rows = () => page.locator('#list .row:has(.rr-price)').count(), chosen = q => text(page, `${q}[aria-pressed=true]`);
  assert.equal(await text(page, '#map-title'), 'いまの最安');
  assert.match(await text(page, '[data-at=now]'), /^いま\s+18:50$/); assert.match(await text(page, '[data-at=plan]'), /^プラン\s+20:30$/);
  for (const at of ['now', 'plan']) { await page.click(`[data-at=${at}]`);
    for (const mode of ['free', '30min']) { const n = parseInt((await text(page, `[data-mode="${mode}"] small`))); await page.click(`[data-mode="${mode}"]`); assert.equal(await rows(), n, `${at} ${mode}`); } }
  assert.match(await text(page, '#map-title'), /^12\/26\(土\) 20:30の最安$/);
  await page.click('[data-at=now]');
  const chips = await page.locator('#chains .chip').evaluateAll(l => l.map(e => [e.dataset.brand, +e.innerText.match(/\d+$/)[0]]));
  assert.deepEqual(chips.map(c => c[0]), ['', 'jankara', 'bigecho', 'manekineko', 'karaokekan'].filter(b => chips.some(c => c[0] === b)));
  assert.equal(chips[0][1], chips.slice(1).reduce((n, c) => n + c[1], 0));
  await page.click('#chains [data-brand="manekineko"]');
  assert.equal(await rows(), chips.find(c => c[0] === 'manekineko')[1]);
  assert.ok(await page.locator('#chains').isVisible());
  assert.match(await chosen('#chains .chip'), /まねきねこ/);
  assert.match(await page.getAttribute('#map-plan', 'aria-label'), /^プラン · .+ · 約[\d,]+円$/);
  assert.match(await text(page, '#map-plan'), /^[\d,]+円$/, "the chosen shop's total");
  await page.click('#map-plan'); await waitTrail(page, 'map > plan');
  await page.click('[data-compare-plan]'); await waitTrail(page, 'map');
  assert.deepEqual([(await size(page)).at, await chosen('#chains .chip')].join(), `2,全て ${await rows()}`, "the plan's button: full, all chains");
  assert.match(await chosen('[data-at]'), /プラン/);
  await page.click('#map-back'); await waitTrail(page, '');
  await page.click('#t-plan'); await page.click('#plan-page [data-mode="free"]'); await page.click('[data-compare-plan]'); await waitTrail(page, 'plan > map');
  assert.match(await chosen('#when [data-mode]'), /フリータイム/);
});

check('F36 the ranking of price.js for five types, 1 and 2 people, both kinds', ['app.js', "party: party(), customer: me.customer, now, holidays });\n  r.ranked", "party: 'group', customer: me.customer, now, holidays });\n  r.ranked"], async o => {
  const page = await o();
  await openMap(page);
  for (const n of [1, 2]) for (const type of ['student_member', 'student', 'member', 'senior', 'general']) {
    await page.click('#map-who');
    await page.click(`${WHO} [data-customer="${type}"]`);
    if (n === 2 && type === 'student_member') await page.click(`${WHO} [data-count="1"]`);
    await page.keyboard.press('Escape'); await waitTrail(page, 'map');
    for (const mode of ['30min', 'free']) {
      await page.click(`[data-mode="${mode}"]`);
      const [want, got] = await page.evaluate(async ([mode, n, customer]) => {
        const { rankNow } = await import('./price.js'), { boundsAt, inBounds } = await import('./geo.js'), get = async f => (await fetch(`data/${f}.json`)).json();
        const box = document.querySelector('#map-wrap'), area = boundsAt({ lat: 34.6695, lng: 135.5015 }, 15, { x: box.clientWidth, y: box.clientHeight });
        const r = rankNow((await get('shops')).filter(s => inBounds(area, s)), { mode, party: n > 1 ? 'group' : 'solo', customer, now: new Date(), holidays: await get('holidays') });
        return [r.ranked.map(x => `${x.shop.id} ${x.main.row.yen}`), [...document.querySelectorAll('#list .row:has(.rr-price)')].map(e => `${e.dataset.id} ${e.querySelector('.rr-price strong').innerText.replace(/\D/g, '')}`)];
      }, [mode, n, type]);
      assert.ok(want.length > 10);
      assert.deepEqual(got, want, `${n} ${type} ${mode}`);
    }
  }
});

check('F36 F37 rows: rank, time window, last entry, unit; tags; "·" never starts or stands alone on a line', ['style.css', '.dots { display: block; overflow: hidden; }', '.dots { display: block; }'], async o => {
  for (const lang of ['ja', 'en']) {
    const page = await o({ size: [320, 568], saved: { ...PLAN('jankara-222'), 'kmap.lang': lang } });
    await page.click('#t-map-btn'); await page.click('#loc-btn'); await page.waitForSelector('.me-dot');
    for (const mode of ['30min', 'free']) {
      await page.click(`[data-mode="${mode}"]`);
      const rows = await page.locator('#list .row:has(.rr-price)').evaluateAll(l => l.map(e => ({ rank: e.querySelector('.rank').innerText, id: e.dataset.id, chain: e.querySelector('.mark').dataset.chain, tags: [...e.querySelectorAll('.tag')].map(x => x.innerText), meta: e.querySelector('.dots').innerText.replace(/\s+/g, ' '), unit: e.querySelector('.rr-price > span').innerText,
        dots: [...e.querySelectorAll('.dots > span > span')].map((x, i, all) => ({ first: !i || x.offsetTop > all[i - 1].offsetTop, out: x.getBoundingClientRect().left + 13 < e.querySelector('.dots').getBoundingClientRect().left })), clip: getComputedStyle(e.querySelector('.dots')).overflow, cut: [...e.querySelectorAll('.dots > span > span')].some(x => x.getBoundingClientRect().right > e.querySelector('.dots').getBoundingClientRect().right + 1) })));
      assert.deepEqual(rows.map(r => +r.rank), rows.map((_, i) => i + 1));
      const best = {}; rows.forEach(r => (best[r.chain] ??= r.id));
      const [chainBest, picked, unit, last] = lang === 'ja' ? ['チェーン最安', '選択中', mode === 'free' ? '/人' : '/30分', /受付〜\d+:\d\d/] : ['Chain best', 'Chosen', mode === 'free' ? '/person' : '/30 min', /entry until \d+:\d\d/];
      for (const r of rows) {
        assert.deepEqual(r.tags, [best[r.chain] === r.id && chainBest, r.id === 'jankara-222' && picked].filter(Boolean), r.id);
        assert.ok(r.unit.includes(unit), r.unit);
        assert.ok(r.clip === 'hidden' && !r.cut && r.dots.every(d => d.first === d.out), `${r.meta} ${JSON.stringify(r.dots)}`);
        assert.match(r.meta, mode === 'free' ? (lang === 'ja' ? /〜\d+:\d\d/ : /until \d+:\d\d/) : /\d+:\d\d–\d+:\d\d/);
      }
      if (mode === 'free') assert.ok(rows.some(r => last.test(r.meta)), 'last entry');
    }
    await page.click('#chains .chip:nth-child(2)');
    assert.equal(await page.locator('#list .tag', { hasText: lang === 'ja' ? 'チェーン最安' : 'Chain best' }).count(), 0, 'no chain tag for one chain');
  }
});

check('F36 a long list: every shop once, also after the minute clock, a choice and a shop', ['app.js', 'same && listBody.scrollTop > 0 ? list.length : 40', '40'], async o => {
  const many = JSON.parse(await readFile(join(ROOT, 'test/fixtures/ui-shops.json'), 'utf8')).filter(s => s.prices.length && s.lat > 34.66 && s.lat < 34.68 && s.lng > 135.49 && s.lng < 135.51)
    .flatMap(s => [0, 1, 2, 3].map(i => ({ ...s, id: `${s.id}-${i}`, lat: s.lat + i / 5000 })));
  const page = await o({ answer: r => r.url().endsWith('data/shops.json') && { status: 200, contentType: 'application/json', body: JSON.stringify(many) } });
  await openList(page);
  const all = async what => { await page.clock.runFor(500); await page.waitForTimeout(100); const ids = await page.locator('#list .row:has(.rr-price)').evaluateAll(l => l.map(e => e.dataset.id)), n = parseInt(await text(page, '[data-mode="30min"] small')); assert.ok(n > 60); assert.deepEqual([ids.length, new Set(ids).size], [n, n], what); };
  await all('opened');
  await page.clock.fastForward('01:00'); await all('a minute later');
  await page.click('[data-at=plan]'); await all('another time'); await page.click('[data-at=now]'); await all('and back');
  await page.evaluate(() => { document.querySelector('#list-body').scrollTop = 3000; });
  await page.clock.fastForward('01:00'); await all('scrolled down');
  assert.equal(await page.evaluate(() => document.querySelector('#list-body').scrollTop), 3000);
  await page.locator('#list .row').nth(55).click(); await waitTrail(page, 'map > card'); await page.goBack(); await waitTrail(page, 'map'); await all('back from a shop');
  assert.equal(await page.evaluate(() => document.querySelector('#list-body').scrollTop), 3000);
});

check('F38 F40 shops without a price: folded, each with its reason, open the shop; F39 ⓘ explains', ['app.js', "x.reason === 'no_prices' ? t('料金は公式サイトで')", "x.reason === 'no_prices' ? ''"], async o => {
  const page = await o();
  await page.click('#t-free'); await page.click('[data-mode="30min"]');
  const fold = page.locator('#list .fold'), none = +(await fold.locator('summary').innerText()).match(/いま料金のない店舗（(\d+)）/)[1];
  assert.equal(await fold.evaluate(e => e.open), false);
  await fold.locator('summary').click();
  const why = await fold.locator('.row').evaluateAll(l => l.map(e => e.querySelector('.meta').innerText));
  assert.equal(why.length, none);
  assert.ok(why.every(w => ['特別料金期間・店頭で確認', '料金は公式サイトで', '営業時間外など'].includes(w)), why.join());
  assert.ok(why.includes('特別料金期間・店頭で確認'), why.join());
  const early = await o({ at: '2026-12-10T04:10:00Z', saved: SPOT(34.7305267, 135.384214, 15) }); // 武庫川店 has no prices
  await early.click('#t-free'); await early.locator('#list .fold summary').click();
  assert.match(await early.locator('#list .fold').innerText(), /武庫川店[\s\S]*料金は公式サイトで/);
  await fold.locator('.row').first().click(); await waitTrail(page, 'map > card');
  assert.equal(await page.getAttribute('#shop-back', 'aria-label'), '比較に戻る');
  await page.click('#shop-back'); await waitTrail(page, 'map');
  assert.equal(await fold.evaluate(e => e.open), true, 'the fold is open still');
  await page.click('[data-at=plan]');
  assert.match(await fold.locator('summary').innerText(), /この時間に料金のない店舗/);
  await page.click('#list-info');
  assert.equal(await text(page, `${LAYER} h2`), '料金の見方');
  const words = await text(page, `${LAYER} .notes`);
  for (const w of ['1名・学生会員 · 1人あたり（円・税込）', '＊1名料金の記載なし', '対象は「このエリアで検索」した範囲の店舗', '地図のピンでは印を省いています']) assert.ok(words.includes(w), w);
});

check('F69 the grip: tap short → half → full → short; a drag settles at the nearest and never leaves; not saved', ['app.js', 'Math.min(all.at(-1), Math.max(all[0],', 'Math.min(9999, Math.max(-999,'], async o => {
  const page = await o({ saved: { ...SEEN, 'kmap.sheet': '0.35' } });
  await openMap(page);
  const at = async () => (await size(page)).at, map = await mapAt(page);
  assert.equal(await at(), '0');
  assert.ok((await size(page)).list < 200 && await page.evaluate(() => { const r = document.querySelectorAll('#list .row')[1].getBoundingClientRect(); return r.bottom <= innerHeight + 2; }), 'two shops at short');
  for (const want of ['1', '2', '0']) { await page.click('#list-grip'); await page.waitForTimeout(450); assert.equal(await at(), want); }
  for (const [dy, want] of [[-150, '1'], [-30, '1'], [-230, '2'], [60, '2'], [250, '1'], [900, '0'], [-900, '2']]) { await drag(page, dy); assert.equal(await at(), want, `dragged ${dy}`); }
  const s = await size(page);
  assert.equal(s.list, s.stage - 64);
  const g = await page.locator('#list-grip').boundingBox(); // far past both ends, finger still down
  await page.mouse.move(g.x + 60, g.y + 20); await page.mouse.down();
  await page.mouse.move(g.x + 60, 1500, { steps: 4 }); assert.ok((await size(page)).list >= 180, 'stays on the screen');
  await page.mouse.move(g.x + 60, -500, { steps: 4 }); assert.ok((await size(page)).list <= s.stage - 64, 'the chips stay in sight');
  await page.mouse.up(); await page.waitForTimeout(450);
  assert.ok(await page.locator('#chains .chip').first().isVisible());
  assert.equal(await mapAt(page), map, 'the map did not move');
  assert.equal(await page.locator('#list-grip').evaluate(e => getComputedStyle(e).touchAction), 'none');
  assert.equal(await saved(page, 'sheet'), '0.35');
  await page.click('#map-back'); await waitTrail(page, ''); await openMap(page);
  assert.equal(await at(), '0', 'the tile decides');
  await page.evaluate(() => { window.writes = 0; const r = history.replaceState; history.replaceState = function (...a) { writes++; return r.apply(this, a); }; for (let i = 0; i < 120; i++) dispatchEvent(new Event('resize')); });
  assert.equal(await page.evaluate(() => writes), 0, 'a resize writes no history: iPhones allow 100 in 30 s');
  await page.setViewportSize({ width: 375, height: 600 }); await page.click('#list-grip'); await page.click('#list-grip'); await page.waitForTimeout(450);
  const low = await size(page); assert.equal(low.list, low.stage - 64, 'follows the screen');
});

check('F69 a phone with a bar at the bottom (iPhone): the full list leaves the chips free, two shops at short, taps and drags settle', ['style.css', 'box-sizing: border-box; height: min(', 'height: max('], async o => {
  const page = await o(), cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 34 } });
  await openMap(page);
  const now = () => page.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return { list: r('#list').top, chips: r('#chains .chip').bottom, second: document.querySelectorAll('#list .row')[1].getBoundingClientRect().bottom, end: innerHeight, pad: getComputedStyle(document.querySelector('#list')).paddingBottom, credit: r('#map .leaflet-control-attribution').bottom }; });
  const short = await now();
  assert.equal(short.pad, '34px');
  assert.ok(short.second <= short.end - 34 + 2 && short.credit <= short.list + 1, JSON.stringify(short));
  for (const want of ['1', '2']) { await page.click('#list-grip'); await page.waitForTimeout(450); assert.equal((await size(page)).at, want); }
  const full = await now();
  assert.ok(full.list >= full.chips, JSON.stringify(full));
  await page.click('#list-grip'); await page.waitForTimeout(450); assert.equal((await size(page)).at, '0');
  await drag(page, -150); assert.equal((await size(page)).at, '1');
});

check('E3 E4 an empty list says why, with a way out', ['app.js', "else if (d.reset !== undefined) { resetFilters();", "else if (d.reset !== undefined) {"], async o => {
  const sea = await o({ saved: SPOT(30, 140, 15) });
  await sea.click('#t-free');
  assert.match(await text(sea, '#list .empty'), /この範囲に店舗がありません\s+地図を動かして「このエリアで検索」を押してください。/);
  await sea.click('[data-to-map]');
  assert.equal((await size(sea)).at, '0');
  const page = await o({ saved: PLAN(null, { date: '2026-12-26', start: '05:30' }) });
  await page.click('#filter-btn'); await page.click('[data-brand="karaokekan"]'); await page.click('[data-done]'); await waitTrail(page, '');
  await page.click('#t-free');
  assert.match(await text(page, '#list .empty'), /いま使えるこのプランの料金がありません。/);
  await page.click('[data-at=plan]');
  assert.match(await text(page, '#list .empty'), /この時間に使えるこのプランの料金がありません。/);
  await page.click('#map-filter'); await page.click(`${LAYER} [data-cap="200"]`); await page.keyboard.press('Escape'); await waitTrail(page, 'map');
  assert.match(await text(page, '#list .empty'), /条件に合う店舗がありません。/);
  await page.click('#list [data-reset]'); await page.click('[data-at=now]');
  assert.ok(await page.locator('#list .row').count() > 10);
  assert.equal(await text(page, '#map-filter'), '');
});

// Nothing sticks out sideways, everything to tap is 44 px, inputs are 16 px. The map's credit link is exempt (inline text).
// ---------- The shop page ----------
// Any shop, by its own name in the search. `change` alters the frozen shops first: { id: { …new values } }.
const openShop = async (page, id) => {
  const name = await page.evaluate(async id => (await (await fetch('data/shops.json')).json()).find(s => s.id === id).name, id);
  await page.click('#search-btn'); await page.fill('.search-input', name); await page.click(`.search-results [data-id="${id}"]`);
  await waitTrail(page, 'search > card'); await settle(page);
};
const frozen = JSON.parse(await readFile(join(ROOT, FROZEN['data/shops.json']), 'utf8'));
const changed = change => r => r.url().endsWith('data/shops.json') && { contentType: 'application/json', body: JSON.stringify(frozen.map(s => ({ ...s, ...change[s.id] }))) };
const words = (page, sel) => page.locator(sel).allInnerTexts().then(l => l.map(x => x.replace(/\s+/g, ' ').trim()));
const shopAt = async (o, id, opts) => { const page = await o(opts); await openShop(page, id); return page; };
const ROW = (slot, day, yen, more) => ({ party: 'group', period: '夜', name: '30分', plan: '30min', slot, day, customer: 'student_member', yen, drinks_included: true, ...more });

check('F14 F13 このエリアで検索 in the strip: searches there, and the map opens with the short list', ['app.js', 'if (shopView) openList({}, SHORT);', ''], async o => {
  const page = await shopAt(o, 'manekineko-mukogawa-store');
  await page.evaluate(() => { document.querySelector('#shop-body').scrollTop = 60; });
  const place = await page.evaluate(() => document.querySelector('#shop-body').scrollTop);
  await page.click('#area-btn'); await waitTrail(page, 'search > card > map');
  assert.equal(await page.getAttribute('#map-page', 'data-size'), '0');
  await page.click('#list .fold summary');
  assert.match((await words(page, '#list .row b')).join(), /武庫川店/);
  assert.ok(JSON.parse(await saved(page, 'view')).center.lat > 34.72, 'saved as the searched area');
  assert.equal(await page.evaluate(() => document.querySelector('#map').parentElement.id), 'map-wrap');
  await page.goBack(); await waitTrail(page, 'search > card');
  assert.equal(await page.evaluate(() => document.querySelector('#map').parentElement.id), 'strip');
  assert.equal(await page.locator('#area-btn').isVisible(), false, 'the shop is inside the area now');
  assert.equal(await text(page, '#shop-name'), '武庫川店');
  assert.equal(await page.evaluate(() => document.querySelector('#shop-body').scrollTop), place);
});

check('F41 the arrow leads back to where it was opened, and says where: list, search with its words, plan', ['app.js', "from: trail[shopAt - 1]?.type", 'from: null'], async o => {
  const page = await o({ saved: PLAN('jankara-222') }), label = () => page.getAttribute('#shop-back', 'aria-label');
  await openShop(page, 'jankara-222');
  assert.equal(await label(), '検索に戻る');
  await page.click('#shop-back'); await waitTrail(page, 'search');
  assert.equal(await page.inputValue('.search-input'), '宗右衛門町店');
  await page.click(`${LAYER} header button`); await waitTrail(page, '');
  await openList(page); await page.locator('#list .row').first().click(); await waitTrail(page, 'map > card');
  assert.equal(await label(), '比較に戻る');
  await page.click('#shop-back'); await waitTrail(page, 'map'); await page.goBack(); await waitTrail(page, '');
  await page.click('#t-plan'); await page.click('.plan-shop'); await waitTrail(page, 'plan > card');
  assert.equal(await label(), '戻る');
  await page.click('#shop-back'); await waitTrail(page, 'plan');
  assert.match(await text(page, '#plan-page'), /宗右衛門町店/);
});

check('F42 F43 chain, name, walk, hours (long ones fold), and both links without an outline', ['app.js', 'shopView.hours = !shopView.hours', 'shopView.hours = false'], async o => {
  const page = await shopAt(o, 'jankara-222');
  assert.match((await words(page, '.s-chain'))[0], /ジャンカラ.*24時間営業/);
  assert.equal(await page.locator('[data-hours]').count(), 0);
  const links = await page.locator('#shop-links a').evaluateAll(l => l.map(a => [a.ariaLabel, a.href, a.target, a.rel, getComputedStyle(a).borderTopWidth, a.offsetWidth, a.offsetHeight]));
  assert.deepEqual(links.map(l => l.toSpliced(1, 1)), [['Googleマップ', '_blank', 'noopener', '0px', 44, 44], ['店舗ページを開く', '_blank', 'noopener', '0px', 44, 44]]);
  assert.match(decodeURIComponent(links[0][1]), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=ジャンカラ 宗右衛門町店 大阪府大阪市中央区心斎橋筋2-3-16$/);
  assert.equal(links[1][1], frozen.find(s => s.id === 'jankara-222').source_url);
  const long = await o(); await long.click('#t-map-btn'); await long.click('#loc-btn'); await long.waitForSelector('.me-dot'); await long.goBack(); await waitTrail(long, '');
  await openShop(long, 'bigecho-0117');
  assert.match((await words(long, '.s-chain'))[0], /ビッグエコー.*(徒歩約|約[\d.]+km)/);
  const tall = () => long.locator('[data-hours]').evaluate(e => e.offsetHeight), before = await tall();
  assert.equal(before, 44);
  const ends = await long.locator('[data-hours]').evaluate(e => { const r = e.getBoundingClientRect(); return [r.top + 1, r.bottom - 1].map(y => !!document.elementFromPoint(r.x + 20, y).closest('[data-hours]')); });
  assert.deepEqual(ends, [true, true], 'its neighbours cover part of it');
  await long.click('[data-hours]');
  assert.ok(await tall() > before && await long.getAttribute('[data-hours]', 'aria-expanded') === 'true');
  assert.match(await text(long, '[data-hours]'), /日曜・祝祭日 9:00~5:00/);
  await long.click('[data-hours]'); assert.equal(await tall(), 44);
});

check('F44 E6 E7 F57 period lines, and shops without prices: the reason and the link, no tiles and no table', ['app.js', "inSpecial(s, today) ? '' : `<p class=\"meta\">", "`<p class=\"meta\">"], async o => {
  const line = page => words(page, '#shop-body > .alert');
  assert.deepEqual(await line(await shopAt(o, 'jankara-222')), ['期間限定の料金（12/18(金)〜1/3(日)）です。']);
  assert.deepEqual(await line(await shopAt(o, 'jankara-222', { at: '2026-12-10T18:50:00+09:00' })), ['12/18(金)〜1/3(日)は期間限定の料金です。プランでその日を選ぶと反映されます。']);
  const special = await shopAt(o, 'bigecho-0077'), none = '#shop-body .two, .prices, .price-area, [data-col]';
  assert.deepEqual(await line(special), ['11/27(金)〜1/3(日)は特別料金です。料金は店頭でご確認ください。']);
  assert.doesNotMatch(await text(special, '#shop-body'), /掲載していません/);
  const unread = await shopAt(o, 'bigecho-0117');
  assert.match(await text(unread, '#shop-body'), /この店舗の料金表はアプリで読み取れないため掲載していません。/);
  const pdf = await shopAt(o, 'manekineko-mukogawa-store');
  assert.match(await text(pdf, '#shop-body'), /この店舗の料金表は公式サイトで画像・PDFとして公開されているため/);
  assert.match(await pdf.getAttribute('#shop-body a.second', 'href'), /673-12\.pdf$/);
  for (const p of [special, unread, pdf]) { assert.equal(await p.locator(none).count(), 0); assert.equal(await p.locator('#shop-foot [data-choose]').count(), 1); }
  assert.equal(await unread.locator('#shop-body a.second').count(), 0, 'no separate price page');
});

check('F48 after midnight: last night\'s prices on a card of their own with their date, いま only there', ['app.js', 'r.runs !== false && ', ''], async o => {
  const by = (yen, d) => ROW('18:00-05:00', 'weekday', yen, { dates: [`${d}~${d}`], day_label: d });
  const prices = [by(700, '2026-12-24'), by(900, '2026-12-25')], find = changed({ 'jankara-222': { prices } });
  const page = await shopAt(o, 'jankara-222', { at: '2026-12-25T02:00:00+09:00', answer: find });
  assert.match(await text(page, '#s-now'), /700円.*12\/24\(木\)/s);
  assert.match(await text(page, '.night'), /12\/24\(木\)の料金.*いま.*700/s);
  const day = page.locator('.price-area .card:not(.night)');
  assert.match(await day.innerText(), /12\/25\(金\)[\s\S]*900/); assert.equal(await day.locator('.now, .now-badge').count(), 0);
  const evening = await shopAt(o, 'jankara-222', { at: '2026-12-25T20:00:00+09:00', answer: find });
  assert.equal(await evening.locator('.night').count(), 0); assert.equal(await text(evening, 'td.now'), '900');
});

check('F45 F46 F47 two tiles as price.js says, for every type, 1 and 2+; only looked at, never saved', ['app.js', "customer: col === mine ? me.customer : col, holidays }; // my own", 'customer: me.customer, holidays }; // my own'], async o => {
  for (const id of ['jankara-222', 'manekineko-namba-hips-store']) {
    const page = await shopAt(o, id), solo = id.startsWith('jankara');
    assert.equal(await page.locator('[data-party]').count(), solo ? 2 : 0);
    const chips = await words(page, '[data-col]');
    if (solo) assert.deepEqual(chips, ['学生会員（あなた）', '学生', '会員', 'シニア', '一般']); else assert.ok(chips.some(c => c.endsWith('†')), chips.join());
    const tops = await page.locator('[data-col]').evaluateAll(l => l.map(e => [e.getBoundingClientRect().left, e.getBoundingClientRect().right]));
    assert.ok(tops.every(([l, r]) => l >= 0 && r <= 375), 'every type is on the screen');
    const seen = new Set();
    for (const party of solo ? ['solo', 'group'] : ['group']) for (const col of await page.locator('[data-col]').evaluateAll(l => l.map(e => e.dataset.col))) {
      if (solo) await page.click(`[data-party="${party}"]`);
      await page.click(`[data-col="${col}"]`);
      assert.equal(await page.getAttribute(`[data-col="${col}"]`, 'aria-pressed'), 'true');
      const [now, free] = await page.evaluate(async ([id, party, col]) => {
        const p = await import('./price.js'), get = async f => (await fetch(`data/${f}.json`)).json(), shop = (await get('shops')).find(s => s.id === id), q = { party, customer: col, holidays: await get('holidays') };
        return [p.currentPrice(shop, { ...q, now: new Date() })?.row.yen, p.freeOptions(shop, { ...q, start: new Date() }).find(x => !x.late && x.row.yen != null)?.row.yen];
      }, [id, party, col]);
      const yen = async sel => (await page.locator(sel).count() ? +(await text(page, sel)).replace(/\D/g, '') : undefined);
      assert.deepEqual([await yen('#s-now .mid'), await yen('#s-free .mid')], [now, free], `${id} ${party} ${col}`);
      seen.add(now);
    }
    assert.ok(seen.size > 1);
    if (solo) assert.match((await words(page, '#s-now'))[0], /昼 30分 · 平日.* 2名・一般$/);
    assert.equal(await saved(page, 'identity'), null, 'nothing saved');
    await page.click('#shop-back'); await waitTrail(page, 'search'); await page.click('.search-results .row');
    if (solo) assert.equal(await page.getAttribute('[data-party="solo"]', 'aria-pressed'), 'true', 'a new opening starts with mine');
    await page.goBack(); await page.goBack(); await waitTrail(page, '');
    assert.equal(await text(page, WHO_NOW), '1名・学生会員');
  }
});

check('F48 F49 F50 table: days, third column, legend, last entries, the cell that applies now, words for a number, date heading', ['app.js', 'r.otherCols.slice(1)', 'r.otherCols.slice(2)'], async o => {
  const free = (day, yen, last, more) => ROW('17:00-23:00', day, yen, { name: 'フリータイム', plan: 'free_time', last_entry: last, ...more });
  const page = await shopAt(o, 'jankara-222', { answer: changed({ 'jankara-222': { prices: [ROW('18:00-05:00', 'weekday', 500), ROW('18:00-05:00', 'fri+sat', 600), ROW('18:00-05:00', 'sun+hol', 700),
    free('weekday', 1500, '20:00'), free('sat+sun+hol', null, '19:00', { text: '未実施' })] } }) });
  assert.deepEqual(await words(page, '.prices thead th'), ['', '平日', '休日']);
  assert.deepEqual(await words(page, '.prices tbody tr'), ['夜 30分 いま 18:00–5:00 500 600', '日・祝 700', 'フリータイム いま 17:00–23:00 · 受付〜20:00（平日）・19:00（休日） 1,500 未実施']);
  assert.deepEqual(await words(page, '.prices td.now'), ['500', '1,500']);
  assert.match(await text(page, '.day-legend'), /^休日＝/);
  await page.clock.fastForward('02:00:00'); // 20:50: too late for free time
  await page.waitForFunction(() => document.querySelectorAll('.prices td.now').length === 1);
  assert.match((await words(page, '#s-free'))[0], /受付できるものなし/);
  const dated = await shopAt(o, 'jankara-222', { answer: changed({ 'jankara-222': { prices: [ROW('18:00-05:00', 'weekday', 810, { dates: ['2026-12-23~2026-12-23'], day_label: '12/23' })] } }) });
  assert.deepEqual(await words(dated, '.prices thead th'), ['', '12/23(水)', '']);
  assert.match((await words(dated, '#s-now'))[0], /810円 夜 30分 · 12\/23\(水\)/);
  const text30 = await shopAt(o, 'jankara-222', { answer: changed({ 'jankara-222': { prices: [ROW('18:00-05:00', 'weekday', null, { text: '0円（3時間まで）', drinks_included: false })] } }) });
  assert.equal(await text(text30, '#s-now .mid'), '0円（3時間まで）');
  assert.doesNotMatch(await text(text30, '#s-now'), /\+1D/);
});

check('F51 F52 F53 price and drink line, machines, the notes fold', ['app.js', 's.prices.every(x => x.drinks_included)', 'false'], async o => {
  const page = await shopAt(o, 'jankara-222', { answer: changed({ 'jankara-222': { notes: ['注意<b>1'], prices: [ROW('18:00-05:00', 'weekday', 500, { slot_note: '枠の注意' })] } }) });
  assert.equal(await text(page, '.price-line'), '料金（円・税込） · ドリンク飲み放題');
  assert.deepEqual(await words(page, '.chips li'), frozen.find(s => s.id === 'jankara-222').machines);
  assert.equal(await text(page, '.fold summary'), 'お店からの注意（2）');
  assert.equal(await page.locator('.fold li').first().isVisible(), false);
  await page.click('.fold summary');
  assert.deepEqual(await words(page, '.fold li'), ['注意<b>1', '夜 30分：枠の注意']);
  const site = await shopAt(o, 'manekineko-namba-hips-store');
  assert.equal(await text(site, '.price-line'), '料金（円・税込）');
});

check('F54 E14 where the prices come from; amber only after 90 days', ['app.js', 'days > 90', 'days > 9'], async o => {
  const page = await shopAt(o, 'jankara-222'), s = frozen.find(x => x.id === 'jankara-222');
  assert.equal(await text(page, '.source'), `料金は${s.prices_as_of}時点 · 最終確認 ${s.fetched_at}`);
  const typed = checked_on => changed({ 'jankara-222': { manual: { checked_on, source: 'https://x.test/list.pdf' } } });
  const fresh = await shopAt(o, 'jankara-222', { answer: typed('2026-10-01') });
  assert.match(await text(fresh, '.source'), /公式の料金表から手入力 · 2026-10-01確認/);
  assert.equal(await fresh.getAttribute('.source a', 'href'), 'https://x.test/list.pdf');
  assert.doesNotMatch(await text(fresh, '#shop-body'), /日経っています/);
  const old = await shopAt(o, 'jankara-222', { answer: typed('2026-09-01') });
  assert.match(await text(old, '#shop-body'), /確認から113日経っています。最新の料金は公式の料金表でご確認ください。/);
});

check('F55 F56 この店にする: says so, a way to the plan, a second tap clears it; booking, phone or nothing', ['app.js', 'plan.shopId = chosen ? null : s.id', 'plan.shopId = s.id'], async o => {
  const page = await shopAt(o, 'jankara-222'), shop = async () => JSON.parse(await saved(page, 'plan') ?? '{}').shopId;
  assert.deepEqual(await words(page, '#shop-foot > *'), ['この店にする', '空き状況・予約']);
  assert.match(await page.getAttribute('#shop-foot a', 'href'), /getVacancyList\?facilityId=222/);
  await page.click('[data-choose]');
  assert.match(await text(page, '#toast'), /「宗右衛門町店」をプランに設定しました/);
  assert.deepEqual([await text(page, '[data-choose]'), await page.getAttribute('[data-choose]', 'aria-pressed'), await shop()], ['選択中', 'true', 'jankara-222']);
  await page.click('#toast button'); await waitTrail(page, 'search > card > plan');
  assert.match(await text(page, '#plan-page'), /宗右衛門町店/);
  await page.click('[data-clear]'); await page.goBack(); await waitTrail(page, 'search > card');
  assert.equal(await text(page, '[data-choose]'), 'この店にする', 'cleared on the plan, seen here');
  await page.click('[data-choose]'); await page.click('[data-choose]');
  assert.deepEqual([await text(page, '[data-choose]'), await shop()], ['この店にする', null]);
  const phone = await shopAt(o, 'karaokekan-233');
  assert.deepEqual([await text(phone, '#shop-foot a'), await phone.getAttribute('#shop-foot a', 'href')], ['電話で空き確認', 'tel:06-4862-6502']);
  const neither = await shopAt(o, 'karaokekan-233', { answer: changed({ 'karaokekan-233': { tel: null } }) });
  assert.deepEqual(await words(neither, '#shop-foot > *'), ['この店にする']);
});

check('E8 no 30-minute price right now; no price at all today', ['app.js', "rows.length || price || free ? `<div", "true ? `<div"], async o => {
  const shut = await shopAt(o, 'jankara-222', { answer: changed({ 'jankara-222': { prices: [ROW('08:00-12:00', 'weekday', 500)] } }) });
  assert.match(await text(shut, '#s-now'), /いまの時間帯の30分料金は掲載されていません/);
  assert.equal(await shut.locator('.prices tbody tr').count(), 1);
  const none = await shopAt(o, 'karaokekan-233');
  assert.match(await text(none, '.price-area'), /今日の料金は掲載されていません。/);
  assert.equal(await none.locator('#shop-body .two, .prices').count(), 0, 'no tile says "none open": nothing is known');
});

check('F71 F47 the open shop follows the clock and keeps the scroll place, the focus, the fold and what is looked at', ['app.js', '  if (shopView) drawShop(); // the price', '  // the price'], async o => {
  const page = await shopAt(o, 'jankara-222');
  await page.click('[data-party="group"]'); await page.click('[data-col="general"]'); await page.click('.fold summary');
  await page.evaluate(() => { document.querySelector('#shop-body').scrollTop = 200; document.querySelector('[data-col="general"]').focus({ preventScroll: true }); });
  const state = () => page.evaluate(() => ({ top: document.querySelector('#shop-body').scrollTop, open: document.querySelector('.fold').open, col: document.activeElement.dataset.col, on: [...document.querySelectorAll('#shop-body [aria-pressed="true"]')].map(e => e.textContent) }));
  const before = await state(), price = await text(page, '#s-now');
  assert.deepEqual(before, { top: 200, open: true, col: 'general', on: ['2名以上', '一般'] });
  await page.clock.fastForward('12:00'); // 19:02
  await page.waitForFunction(() => /夜/.test(document.querySelector('#s-now').textContent));
  assert.notEqual(await text(page, '#s-now'), price);
  assert.deepEqual(await state(), before);
});

check('Shop page: the price first, both buttons on screen, no figure cut, at both sizes and in every language', ['style.css', 'clamp(130px, 23vh, 190px)', '420px'], async o => {
  for (const [size, most] of [[[375, 812], 300], [[320, 568], 330]]) for (const lang of ['ja', 'en', 'zh-Hant']) for (const id of ['karaokekan-233', 'jankara-222']) {
    const page = await shopAt(o, id, { size, at: '2027-01-13T20:10:00+09:00', saved: { ...SEEN, 'kmap.lang': lang } }); // after the year-end prices
    const got = await page.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return { price: r('#s-now .mid').top, foot: r('#shop-foot').bottom, cut: [...document.querySelectorAll('#shop-body .two .tile, #shop-body .two .mid')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length,
      out: [...document.querySelectorAll('.two .mid')].filter(e => { const x = document.createRange(); x.selectNodeContents(e); return x.getBoundingClientRect().right > e.closest('.tile').getBoundingClientRect().right - 4; }).length }; });
    assert.ok(got.price <= most && got.foot <= size[1] && !got.cut && !got.out, `${size} ${lang} ${id}: ${JSON.stringify(got)}`);
  }
  assert.match(await readFile(join(ROOT, 'index.html'), 'utf8'), /name="format-detection" content="telephone=no, date=no/);
});

check('Shop page on a wide screen: a column beside the map; a tap on the empty map closes it', ['app.js', 'else if (wide.matches) nav.back();', ''], async o => {
  const page = await shopAt(o, 'jankara-222', { size: [1200, 800] });
  const [col, map] = await page.evaluate(() => ['#shop-page', '#map'].map(q => document.querySelector(q).getBoundingClientRect().toJSON()));
  assert.ok(col.width === 400 && map.left >= 400 && map.width > 700, JSON.stringify([col, map]));
  assert.ok(await page.locator('.pin.open').isVisible());
  await page.click('#map', { position: { x: 30, y: 700 } });
  await waitTrail(page, 'search');
});

// ---------- Plan page ----------
const SHOP3 = 'manekineko-tsutsujigaoka-store'; // free time, a pack on some days, + 1D, no 1-person price
const planAt = async (o, shopId, more, { people = 1, type = 'student_member', ...opts } = {}) => {
  const page = await o({ ...opts, saved: { ...PLAN(shopId, { date: '2026-12-26', ...more }), 'kmap.identity': JSON.stringify({ count: people, customer: type }), ...opts.saved } });
  await page.click('#t-plan'); await waitTrail(page, 'plan');
  return page;
};
const planSaved = async page => JSON.parse(await saved(page, 'plan'));
const amber = page => words(page, '#plan-page .alert');
const planTotalOf = async page => (await text(page, '#plan-page .total')).replace(/\s/g, '');

check('F58 the shop: name opens it, walking time, the period of the planned day', ['app.js', '  if (d.id) return openShop(d.id);\n  if (d.clear', '  if (d.clear'], async o => {
  const page = await planAt(o, 'jankara-222');
  assert.deepEqual(await amber(page), ['期間限定の料金（12/18(金)〜1/3(日)）です。']);
  assert.doesNotMatch(await text(page, '#plan-page .deep'), /徒歩/);
  // The large total's own box used to lie over the lower edge of these two: 37 px left to tap.
  await settle(page);
  for (const sel of ['.plan-shop', '[data-clear]']) assert.ok(await page.locator(`#plan-page ${sel}`).evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 2)); }), `${sel} takes taps to its lower edge`);
  await page.locator('#loc-btn').dispatchEvent('click'); // the location becomes known while the plan is open
  await page.waitForFunction(() => /徒歩約\d+分/.test(document.querySelector('#plan-page .deep').textContent));
  await page.click('.plan-shop'); await waitTrail(page, 'plan > card');
  assert.equal(await text(page, '#shop-name'), '宗右衛門町店');
  await page.goBack(); await waitTrail(page, 'plan');
  const later = await planAt(o, 'jankara-222', { date: '2027-01-12' });
  assert.deepEqual(await amber(later), [], 'no period on that day');
});

check('F59 total first and large, at the top although it was scrolled, on screen at both sizes; as price.js says', ['app.js', 'e.perPerson * me.count : null', 'e.perPerson * 2 : null'], async o => {
  for (const [size, most] of [[[375, 812], 200], [[320, 568], 200]]) {
    const page = await planAt(o, 'jankara-255', { mode: 'free', start: '18:30' }, { size }); // the longest shop name
    await page.evaluate(() => { document.querySelector('#plan-body').scrollTop = 300; });
    assert.ok(await page.evaluate(() => document.querySelector('#plan-body').scrollTop) > 30, 'it can be scrolled');
    await page.goBack(); await waitTrail(page, ''); await page.click('#t-plan'); await waitTrail(page, 'plan');
    const [top, total, foot] = await page.evaluate(() => [document.querySelector('#plan-body').scrollTop, document.querySelector('.total').getBoundingClientRect().bottom, document.querySelector('#plan-foot').getBoundingClientRect().bottom]);
    assert.ok(top === 0 && total < most && foot <= size[1], JSON.stringify([size, top, total, foot]));
  }
  for (const people of [1, 3]) for (const [id, more] of [['jankara-222', {}], [SHOP3, { start: '20:30' }], ['jankara-222', { mode: 'free', start: '18:30' }]]) {
    const page = await planAt(o, id, more, { people });
    const per = await page.evaluate(async ([id, people]) => {
      const { estimate } = await import('./price.js'), get = async f => (await fetch(`data/${f}.json`)).json(), p = JSON.parse(localStorage['kmap.plan']);
      return estimate((await get('shops')).find(s => s.id === id), { party: people > 1 ? 'group' : 'solo', customer: 'student_member', start: new Date(`${p.date}T${p.start}:00+09:00`), mode: p.mode, blocks: p.blocks, freeKey: p.freeKey, holidays: await get('holidays') }).perPerson;
    }, [id, people]);
    assert.ok(per > 0);
    assert.equal(await planTotalOf(page), `約${(per * people).toLocaleString('en')}円`);
    assert.match(await text(page, '#plan-page .deep .dots'), new RegExp(`^1人 ${per.toLocaleString('en')}円 × ${people}名\\s*学生会員$`));
  }
});

check('F60 a cheaper free time: name, price, until, how much less each; one tap switches', ['app.js', 'e.perPerson - free.row.yen : null', 'e.perPerson : null'], async o => {
  const page = await planAt(o, SHOP3, { date: '2026-12-23', start: '20:30', blocks: 10 }, { people: 3 });
  assert.equal(await planTotalOf(page), '約7,500円');
  assert.equal((await words(page, '.hint > span'))[0], 'フリータイムなら1人1,750円†+1D 〜5:00 1人750円安い');
  await page.click('.hint [data-free]');
  assert.equal(await planTotalOf(page), '約5,250円');
  assert.equal(await page.locator('.hint').count(), 0);
  const now = await planSaved(page);
  assert.deepEqual([now.mode, now.blocks, now.freeKey], ['free', 10, '夜|フリータイム|18:00-05:00']);
  for (const more of [{ start: '20:30', blocks: 1 }, { start: '04:00', blocks: 10 }]) assert.equal(await (await planAt(o, SHOP3, more)).locator('.hint').count(), 0, 'dearer, or a part without a price');
});

check('F60 the cheaper free time carries its marks, each explained, as after switching', ['app.js', 'yen: cell(free.row, true) })}</b><span class="sub">', 'yen: yenText(free.row.yen) })}</b><span class="sub">'], async o => {
  const page = await planAt(o, SHOP3, { date: '2026-12-23', start: '20:30', blocks: 10 });
  const said = await text(page, '.hint b'), explained = (await words(page, '.hint li')).map(x => x.match(/^(＊|†|\+1D)/)[0]);
  assert.equal(explained.join(' '), '＊ † +1D');
  await page.click('.hint [data-free]');
  const price = (await text(page, '.frees [aria-pressed=true] .fo-price b')).replace(/\s/g, '');
  assert.match(price, /＊†\+1D$/);
  assert.equal(said.replace(/\s/g, ''), `フリータイムなら1人${price}`);
});

check('F61 時間で指定 / フリータイム: the other keeps its length and its choice', ['app.js', 'else if (d.mode) plan.mode = d.mode;', 'else if (d.mode) Object.assign(plan, { mode: d.mode, freeKey: null });'], async o => {
  const page = await planAt(o, 'manekineko-dotonbori-store', { start: '23:30', blocks: 7 });
  assert.match(await text(page, '#plan-size'), /長さ・人数[\s\S]*3.5時間[\s\S]*1名/);
  await page.click('#plan-page [data-mode="free"]');
  assert.doesNotMatch(await text(page, '#plan-size'), /長さ|時間/);
  await page.locator('.frees button').nth(1).click();
  const dear = await planTotalOf(page);
  assert.match(await text(page, '.frees [aria-pressed=true]'), /深夜フリー/);
  await page.click('#plan-page [data-mode="time"]');
  assert.match(await text(page, '#plan-size'), /3.5時間/);
  await page.click('#plan-page [data-mode="free"]');
  assert.equal(await planTotalOf(page), dear);
  assert.match(await text(page, '.frees [aria-pressed=true]'), /深夜フリー/);
});

check('F62 date and time: chips over the pickers; an empty one and yesterday are ignored; 今に戻す', ['app.js', "if (!input.value || (k === 'date' && input.value < jst(new Date()).ymd))", 'if (false)'], async o => {
  const page = await planAt(o, 'jankara-222'), when = () => words(page, '#plan-page .chip:has(input)');
  await settle(page); // the page has grown to its full size
  assert.deepEqual(await when(), ['12/26(土)', '20:00']);
  assert.equal(await page.getAttribute('#plan-date', 'min'), '2026-12-23');
  for (const id of ['plan-date', 'plan-start']) { // the picker covers its whole chip
    const same = await page.locator(`#${id}`).evaluate(e => { const a = e.getBoundingClientRect(), b = e.parentElement.getBoundingClientRect(); return [a.x - b.x, a.y - b.y, a.width - b.width, a.height - b.height].every(d => Math.abs(d) < 1) && [[b.x + 4, b.y + 4], [b.right - 4, b.bottom - 4]].every(p => document.elementFromPoint(...p) === e); });
    assert.ok(same, id);
  }
  await page.fill('#plan-date', '2026-12-31'); await page.fill('#plan-start', '22:05');
  assert.deepEqual(await when(), ['12/31(木)', '22:05']);
  let now = await planSaved(page);
  assert.deepEqual([now.date, now.start], ['2026-12-31', '22:05']);
  for (const [id, value] of [['plan-date', ''], ['plan-date', '2026-12-22'], ['plan-start', '']]) {
    await page.fill(`#${id}`, value);
    assert.deepEqual(await when(), ['12/31(木)', '22:05'], `${id} "${value}"`);
    assert.deepEqual(await planSaved(page), now);
    assert.deepEqual([await page.inputValue('#plan-date'), await page.inputValue('#plan-start')], ['2026-12-31', '22:05'], 'the picker shows the plan again');
  }
  await page.click('[data-now]');
  now = await planSaved(page);
  assert.equal(now.date, '2026-12-23'); assert.match(now.start, /^18:5\d$/);
  assert.equal((await when())[0], '12/23(水)');
});

check('F63 length: 30-minute steps from 30分 to 12時間', ['app.js', 'plan.blocks = Math.min(24,', 'plan.blocks = Math.min(23,'], async o => {
  const page = await planAt(o, 'jankara-222', { blocks: 2 }), less = page.locator('[data-blocks="-1"]'), more = page.locator('[data-blocks="1"]'), length = () => page.locator('[data-blocks="-1"] + b').innerText();
  await less.click();
  assert.equal(await length(), '30分'); assert.ok(await less.isDisabled());
  await more.click(); await more.click();
  assert.equal(await length(), '1.5時間');
  for (let i = 0; i < 21; i++) await more.click();
  assert.equal(await length(), '12時間'); assert.ok(await more.isDisabled());
  assert.equal((await planSaved(page)).blocks, 24);
});

check('F64 free-time choices: name, window, last entry, note, price each; past last entry is off and says so', ['app.js', "o.late ? 'disabled' : ''", "''"], async o => {
  const page = await planAt(o, 'jankara-222', { date: '2026-12-23', mode: 'free', start: '18:30' }), all = await words(page, '.frees button');
  assert.match(all[0], /^夕方フリータイム 15:00–21:00 最終受付 19:00 2,980円\S* ?\/人$/);
  assert.match(all[1], /^昼フリータイム 10:00–19:00 最終受付 16:00 受付終了 2,780円\S* ?\/人$/);
  assert.deepEqual(await page.locator('.frees button').evaluateAll(l => l.map(b => [b.disabled, b.getAttribute('aria-pressed')])), [[false, 'true'], [true, 'false']]);
  const note = await planAt(o, SHOP3, { date: '2026-12-23', mode: 'free', start: '20:30' });
  await note.click('[data-now]');
  assert.match((await words(note, '.frees button')).join(), /金曜日のフリータイムは11:00～18:00|最終受付 1:59/);
  const two = await planAt(o, 'manekineko-dotonbori-store', { mode: 'free', start: '23:30' });
  await two.locator('.frees button').nth(1).click();
  assert.match((await planSaved(two)).freeKey, /深夜フリー/);
});

check('F65 people and type on the plan: the total follows, saved with who is going', ['app.js', 'if (!b || applyIdentity(b)) return;', 'if (!b) return;'], async o => {
  const page = await planAt(o, 'jankara-222'), one = await planTotalOf(page);
  await page.click('#plan-page [data-customer="general"]');
  const general = await planTotalOf(page);
  await page.click('#plan-page [data-count="1"]');
  assert.equal(new Set([one, general, await planTotalOf(page)]).size, 3);
  assert.equal(await saved(page, 'identity'), '{"count":2,"customer":"general"}');
  assert.match(await text(page, '#plan-page .deep .dots'), /× 2名\s*一般/);
  assert.deepEqual(Object.keys(await planSaved(page)), ['date', 'start', 'mode', 'blocks', 'freeKey', 'shopId'], 'the plan keeps its shape');
  await page.goBack(); await waitTrail(page, '');
  assert.equal(await text(page, WHO_NOW), '2名・一般');
});

check('F66 計算の内訳: a line per slot adds up to the price each, marks named on the row and explained, estimate, price date', ['app.js', '× ${g.count}`', '× 1`'], async o => {
  const page = await planAt(o, SHOP3, { date: '2026-12-24', start: '14:00', blocks: 10 });
  assert.equal((await words(page, '#plan-page .fold summary'))[0], '計算の内訳 · ＊ † +1D');
  await page.click('#plan-page .fold summary');
  const lines = await words(page, '#plan-rest .notes li'), slots = lines.filter(l => / × \d+$/.test(l));
  assert.match(slots[0], /^14:00–18:00 昼 30分 平日：165円＊†\+1D × 8$/);
  const sum = slots.map(l => l.match(/：([\d,]+)円.* × (\d+)$/)).reduce((n, m) => n + m[1].replace(',', '') * m[2], 0);
  assert.equal(await planTotalOf(page), `約${sum.toLocaleString('en')}円`);
  const rest = lines.slice(slots.length).join('\n');
  for (const w of ['目安です。', '＊1名料金の記載なし', '†学生会員の料金がない店舗は', '+1D：ドリンク1杯', '全員が「学生会員」として計算。料金は2026-11-09時点']) assert.ok(rest.includes(w), w);
  await page.click('#plan-page [data-blocks="1"]');
  assert.ok(await page.locator('#plan-rest .notes').isVisible(), 'stays open');
});

check('F67 compare: the full list at the plan\'s time and kind; back to a list that is open already', ['app.js', "openList({ at: 'plan', mode: plan.mode === 'free' ? 'free' : '30min' })", "openList({ mode: '30min' })"], async o => {
  const page = await planAt(o, 'jankara-222', { mode: 'free', start: '20:30' });
  assert.equal(await text(page, '#plan-foot'), 'このプランの時間で比較（20:30）');
  await page.click('[data-compare-plan]'); await waitTrail(page, 'plan > map');
  assert.match(await text(page, '#map-title'), /^12\/26\(土\) 20:30の最安$/);
  assert.match(await text(page, '#when [data-mode][aria-pressed=true]'), /フリータイム/);
  assert.equal(await page.getAttribute('#map-page', 'data-size'), '2');
  await page.goBack(); await waitTrail(page, 'plan'); await page.goBack(); await waitTrail(page, '');
  await openMap(page); await page.click('#list .row'); await waitTrail(page, 'map > card');
  await page.click('[data-choose]'); await page.click('#toast button'); await waitTrail(page, 'map > card > plan');
  await page.click('[data-compare-plan]'); await waitTrail(page, 'map');
  assert.match(await text(page, '#map-title'), /20:30の最安$/);
});

check('E9 no shop: the visit, what is missing, and a button that finds one', ['app.js', "s ? t('このプランの時間で比較（{time}）', time) : t(", "true ? t('このプランの時間で比較（{time}）', time) : t("], async o => {
  const page = await planAt(o, null, { start: '20:30' });
  assert.deepEqual(await words(page, '#plan-page .deep'), ['12/26(土) 20:30〜 2時間 店を選ぶと合計が出ます']);
  assert.equal(await page.locator('#plan-page .total, #plan-page .fold, [data-clear]').count(), 0);
  assert.equal(await text(page, '#plan-foot'), '20:30に安い店を選ぶ');
  await page.click('[data-compare-plan]'); await waitTrail(page, 'plan > map');
  assert.match(await text(page, '#map-title'), /20:30の最安$/);
  await page.click('#list .row'); await waitTrail(page, 'plan > map > card'); await page.click('[data-choose]');
  await page.click('#toast button'); await waitTrail(page, 'plan');
  assert.match(await planTotalOf(page), /^約[\d,]+円$/, 'the shop found is in the plan');
});

check('E10 E11 no prices: says why, official link; a part without a price: no total, the sum of the rest', ['app.js', "e.segs.some(g => g.yen != null) ?", "true ?"], async o => {
  for (const [id, why] of [['manekineko-mukonoso-store', /^この店舗の料金はアプリに掲載していません（公式サイトの料金表が画像・PDFのため）。$/], ['bigecho-0117', /^この店舗の料金表はアプリで読み取れないため掲載していません。$/]]) {
    const page = await planAt(o, id), shop = frozen.find(s => s.id === id);
    assert.equal(await planTotalOf(page), '料金を確認');
    const said = await amber(page);
    assert.equal(said.length, 1); assert.match(said[0], why);
    assert.equal(await page.getAttribute('#plan-top a', 'href'), shop.price_url ?? shop.source_url);
    assert.equal(await page.getAttribute('#plan-top a', 'rel'), 'noopener');
  }
  const part = await planAt(o, SHOP3, { date: '2026-12-24', start: '04:00' });
  assert.equal(await planTotalOf(part), '計算できません');
  assert.deepEqual(await amber(part), ['一部の時間帯に料金の掲載がありません。掲載分のみ：1人 500円']);
  for (const [lang, said] of [['ja', 'この時間の料金は掲載されていません。'], ['en', 'No price is listed for this time.'], ['zh-Hant', '此時間未列出價格。']]) { // nothing in the whole time has a price: no amount, or 0円 looks like one
    const none = await planAt(o, SHOP3, { date: '2026-12-24', start: '05:00', blocks: 2 }, { saved: { 'kmap.lang': lang } });
    assert.deepEqual(await amber(none), [said]);
  }
  await part.click('#plan-page .fold summary');
  assert.match((await words(part, '#plan-rest .notes li'))[1], /^5:00–6:00：料金の掲載なし（営業時間外の可能性）$/);
});

check('E12 no free time: past last entry, none listed, not offered (never "past last entry"), no shop yet', ['app.js', 'e.options.length && e.options.every(o => o.late) ?', 'e.options.length ?'], async o => {
  const say = async (id, more, opts) => { const page = await planAt(o, id, { mode: 'free', ...more }, opts); return [await amber(page), page]; };
  const [late, page] = await say(SHOP3, { start: '04:00' });
  assert.deepEqual(late, ['この開始時刻から使えるフリータイムがありません（最終受付を過ぎています）。']);
  assert.equal(await planTotalOf(page), '計算できません');
  assert.ok(await page.locator('.frees button').isDisabled());
  assert.deepEqual((await say(SHOP3, { start: '04:00' }, { type: 'senior' }))[0], ['この開始時刻に使えるフリータイムの掲載がありません。']);
  const [not, sheet] = await say('manekineko-sangenjaya-store', { start: '04:00', date: '2026-12-24' });
  assert.deepEqual(not, ['この開始時刻に使えるフリータイムの掲載がありません。']);
  assert.match((await words(sheet, '.frees button'))[0], /未実施/);
  const [, empty] = await say(null, {});
  assert.match(await text(empty, '#plan-rest'), /^店舗を選ぶと、使えるフリータイムが表示されます。/);
});

check('Plan: a start that has passed is said, and the saved plan stays as it is', ['app.js', 'Date.now() - planStart() > HALF_MS ?', 'false ?'], async o => {
  const early = await planAt(o, 'jankara-222', { date: '2026-12-23', start: '14:00' });
  assert.equal((await amber(early))[0], '開始時刻を過ぎています。');
  assert.equal((await planSaved(early)).start, '14:00');
  await early.click('[data-now]');
  assert.doesNotMatch((await amber(early)).join(), /過ぎています/);
  const soon = await planAt(o, 'jankara-222', { date: '2026-12-23', start: '18:45' });
  assert.doesNotMatch((await amber(soon)).join(), /過ぎています/);
  await soon.clock.fastForward('31:00');
  await soon.waitForFunction(() => /開始時刻を過ぎています/.test(document.querySelector('#plan-page').textContent));
});

check('Plan: the minute clock and a change keep the open picker, the scroll place, the focus and the fold', ['app.js', "if (!same || el.drawn !== html) redraw(el, el.drawn = html, same); };\n  label('plan-back'", "redraw(el, html, false); };\n  label('plan-back'"], async o => {
  const page = await planAt(o, 'jankara-222', { date: '2026-12-23', start: '18:21' }, { size: [320, 568] });
  await page.click('#plan-page .fold summary');
  await page.evaluate(() => { window.pickers = ['plan-date', 'plan-start'].map(id => document.getElementById(id)); document.querySelector('#plan-body').scrollTop = 250; document.querySelector('#plan-page [data-customer="general"]').focus({ preventScroll: true }); });
  const state = () => page.evaluate(() => ({ pickers: window.pickers.every(e => e.isConnected), y: Math.round(document.activeElement.getBoundingClientRect().y), focus: document.activeElement.dataset.customer, open: document.querySelector('#plan-page .fold').open }));
  const before = await state();
  assert.ok(before.pickers && before.open && before.focus === 'general', JSON.stringify(before));
  await page.clock.fastForward('02:00');
  await page.waitForFunction(() => /開始時刻を過ぎています/.test(document.querySelector('#plan-top').textContent)); // redrawn: a line more above
  assert.deepEqual(await state(), before);
  await page.keyboard.press('Enter'); // a tap on 一般
  assert.deepEqual(await state(), before);
  await page.focus('#plan-start'); await page.fill('#plan-start', '21:00');
  assert.deepEqual([await page.evaluate(() => [window.pickers.every(e => e.isConnected), document.activeElement.id]), (await planSaved(page)).start].flat(), [true, 'plan-start', '21:00']);
});

check('Plan: every field survives a reload, from kmap.plan and kmap.identity', ['store.js', "savePlan = plan => set('kmap.plan', plan)", "savePlan = plan => set('kmap.plan', { ...plan, blocks: 4 })"], async o => {
  const page = await planAt(o, 'manekineko-dotonbori-store', { blocks: 4 });
  await page.fill('#plan-date', '2026-12-28'); await page.fill('#plan-start', '23:30'); await page.click('#plan-page [data-blocks="1"]');
  await page.click('#plan-page [data-mode="free"]'); await page.locator('.frees button').nth(1).click(); await page.click('#plan-page [data-count="1"]'); await page.click('#plan-page [data-customer="member"]');
  const look = async () => [await text(page, '#plan-page .deep'), await words(page, '.chip:has(input)'), await words(page, '.frees button'), await words(page, '#plan-page [aria-pressed=true]')];
  const before = await look(), kept = await planSaved(page);
  assert.deepEqual({ ...kept, freeKey: kept.freeKey.split('|')[1] }, { date: '2026-12-28', start: '23:30', mode: 'free', blocks: 5, freeKey: '深夜フリー', shopId: 'manekineko-dotonbori-store' });
  await page.reload(); await started(page); await page.click('#t-plan'); await waitTrail(page, 'plan');
  assert.deepEqual(await look(), before);
  await page.click('#plan-page [data-mode="time"]');
  assert.match(await text(page, '#plan-size'), /2.5時間/);
});

check('Plan over a shop, a shop over the plan: what is under stays as it was and takes no focus; × leaves the focus on the title', ['style.css', '.plan-top :is(#home, #map-page, #shop-page) { visibility: hidden;', '.plan-none { visibility: hidden;'], async o => {
  const page = await shopAt(o, 'jankara-222');
  await page.click('[data-party="group"]'); await page.click('[data-col="general"]');
  await page.click('[data-choose]'); await page.click('#toast button'); await waitTrail(page, 'search > card > plan'); await settle(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'plan-title');
  const only = async want => { // once the movement is over, this page and no other can be seen
    const now = () => page.evaluate(() => ['home', 'map-page', 'shop-page', 'plan-page'].filter(id => getComputedStyle(document.getElementById(id)).visibility === 'visible').join());
    for (let i = 0; i < 30 && await now() !== want; i++) await page.waitForTimeout(100);
    assert.equal(await now(), want);
  };
  await only('plan-page');
  assert.ok(await page.evaluate(() => !!document.elementFromPoint(180, 300).closest('#plan-page')));
  await page.click('.plan-shop'); await waitTrail(page, 'search > card'); // the shop is open already
  assert.deepEqual(await words(page, '#shop-body [aria-pressed="true"]'), ['2名以上', '一般'], 'what was looked at');
  await settle(page);
  await only('shop-page');
  await page.click('#shop-back'); await waitTrail(page, 'search'); await page.click(`${LAYER} header button`); await waitTrail(page, '');
  await page.click('#t-plan'); await page.click('.plan-shop'); await waitTrail(page, 'plan > card'); await settle(page);
  await only('shop-page');
  await page.goBack(); await waitTrail(page, 'plan'); await settle(page);
  await only('plan-page');
  assert.ok(await page.evaluate(() => document.activeElement.matches('.plan-shop')));
  await page.click('[data-clear]');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'plan-title');
  await page.goBack(); await waitTrail(page, ''); await settle(page);
  await only('home');
  assert.equal(await page.evaluate(() => document.activeElement.id), 't-plan');
});

check('Plan on a wide screen: a column beside the map; a tap on the empty map closes it', ['app.js', '!shopView && !planOnTop()', '!shopView'], async o => {
  const page = await planAt(o, 'jankara-222', {}, { size: [1200, 800] }); await settle(page);
  const [col, map] = await page.evaluate(() => ['#plan-page', '#map'].map(q => document.querySelector(q).getBoundingClientRect().toJSON()));
  assert.ok(col.width === 400 && map.left >= 400 && map.width > 700, JSON.stringify([col, map]));
  await page.click('#map', { position: { x: 30, y: 700 } });
  await waitTrail(page, '');
});

// ---------- Filters and search (part 6) ----------
const chipsOf = (page, kind) => page.locator(`${LAYER} [data-${kind}]`).allInnerTexts();
const listIds = page => page.locator('#list [data-id]').evaluateAll(l => l.map(e => e.dataset.id).sort()); // with the folded ones
const setFilters = async (page, ...taps) => { // from home and back: the shops that are left, as the button and the list say
  await page.click('#filter-btn'); await page.click(`${LAYER} [data-reset]`);
  await page.locator(`${LAYER} details`).evaluate(d => { d.open = true; });
  for (const t of taps) await page.click(`${LAYER} [${t}]`);
  const n = parseInt(await text(page, `${LAYER} [data-done]`));
  await page.keyboard.press('Escape'); await waitTrail(page, '');
  await openList(page);
  const ids = await listIds(page);
  await page.goBack(); await waitTrail(page, '');
  assert.equal(ids.length, n, `${taps}: the button and the list`);
  assert.equal(await text(page, '#t-map-btn'), `地図 ${n}店`);
  return ids;
};

check('F23 F24 chains with their number, two families and 14 models behind a fold: exactly the shops the data says', ['app.js', 'filters.machines.has(m) || filters.machines.has(family(m))', 'filters.machines.has(m)'], async o => {
  const page = await o();
  await page.click('#filter-btn');
  assert.equal(await page.locator(`${LAYER} details`).evaluate(d => d.open), false, 'the models are folded');
  await page.keyboard.press('Escape'); await waitTrail(page, '');
  const all = await setFilters(page), of = Object.fromEntries(frozen.map(s => [s.id, s]));
  assert.equal(all.length, 24);
  await page.click('#filter-btn');
  assert.equal(await text(page, `${LAYER} h2`), '絞り込み');
  const count = b => all.filter(id => of[id].brand === b).length;
  assert.deepEqual((await chipsOf(page, 'brand')).map(x => x.replace(/^(ジ|BE|ま|館)\s*/, '')), [`ジャンカラ ${count('jankara')}`, `ビッグエコー ${count('bigecho')}`, `まねきねこ ${count('manekineko')}`, `カラオケ館 ${count('karaokekan')}`]);
  const models = [...new Set(frozen.flatMap(s => s.machines))];
  assert.deepEqual((await chipsOf(page, 'machine')).slice(0, 2), ['JOYSOUND系すべて', 'DAM系すべて']);
  assert.match(await text(page, `${LAYER} summary`), new RegExp(`^機種を選ぶ（${models.length}）$`));
  await page.keyboard.press('Escape'); await waitTrail(page, '');
  const has = test => all.filter(id => test(of[id]));
  assert.deepEqual(await setFilters(page, 'data-brand="bigecho"', 'data-brand="manekineko"'), has(s => ['bigecho', 'manekineko'].includes(s.brand)), 'two chains');
  assert.deepEqual(await setFilters(page, 'data-machine="DAM"'), has(s => s.machines.some(m => /DAM/.test(m))));
  const one = models.find(m => { const n = has(s => s.machines.includes(m)).length; return n && n < 20; });
  assert.deepEqual(await setFilters(page, 'data-brand="jankara"', `data-machine="${one}"`), has(s => s.brand === 'jankara' && s.machines.includes(one)));
  await page.click('#filter-btn');
  assert.match(await text(page, `${LAYER} summary`), /1件選択中/);
  assert.equal(await page.locator(`${LAYER} details`).evaluate(d => d.open), true, 'open when one is picked');
});

check('F25 F26 F27 F28 price limits for who is going, what they leave out, reset, and the button off at 0', ['app.js', "`data-done ${shown.length ? '' : 'disabled'}`", '`data-done`'], async o => {
  const page = await o();
  await openList(page);
  const yen = await page.locator('#list .row:has(.rr-price)').evaluateAll(l => l.map(e => [e.dataset.id, parseInt(e.querySelector('.rr-price').innerText.replace(/,/g, ''))]));
  await page.goBack(); await waitTrail(page, '');
  await page.click('#filter-btn');
  assert.deepEqual(await chipsOf(page, 'cap'), ['指定なし', '200円以下', '300円以下', '500円以下']);
  assert.match(await text(page, LAYER), /いまの30分・1名・学生会員/);
  assert.doesNotMatch(await text(page, LAYER), /除外されます/);
  await page.click(`${LAYER} [data-cap="500"]`);
  assert.match(await text(page, LAYER), /いま30分料金のない店舗（営業時間外など）は除外されます/);
  await page.keyboard.press('Escape'); await waitTrail(page, '');
  for (const cap of [200, 300, 500]) assert.deepEqual(await setFilters(page, `data-cap="${cap}"`), yen.filter(x => x[1] <= cap).map(x => x[0]).sort(), `${cap}`);
  await page.click('#filter-btn');
  await page.click(`${LAYER} [data-brand="karaokekan"]`); await page.click(`${LAYER} [data-cap="200"]`);
  const done = page.locator(`${LAYER} [data-done]`);
  assert.equal(await done.innerText(), '0店を表示');
  assert.ok(await done.isDisabled(), 'off at 0');
  await page.click(`${LAYER} [data-reset]`);
  assert.equal(await done.innerText(), '24店を表示');
  assert.deepEqual(await page.locator(`${LAYER} [aria-pressed=true]`).allInnerTexts(), ['指定なし']);
  await done.click(); await waitTrail(page, '');
  await page.click('#filter-btn'); await page.click(`${LAYER} [data-brand="jankara"]`);
  await page.reload(); await started(page);
  assert.equal(await text(page, '#t-map-btn'), '地図 24店', 'this visit only');
});

const found = page => page.locator('.search-results .row b').allInnerTexts();
check('F29 F30 F31 E5 search: all shops, width, case, kana and spaces ignored, names first, 30 at most, nothing found', ['app.js', 'a.rank - b.rank || byWalk', 'byWalk'], async o => {
  const page = await o();
  await page.click('#search-btn');
  const ask = async q => { await page.fill('.search-input', q); return found(page); }, say = () => text(page, '.search-results');
  assert.equal(await say(), `全国${frozen.length}店舗から探せます`);
  const echo = frozen.filter(s => s.brand === 'bigecho').length;
  for (const q of ['ビッグエコー', 'ﾋﾞｯｸﾞｴｺｰ', 'びっぐえこー', 'ビッグ エコー']) assert.equal((await ask(q)).length, echo, q);
  assert.deepEqual(await ask('HIPS'), ['なんばＨＩＰＳ店']);
  assert.deepEqual(await ask('なんば　えこー 千日前'), ['ビッグエコーなんば千日前店', 'ビッグエコーなんばアムザ店'], 'every word, in the name or the address');
  assert.deepEqual((await ask('千日前')).slice(0, 4).sort(), ['ビッグエコーなんば千日前店', '千日前2号店', '千日前3号店', '千日前店'], 'names first, then addresses');
  assert.ok((await found(page)).length > 4);
  assert.equal((await ask('店')).length, 30);
  assert.match(await say(), /ほか12店舗。もう少し詳しく入力してください$/);
  assert.deepEqual(await ask('zzz'), []);
  assert.equal(await say(), '見つかりませんでした。漢字の地名や住所の一部（例：梅田、中央区）でも探せます');
  await ask('三軒茶屋');
  assert.equal((await text(page, '.search-results .row')).replace(/\s+/g, ' '), 'ま 三軒茶屋店 まねきねこ 東京都世田谷区三軒茶屋');
  const en = await o({ saved: { ...SEEN, 'kmap.lang': 'en' } });
  await en.click('#search-btn');
  for (const q of ['BIG ECHO', 'ｂｉｇｅｃｈｏ', 'ビッグエコー']) { await en.fill('.search-input', q); assert.equal((await found(en)).length, echo, `English: ${q}`); }
});

check('F32 E5 search: six nearest when the box is empty; words, results and place kept; keyboard only for an empty new box', ['app.js', 'if (!searchQ && !back) input.focus();', 'input.focus();'], async o => {
  const page = await o(), typing = () => page.evaluate(() => document.activeElement.matches('.search-input'));
  await page.click('#search-btn');
  assert.ok(await typing(), 'an empty box is ready to type in');
  assert.deepEqual(await found(page), [], 'no place known: no nearest shops');
  await page.goBack(); await waitTrail(page, '');
  await page.click('#t-map-btn'); await page.click('#loc-btn'); await page.locator('.me-dot').waitFor();
  await page.click('#map-back'); await waitTrail(page, '');
  await page.click('#search-btn');
  const far = s => Math.hypot(s.lat - NAMBA.latitude, (s.lng - NAMBA.longitude) * Math.cos(NAMBA.latitude * Math.PI / 180));
  assert.deepEqual(await found(page), [...frozen].sort((a, b) => far(a) - far(b)).slice(0, 6).map(s => s.name));
  assert.match(await text(page, '.search-results'), /近くの店舗[\s\S]*徒歩約\d+分/);
  await page.locator('.search-results .row').nth(5).click(); await waitTrail(page, 'search > card');
  await page.goBack(); await waitTrail(page, 'search');
  assert.equal(await typing(), false, 'back from a shop: no keyboard, also with an empty box');
  await settle(page); // the sheet it left has gone
  await page.click('.search-input'); await page.keyboard.type('hipx'); await page.keyboard.press('Backspace'); await page.keyboard.type('s'); // real keys, not only a filled box
  assert.deepEqual(await found(page), ['なんばＨＩＰＳ店']);
  await page.fill('.search-input', '大阪'); await page.press('.search-input', 'Enter');
  assert.equal(await typing(), false, 'Enter puts the keyboard away');
  const before = await found(page);
  assert.ok(before.length > 6);
  await page.goBack(); await waitTrail(page, ''); await settle(page);
  await page.click('#search-btn');
  assert.equal(await page.inputValue('.search-input'), '大阪');
  assert.deepEqual(await found(page), before);
  assert.equal(await typing(), false, 'earlier results are not covered');
  await settle(page);
  await page.evaluate(() => { document.querySelector('.layer .layer-body').scrollTop = 250; });
  const [field, top] = await page.evaluate(() => ['.field', '.pop header'].map(q => document.querySelector(`.layer:not(.leaving) ${q}`).getBoundingClientRect()).map(r => [r.top, r.bottom]));
  assert.ok(field[0] >= top[1] - 1 && field[1] < 260, `the box stays above the keyboard: ${field}`);
});

// ---------- Wide screens (part 6) ----------
const box = (page, q) => page.locator(q).first().evaluate(e => { const { left, right, top, bottom, width, height } = e.getBoundingClientRect(); return { left, right, top, bottom, width, height }; });
const seen = (page, x, y) => page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#map'), [x, y]); // the map itself is what lies there
for (const [w, h] of [[768, 1024], [1024, 768], [1280, 800]]) {
  check(`F70 wide ${w} × ${h}: a 400 px column, the map always beside it and back where it was, the shop in its middle, small sheets in the column`, ['app.js', ' && !(el === mapPage && wide.matches)', ''], async o => {
    const page = await o({ size: [w, h] }), mid = [(400 + w) / 2 + 60, h - 90], map = where => seen(page, ...mid).then(x => assert.ok(x, `the map is there: ${where}`));
    const column = async (q, where) => { await settle(page); const b = await box(page, q); assert.ok(b.left === 0 && b.right === 400 && b.bottom <= h + 1, `${where}: ${JSON.stringify(b)}`); };
    await map('home'); await column('#home', 'home');
    assert.equal(await page.locator('#t-map').isVisible(), false, 'no map tile');
    const groups = () => page.locator('.pin small').allInnerTexts(), start = await groups();
    await page.click('#t-free'); await waitTrail(page, 'map');
    await column('#list', 'list'); await map('list');
    assert.equal(await page.locator('#list-grip').isVisible(), false, 'no grip');
    await page.locator('#list .row').nth(2).click(); await waitTrail(page, 'map > card'); await page.clock.runFor(1500);
    await column('#shop-page', 'shop');
    const pin = await box(page, '.pin.open .mark'), m = await box(page, '#map');
    assert.ok(Math.abs((pin.top + pin.bottom) / 2 - (m.top + m.bottom) / 2) < 12 && Math.abs((pin.left + pin.right) / 2 - (m.left + m.right) / 2) < 60, `the shop in the middle: ${JSON.stringify([pin, m])}`);
    await page.click('[data-choose]'); await page.click('#toast button'); await waitTrail(page, 'map > card > plan');
    await column('#plan-page', 'plan'); await map('plan');
    for (const left of ['map > card', 'map', '']) { await page.goBack(); await waitTrail(page, left); await settle(page); await map(`back at "${left}"`); }
    assert.equal(await page.locator('#list').isVisible(), false, 'the list is gone at home');
    await page.click('#search-btn'); await page.fill('.search-input', '三軒茶屋'); await page.click('.search-results .row'); await waitTrail(page, 'search > card'); await page.clock.runFor(1500);
    assert.notDeepEqual(await groups(), start);
    await page.goBack(); await waitTrail(page, 'search'); await page.goBack(); await waitTrail(page, ''); await settle(page);
    assert.deepEqual(await groups(), start, 'the map is back where it was');
    assert.ok(await page.locator('#t-now').evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + 20, r.y + 20)); }), 'home takes taps');
    for (const b of ['#filter-btn', '#search-btn', '#settings-btn', '#t-now']) { await page.click(b); await column(`${LAYER} .pop`, b); await page.keyboard.press('Escape'); await waitTrail(page, ''); }
  });
}

check('F70 a tablet is turned: the open shop, list, plan and small sheet stay, the map follows', ['app.js', 'wide.onchange = () => {', '(() => {})(() => {});\nwide.onchanged = () => {'], async o => {
  const page = await o({ size: [744, 1133] }), turn = async on => { await page.setViewportSize(on ? { width: 1133, height: 744 } : { width: 744, height: 1133 }); await page.waitForFunction(w => innerWidth === w, on ? 1133 : 744); await page.clock.runFor(1500); await settle(page); };
  await page.click('#t-free'); await page.locator('#list .row').nth(2).click(); await waitTrail(page, 'map > card'); await settle(page);
  const name = await text(page, '#shop-name'), inBox = async (q, where) => { const p = await box(page, '.pin.open .mark'), m = await box(page, q); assert.ok(p.left > m.left && p.right < m.right && p.top > m.top && p.bottom < m.bottom, `${where}: the pin ${JSON.stringify(p)} in ${JSON.stringify(m)}`); };
  await inBox('#strip', 'upright');
  for (const on of [true, false, true]) {
    await turn(on);
    await waitTrail(page, 'map > card');
    assert.equal(await text(page, '#shop-name'), name);
    await inBox(on ? '#map-wrap' : '#strip', on ? 'on its side' : 'upright');
  }
  await page.goBack(); await waitTrail(page, 'map'); await settle(page);
  for (const on of [false, true, false]) {
    await turn(on);
    const l = await box(page, '#list'), h = on ? 744 : 1133;
    assert.ok(l.height > 200 && l.bottom <= h + 1 && l.width === (on ? 400 : 744), `the list: ${JSON.stringify(l)}`);
    assert.equal(await page.evaluate(() => document.querySelector('#map').parentElement.id), 'map-wrap');
  }
  await page.goBack(); await waitTrail(page, ''); await settle(page);
  await page.click('#filter-btn');
  await turn(true);
  assert.equal((await box(page, `${LAYER} .pop`)).width, 400);
  await page.keyboard.press('Escape'); await waitTrail(page, ''); await turn(false);
  assert.equal(await page.evaluate(() => document.querySelector('#map').parentElement.id), 't-map');
  assert.ok(await page.locator('#t-map .leaflet-container').isVisible());
});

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
  for (const e of document.querySelectorAll('#plan-page :is(.tile, .chip, .hint, .frees button, .step, .seg button, .main, header)')) { // no word cut or sticking out
    const b = e.getBoundingClientRect();
    if (!b.width || getComputedStyle(e).visibility === 'hidden') continue;
    for (const k of e.querySelectorAll('span, b, small, button')) { const x = k.getBoundingClientRect(); if (x.width && (x.left < b.left - 8 || x.right > b.right + (e.matches('.tile') ? 0 : 1) || x.bottom > b.bottom + 1)) bad.push(`${name(k)} sticks out of ${name(e)}`); }
    if (e.scrollWidth > e.clientWidth + 1 && !e.matches('.deep')) bad.push(`${name(e)} is cut`);
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} px wide`);
  for (const e of document.querySelectorAll('#shop-page *, #plan-page *, [role=dialog] *')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'auto' && !e.matches('.chip-row, .chips-toggle')) bad.push(`${name(e)} scrolls sideways`);
  for (const e of document.querySelectorAll('button, a[href], input, summary, [role=button]')) {
    const b = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!b.width || s.visibility === 'hidden' || e.closest('.leaflet-control-attribution, [hidden], [inert]') || s.display === 'inline') continue;
    if (b.width < 43.5 || b.height < 43.5) bad.push(`${name(e)} is ${Math.round(b.width)} × ${Math.round(b.height)}`);
    if (e.matches('input') && parseFloat(s.fontSize) < 16) bad.push(`${name(e)} text is ${s.fontSize}`);
  }
  return bad;
});
const SCREENS = { home: null, map: p => p.click('#t-map-btn'), half: async p => { await p.click('#t-map-btn'); await p.click('#list-grip'); }, list: openList, free: p => p.click('#t-free'), marks: async p => { await p.click('#t-free'); await p.click('#list-info'); }, plan: p => p.click('#t-plan'), 'plan fold': async p => { await p.click('#t-plan'); if (await p.isVisible('#plan-page .fold')) await p.click('#plan-page .fold summary'); },
  'plan free': async p => { await p.click('#t-plan'); await p.click('#plan-page [data-mode="free"]'); }, 'plan no shop': async p => { await p.click('#t-plan'); await p.click('[data-clear]'); }, filters: p => p.click('#filter-btn'),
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
for (const theme of ['red', 'blue', 'teal', 'violet', 'pink', 'gray'])
  check(`Contrast ${theme}: every text at least 4.5, light and dark`, ['style.css', '--muted: oklch(.47', '--muted: oklch(.6'], async o => {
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

check('Theme: kmap.theme picks it before the first paint, an unknown one is red', ['index.html', "localStorage.getItem('kmap.theme')", 'null'], async o => {
  const look = async theme => {
    const page = await o({ saved: theme ? { 'kmap.theme': theme } : SEEN });
    assert.equal(await saved(page, 'theme'), theme ?? null); // never written by itself
    return page.evaluate(() => getComputedStyle(document.querySelector('.deep')).backgroundColor);
  };
  const seen = [];
  for (const theme of [undefined, 'blue', 'teal', 'violet', 'pink', 'gray']) seen.push(await look(theme));
  assert.equal(new Set(seen).size, 6, 'six different colours');
  assert.equal(await look('green'), seen[0]);
  assert.equal(await look('red'), seen[0]);
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.indexOf('kmap.theme') < html.indexOf('rel="stylesheet"'), 'set before any stylesheet');
});

check('Phone bar: the colour of the page, for each theme, light and dark; the same before the app runs; the opening screen, the icon and the deep tile are one red', ['app.js', "addEventListener('change', paintBar)", "addEventListener('change', () => {})"], async o => {
  const page = await o({ context: { colorScheme: 'light' } }), seen = new Set();
  const bar = () => page.evaluate(() => { const c = document.createElement('canvas').getContext('2d'), rgb = v => { c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].join(); };
    const m = [...document.querySelectorAll('meta[name=theme-color]')].filter(x => matchMedia(x.media).matches); return [m.length, rgb(m[0].content), rgb(getComputedStyle(document.body).backgroundColor), m[0].content]; });
  const html = await readFile(join(ROOT, 'index.html'), 'utf8'), hex = s => `rgb(${html.match(new RegExp(`scheme: ${s}\\)" content="#(\\w+)"`))[1].match(/../g).map(x => parseInt(x, 16)).join(', ')})`;
  await page.click('#settings-btn');
  for (const theme of ['blue', 'teal', 'violet', 'pink', 'gray', 'red']) {
    await page.click(`${LAYER} [data-pick="${theme}"]`);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      let now = await bar();
      for (let i = 0; i < 20 && now[1] !== now[2]; i++) { await new Promise(r => setTimeout(r, 50)); now = await bar(); } // the page hears of it a moment later
      const [n, shown, ground, content] = now;
      assert.equal(n, 1); assert.equal(shown, ground, `${theme} ${colorScheme}`); seen.add(shown);
      if (theme === 'red') assert.equal(content, hex(colorScheme), 'index.html says the same');
    }
    await page.emulateMedia({ colorScheme: 'light' });
  }
  assert.equal(seen.size, 12);
  const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  const deep = await page.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.querySelector('.deep')).backgroundColor; c.fillRect(0, 0, 1, 1); return '#' + [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''); });
  assert.deepEqual([manifest.theme_color, manifest.background_color], [deep, deep]);
  for (const f of ['icon.svg', ...manifest.icons.map(i => i.src), 'icons/apple-touch-icon.png']) assert.equal(await page.evaluate(async f => { const i = new Image(); i.src = f; await i.decode(); const c = document.createElement('canvas').getContext('2d'); c.drawImage(i, 0, 0);
    return '#' + [...c.getImageData(2, 2, 1, 1).data].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join(''); }, f), deep, f);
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
try { await run({ run: async o => (await o()).evaluate(() => outside.letters.then(() => { document.body.offsetWidth; return document.fonts.ready.then(() => 1); })) }); } catch (e) { console.error(e.message); process.exit(1); } // one start first: a broken app would make every check wait, and the files from other sites are fetched once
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
