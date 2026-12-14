// Jankara: the area shop list is a JSON endpoint (the /shop/result/ HTML only holds a stale image map).
// Prices, rooms and some amenities come from each shop page /shop/{id}/.
import * as cheerio from 'cheerio';
import { get, text, stripMachine, today, periodOf, parseSlot, PREFS, nearYmd, priceProblems } from './common.js';

const CUSTOMERS = { 学生会員: 'student_member', 学生: 'student', 会員: 'member', シニア: 'senior', 一般: 'general' };
const DAYS = { 平日: 'weekday', 土日祝: 'weekend_holiday', 金土日祝祝前: 'fri_sun_hol_eve', 金土祝前: 'fri_sat_hol_eve', 日祝: 'sun_holiday',
  金日祝祝前: 'fri+sun+hol+eve' }; // no Saturday (187/96 夕方フリータイム, 2026-12): Saturday has no price, as with 日祝

const PERIODS_ONLY = ['朝', '昼', '夜', '深夜'];

// "最終受付16時※土日祝 15:30" → { last_entry: "16:00", last_entry_alt: { day: "weekend_holiday", time: "15:30" } }
function parseLastEntry(s) {
  const m = s.match(/最終受付\s*(\d{1,2})(?:時|:(\d{2}))/);
  if (!m) return {};
  const out = { last_entry: `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` };
  const alt = s.match(/※\s*(\S+?)\s*(\d{1,2})(?:時|:(\d{2}))/);
  if (alt) {
    if (!DAYS[alt[1]]) throw new Error(`unknown day type "${alt[1]}" in last entry "${s}"`);
    out.last_entry_alt = { day: DAYS[alt[1]], time: `${alt[2].padStart(2, '0')}:${alt[3] ?? '00'}` };
  }
  return out;
}

function parsePlan(label) {
  if (label.startsWith('30分')) return '30min';
  if (label.includes('フリータイム')) return 'free_time';
  if (label.includes('ナイトパック')) return 'night_pack';
  if (label.includes('パック')) return 'pack'; // e.g. 3時間パック: a fixed price for a fixed length
  throw new Error(`unknown plan "${label}"`);
}

// Date tab label → the row's `dates`: "12/18〜1/3の料金" → ["2026-12-18~2027-01-03"], "1/4〜の料金" → ["2027-01-04~"].
// "12/18以降の料金" / "12/18からの料金" → ["2026-12-18~"] (南海通なんば店, なんば本店, 2026-12-14).
// "12/17までの料金" (the tab of the normal prices, the one the page opens on) → null: those rows stay undated, so they
// come back by themselves after the dated tabs' days (owner's choice, 2026-12).
export function tabDates(label, ref = today()) {
  const m = label.match(/(\d{1,2})\/(\d{1,2})\s*(?:(?:[〜～~]|から)(?:\s*(\d{1,2})\/(\d{1,2}))?|以降)/);
  if (!m) { if (/\d{1,2}\/\d{1,2}\s*まで/.test(label)) return null; throw new Error(`unknown date tab "${label}"`); }
  const from = nearYmd(+m[1], +m[2], ref);
  return [`${from}~${m[3] ? nearYmd(+m[3], +m[4], from) : ''}`];
}

// The date tabs other than the one the page opens on: { url, scope, dates, label } per tab, for 2名以上 and 1名.
// Their tables load on tap from the same page with ?date=…; `scope` picks the tab's part of that answer.
export function otherTabs(html, url) {
  const $ = cheerio.load(html);
  const out = [];
  $('.PriceTab[data-date]').not('.active').each((_, e) => {
    const n = $(e).attr('data-tab').replace('tab', ''), date = $(e).attr('data-date');
    out.push({ url: `${url}?date=${date}&tab=${n}`, scope: `#tab${n}`, label: text($(e)) });
  });
  $('.HitokaraPriceTab[data-date]').not('.active').each((_, e) => {
    const n = $(e).attr('data-hk-tab'), date = $(e).attr('data-date');
    const priceTab = $(e).closest('.HitokaraPriceTab_wrap').attr('data-price-tab') || '1';
    out.push({ url: `${url}?hk_tab=${n}&date=${date}&tab=${priceTab}`, scope: `.HitokaraPriceTab-content[data-hk-content="${n}"]`, label: text($(e)) });
  });
  return out.map(t => ({ ...t, dates: tabDates(t.label) }));
}

