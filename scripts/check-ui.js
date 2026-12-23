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
const fetchOnce = req => {
  const url = req.url();
  if (!outside.has(url)) outside.set(url, fetch(url, { headers: { 'User-Agent': req.headers()['user-agent'] } }).then(async r => ({ status: r.status,
    headers: { 'content-type': r.headers.get('content-type') ?? '', 'access-control-allow-origin': '*' }, body: Buffer.from(await r.arrayBuffer()) })));
  return outside.get(url);
};
const browser = await launch();

// Opens the app. saved: what the phone already holds; size: [w, h]; at: the clock; context: more browser settings.
async function open(url, { saved = {}, size = [375, 812], at = '2026-12-23T18:50:00+09:00', real = false, context = {} } = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo', geolocation: NAMBA, permissions: ['geolocation'], serviceWorkers: real ? 'allow' : 'block', ...context });
  ctx.setDefaultTimeout(5000);
  if (!real) await ctx.route(u => !u.href.startsWith(url), async r => (/tile\.openstreetmap/.test(r.request().url())
    ? r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    : r.fulfill(await fetchOnce(r.request()))));
  await ctx.addInitScript(s => { if (location.protocol.startsWith('http') && !sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]); } }, saved);
  const page = await ctx.newPage();
  page.problems = [];
  page.on('pageerror', e => page.problems.push(`page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && page.problems.push(`console: ${m.text()}`));
  if (!real) await page.clock.install({ time: new Date(at) }); // it also empties the browser's list of loaded files, which the offline copy needs
  const broke = new Promise((_, no) => page.once('pageerror', e => no(new Error(`the app does not start: ${e.message}`))));
  broke.catch(() => {});
  await page.goto(url);
  await Promise.race([broke, page.waitForFunction(() => document.querySelector('#compare-btn')?.textContent)]);
  return page;
}
const text = (page, sel) => page.locator(sel).first().innerText();
const saved = (page, k) => page.evaluate(k => localStorage.getItem(k), `kmap.${k}`);

// ---------- Checks ----------
const LAYER = '.layer:not(.leaving)', WHO = LAYER, LANG = LAYER;
const openWho = page => page.click('#me-btn');

check('F3 F19 F20 who is going: opens, 1 to 20 people, five types', ['app.js', 'Math.min(20, ', 'Math.min(19, '], async o => {
  const page = await o();
  assert.equal(await text(page, '#me-btn'), '1名・学生会員');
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
  const page = await o({ saved: { 'kmap.plan': JSON.stringify({ date: '2026-12-23', start: '20:00', mode: 'time', blocks: 4, freeKey: null, shopId: 'jankara-222' }) } });
  const total = () => text(page, '.pc-total'), one = await total();
  await openWho(page);
  await page.locator(`${WHO} [data-customer="general"]`).click();
  const general = await total();
  await page.locator(`${WHO} [data-count="1"]`).click();
  assert.equal(new Set([one, general, await total()]).size, 3, 'three different totals');
  assert.match(await page.locator(WHO).innerText(), /この端末に保存されます/);
  assert.equal(await text(page, '#me-btn'), '2名・一般');
  assert.equal(await saved(page, 'identity'), '{"count":2,"customer":"general"}');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#me-btn').textContent === '2名・一般');
});

check('F4 F22 language: three, saved, redraws what is open, shop names stay', ['i18n.js', '  saveLang(l);\n', ''], async o => {
  const page = await o();
  await page.click('#compare-btn');
  const names = await page.locator('.row b').allInnerTexts();
  assert.match(await page.getAttribute('#lang-btn', 'aria-label'), /日本語/);
  for (const [k, title, own] of [['en', 'Cheapest right now', 'English'], ['zh-Hant', '現在最便宜', '繁體中文']]) {
    await page.click('#lang-btn');
    assert.deepEqual(await page.locator(`${LANG} [data-lang]`).allInnerTexts(), ['日本語', 'English', '繁體中文']);
    await page.click(`${LANG} [data-lang="${k}"]`);
    assert.equal(await text(page, '#panel h2'), title);
    assert.deepEqual(await page.locator('.row b').allInnerTexts(), names);
    assert.equal(await page.evaluate(() => document.documentElement.lang), k);
    assert.ok((await page.getAttribute('#lang-btn', 'aria-label')).includes(own));
  }
  assert.equal(await saved(page, 'lang'), 'zh-Hant');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#compare-btn').textContent.startsWith('比較'));
});

check('F68 marks: ＊ † +1D beside the price, each explained', ['app.js', "m.drink && t('+1D", "false && t('+1D"], async o => {
  const page = await o();
  await page.click('#compare-btn');
  const prices = (await page.locator('.rr-price').allInnerTexts()).join(' '), notes = await text(page, '#panel ul.notes');
  for (const [mark, words] of [['＊', '＊1名料金の記載なし'], ['†', '†学生会員の料金がない店舗は'], ['+1D', '+1D：ドリンク1杯の注文']]) {
    assert.ok(prices.includes(mark), `${mark} beside a price`);
    assert.ok(notes.includes(words), `${mark} explained`);
  }
});

check('F71 prices follow the clock without a tap', ['app.js', 'setInterval(refresh, 60_000)', ''], async o => {
  const page = await o();
  await page.click('#compare-btn');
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
  await page.click('#compare-btn');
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
  assert.equal(await text(page, '#me-btn'), '2 ppl · General');
  assert.match(await text(page, '#plan-card'), /なんば店[\s\S]*Sat 12\/26 20:30〜 3 h/);
  assert.equal((await text(page, '#compare-btn')).replace('\n', ' '), 'Compare 24 shops');
  for (const k of ['lang', 'identity', 'plan', 'sheet', 'view']) assert.equal(await saved(page, k), old[`kmap.${k}`], k);
});

// What is open, as the browser's history remembers it: "compare > card".
const trail = page => page.evaluate(() => (history.state?.trail ?? []).map(v => v.type).join(' > '));
const waitTrail = (page, want) => page.waitForFunction(w => (history.state?.trail ?? []).map(v => v.type).join(' > ') === w, want).catch(async () => assert.equal(await trail(page), want));
const panelOpen = page => page.locator('#panel').isVisible();

check('Back: ←, Escape and Back are the same one step, and the list is where it was', ['app.js', 'back ? open.scroll ?? 0 : 0', '0'], async o => {
  const page = await o();
  const scroll = () => page.evaluate(() => document.querySelector('#panel-body').scrollTop);
  for (const back of [() => page.click('#panel .back'), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await page.click('#compare-btn');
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
  assert.equal(await text(page, '#me-btn'), '1名・学生会員');
  await page.goBack(); // at home Back leaves the app
  assert.ok(!page.url().startsWith('http'), page.url());
});

check('Back: every panel is one step; × closes all; the empty map too', ['ui.js', "write('pushState')", "write('replaceState')"], async o => {
  const page = await o(), length = () => page.evaluate(() => history.length), before = await length();
  for (const [button, type] of [['#compare-btn', 'compare'], ['#plan-card', 'plan'], ['#filter-btn', 'filters'], ['#search-btn', 'search'], ['#me-btn', 'who'], ['#lang-btn', 'lang']]) {
    await page.click(button);
    await waitTrail(page, type);
    assert.equal(await length(), before + 1);
    await page.goBack();
    await waitTrail(page, '');
    assert.equal(await page.locator(`#panel:visible, ${LAYER}`).count(), 0, type);
  }
  await page.click('#compare-btn');
  await page.locator('.row').first().click();
  await page.click('#panel [data-home]');
  await waitTrail(page, '');
  await page.click('#compare-btn');
  await page.click('#map', { position: { x: 200, y: 30 } });
  await waitTrail(page, '');
});

