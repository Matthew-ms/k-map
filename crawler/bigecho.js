// Big Echo: the shop list (with coordinates) comes from the store locator at shop.big-echo.jp;
// prices come from each shop page's HTML tables. Pages are written by hand per shop, so the reader goes by rules,
// not exact spellings: the time range is found anywhere in a table's heading, day columns are read as sets of days,
// and a table it can't place is skipped and reported, never guessed.
import * as cheerio from 'cheerio';
import { existsSync, readFileSync } from 'node:fs';
import { get, text as rawText, today, periodOf, parseSlot, normalizeMachine, isMachine, nearYmd, nextDay } from './common.js';

// NFKC: half-width katakana ("ﾌﾘｰﾀｲﾑ") and full-width digits ("３０分", "１８：００") become ordinary characters.
const text = el => rawText(el).normalize('NFKC');

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const JDOW = '日月火水木金土';
const TIME_RANGE = /(OPEN|開店|\d{1,2}(?:時|[:：]\d{2}))\s*[〜～~\-－]\s*(CLOSE|閉店|翌?\d{1,2}(?:時|[:：]\d{2}))/i;
// The room price needs one drink ordered: "1ドリンクオーダー制", "ワンドリンクオーダー制", "ワンオーダー制", "1オーダー制"
// (not "ワンドリンク不要", which says the opposite).
const ONE_DRINK = /[1１]ドリンク|ワンドリンク(?!不要)|ワンオーダー|[1１]オーダー/;
const NOT_ROOM_PRICES = /パーティー|コース|学得|宴会|中高生/; // party courses, school-student packs: not room-time prices

// "月～金・祝前日" → Set{mon…fri, eve}; "日～木・祝日" → Set{sun…thu, hol}. Not a day label → null.
export function dayTokens(label) {
  // "(平日)" is a remark; other brackets list days: "金～日（祝日・祝前日）"
  // A 平日 / 週末 word in front of the days is a label too: "【週末】土・日・祝", "週末（土・日・祝日）"
  let s = label.replace(/[\s　]/g, '').replace(/^【?(平日|週末)】?(?=[（(]?[日月火水木金土])/, '').replace(/[（(]平日[)）]/g, '').replace(/[（()）]/g, '・').replace(/[･·]/g, '・').replace(/[〜~\-－]/g, '～')
    .replace(/曜日?/g, '').replace(/祝祭日/g, '祝日').replace(/平日/g, '月～金');
  if (/^(全日|毎日)$/.test(s)) return new Set(DOW);
  const set = new Set();
  s = s.replace(/祝前日?/g, () => (set.add('eve'), '')).replace(/祝日?/g, () => (set.add('hol'), ''));
  s = s.replace(/([日月火水木金土])～([日月火水木金土])/g, (_, a, b) => {
    for (let i = JDOW.indexOf(a); ; i = (i + 1) % 7) { set.add(DOW[i]); if (i === JDOW.indexOf(b)) break; }
    return '';
  }).replace(/[日月火水木金土]/g, c => (set.add(DOW[JDOW.indexOf(c)]), ''));
  return set.size && /^[・、/]*$/.test(s) ? set : null;
}
// Year-end tables price by calendar date: "12/1~12/4・12/6~12/11" → ["2026-12-01~2026-12-04", "2026-12-06~2026-12-11"].
// Anything else in the label (a weekday word, "ほか") → null: not a date column.
export function dateRanges(label, ref = today()) {
  const out = [];
  for (const part of label.replace(/[\s　]/g, '').split(/[・、,]/)) {
    const m = part.match(/^(\d{1,2})\/(\d{1,2})(?:\([^)]*\))?(?:[~〜～\-](\d{1,2})\/(\d{1,2})(?:\([^)]*\))?)?$/);
    if (!m) return null;
    const from = nearYmd(+m[1], +m[2], ref);
    out.push(`${from}~${m[3] ? nearYmd(+m[3], +m[4], from) : from}`);
  }
  return out;
}
// "【12/1(火)~1/3(日)】OPEN~18:00": the period in front of a year-end table's heading (its columns give the days).
const DATED_HEAD = /【\s*\d{1,2}\/\d{1,2}[^】]*】/;
// A period with a price word near it: "11/27~1/4迄特別料金でのご案内…詳細は店員に", "2026年11月27日~2027年1月4日の期間は、
// 年末料金でのご案内", "特別料金期間のお知らせ 2026年11月27日(金) ~ 2027年1月3日(日)", "(…)中の為、料金が通常期間中と異なる場合".
// The page's prices don't hold on those days and the special ones aren't given.
const RANGE = /(?:(\d{4})年)?(\d{1,2})[月/](\d{1,2})日?(?:\([^)]*\))?\s*(?:[~〜～\-]|から)\s*(?:(\d{4})年)?(\d{1,2})[月/](\d{1,2})日?(?:\([^)]*\))?/g;
const PRICE_WORD = /特別料金|年末年始料金|年末料金|異なる場合|料金変更/; // 五井駅前店: "11月27日から1月3日まで料金変更致します"
function specialPeriod(txt, ref) {
  for (const m of txt.matchAll(RANGE)) {
    const near = txt.slice(Math.max(0, m.index - 30), m.index + m[0].length + 40);
    if (!PRICE_WORD.test(near)) continue;
    const from = m[1] ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : nearYmd(+m[2], +m[3], ref);
    const to = m[4] ? `${m[4]}-${m[5].padStart(2, '0')}-${m[6].padStart(2, '0')}` : nearYmd(+m[5], +m[6], from);
    if (to >= from) return { from, to, text: near.trim() };
  }
  return null;
}
// A date or year-end word in a table the reader skipped: that table holds special-period prices.
const DATE_ANY = /\d{1,2}\/\d{1,2}(?![\d:])|\d{1,2}月\d{1,2}日|年末|年始/;
const isWeekdaySide = set => ['mon', 'tue', 'wed', 'thu'].every(d => set.has(d)); // the "平日" column; the other one defines the special days