// scope: read only the tables inside it (a date tab's answer), with `dates` on every row. Without it, the tab the
// page opens on (dated if its label gives dates, e.g. "12/18〜1/3の料金" once that period has begun).
export function parseShopPage(html, hours, { scope, dates } = {}) {
  const $ = cheerio.load(html);
  if (!scope) {
    const active = $('.PriceTab.active').first();
    dates = active.length ? tabDates(text(active)) : null;
  }
  const inTab = el => (scope ? el.closest(scope).length > 0 : !el.closest('.PriceTab-content, .HitokaraPriceTab-content').not('.active').length);
  const prices = [], skipped = [];
  const PERIOD = /^(朝|昼|夕方|夜|深夜)(.*)$/;

  // A slot's name cell: "30分 <p>開店～19時</p> <p>最終受付16時</p>". In pack tables the cell holds only the
  // time ("10時～21時 <p>最終受付18時</p>") and the name is in the table title ("昼3時間パック").
  function slotInfo(cell, titleName) {
    let name = text(cell.contents().first());
    let ps = cell.find('p').map((_, p) => text($(p))).get();
    let slotText;
    if (/^(開店|\d{1,2}(?:時|:\d{2}))\s*[～〜~]/.test(name)) [slotText, name] = [name, titleName]; // a time range, not "30分"
    else [slotText, ...ps] = ps;
    const cut = slotText?.indexOf('最終受付') ?? -1; // Super Jankara: "10時～19時 最終受付16:30" in one line
    if (cut > 0) { ps.unshift(slotText.slice(cut)); slotText = slotText.slice(0, cut); }
    // Super Jankara: "15時～22時 【金土日祝祝前】 15時～21時": the slot, then other days' hours (kept as a note)
    const dayCut = slotText?.indexOf('【') ?? -1;
    if (dayCut > 0) { ps.unshift(slotText.slice(dayCut).replace(/\s+/g, '')); slotText = slotText.slice(0, dayCut); }
    if (!name) throw new Error(`slot without a name (${slotText})`);
    const note = ps.find(p => /^[※【]/.test(p) && !p.includes('最終受付')); // e.g. ※金土祝前は23時～5時
    const slot = parseSlot(slotText ?? '', hours);
    return { name, plan: parsePlan(name), slot, ...(slot ? {} : { slot_text: slotText ?? '' }), // slot_text: only for addRow's skip
      ...parseLastEntry(ps.find(p => p.includes('最終受付')) ?? ''), ...(note ? { slot_note: note } : {}) };
  }

  // One day row: its label (平日 / 土日祝 …) and one price cell per customer column.
  function addRow(base, cols, dayLabel, cells) {
    const day = DAYS[dayLabel];
    // The site sometimes leaves a row's day cell empty (187, 2026-12): skip that row, never guess its days.
    if (dayLabel === '' && base) return skipped.push(`${base.name} ${base.slot}（曜日なしの行）`);
    // A slot we can't turn into two times: skip the row, never guess (207, 2026-12-14: "19時～閉店" while the shop
    // list says 24時間営業, so 閉店 has no time).
    if (base && !base.slot) return skipped.push(`${base.name} ${base.slot_text} ${dayLabel}（時間帯を読めない）`);
    if (!day) throw new Error(`unknown day type "${dayLabel}"`);
    if (cells.length !== cols.length) throw new Error(`${cells.length} prices for ${cols.length} columns (${base.name} ${base.slot} ${dayLabel})`);
    cells.each((i, el) => {
      const yen = parseInt($(el).find('.fontPrice').text().replace(/,/g, ''), 10);
      const row = { ...base, day, customer: cols[i], yen: Number.isNaN(yen) ? null : yen, ...(dates ? { dates } : {}) };
      if (row.yen === null) row.text = text($(el)) || null; // no number on the site: keep its exact words (e.g. "-")
      prices.push(row);
    });
  }
  const columns = (els, where) => {
    const cols = els.map((_, e) => CUSTOMERS[text($(e))]).get();
    if (!cols.length || cols.includes(undefined)) throw new Error(`unexpected price columns: ${where}`);
    return cols; // usually all five; some shops list only 会員 / 一般
  };

  // Standard layout: <table> per period, rows per slot × day type.
  $('.price_table_area table').each((_, table) => {
    const t = $(table);
    // Date tabs ("12/3までの料金" / "12/4〜12/18の料金"): one tab per call (see `scope`); the other tabs' tables in this
    // page are only placeholders until tapped (the open tab's copy), so reading them mixed December prices into November.
    if (!inTab(t)) return;
    const party = t.closest('#price-special').length ? 'solo' : 'group'; // #price-special = 1人料金表
    const title = t.find('.price_title');
    const drinks = text(title).includes('ドリンク飲み放題');
    const titleText = text(title.contents().filter((_, n) => n.type === 'text'));
    let [, period, titleName] = titleText.match(PERIOD) ?? [null, null, titleText]; // "昼3時間パック" → 昼 + 3時間パック
    if (!titleName && !period) throw new Error(`unknown price table title "${text(title)}"`);
    const cols = columns(t.find('th.attribute'), text(t.find('thead')));
    let base;
    t.find('tr').not('.price_name').each((_, tr) => {
      const row = $(tr);
      const time = row.find('td.price_time');
      if (time.length) {
        const info = slotInfo(time, titleName);
        base = { party, period: period ?? periodOf(info.slot), ...info, drinks_included: drinks }; // e.g. エンドレスフリータイム has no period in its title
      }
      addRow(base, cols, text(row.find('td.wd, td.hd')), row.find('td.price'));
    });
  });

  // Super Jankara layout: a grid of boxes per slot (.sjkprice__wrapper), weekday prices then holiday prices.
  let sjkPeriod;
  $('.sjkprice__wrapper.price_table').each((_, w) => {
    const box = $(w);
    if (!inTab(box)) return;
    const title = text(box.children('.sjkprice__header--title').children('span').first());
    if (PERIODS_ONLY.includes(title)) sjkPeriod = title; // free-time boxes carry their own name, not the period
    if (!sjkPeriod) throw new Error(`price box before any period title ("${title}")`);
    const body = box.children('.sjkprice__body');
    const cols = columns(body.find('.sjkprice__wrapper--header .sjkprice__cell'), title);
    const drinks = text(box).includes('ドリンク飲み放題');
    body.children('.sjkprice__wrapper--course').each((_, c) => {
      const course = $(c);
      const base = { party: box.closest('#price-special').length ? 'solo' : 'group', period: sjkPeriod, ...slotInfo(course.children().first(), ''), drinks_included: drinks };
      const days = course.children('[class*="sjkprice__cell--blue"], [class*="sjkprice__cell--pink"]').map((_, d) => text($(d))).get();
      const cells = course.next('.sjkprice__wrapper--price').children('[class*="sjkprice__cell--price"]');
      if (days.length * cols.length !== cells.length) throw new Error(`${cells.length} price boxes for ${days.length} days × ${cols.length} columns (${base.name})`);
      days.forEach((d, i) => addRow(base, cols, d, cells.slice(i * cols.length, (i + 1) * cols.length)));
    });
  });

  const amenity = alt => {
    const v = text($(`.room_info img[alt="${alt}"]`).closest('dl').find('dd'));
    return v === '' ? null : v;
  };
  const yesNo = v => (v === 'あり' ? true : v === 'なし' ? false : null);

  const featured = $('#room_slide > li').map((_, li) => {
    const cap = text($(li).find('.caption'));
    const m = cap.match(/^(\S+?)号室\s*(.+?)\((\d+)〜(\d+)名\)／(.+)$/);
    if (!m) return null;
    return { no: m[1], type: m[2].trim(), capacity: `${m[3]}-${m[4]}`, machine: stripMachine(m[5]),
      surcharge: text($(li).find('.concept_warning_txt p').first()) || null };
  }).get();

  const body = $('body').text();
  const asOf = body.match(/表示価格は\s*(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const notes = [text($('#price-special .info__price')), ...$('.price-bottom-comment small, p.price_note').map((_, e) => text($(e))).get()]
    .filter(Boolean);

  return {
    prices,
    skipped,
    prices_as_of: asOf ? `${asOf[1]}-${asOf[2].padStart(2, '0')}-${asOf[3].padStart(2, '0')}` : null,
    rooms: {
      total: +body.match(/全\s*(\d+)\s*室/)?.[1] || null,
      concept: parseInt(amenity('コンセプトルーム'), 10) || (amenity('コンセプトルーム') === 'なし' ? 0 : null),
      featured,
    },
    smoking_space: yesNo(amenity('喫煙スペース')),
    kids_room: yesNo(amenity('キッズルーム')),
    notes: [...new Set(notes)],
  };
}

// Area ids from the shop index (jankara.ne.jp/shop/ links to /shop/result/?a={n}).
export async function listAreas({ offline = false } = {}) {
  const html = await get('https://jankara.ne.jp/shop/', 'jankara-index.html', { offline });
  const ids = [...new Set([...html.matchAll(/result\/\?a=(\d+)/g)].map(m => +m[1]))].sort((a, b) => a - b);
  if (!ids.length) throw new Error('no areas found on jankara.ne.jp/shop/');
  return ids;
}

// Returns { shops, errors }: one shop's surprise doesn't hide the others.
export async function crawlArea(area, { offline = false } = {}) {
  const list = JSON.parse(await get(`https://jankara.ne.jp/shop/ajax/?a=${area}`, `jankara-area-${area}.json`, {
    offline, headers: { 'X-Requested-With': 'XMLHttpRequest' }, // without this the URL serves an HTML page
  }));
  const shops = [], errors = [], warnings = [];
  for (const s of list.filter(s => s.closeShopFlag === '0' && s.is_published !== 'FALSE')) {
    const url = `https://jankara.ne.jp/shop/${s.shopId}/`;
    // Some shops list hours per day ("月〜木…11:00〜5:00|金祝前…11:00〜終日|…"): 開店/閉店 in slots use the first
    // listed hours; the page's own "※土日祝は…" remarks are kept as slot_note, and the card shows the full text.
    const hours = s.shopOpen === '24時間営業' ? '24h' : s.shopOpen.replace(/〜/g, '-').replace(/\|/g, ' / ');
    const slotHours = s.shopOpen === '24時間営業' ? '24h' : s.shopOpen.split('|')[0].split('…').pop().replace(/（.*?）/g, '').replace('〜', '-'); // "11:00〜5:00（土日祝8:00〜）" → 11:00-5:00
    // A refused or failed fetch stays an error (keepLastGood keeps last week's record); a page that loaded but can't
    // be read makes the shop a pin with a link, as Big Echo does: one odd page no longer stops the whole save (2026-12-14).
    const fetched = (u, file) => get(u, file, { offline }).catch(e => { e.fetch = true; throw e; });
    let page, html, priceError;
    try {
      html = await fetched(url, `jankara-${s.shopId}.html`);
      page = parseShopPage(html, slotHours);
      // Later date tabs (年末年始 "12/18〜1/3の料金"…): their rows carry their dates. A tab we can't read makes the shop a
      // pin, or the normal prices would show on its days.
      for (const tab of otherTabs(html, url)) {
        const part = parseShopPage(await fetched(tab.url, `jankara-${s.shopId}-${tab.url.split('?')[1].replace(/[&=]/g, '_')}.html`), slotHours, tab);
        // Empty is fine where the open tab is empty too (旭川3条店, 那覇国際通り本店: no 1名 table at all)
        const party = tab.scope.startsWith('#tab') ? 'group' : 'solo';
        if (!part.prices.length && page.prices.some(p => p.party === party)) throw new Error(`date tab "${tab.label}" has no prices`);
        page.prices.push(...part.prices);
        page.skipped.push(...part.skipped);
      }
      // The checks run.js makes before writing: a shop failing them would stop the whole save
      const bad = [...(page.prices_as_of ? [] : ['no price date']), ...priceProblems(page.prices)];
      if (bad.length) throw new Error(bad.join(' / '));
    }
    catch (e) {
      if (e.fetch || !html) { errors.push(`${url} (${s.shopName}): ${e.message}`); continue; }
      priceError = e.message;
      warnings.push(`${url} (${s.shopName}): prices not read — ${e.message}`);
    }
    if (!priceError && page.skipped.length) warnings.push(`${url} (${s.shopName}): skipped ${page.skipped.join(' / ')}`);
    shops.push({
      id: `jankara-${s.shopId}`,
      brand: 'jankara',
      name: s.shopName,
      address: [PREFS[+s.shopPref] ?? '', s.shopAddress, ' ', s.shopBuilding.split('|')[0]].join('').trim(),
      lat: +s.shopLatitude,
      lng: +s.shopLongitude,
      hours,
      tel: s.shopTel || null,
      booking_url: html.match(/https:\/\/jankara\.me\/reservation\/[^"']+/)?.[0] ?? null, // the page's 空室状況 link (opens the app)
      machines: s.machines.map(m => stripMachine(m.machineName)),
      rooms: { ...page?.rooms, total: page?.rooms.total ?? (+s.shopRoom || null) },
      // kids_room from the page: the JSON's shopKidsRoom disagrees with it
      amenities: { smoking_space: page?.smoking_space ?? null, kids_room: page?.kids_room ?? null,
        no_smoking_room: s.shopNoSmokeRoom === '1', big_room: s.shopBigRoom === '1' },
      store_type: s.store_type || null,
      prices: priceError ? [] : page.prices,
      notes: priceError ? [] : page.notes,
      source_url: url,
      prices_as_of: priceError ? null : page.prices_as_of,
      ...(priceError ? { price_error: priceError, price_url: url } : {}),
      fetched_at: today(),
    });
  }
  return { shops, errors, warnings };
}

// All Jankara shops (or only some areas, for parser work).
export async function crawl({ offline = false, areas } = {}) {
  const shops = [], errors = [], warnings = [];
  for (const a of areas ?? await listAreas({ offline })) {
    const r = await crawlArea(a, { offline });
    shops.push(...r.shops);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  }
  return { shops, errors, warnings };
}
