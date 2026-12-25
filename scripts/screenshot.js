// Phone screenshots of the site, so UI changes can be checked without a phone.
//   node scripts/screenshot.js                        # all languages, current time → screenshots/
//   node scripts/screenshot.js --lang=en --time=2026-10-31T20:00+09:00 --shop=難波
//   node scripts/screenshot.js --url=https://matthew-ms.github.io/k-map/
// Options: --url (default: serve this folder on a free local port), --device (Playwright device name, default
// "iPhone 13"), --lang=ja,en,zh-Hant, --time (fake clock, ISO with offset), --shop (part of a shop name for the
// card; default the Jankara nearest Namba), --customer (saved price type, e.g. general; default the app's own),
// --scheme=dark, --theme=teal (or blue, violet, pink, gray), --size=320x568 (or 1024x768: from 768 wide the map is beside the column), --out (default screenshots/), --leaflet=<dir with leaflet.js and
// leaflet.css> (when cdnjs is blocked). Exits 1 on a page error or a failed request other than map tiles.
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ROOT, arg, devices, launch, serve } from './browser.js';

const device = devices[arg('device', 'iPhone 13')];
if (!device) { console.error(`Unknown device; try e.g. "iPhone 13", "Pixel 7"`); process.exit(2); }
const langs = arg('lang', 'ja,en,zh-Hant').split(',');
const out = resolve(arg('out', join(ROOT, 'screenshots')));
const time = arg('time');
const customer = arg('customer');
const leaflet = arg('leaflet');
const theme = arg('theme');
const [width, height] = arg('size', '').split('x').map(Number);
const NAMBA = [34.6695, 135.5015];

// The card's shop: by name, or the Jankara nearest Namba (it has prices; pin-only chains show none).
const shops = JSON.parse(await readFile(join(ROOT, 'data/shops.json'), 'utf8'));
const want = arg('shop');
const dist = s => (s.lat - NAMBA[0]) ** 2 + (s.lng - NAMBA[1]) ** 2;
const shop = want ? shops.find(s => s.id === want) ?? shops.find(s => s.name.includes(want)) // an id when names repeat (jankara-187)
  : shops.filter(s => s.brand === 'jankara').sort((a, b) => dist(a) - dist(b))[0];
if (!shop) { console.error(`No shop named like "${want}"`); process.exit(2); }

const server = arg('url') ? null : await serve();
const url = arg('url') ?? server.url;
const browser = await launch();
await mkdir(out, { recursive: true });
const problems = [];
let tilesFailed = 0;

