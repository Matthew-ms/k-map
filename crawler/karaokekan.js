// Karaoke-kan: map pins. Prices are images (karaokekan.net/shop2price/…), so the app links to the shop page that shows
// them; a few shops have prices typed in from those images (data/manual-prices.json), and the crawl warns when one of
// those images changes. Shop list: the sitemap's /shop/detail/{id} pages; coordinates from each page's Google Maps embed.
import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { get, text, today } from './common.js';

// The 機種 field lists models after a family label ("JOYSOUND" / "X1 MAX GO MAX2"); names contain spaces, so
// they are matched against known models. Leftover text stops the run, so a new model name gets noticed.
const MODELS = {
  JOYSOUND: /X1|MAX GO|MAX2|MAX|f1|CROSSO|響Ⅱ|響II/g,
  DAM: /LIVE DAM (?:WAO!|AiR|Ai|STADIUM(?: STAGE| DX)?|STAGE)|Premier DAM|CYBER DAM(?: HD)?/g,
};

export function parseShopPage(html) {
  const $ = cheerio.load(html);
  const info = label => $('dt').filter((_, e) => text($(e)) === label).first().next(); // the first block is this shop
  const machines = [];
  const ps = info('機種').find('p').toArray().map(p => $(p));
  ps.forEach((p, i) => {
    const family = text(p);
    if (p.hasClass('text') || !MODELS[family]) return;
    const models = text(ps[i + 1] ?? $()).replace(/LIVE\s*DAM/gi, 'LIVE DAM'); // "LIVEDAM Ai" → "LIVE DAM Ai"
    const found = models.match(MODELS[family]) ?? [];
    const rest = models.replace(MODELS[family], '').trim();
    if (rest) throw new Error(`unknown ${family} model text "${rest}"`);
    machines.push(...found.map(m => (family === 'JOYSOUND' ? `JOYSOUND ${m}` : m)));
  });
  const map = html.match(/!2d(1[2-5]\d\.\d+)!3d(\d{2}\.\d+)/);
  return {
    name: text($('title')).split('|')[0].trim(),
    address: text(info('住所')).replace(/^〒\d{3}-\d{4}\s*/, '') || null,
    hours: text(info('営業時間')) || null,
    lat: map ? +map[2] : null,
    lng: map ? +map[1] : null,
    machines,
    // The shop's own phone button and LINE booking (a page also shows other numbers, e.g. head office).
    tel: $('a.btn-tel[href^="tel:"]').first().attr('href')?.slice(4) ?? null,
    booking_url: $('a[href*="liff.line.me/"][href*="/book/"]').first().attr('href') ?? null,
    price_images:[...new Set(html.match(/https?:\/\/[^"'\s]+\/shop2price\/image\/[\w/]+/g) ?? [])],
  };
}

export async function crawl({ offline = false } = {}) {
  const sitemap = await get('https://karaokekan.jp/sitemap.xml', 'karaokekan-sitemap.xml', { offline });
  const ids = [...new Set([...sitemap.matchAll(/karaokekan\.jp\/shop\/detail\/(\d+)/g)].map(m => m[1]))];
  if (!ids.length) throw new Error('Karaoke-kan: no shop pages in the sitemap');
  const shops = [], errors = [], images = new Map();
  for (const id of ids) {
    const url = `https://karaokekan.jp/shop/detail/${id}`;
    try {
      const page = parseShopPage(await get(url, `karaokekan-${id}.html`, { offline }));
      shops.push({
        id: `karaokekan-${id}`,
        brand: 'karaokekan',
        name: page.name,
        address: page.address,
        lat: page.lat,
        lng: page.lng,
        hours: page.hours,
        tel: page.tel,
        booking_url: page.booking_url,
        machines: page.machines,
        rooms: null,
        amenities: null,
        prices: [], // images: not read; hand-entered ones are added by manual.js
        notes: [],
        source_url: url,
        price_url: url,
        prices_as_of: null,
        fetched_at: today(),
      });
      images.set(id, page.price_images);
    } catch (e) { if (!/HTTP 404|ENOENT/.test(e.message)) errors.push(`${url}: ${e.message}`); } // 404 (or never cached because of it): in the sitemap but closed
  }
  const { warnings, periods } = await imageChanges(images, { offline });
  for (const s of shops) if (periods.has(s.id)) s.special_period = periods.get(s.id); // manual.js keeps the typed prices out of it
  return { shops, errors, warnings };
}

// Images read by hand that aren't price sheets (data/karaokekan-notices.json, by SHA-1): a year-end notice
// "{from}〜{to}までの料金につきましては、店舗に直接お問い合わせください" in place of the sheets ({ from, to }), or an image
// with no prices at all ({ none: what it shows }, e.g. the カラ館ゼロ student offer).
const NOTICES = new URL('../data/karaokekan-notices.json', import.meta.url);
const NOTICE_TEXT = '料金につきましては、店舗に直接お問い合わせください';

// One shop: the images its page shows now ([{ url, sha }]) against the ones its prices were typed from ({ url: sha }).
// → { changes: [what needs a re-read], period }. A sheet only renumbered (same SHA-1, new URL) is unchanged; sheets
// hidden behind a notice are expected; an unknown image or a changed sheet needs someone to read it.
export function judgeImages(shown, typed, notices) {
  const typedSha = new Set(Object.values(typed));
  const dated = shown.map(i => notices[i.sha]).filter(n => n?.from);
  const changes = [];
  for (const { url, sha } of shown) {
    if (!sha) changes.push(`unreadable ${url}`);
    else if (typed[url] && typed[url] !== sha) changes.push(`changed ${url}`);
    else if (!typedSha.has(sha) && !notices[sha]) changes.push(`new ${url} (sha1 ${sha})`);
  }
  if (!dated.length) for (const url of Object.keys(typed)) if (!shown.some(i => i.sha === typed[url] || i.url === url)) changes.push(`gone ${url}`);
  if (new Set(dated.map(n => `${n.from}~${n.to}`)).size > 1) changes.push(`notices with different periods (${dated.map(n => `${n.from}~${n.to}`).join(', ')})`);
  const period = dated.length ? { from: dated[0].from, to: dated[0].to, text: `${dated[0].from}〜${dated[0].to}までの${NOTICE_TEXT}（料金表の画像より）` } : null;
  return { changes, period: changes.some(c => c.startsWith('notices')) ? null : period };
}

// Hand-entered shops (data/manual-prices.json) keep the SHA-1 of each price image they were typed from. A new, missing
// or changed image means the prices may have changed: warn, so someone re-reads the image and updates the entry.
export async function imageChanges(images, { offline = false } = {}) {
  const manual = JSON.parse(readFileSync(new URL('../data/manual-prices.json', import.meta.url), 'utf8'));
  const notices = existsSync(NOTICES) ? JSON.parse(readFileSync(NOTICES, 'utf8')) : {};
  const warnings = [], periods = new Map();
  for (const [key, entry] of Object.entries(manual)) {
    const id = key.match(/^karaokekan-(\d+)$/)?.[1];
    if (!id || !entry.images || !images.has(id)) continue;
    const shown = [];
    for (const url of images.get(id)) {
      try {
        const img = await get(url, `karaokekan-price-${id}-${url.split('/').pop()}.jpg`, { binary: true, offline });
        shown.push({ url, sha: createHash('sha1').update(img).digest('hex') });
      } catch { shown.push({ url, sha: null }); }
    }
    const { changes, period } = judgeImages(shown, entry.images, notices);
    if (period) periods.set(key, period);
    if (changes.length) warnings.push(`Karaoke-kan ${key}: price image ${changes.join(', ')} — re-check the hand-entered prices (${entry.source})`);
  }
  return { warnings, periods };
}