check('Back: two quick taps open one, to and fro does not pile up, a reload starts at home', ['ui.js', 'if (at >= 0) {', 'if (false) {'], async o => {
  const page = await o();
  await page.click('#compare-btn');
  await page.evaluate(() => { const b = document.querySelector('.row'); b.click(); b.click(); });
  await waitTrail(page, 'compare > card');
  for (const [button, want] of [['#filter-btn', 'compare > card > filters'], ['#compare-btn', 'compare'], ['#filter-btn', 'compare > filters'], ['#compare-btn', 'compare'], ['#plan-card', 'compare > plan']]) {
    await page.locator(button).dispatchEvent('click'); // the sheet covers the foot buttons
    await waitTrail(page, want);
  }
  await page.locator('[data-compare-plan]').click(); // the comparison is open already: back to it, at the plan's time
  await waitTrail(page, 'compare');
  assert.match(await text(page, '#panel h2'), /12\/23.*の最安/);
  await page.locator('.row').first().click();
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#compare-btn')?.textContent);
  await waitTrail(page, '');
  assert.equal(await panelOpen(page), false);
  await page.click('#plan-card');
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
    assert.equal(await page.evaluate(() => document.activeElement.id), 'me-btn');
    assert.equal(await page.locator('[inert]').count(), 0);
  }
  // Over an open list: only the small sheet goes, and the list followed the change behind it.
  await page.click('#compare-btn');
  const before = await page.locator('#panel').innerText();
  await openWho(page);
  await page.click(`${LAYER} [data-customer="general"]`);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.customer), 'general', 'the focus stays on the pressed chip');
  await page.keyboard.press('Escape');
  await waitTrail(page, 'compare');
  assert.notEqual(await page.locator('#panel').innerText(), before);
});