await Promise.all(langs.map(async lang => { // side by side
  const ctx = await browser.newContext({ ...device, ...(width ? { viewport: { width, height } } : {}), colorScheme: arg('scheme', 'light'), locale: 'ja-JP', timezoneId: 'Asia/Tokyo',
    geolocation: { latitude: NAMBA[0], longitude: NAMBA[1] }, permissions: ['geolocation'] });
  await ctx.addInitScript(l => { if (!sessionStorage.first) localStorage.setItem('kmap.lang', l); }, lang);
  if (theme) await ctx.addInitScript(v => localStorage.setItem('kmap.theme', v), theme);
  if (customer) await ctx.addInitScript(c => localStorage.setItem('kmap.identity', JSON.stringify({ count: 1, customer: c })), customer);
  ctx.setDefaultTimeout(8000);
  ctx.setDefaultNavigationTimeout(30_000); // the map pictures can be slow
  const page = await ctx.newPage();
  if (time) await page.clock.install({ time: new Date(time) }); // it runs on: with a stopped clock the map's own movements never end
  if (leaflet) {
    await page.route('**/leaflet.min.js', r => r.fulfill({ path: join(leaflet, 'leaflet.js') }));
    await page.route('**/leaflet.min.css', r => r.fulfill({ path: join(leaflet, 'leaflet.css') }));
  }
  page.on('pageerror', e => problems.push(`[${lang}] page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && problems.push(`[${lang}] console: ${m.text()}`));
  page.on('requestfailed', r => /tile\.openstreetmap/.test(r.url()) ? tilesFailed++
    : problems.push(`[${lang}] request failed: ${r.url()} (${r.failure()?.errorText})`));

  // Escape is one step back, so press it until nothing is open.
  const home = async () => {
    for (let i = 0; i < 9 && await page.evaluate(() => history.state?.trail?.length); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(50); }
  };
  const shot = async (name, action) => {
    try {
      await home();
      if (action) await action();
      await page.waitForTimeout(900);
      const file = join(out, `${lang}-${name}.png`);
      await page.screenshot({ path: file });
      console.log(file);
    } catch (e) { problems.push(`[${lang}] ${name}: ${e.message.split('\n')[0]}`); }
  };
  await page.goto(url, { waitUntil: 'networkidle' });
  await shot('home');
  const openMap = async () => { if (await page.isVisible('#t-map-btn')) await page.click('#t-map-btn'); }; // a wide screen shows the map beside the board
  await shot('map', openMap);
  await shot('list-chain', () => page.click('[data-chain="jankara"]'));
  await shot('list-half', async () => { await openMap(); if (await page.isVisible('#list-grip')) await page.click('#list-grip'); });
  await shot('list', () => page.click('#t-free'));
  await shot('list-30', async () => { await page.click('#t-free'); await page.click('[data-mode="30min"]'); });
  await shot('marks', async () => { await page.click('#t-free'); await page.click('#list-info'); });
  await shot('plan', () => page.click('#t-plan'));
  await shot('filter', () => page.click('#filter-btn'));
  await shot('filter-more', async () => { // the single models, a price limit, and nothing left: 0
    await page.click('#filter-btn');
    await page.click('.models summary');
    for (const b of ['[data-machine="LIVE DAM Ai"]', '[data-brand="karaokekan"]', '[data-cap="200"]']) await page.click(`.layer ${b}`);
  });
  await shot('home-none'); // the same filters: what an empty board and list say
  await shot('list-none', openMap);
  await home();
  await page.click('#filter-btn'); await page.click('.layer [data-reset]');
  await shot('who', () => page.click('#t-now'));
  await shot('settings', () => page.click('#settings-btn'));
  await shot('search', async () => { await page.click('#search-btn'); await page.fill('.search-input', '難波'); });
  await shot('search-near', async () => { // an empty box, once the location is known: the nearest shops
    await openMap(); await page.click('#loc-btn'); await page.waitForTimeout(1200);
    await home();
    await page.click('#search-btn'); await page.fill('.search-input', '');
  });
  // A result opens the card and zooms the map to the shop (it may be outside the searched area).
  await shot('search-card', async () => {
    await page.click('#search-btn');
    await page.fill('.search-input', shop.name);
    await page.locator('.search-results .row').first().click();
    await page.waitForTimeout(500);
  });
  await shot('card-end', async () => { // the foot of the same shop: table, notes, source
    await page.click('#search-btn');
    await page.fill('.search-input', shop.name);
    await page.locator('.search-results .row').first().click();
    if (await page.isVisible('#shop-body .fold')) await page.click('#shop-body .fold summary');
    await page.evaluate(() => document.querySelector('#shop-body').scrollTo(0, 9999));
  });
  // The home screen with a shop chosen, as a new visit draws it.
  await shot('home-shop', async () => {
    await page.evaluate(id => localStorage.setItem('kmap.plan', JSON.stringify({ shopId: id })), shop.id);
    await page.reload({ waitUntil: 'networkidle' });
  });
  // The plan with that shop: a long visit, how it was worked out, free time, and with nothing chosen again.
  await shot('plan-shop', async () => { await page.click('#t-plan'); for (let i = 0; i < 6; i++) await page.click('#plan-page [data-blocks="1"]'); });
  await shot('plan-end', async () => {
    await page.click('#t-plan');
    if (await page.isVisible('#plan-page .fold')) await page.click('#plan-page .fold summary');
    await page.evaluate(() => document.querySelector('#plan-body').scrollTo(0, 9999));
  });
  await shot('plan-free', async () => { await page.click('#t-plan'); await page.click('#plan-page [data-mode="free"]'); });
  // After home-shop, because it re-centres the map: pins that overlap merge into count bubbles, so open the map zoomed in on
  // the shop, and if its pin is still in a bubble (same building), open the bubble nearest the centre.
  await shot('card', async () => {
    await page.evaluate(([lat, lng]) => localStorage.setItem('kmap.view', JSON.stringify({ center: { lat, lng }, zoom: 18 })), [shop.lat, shop.lng]);
    await page.reload({ waitUntil: 'networkidle' });
    await openMap();
    await page.waitForTimeout(500);
    const pin = page.locator(`.leaflet-marker-icon[title="${shop.name}"]`);
    for (let i = 0; i < 3 && !(await pin.count()); i++) {
      await page.evaluate(() => {
        const m = document.querySelector('#map').getBoundingClientRect(), cx = m.x + m.width / 2, cy = m.y + m.height / 2;
        const d = el => { const b = el.getBoundingClientRect(); return Math.hypot(b.x + b.width / 2 - cx, b.y + b.height / 2 - cy); };
        [...document.querySelectorAll('.pin.group')].map(c => c.closest('.leaflet-marker-icon')).sort((a, b) => d(a) - d(b))[0]?.click();
      });
      await page.waitForTimeout(700);
    }
    await pin.first().dispatchEvent('click', {}, { timeout: 5000 }); // a real tap could land on a neighbouring pin
  });
  await shot('card-chosen', async () => { // chosen already (home-shop); a first tap clears it, a second one says so
    await page.click('#t-free');
    await page.click('#list .row');
    await page.click('[data-choose]');
    if (!await page.isVisible('#toast button')) await page.click('[data-choose]');
  });
  if (!theme && !customer) await shot('first-start', async () => { // nothing saved; the language is the browser's (Japanese here)
    await page.evaluate(() => { localStorage.clear(); sessionStorage.first = 1; });
    await page.reload({ waitUntil: 'networkidle' });
  });
  await ctx.close();
}));
await browser.close();
server?.close();

if (tilesFailed) console.log(`(${tilesFailed} map tiles failed to load: is tile.openstreetmap.org reachable?)`);
if (problems.some(p => p.includes('cdnjs'))) console.log('(Leaflet failed to load: allow cdnjs.cloudflare.com, or pass --leaflet=<dir>)');
for (const p of [...new Set(problems)]) console.log(p);
process.exit(problems.length ? 1 : 0);