// "土・日・祝日※…" → the row fields for that day column.
function dayColumn(label) {
  const [d, note] = label.split('※');
  const set = dayTokens(d);
  // The 平日 column also keeps its own days unless it is every day: a lone 月～金 column has no Saturday price.
  return isWeekdaySide(set)
    ? { day: 'weekday', label: d, note: note ? `${d}は${note}` : null, only: DOW.every(x => set.has(x)) ? null : DOW.concat('hol', 'eve').filter(x => set.has(x)).join('+') }
    : { day: DOW.concat('hol', 'eve').filter(x => set.has(x)).join('+'), label: d, note: note ? `${d}は${note}` : null };
}
// A heading that names only days ("月~金・祝前日", "平日料金 月~金", "(土・日・祝日)") → that day label, else null.
const onlyDays = h => { const d = h.replace(/平日料金|週末料金|[()（）【】]/g, '').trim(); return dayTokens(d) ? d : null; };

function customerOf(label) {
  if (/ひとり|お一人|1名/.test(label)) return { party: 'solo', customer: 'member' }; // ひとりカラオケ(会員の場合)
  const c = /学割|学生/.test(label) ? 'student' : /シニア/.test(label) ? 'senior' : /会員/.test(label) ? 'member' : /一般/.test(label) ? 'general' : null;
  if (!c) throw new Error(`unknown customer row "${label}"`);
  return { party: 'group', customer: c };
}