check('Redraw: the minute clock keeps scroll, focus, the open fold and the chip row', ['ui.js', 'if (folds[i]) d.open = true;', ''], async o => {
  const page = await o({ saved: { 'kmap.lang': 'en' }, size: [320, 812] });
  await page.click('#compare-btn');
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
    document.querySelector('#plan-card').click(); // something to grow out of
    const el = ui.openLayer('page', () => ({ title: 'T', body: ui.emptyState('E') + ui.warnLine('W') + ui.listRow({ attrs: '', title: 'R' }), foot: ui.mainButton('M') }));
    const box = el.querySelector('.page'), a = box.getAnimations()[0];
    Object.assign(out, { title: document.activeElement.textContent, back: el.querySelector('header .ib').ariaLabel, grow: a.animationName, ms: a.effect.getTiming().duration, from: getComputedStyle(el).getPropertyValue('--from-t'), behind: document.querySelector('#topbar').inert });
    ui.closeLayer(el); out.shrinks = el.isConnected; await wait(600); out.gone = !el.isConnected;
    let ran = 0; ui.say('<b>hi', { label: 'Undo', run: () => ran++ });
    out.message = document.querySelector('#toast').innerText.replace(/\s+/g, ' '); document.querySelector('#toast button').click(); out.ran = ran; out.empty = document.querySelector('#toast').innerHTML;
    return out;
  });
  assert.deepEqual({ ...got, from: undefined }, { title: 'T', back: '戻る', grow: 'grow', ms: 420, from: undefined, behind: true, shrinks: true, gone: true, message: '<b>hi Undo', ran: 1, empty: '' });
  assert.ok(parseFloat(got.from) > 600, `grows out of the plan card, not from ${got.from}`);
  // The phone's own swipe already moved the picture: gone at once, no second movement.
  await page.keyboard.press('Escape'); await waitTrail(page, '');
  await openWho(page);
  assert.equal(await page.evaluate(() => { dispatchEvent(new PopStateEvent('popstate', { state: { trail: [] }, hasUAVisualTransition: true })); return document.querySelectorAll('.layer').length; }), 0);
  await page.reload(); await page.waitForFunction(() => document.querySelector('#compare-btn')?.textContent);
  await waitTrail(page, '');
  await page.click('#compare-btn');
  const slide = await page.evaluate(() => { document.querySelector('[data-at=plan]').click(); const i = document.querySelector('.seg i'); return { moving: i.getAnimations().length, at: i.parentElement.style.getPropertyValue('--at') }; });
  assert.deepEqual(slide, { moving: 1, at: '1' });
  const edges = () => page.evaluate(() => { const s = document.querySelector('.side').style; return [s.getPropertyValue('--fade-l'), s.getPropertyValue('--fade-r')]; });
  assert.deepEqual(await edges(), ['0px', '28px']);
  await page.evaluate(() => { document.querySelector('.side').scrollLeft = 9999; });
  await page.waitForFunction(() => document.querySelector('.side').style.getPropertyValue('--fade-r') === '0px');
  assert.equal((await edges())[0], '28px');
});