// hours: the shop's Monday hours ("10:00-5:00") for OPEN / CLOSE. ref: the day the page was read (year of "1/3").
export function parseShopPage(html, hours, ref = today()) {
  const $ = cheerio.load(html);
  if (!$('.shop-detail').length) throw new Error('not a shop page');
  const prices = [], notes = new Set(), skipped = [];
  let section = '', title = '', seasonal = false;
  const readTable = (_, el) => {
    if (el.tagName === 'h3') { section = text($(el)); title = ''; return; }
    if (el.tagName === 'h4') { title = text($(el)); return; }
    const t = $(el), heading = (title || section).replace(DATED_HEAD, '').trim();
    title = '';
    if (NOT_ROOM_PRICES.test(heading)) return;
    // A price that needs something extra ("（学生パスポート利用時）") would show as the ordinary price: skip it.
    if (/パスポート|利用時/.test(heading)) return skipped.push(`${heading}（条件付きの料金）`);
    // The time range sits in the heading, or else opens the first row of a 30分 table ("昼【30分室料】" over
    // "【OPEN～18:00】1ドリンクオーダー制"). Only there: "受付時間10：00～11：59" is an entry window, and plan tables
    // with the time in the first row ("学生限定プラン", "♪昼3時間パック♪") are special offers, not the room price.
    const range = heading.replace(/：/g, ':').match(TIME_RANGE)
      ?? (/30分/.test(heading) || onlyDays(heading) ? text(t.find('tr').first()).replace(/：/g, ':').replace(/^【/, '').match(new RegExp(`^${TIME_RANGE.source}`, 'i')) : null);
    if (!range) return skipped.push(`${heading}（時間帯なし）`);
    const [nameText, ...remarks] = heading.replace(/：/g, ':').replace(range[0], '').split('※').map(x => x.trim());
    let name = nameText.replace(/[【】（）()「」]/g, ' ').replace(/料金|税込|室料|お一人様|通常/g, '').replace(/\s+/g, ' ').trim();
    // The table's first row sometimes names the plan when headings don't ("昼30分 ドリンクバー無料").
    const firstRow = text(t.find('tr').first());
    const where = `${heading} ${section} ${firstRow}`;
    // "2時間…プラン" under a 30分 section is not a 30-minute price; nor is a table whose first row names a pack
    // ("ドリンクバー付き3Hパック" under a heading that is only "OPEN〜18:00").
    const firstPack = firstRow.match(/(\d+)\s*(?:H|時間)\s*パック/);
    const plan = /ナイトパック/.test(where) ? 'night_pack' : /パック/.test(name) ? 'pack' : /フリータイム/.test(name) ? 'free_time'
      : /30分/.test(name) ? '30min' : firstPack ? 'pack'
      : /30分/.test(section + firstRow) && !/\d時間/.test(name) ? '30min' : /フリータイム|パック/.test(section + firstRow) ? 'free_time' : null;
    if (plan === 'pack' && firstPack && !/パック/.test(name)) name = `${name} ${firstPack[1]}時間パック`.trim();
    if (!plan) return skipped.push(`${heading}（30分かフリータイムか不明）`);
    // A 30分 table only some customers may use would show as everyone's 30-minute price (the name becomes "30分").
    if (plan === '30min' && /限定/.test(heading)) return skipped.push(`${heading}（条件付きの料金）`);
    if (plan === '30min') name = '30分';
    else if (!name || /^(昼|夜|朝|深夜)$/.test(name)) name = `${name}${plan === 'pack' ? '3時間パック' : 'フリータイム'}`.trim();
    let period = name.match(/^(朝|昼|夜|深夜)/)?.[1] ?? null;
    if (period && plan === 'pack') name = name.slice(period.length);
    const slot = parseSlot(range[0], hours);
    if (!slot) return skipped.push(`${heading}（時間を特定できない）`); // e.g. OPEN with no readable opening hours
    period ??= t.parent().hasClass('night') ? '夜' : t.parent().hasClass('noon') ? '昼' : periodOf(slot);

    const rows = t.find('tr').toArray().map(tr => $(tr));
    const headDays = plan === '30min' ? onlyDays(nameText) : null;
    let dayIdx, days, colDrinks = [];
    if (headDays) {
      // Days in the heading ("月~金・祝前日" over "OPEN〜18:00"): the row above the first price row names the columns,
      // which are drink plans ("1ドリンクオーダー制 / ドリンクバー付") or a single price.
      dayIdx = rows.findIndex(r => text(r.find('th'))) - 1;
      const cols = dayIdx < 0 ? [] : rows[dayIdx].find('td').toArray().map(c => text($(c))).filter(Boolean);
      colDrinks = cols.map(c => /ドリンクバー/.test(c) ? true : ONE_DRINK.test(c) ? false : null);
      if (cols.length > 1 && colDrinks.includes(null)) return skipped.push(`${heading}（列の意味が不明）`);
      days = (cols.length ? cols : ['']).map(() => dayColumn(headDays));
    } else {
      // Day columns ("月～木 / 金・土・日・祝日"), or date columns in year-end tables ("12/1~12/4・12/6~12/11 / 12/5").
      const isCol = l => dayTokens(l.split('※')[0]) || dateRanges(l, ref);
      dayIdx = rows.findIndex(r => r.find('td, th').toArray().some(c => isCol(text($(c)))));
      if (dayIdx < 0) return skipped.push(`${heading}（曜日の列なし）`);
      days = rows[dayIdx].find('td, th').toArray().map(c => text($(c))).filter(isCol)
        .map(l => (dateRanges(l, ref) ? { day: 'weekday', label: l, note: null, dates: dateRanges(l, ref) } : dayColumn(l)));
      if (days.some(d => d.dates) && !days.every(d => d.dates)) return skipped.push(`${heading}（日付と曜日の列が混在）`);
    }
    if (!headDays && !days[0].dates && (days.filter(d => d.day !== 'weekday').length > 1 || days.filter(d => d.day === 'weekday').length > 1)) {
      return skipped.push(`${heading}（曜日の列が3つ以上）`);
    }
    const tableText = text(t);
    // "昼30分料金(1ドリンクオーダー制)" beside "(ドリンクバー付き)". A table whose own heading or first row says
    // ドリンクバー付 includes drinks, even when its footnote explains "※1ドリンクオーダー制とは…".
    const ownWords = `${heading} ${firstRow}`;
    // ("※一般のお客様はワンドリンクオーダー制" under a ドリンクバー付 heading keeps the old reading: only 一般 orders one.)
    const drinkBarTable = /ドリンクバー(付|無料|込)/.test(ownWords) && !ONE_DRINK.test(ownWords) && !/一般(のお客様|料金)は(ワン|[1１])ドリンク/.test(tableText);
    const oneDrink = drinkBarTable ? false : ONE_DRINK.test(heading + tableText);
    const noteText = rows.map(r => text(r.find('td.charge_info_notes'))).join(' ');
    // 最終受付 can sit in the heading itself ("3時間パック 最終受付16:00", "15:00受付終了"); a remark below the table wins.
    const inName = nameText.replace(/：/g, ':').match(/最終受付\s*:?\s*(\d{1,2})(?:時|:(\d{2}))|(\d{1,2})(?:時|:(\d{2}))\s*受付終了/);
    // …or in the table's first row ("1ドリンクオーダー制 (最終受付 12:30)", year-end tables)
    const inRow = plan !== '30min' && firstRow.replace(/：/g, ':').match(/最終受付\s*翌?(\d{1,2})(?:時|:(\d{2}))/);
    let lastEntry = inName ? `${(inName[1] ?? inName[3]).padStart(2, '0')}:${inName[2] ?? inName[4] ?? '00'}`
      : inRow ? `${inRow[1].padStart(2, '0')}:${inRow[2] ?? '00'}` : null;
    const own = [];
    for (const n of [...remarks, ...noteText.split('※')].map(x => x.trim()).filter(Boolean)) {
      const le = n.match(/最終受付\s*(\d{1,2})(?:時|[:：](\d{2}))/);
      if (le) lastEntry = `${le[1].padStart(2, '0')}:${le[2] ?? '00'}`;
      else if (/ドリンクバー付|小学生|未就学|持ち込み|税込/.test(n)) notes.add(`※${n}`);
      else own.push(`※${n}`);
    }
    // Who is spared the drink order, in the table's notes: "学生、シニアはドリンクバー付", "学割はドリンクバー付き",
    // "学生会員様、シニア会員様はワンドリンク不要", or only 一般 orders one ("※一般のお客様はワンドリンクオーダー制").
    // No digits in between, so price cells ("学割 100円 … ドリンクバー付") never count.
    const spared = c => (c === 'student' && /(学生|学割)[^。※\d]{0,15}は(ソフト)?(ドリンクバー付|ワンドリンク不要)/.test(tableText))
      || (c === 'senior' && /シニア[^。※\d]{0,10}は(ソフト)?(ドリンクバー付|ワンドリンク不要)/.test(tableText))
      || (c !== 'general' && /一般(のお客様|料金)は(ワン|[1１])ドリンク/.test(tableText));

    let dropped = 0;
    for (const r of rows.slice(dayIdx + 1)) {
      const label = text(r.find('th'));
      const cells = r.find('td').toArray();
      if (!label) continue; // note rows
      if (cells.length !== days.length) { dropped++; continue; } // a day column the reader didn't recognise
      const who = customerOf(label);
      cells.forEach((td, i) => {
        const raw = text($(td));
        const yen = parseInt(raw.replace(/[,，円]/g, ''), 10);
        const row = { ...who, period, name, plan, slot, day: days[i].day, yen: Number.isNaN(yen) ? null : yen, drinks_included: spared(who.customer) || (colDrinks[i] ?? !oneDrink) };
        if (days[i].dates) Object.assign(row, { dates: days[i].dates, day_label: days[i].label });
        else if (days[i].day !== 'weekday') row.day_label = days[i].label;
        else if (days[i].only) row.weekday_days = days[i].only;
        if (row.yen === null) row.text = raw || null; // keep the site's own words
        const slotNote = [days[i].note, ...own].filter(Boolean).join(' ');
        if (slotNote) row.slot_note = slotNote;
        if (lastEntry) row.last_entry = lastEntry;
        prices.push(row);
      });
    }
    if (dropped) skipped.push(`${heading}（列の数が合わない行 ${dropped}）`);
  };
  // A year-end table the reader skipped ("年末料金①", "【11/27~12/4,12/7~11】昼料金", columns "月〜金 12/7~12/11"): the
  // normal tables beside it would show on its days, so the shop keeps no prices (a pin with a link) until it's readable.
  // (Only tables skipped and reported: party courses are left out silently and may carry dates.)
  $('.price').find('h3, h4, table').each((i, el) => {
    const n = prices.length, s = skipped.length, where = el.tagName === 'table' ? `${title || section} ${text($(el))}` : '';
    readTable(i, el);
    // ("※ゴールデンウィークや年末年始などの繁忙期は…" is the standard line on every page, not a dated table: 日立店)
    if (where && prices.length === n && skipped.length > s && DATE_ANY.test(where.replace(/[^。※]*年末年始など[^。※]*/g, ''))) seasonal = true;
  });
  if (seasonal) prices.length = 0;
  // A page saying its prices don't hold for a period (and not giving the special ones): its rows apply only outside it.
  // The notice may sit in the shop info rather than the price tab (恵比寿南店: "【年末年始料金のお知らせ】2026年11月27日
  // （金）～2027年1月11日（月）までは特別料金期間となります" with a PDF link).
  // A page that gives its year-end prices (date columns) is not one: 戸田公園五差路店 announces its period too.
  const info$ = $('.shop-detail').clone();
  info$.find('style, script').remove();
  const special_period = prices.some(r => r.dates) ? null : specialPeriod(text(info$), ref);
  if (special_period) {
    const { from, to } = special_period;
    const before = new Date(Date.parse(from) - 864e5).toISOString().slice(0, 10);
    for (const r of prices) if (!r.dates) r.dates = [`~${before}`, `${nextDay(to)}~`];
  }

  const info = label => $('dt').filter((_, e) => text($(e)) === label).first().next();
  return {
    prices,
    skipped,
    seasonal,
    ...(special_period ? { special_period } : {}),
    hours_text: hoursText(html),
    machines: info('取り扱い機種').find('img').toArray().map(i => normalizeMachine($(i).attr('alt') ?? '')).filter(isMachine),
    notes: [...notes],
  };
}