check('Offline: after one visit the app, its icons and its letters are there without a network', ['index.html', '/\\/\\/fonts\\./', '/nothing/'], async o => {
  const page = await o({ real: true });
  const savedFonts = () => page.evaluate(async () => { const n = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (r.url.includes('//fonts.')) n.push(r.url); return n; });
  await page.waitForFunction(() => document.fonts.status === 'loaded' && performance.getEntriesByType('resource').filter(r => r.name.includes('.woff2')).length > 5, null, { timeout: 20000 }); // the real network
  const used = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.includes('//fonts.')).length);
  for (let i = 0; i < 60 && (await savedFonts()).length < used; i++) await new Promise(r => setTimeout(r, 100));
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#compare-btn')?.textContent.includes('24'));
  await page.click('#compare-btn');
  assert.ok(await page.locator('#panel .row').count() > 0); // the real clock: how many depends on the hour
  assert.ok(await page.locator('#search-btn svg path').count() > 0);
  await page.waitForFunction(() => ['Nunito', 'Zen Maru Gothic'].every(n => [...document.fonts].some(f => f.status === 'loaded' && f.family.includes(n))));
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
const SCREENS = { map: null, compare: p => p.click('#compare-btn'), plan: p => p.click('#plan-card'), filters: p => p.click('#filter-btn'),
  search: p => p.click('#search-btn'), who: openWho, language: p => p.click('#lang-btn'),
  card: async p => { await p.click('#compare-btn'); await p.locator('.row').first().click(); } };
for (const [w, h] of [[375, 812], [320, 568]]) for (const lang of ['ja', 'en', 'zh-Hant'])
  check(`Layout ${w} × ${h} ${lang}: no sideways scroll, 44 px to tap, 16 px inputs`, ['style.css', '--tap: 44px', '--tap: 40px'], async o => {
    const page = await o({ size: [w, h], saved: { 'kmap.lang': lang } }), bad = [];
    for (const [k, go] of Object.entries(SCREENS)) {
      if (go) { await page.reload(); await page.waitForFunction(() => document.querySelector('#compare-btn')?.textContent); await go(page); }
      for (const b of await measure(page)) if (!(w === 320 && /#(search|lang)-btn/.test(b))) bad.push(`${k}: ${b}`); // 40 px there today (audit 1.5): part 2 replaces the header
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
      if (go) { await page.reload(); await page.waitForFunction(() => document.querySelector('#compare-btn')?.textContent); await go(page); }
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
    const page = await o({ saved: theme ? { 'kmap.theme': theme } : {} });
    assert.equal(await saved(page, 'theme'), theme ?? null); // never written by itself
    return page.evaluate(() => getComputedStyle(document.querySelector('#compare-btn')).backgroundColor);
  };
  const seen = [];
  for (const theme of [undefined, 'teal', 'violet', 'pink', 'gray']) seen.push(await look(theme));
  assert.equal(new Set(seen).size, 5, 'five different button colours');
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
  await page.click('#lang-btn'); await page.click('[data-lang="zh-Hant"]');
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
const started = Date.now();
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
console.log(`${wanted.length - failed} of ${wanted.length} ${faults ? 'faults caught' : 'checks passed'} in ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(failed ? 1 : 0);