function hoursText(html) {
  const $ = cheerio.load(html);
  return text($('dt').filter((_, e) => text($(e)) === '営業時間').first().next()) || null;
}

// "月曜日 10:00～5:00 火曜日 …" → "10:00-5:00" (Monday, else the first range) for OPEN / CLOSE.
// (Text is NFKC-normalised, so "～" may arrive as "~".)
const mondayHours = h => (h?.match(/月曜日?\s*(\d{1,2}:\d{2})\s*[～~〜-]\s*翌?(\d{1,2}:\d{2})/) ??
  h?.match(/(\d{1,2}:\d{2})\s*[～~〜-]\s*翌?(\d{1,2}:\d{2})/))?.slice(1).join('-') ?? null;

export async function crawl({ offline = false } = {}) {
  // One request returns every shop inside a rectangle; this one covers Japan.
  const list = JSON.parse(await get('https://shop.big-echo.jp/api/point?b=24,122,46,154', 'bigecho-points.json', { offline })).items
    .filter(s => /ビッグエコー|BIG ECHO/i.test(s.name) && !/閉店/.test(s.name)); // names like "…店（2026/10/13閉店）" are closed
  // Last run's page addresses: one request per known shop instead of guess + store record + page.
  const DATA = new URL('../data/shops.json', import.meta.url);
  const known = new Map(existsSync(DATA) ? JSON.parse(readFileSync(DATA, 'utf8')).filter(x => x.brand === 'bigecho').map(x => [x.id, x.source_url]) : []);
  const shops = [], errors = [], warnings = [];
  for (const s of list) {
    // Usually the shop page's address is its name with spaces as hyphens. A wrong guess doesn't 404: the site
    // serves its home page, so "is this a shop page?" decides, and the shop's own record gives the real link.
    let url = known.get(`bigecho-${s.key}`) ?? `https://big-echo.jp/shop_info/${encodeURIComponent(s.name.trim().replace(/\s+/g, '-'))}`;
    try {
      let html = await get(url, `bigecho-${s.key}.html`, { offline }).catch(e => (/HTTP 404/.test(e.message) ? '' : Promise.reject(e)));
      if (!html.includes('shop-detail')) {
        const detail = JSON.parse(await get(`https://shop.big-echo.jp/api/point/${s.key}`, `bigecho-point-${s.key}.json`, { offline }));
        url = detail['短縮ＵＲＬ'];
        if (!url) throw new Error('no shop page link in the store record');
        html = await get(url, `bigecho-${s.key}-page.html`, { offline });
      }
      const base = {
        id: `bigecho-${s.key}`, brand: 'bigecho', name: s.name.replace(/^カラオケ\s*/, ''),
        address: s.address.replace(/\s+/g, ' ').trim(), lat: s.latitude, lng: s.longitude,
        tel: html.match(/href="tel:([\d-]+)"/)?.[1] ?? null, // one per shop page; Big Echo books by phone or app
        rooms: null, amenities: null, source_url: url, price_url: url, fetched_at: today(),
      };
      let page;
      try {
        page = parseShopPage(html, mondayHours(hoursText(html)));
        if (page.seasonal) throw new Error('年末年始の料金表を読み取れない'); // run.js counts this as a stated reason, not a lost page
        // Some shops list only 会員 prices (owner's choice, 2026-11: show them; 一般 then simply has no price there).
        if (!page.prices.some(r => r.party === 'group' && r.plan === '30min' && ['general', 'member'].includes(r.customer))) throw new Error('no 30分 一般 or 会員 price found');
      } catch (e) {
        // Can't read this page reliably: keep the shop as a pin with a link (missing beats wrong).
        warnings.push(`${url} (${s.name}): prices not read — ${e.message}${page?.skipped.length ? `; skipped ${page.skipped.join(' / ')}` : ''}`);
        shops.push({ ...base, hours: hoursText(html), machines: [], prices: [], notes: [], prices_as_of: null, price_error: e.message,
          ...(page?.special_period ? { special_period: page.special_period } : {}) }); // the card says why: 特別料金, ask staff
        continue;
      }
      if (page.skipped.length) warnings.push(`${url} (${s.name}): skipped ${page.skipped.join(' / ')}`);
      shops.push({ ...base, hours: page.hours_text, machines: page.machines, prices: page.prices, notes: page.notes,
        ...(page.special_period ? { special_period: page.special_period } : {}),
        prices_as_of: today() }); // the page shows no price date: this is the day we read it
    } catch (e) { errors.push(`${url} (${s.name}): ${e.message}`); }
  }
  return { shops, errors, warnings };
}
