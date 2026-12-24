import { slotTable, currentPrice, whichDay, jst, estimate, slotName, nameNote, lastEntry, CUSTOMER_SUBS, rankNow, daySet, coversDay, inSpecial, freeOptions } from './price.js';
import { t, LANGS, getLang, setLang, trWords, dayText, dateText, yenText, walkText } from './i18n.js';
import { firstStart, saveSeen, saveTheme, loadMe, saveMe, loadPlan, savePlan, nowParts, loadView, saveView } from './store.js';
import { distance, boundsAt, inBounds, areaName } from './geo.js';
import { esc, icon, chip, chipRow, seg, stepper, mainButton, secondButton, warnLine, fold, chainMark, listRow, emptyState, iconButton, iconLink, say, redraw, growFrom, openLayer, closeLayer, nav } from './ui.js';

const BRAND_NAMES = { jankara: 'ジャンカラ', bigecho: 'ビッグエコー', manekineko: 'まねきねこ', karaokekan: 'カラオケ館' };
const CUSTOMER_KEYS = ['student_member', 'student', 'member', 'senior', 'general'];
const CUSTOMER_JA = { student_member: '学生会員', student: '学生', member: '会員', senior: 'シニア', general: '一般' };
const DAY_JA = { weekend_holiday: '土日祝', sun_holiday: '日祝', fri_sun_hol_eve: '金土日祝祝前', fri_sat_hol_eve: '金土祝前' };
const HALF_MS = 30 * 60e3;
const $ = id => document.getElementById(id);
const isNew = firstStart(); // asked before anything is saved

// The phone's bar takes the page's colour, whatever the theme. Written as rgb: not every browser reads oklch() there.
function paintBar() {
  const pen = document.createElement('canvas').getContext('2d');
  pen.fillStyle = getComputedStyle(document.body).backgroundColor;
  if (pen.fillStyle === '#000000') return; // this browser's canvas does not know the colour
  pen.fillRect(0, 0, 1, 1);
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = `rgb(${[...pen.getImageData(0, 0, 1, 1).data].slice(0, 3).join(', ')})`;
}
paintBar();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintBar);

// ---- Shop data: a wrong answer (404, half a file) counts as not loaded, and then only the retry button goes on ----
// Without the holidays the wrong day's prices would show, so both files are needed.
async function loadData() {
  try {
    const [shops, holidays] = await Promise.all(['data/shops.json', 'data/holidays.json'].map(async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); }));
    return Array.isArray(shops) && shops.length && holidays ? { shops, holidays } : null;
  } catch { return null; }
}
let data;
while (!(data = await loadData())) {
  $('fail').innerHTML = `${icon('warn')}<h1>${t('データを読み込めませんでした')}</h1><p>${t('通信を確認して、もう一度お試しください。')}</p>${mainButton(t('もう一度読み込む'))}`;
  $('home').hidden = !($('fail').hidden = false);
  await new Promise(again => ($('fail').querySelector('button').onclick = again));
  $('home').hidden = !($('fail').hidden = true);
}
const { shops, holidays } = data;
const byId = id => shops.find(s => s.id === id);

// ---- Words in the current language ----
const custName = c => t(CUSTOMER_JA[c]);
const custLabel = (shop, c) => (shop.brand === 'bigecho' && c === 'student' ? t('学割') : custName(c)); // a chain's own word
const brandName = b => t(BRAND_NAMES[b] ?? b);
// Day label of a slot's special column: the chain's own words in Japanese, written from the day set elsewhere.
const otherLabel = c => (getLang() === 'ja' ? DAY_JA[c.day] ?? c.label : null) ?? dayText(daySet(c.day)); // c: a slot's otherCols item
const dayName = (e, key) => (key === 'weekday' ? t('平日') : otherLabel(e.otherCols.find(c => c.key === key))); // the column that applies
const sName = e => trWords(slotName(e));
const slotText = s => s.replace(/(^|-)0/g, '$1').replace('-', '–');
const hm = d => { const m = jst(d).min; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const hoursText = h => (h === '24h' ? t('24時間営業') : h ?? '');

// A price with its marks: ＊ 2名以上 price shown for 1名, † closest customer type, +1D drink ordered separately.
const signs = r => `${r.fallback ? '＊' : ''}${r.substitute ? '†' : ''}`;
const drinkSign = r => (r.drinks_included === false ? '<span class="d1">+1D</span>' : '');
const cell = (r, unit = false) => !r ? '' : r.yen == null ? esc(r.text) : `${unit ? yenText(r.yen) : r.yen.toLocaleString()}${signs(r)}${drinkSign(r)}`;
// The same price as a large figure: small currency, ＊ † raised. +1D goes on the line under it.
const figure = r => `${yenText(r.yen).replace(/[円¥]/, '<small>$&</small>')}<sup>${signs(r)}</sup>`;
const plainPrice = r => `${yenText(r.yen)}${signs(r)}${r.drinks_included === false ? ' +1D' : ''}`; // the same in words only, for labels
const marksOf = rows => ({ fallback: rows.some(r => r?.fallback), substitute: new Set(rows.map(r => r?.substitute).filter(Boolean)), drink: rows.some(r => r && r.drinks_included === false) });
const markNotes = (m, who = me.customer) => [ // who: the type whose price is looked for
  m.fallback && t('＊1名料金の記載なし・2名以上の料金を表示'),
  m.substitute.size && t('†{me}の料金がない店舗は、{used}の料金を表示', { me: custName(who), used: [...m.substitute].map(custName).join('・') }),
  m.drink && t('+1D：ドリンク1杯の注文が別途必要（1ドリンクオーダー制）'),
].filter(Boolean).map(n => `<li>${n}</li>`).join('');
const hasPrices = s => s.prices.length > 0;
// Limited-time prices (年末年始…), said in amber on the shop page and the plan for day `ymd`: a "special prices, ask staff"
// period, or the span of the shop's dated rows (in force that day, or still to come).
function periodLine(s, ymd) {
  const sp = s.special_period;
  if (inSpecial(s, ymd)) return warnLine(t('{from}〜{to}は特別料金です。料金は店頭でご確認ください。', { from: dateText(sp.from), to: dateText(sp.to) }));
  const spans = s.prices.flatMap(r => r.dates ?? []).map(d => d.split('~')).filter(([a, b]) => a && b);
  if (!spans.length) return '';
  const from = spans.map(x => x[0]).sort()[0], to = spans.map(x => x[1]).sort().at(-1);
  if (ymd > to) return '';
  const range = { from: dateText(from), to: dateText(to) };
  return warnLine(s.prices.some(r => r.dates && coversDay(r, ymd)) ? t('期間限定の料金（{from}〜{to}）です。', range)
    : t('{from}〜{to}は期間限定の料金です。プランでその日を選ぶと反映されます。', range));
}
const OUT = 'target="_blank" rel="noopener"'; // links to other sites
const officialLink = s => secondButton(`${t('公式サイトで料金を見る')}${icon('ext')}`, `href="${esc(s.price_url ?? s.source_url)}" ${OUT}`);
// The shop's own page and Google Maps: icon buttons on the map strip.
const shopLink = s => iconLink('ext', t('店舗ページを開く'), `href="${esc(s.source_url)}" ${OUT}`);
// Live availability isn't public: link to the chain's own booking (or the shop's phone), and to Google Maps
// (reviews, photos, directions; its "popular times" chart was missing for the shops checked on 2026-10-27).
// The booking link sits in the page's pinned foot, next to この店にする.
const bookLink = s => (s.booking_url ? secondButton(`${t('空き状況・予約')}${icon('ext')}`, `href="${esc(s.booking_url)}" ${OUT}`)
  : s.tel ? secondButton(`${t('電話で空き確認')}${icon('tel')}`, `href="tel:${esc(s.tel)}"`) : '');
const mapsLink = s => {
  const name = s.name.includes(BRAND_NAMES[s.brand]) ? s.name : `${BRAND_NAMES[s.brand]} ${s.name}`;
  // Street address only: the building and floor ("…ビル3〜4階") make Google show a list instead of the shop.
  const q = encodeURIComponent(`${name} ${s.address?.split(/\s+/)[0] ?? `${s.lat},${s.lng}`}`);
  return iconLink('place', t('Googleマップ'), `href="https://www.google.com/maps/search/?api=1&amp;query=${q}" ${OUT}`);
};
// Hand-entered prices: say where they came from and when, and warn once they're old.
const manualNote = s => {
  const days = Math.floor((Date.now() - Date.parse(s.manual.checked_on)) / 864e5);
  return `<p class="meta source">${t('公式の料金表から手入力 · {date}確認', { date: esc(s.manual.checked_on) })} · <a href="${esc(s.manual.source)}" ${OUT}>${t('料金表を開く')}${icon('ext')}</a></p>${days > 90 ? warnLine(t('確認から{days}日経っています。最新の料金は公式の料金表でご確認ください。', { days })) : ''}`;
};

// ---- My identity: how many people and which price type (saved on this device) ----
const me = loadMe(CUSTOMER_KEYS);
const party = () => (me.count > 1 ? 'group' : 'solo'); // 1 person pays 1名 prices
const meLabel = () => t('{n}名・{type}', { n: me.count, type: custName(me.customer) });

// ---- My plan: when, how long, which shop (saved on this device) ----
const plan = loadPlan();
const planStart = () => new Date(`${plan.date}T${plan.start}:00+09:00`);
const durationLabel = b => (b === 1 ? t('30分') : t('{h}時間', { h: b / 2 }));
// Plan tile: "今日 20:30〜 2時間", in two pieces so the line can break between them.
const planShort = () => [`${plan.date === jst(new Date()).ymd ? t('今日') : dateText(plan.date)} ${hm(planStart())}〜`, plan.mode === 'free' ? t('フリータイム') : durationLabel(plan.blocks)]
  .map(x => `<span class="piece">${esc(x)}</span>`).join(' ');

// ---- Map: one Leaflet map, whose box moves between the home tile and the map page ----
// Nothing outside makeMap() uses the map library: until it is there, or without it, everything but the map itself still works (`map` is null).
let map = null, noMap = false; // noMap: it did not load, or not yet after 8 seconds
const sheet = $('panel'), panel = $('panel-body'), grip = $('grip'), areaBtn = $('area-btn'), mapBox = $('map'), mapPage = $('map-page'), stage = $('stage'), listBox = $('list'), listBody = $('list-body');
const shopPage = $('shop-page'), strip = $('strip'), shopBody = $('shop-body'), planPage = $('plan-page'), planBody = $('plan-body');
const still = matchMedia('(prefers-reduced-motion: reduce)'); // then the map jumps instead of flying
const wide = matchMedia('(min-width: 768px)'); // the map stays beside the board
const FOCUS_ZOOM = 17;
const MARK = 32, HIGH = 30; // px: a chain mark's width with its ring, and the height of every pin
const CLUSTER = 56; // px: pins closer than this become one bubble (chosen by measuring: docs/ui-functions.md, section 4)
function makeMap() {
  const lmap = L.map(mapBox, { zoomControl: false, zoomAnimation: !still.matches, fadeAnimation: !still.matches, markerZoomAnimation: !still.matches });
  const move = (center, zoom) => lmap.setView(center, zoom, still.matches ? { animate: false } : undefined);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(lmap);
  // A pin is the chain's mark in a 44 px tap box; dress() below adds the price where there is room. A group is "3店", with its lowest price.
  const mark = s => L.divIcon({ className: 'pin-wrap', iconSize: [44, 44], html: `<span class="pin">${chainMark(s.brand, 'small')}</span>` });
  const pinOf = new Map(shops.map(s => [s, L.marker([s.lat, s.lng], { icon: mark(s), title: s.name, keyboard: false }).on('click', () => openShop(s.id))]));
  // Pins closer than a fingertip merge into a bubble; tapping it zooms in, and shops in one building fan out.
  // Without the clustering add-on (CDN blocked), plain pins: overlapping, but the map still works.
  const pins = (L.markerClusterGroup ? L.markerClusterGroup({ maxClusterRadius: CLUSTER, showCoverageOnHover: false, spiderfyOnMaxZoom: true, animate: !still.matches,
    spiderfyDistanceMultiplier: 3, spiderLegPolylineOptions: { weight: 2, className: 'leg' }, // 3: room for a price on every pin of an opened group
    iconCreateFunction: c => L.divIcon({ className: 'pin-wrap', iconSize: [44, 44], html: groupPin(c.getChildCount()) }) }) : L.layerGroup()).addTo(lmap);
  let list = [], look = {}, focusPin = null, focused = null, opened = null, dot, ref, quietUntil = 0, drawn, ready = false;
  lmap.whenReady(() => { ready = true; dress(); });
  pins.on('spiderfied', e => { opened = e.markers[0]; dress(); }).on('unspiderfied', () => (opened = null)).on('animationend', () => dress());

  // Prices on the pins: only the contents of a pin change, never the pin, so an opened group and a finger on one survive the minute clock.
  // The cheapest gets its price first, then the next one that covers nothing; the others keep the mark (or "3店").
  const priceText = (row, more = '') => (row ? `<b>${row.yen.toLocaleString()}${more}</b>` : '');
  const onePin = (s, row, cls = '') => `<span class="pin ${cls}${look.rows?.has(s) ? '' : ' quiet'}">${chainMark(s.brand, 'small')}${priceText(row)}</span>`;
  const groupPin = (n, row, cls = '') => `<span class="pin group ${cls}"><small>${row ? t('{n}店', { n }) : bare(n)}</small>${priceText(row, '〜')}</span>`;
  const bare = n => (getLang() === 'en' ? n : t('{n}店', { n })); // "24 shops" is too wide where there is no room
  const wide1 = (text, px) => [...text].reduce((w, c) => w + (c > '~' ? 15 : c === ',' ? 5 : 9.5) * px / 15, 0); // a little over the real width, so nothing has to be measured
  function dress() {
    if (!look.rows || !ready) return;
    const { rows, best, planned } = look, zoom = lmap.getZoom(), near = lmap.getBounds().pad(1), found = new Map();
    for (const s of list) { // what is seen for this shop: its own pin, or the group it is in
      const own = pinOf.get(s), m = pins.getVisibleParent ? pins.getVisibleParent(own) : near.contains(own.getLatLng()) ? own : null;
      if (m?.getElement()) found.get(m)?.push(s) ?? found.set(m, [s]);
    }
    const items = [...found].map(([m, of]) => {
      const single = pinOf.get(of[0]) === m, row = of.map(s => rows.get(s)).filter(Boolean).sort((a, b) => a.yen - b.yen)[0], at = lmap.project(m.getLatLng(), zoom);
      const word = text => 24 + wide1(String(text), 12), small = single ? MARK : word(bare(of.length)), price = row && row.yen.toLocaleString();
      return { m, of, single, row, x: at.x, y: at.y, w: small, full: !row ? small : single ? 38 + wide1(price, 15) : word(t('{n}店', { n: of.length })) + 4 + wide1(`${price}〜`, 15),
        first: of.includes(planned) ? 2 : of.includes(best) ? 1 : 0 };
    });
    items.sort((a, b) => b.first - a.first || (a.row?.yen ?? 1e9) - (b.row?.yen ?? 1e9));
    for (const i of items) {
      const grown = i.single && i.of[0] === planned ? 12 : 0; // the planned shop's pin is bigger
      const room = i.row && items.every(o => o === i || Math.abs(o.x - i.x) >= (o.w + i.full + grown) / 2 + 2 || Math.abs(o.y - i.y) >= HIGH);
      if (room) i.w = i.full + grown;
      const cls = `${i.first === 2 ? 'mine' : ''} ${i.of.includes(best) ? 'top' : ''}`, el = i.m.getElement(), row = room && i.row;
      fill(el, i.single ? onePin(i.of[0], row, cls) : groupPin(i.of.length, row, cls));
      el.setAttribute('aria-label', [i.single ? i.of[0].name : t('{n}店舗（拡大）', { n: i.of.length }), i.row && plainPrice(i.row) + (i.single ? '' : '〜')].filter(Boolean).join(' · '));
      const over = i.first * 1000 + (room ? 500 : 0);
      if (i.m.over !== over) i.m.setZIndexOffset(i.m.over = over);
    }
    if (focusPin) fill(focusPin.getElement(), onePin(focused, rows.get(focused), 'open'));
  }

  // "Search this area" appears only when the user really changed the view: zoomed, or moved the centre by
  // more than 10% of the screen. Programmatic moves reset the reference; a resize (e.g. a phone's address
  // bar sliding away) keeps the centre and zoom, so it doesn't count.
  const setRef = () => (ref = { center: lmap.getCenter(), zoom: lmap.getZoom() });
  // A time window, not a counter: an interrupted or zero-length pan never fires moveend, which would leave a counter stuck.
  const quietly = fn => { quietUntil = Date.now() + 700; fn(); };
  lmap.on('moveend', () => {
    dress();
    $('zoom-in').disabled = lmap.getZoom() >= lmap.getMaxZoom();
    $('zoom-out').disabled = lmap.getZoom() <= lmap.getMinZoom();
    if (Date.now() < quietUntil) { setRef(); return; }
    if (!ref) return;
    const size = lmap.getSize();
    const shift = lmap.latLngToContainerPoint(ref.center).distanceTo(size.divideBy(2));
    if (lmap.getZoom() !== ref.zoom || shift > Math.min(size.x, size.y) * 0.1) areaBtn.hidden = false;
  });
  lmap.on('click', emptyMapTapped);
  // The middle of the map so that `pos` sits in the part nothing covers: under the chain chips, above the list or the panel. In the shop page's
  // strip: in the middle, or higher when このエリアで検索 is under it.
  function inSight(pos, zoom) {
    const size = lmap.getSize(), box = mapBox.getBoundingClientRect(), y = el => el.getBoundingClientRect().top - box.top;
    let top = 0, end = size.y;
    if (box.width && mapBox.parentElement === strip) { top = y($('shop-back')) - 6; end = areaBtn.hidden ? size.y : y(areaBtn); }
    else if (!wide.matches) { top = $('chains').getBoundingClientRect().bottom - box.top; end = Math.max(top + 40, y(view ? sheet : listBox)); }
    return lmap.unproject(lmap.project(pos, zoom).add([0, size.y / 2 - (top + end) / 2]), zoom);
  }
  const clearFocus = () => { focusPin?.remove(); focusPin = focused = null; };
  return {
    clearFocus,
    zoom: by => lmap.setZoom(lmap.getZoom() + by),
    get view() { setRef(); return ref; },
    get where() { return { center: lmap.getCenter(), zoom: lmap.getZoom(), opened, moved: !areaBtn.hidden }; }, // to come back to after a shop
    show({ center, zoom, opened: group, moved }) { // at once: after its box moved, or back from a shop
      quietly(() => { lmap.invalidateSize({ pan: false }); lmap.setView(center, zoom, { animate: false }); });
      areaBtn.hidden = !moved;
      const open = () => { if (group && !opened) { const g = pins.getVisibleParent?.(group); if (g !== group) g?.spiderfy?.(); } };
      open();
      if (group && !opened) pins.once('animationend', open); // the bubbles are still moving
    },
    draw(shops, next) {
      look = next;
      const now = shops.map(s => s.id).join(); // the same shops: left alone, or the minute clock would shut an opened group
      if (now !== drawn) {
        drawn = now; list = shops; opened = null;
        pins.clearLayers();
        pins.addLayers ? pins.addLayers(list.map(s => pinOf.get(s))) : list.forEach(s => pins.addLayer(pinOf.get(s)));
      }
      dress();
    },
    me(pos) {
      dot ??= L.circleMarker(pos, { radius: 8, className: 'me-dot', interactive: false }).addTo(lmap);
      dot.setLatLng(pos);
      const zoom = Math.max(lmap.getZoom(), 16);
      move(inSight(pos, zoom), zoom);
    },
    // Opening a shop (pin, search, list, plan) shows the map at street level with the shop's pin large on top: visible even inside a
    // bubble, filtered out, or outside the searched area. Outside it, the list keeps its shops; "search this area" appears instead (owner's choice).
    focus(s, atOnce) { // atOnce: the map has just come into the strip
      const pos = [s.lat, s.lng];
      clearFocus();
      focused = s;
      focusPin = L.marker(pos, { icon: mark(s), zIndexOffset: 5000, keyboard: false }).addTo(lmap);
      dress();
      areaBtn.hidden = inBounds(area, s);
      quietly(() => {
        if (atOnce) lmap.invalidateSize({ pan: false });
        const z = Math.max(lmap.getZoom(), FOCUS_ZOOM), center = inSight(pos, z);
        atOnce ? lmap.setView(center, z, { animate: false }) : move(center, z);
      });
    },
  };
}

// 30分 price for my identity at this moment (null when no 30分 slot is running, e.g. closed)
const nowPrice = s => currentPrice(s, { party: party(), customer: me.customer, holidays });
const estimateFor = s => estimate(s, { party: party(), customer: me.customer, start: planStart(), mode: plan.mode, blocks: plan.blocks, freeKey: plan.freeKey, holidays });

// ---- Filters (this visit only) ----
const filters = { brands: new Set(), machines: new Set(), maxYen: null };
const filtersOn = () => filters.brands.size + filters.machines.size + (filters.maxYen != null);
const resetFilters = () => { filters.brands.clear(); filters.machines.clear(); filters.maxYen = null; };
const family = m => (m.startsWith('JOYSOUND') ? 'JOYSOUND' : m.includes('DAM') ? 'DAM' : m);
function passes(s) {
  if (filters.brands.size && !filters.brands.has(s.brand)) return false;
  if (filters.machines.size && !s.machines.some(m => filters.machines.has(m) || filters.machines.has(family(m)))) return false;
  if (filters.maxYen != null) {
    const y = nowPrice(s)?.row.yen;
    if (y == null || y > filters.maxYen) return false;
  }
  return true;
}

// The shop set = what was on screen at the last "search this area", narrowed by the filters.
// spot: that area's middle and zoom. The area is as large as the map page shows, wherever the map is now: the home tile
// is a third as tall and would lose most shops.
let spot, area, inArea = [], shown = [], userPos = null, view = null, listOpen = false;
function setArea(where) {
  spot = where;
  before = null; // a shop opened from the list: back to the list, but the map stays on the new area
  area = boundsAt(spot.center, spot.zoom, { x: $('map-wrap').clientWidth, y: $('map-wrap').clientHeight });
  inArea = shops.filter(s => inBounds(area, s));
  areaBtn.hidden = true;
  refresh();
}
function refresh() {
  ranks = { minute: hm(new Date()) };
  shown = inArea.filter(passes);
  renderHome();
  drawChoice();
  if (shopView) drawShop(); // the price right now moves with the clock, and follows who is going
  if (planOpen()) drawPlan();
}
function drawChoice() { // the pins and the list, after another kind, time or chain was chosen
  const { ranked } = rank(cmp.mode, cmp.at), seen = ranked.filter(x => ofChain(x.shop));
  map?.draw(shown.filter(ofChain), { rows: new Map(seen.map(x => [x.shop, x.main.row])), best: seen[0]?.shop, planned: byId(plan.shopId) ?? null });
  drawHead();
  if (listOpen) drawList();
}
// What the list and the pins show: which kind of price, one chain or all, now or at the plan's start. Home shows the first.
const START = { mode: '30min', brand: null, at: 'now' };
const cmp = { ...START };
const ofChain = s => !cmp.brand || s.brand === cmp.brand;
// What could be paid at a moment, cheapest first; at the same price the nearer shop first (when the location is known).
// Tiles, pins and list all use this, so they never disagree. Worked out once per refresh and minute.
let ranks = {};
const rank = (mode, at = 'now') => (ranks[mode + at] ??= rankShown(mode, at === 'plan' ? planStart() : new Date()));
function rankShown(mode, now) {
  const r = rankNow(shown, { mode, party: party(), customer: me.customer, now, holidays });
  r.ranked.sort((a, b) => a.main.row.yen - b.main.row.yen || (walkMeters(a.shop) ?? 0) - (walkMeters(b.shop) ?? 0));
  return r;
}
// Why the list is empty although a price was asked for: [what, what to do]
const noShops = () => (inArea.length ? [t('条件に合う店舗がありません。')] : [t('この範囲に店舗がありません'), t('地図を動かして「このエリアで検索」を押してください。')]);
const untilText = e => t('〜{time}', { time: slotText(e.slot).split('–')[1] });

// ---- Home: the board of tiles ----
// The tiles stay where they are and only their contents change, so the focus and a finger on one survive the minute clock.
const label = (id, name, text, more = '') => { const b = $(id); fill(b, icon(name) + more); b.setAttribute('aria-label', text); return b; };
const fill = (el, html) => { if (el.drawn !== html) el.innerHTML = el.drawn = html; };
function placeName() { // the commonest city or ward in the area
  const n = {};
  for (const s of inArea) { const a = areaName(s.address); if (a) n[a] = (n[a] ?? 0) + 1; }
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] ?? 'K-map';
}
function renderHome() {
  const { ranked } = rank('30min'), best = ranked[0], free = rank('free').ranked[0], mapText = t('地図 {n}店', { n: shown.length });
  const active = filtersOn();
  $('area-name').textContent = placeName();
  label('search-btn', 'search', t('店舗を検索'));
  for (const id of ['filter-btn', 'map-filter']) label(id, 'filter', active ? t('絞り込み（{n}）', { n: active }) : t('絞り込み'), active ? `<span class="count">${active}</span>` : '');
  label('settings-btn', 'gear', t('設定'));
  grip.setAttribute('aria-label', t('シートの大きさを変える'));
  const head = name => `<span class="tile-head"><b>${name}</b>${icon('go')}</span>`;
  const [what, todo = ''] = shown.length ? [t('いま使えるこのプランの料金がありません。')] : noShops();
  fill($('t-now'), `<span class="tile-head"><b>${t('いま最安')}</b><span class="chip"><span>${esc(meLabel())}</span>${icon('down')}</span></span>
    ${best ? `<span class="now-line"><span class="huge">${figure(best.main.row)}</span><span class="per">${t('/30分')}</span>
      <span class="next">${ranked.slice(1, 3).map((x, i) => `<span><i>${i + 2}</i><span class="name">${esc(x.shop.name)}</span><b>${x.main.row.yen.toLocaleString()}<sup>${signs(x.main.row)}</sup></b>${drinkSign(x.main.row)}</span>`).join('')}</span></span>
      <span class="shop-line">${chainMark(best.shop.brand, 'small')}<b class="name">${esc(best.shop.name)}</b>${drinkSign(best.main.row)}<span class="sub">${[walk(best.shop), `<span class="unit">${t('/30分')}</span>`].filter(Boolean).join(' ')}</span></span>`
    : `<span class="nothing"><b>${what}</b><span class="sub todo">${todo}</span></span>`}`);
  $('t-now').title = t('人数と区分を変更');
  fill($('t-map-btn'), `<span class="chip">${icon('map')}${mapText}</span>`);
  label('map-back', 'back', t('戻る'));
  for (const [id, name, text] of [['zoom-in', 'plus', t('拡大')], ['zoom-out', 'minus', t('縮小')], ['loc-btn', 'loc', t('現在地')]]) label(id, name, text).title = text;
  areaBtn.textContent = t('このエリアで検索');
  if (noMap) fill(mapBox, `<p class="no-map">${icon('warn')}${t('地図を読み込めませんでした')}</p>`);
  fill($('t-free'), head(t('フリータイム')) + (free ? `<span class="mid">${figure(free.main.row)}</span><span class="shop-line"><b class="name">${esc(free.shop.name)}</b>${drinkSign(free.main.row)}</span>
    <span class="sub">${[untilText(free.main.entry), walk(free.shop)].filter(Boolean).map(x => `<span class="piece">${x}</span>`).join(' · ')}</span>` : `<span class="sub">${t('受付できるものなし')}</span>`));
  const s = byId(plan.shopId), total = s && hasPrices(s) ? planTotal(s).total : null;
  label('map-plan', 'clock', [t('プラン'), s?.name, total != null && t('約{yen}', { yen: yenText(total) })].filter(Boolean).join(' · '), total != null ? `<small>${yenText(total)}</small>` : '');
  fill($('t-plan'), head(t('プラン')) + (s ? `${total != null ? `<span class="mid">${smallWords(t('約{yen}', { yen: yenText(total) }))}</span>` : `<span class="when">${t('料金を確認')}</span>`}
    <span class="shop-line">${chainMark(s.brand, 'small')}<b class="name">${esc(s.name)}</b></span><span class="sub">${planShort()}</span>`
    : `<span class="when">${planShort()}</span><span class="sub todo">${t('店を選ぶと合計が出ます')}</span>`));
  for (const b of document.querySelectorAll('.tile.ch')) {
    const brand = b.dataset.chain, n = shown.filter(x => x.brand === brand).length, row = ranked.find(x => x.shop.brand === brand)?.main.row;
    fill(b, `${chainMark(brand)}<span class="from">${row ? `${row.yen.toLocaleString()}<sup>${signs(row)}</sup>〜` : '–'}</span><span class="sub">${t('{n}店', { n })}</span>${row ? drinkSign(row) : ''}`);
    b.setAttribute('aria-label', [brandName(brand), row && `${row.yen.toLocaleString()}${signs(row)}${row.drinks_included === false ? ' +1D' : ''}〜`, t('{n}店', { n })].filter(Boolean).join(' · '));
    b.disabled = !n;
    b.onclick = () => openList({ mode: '30min', brand });
  }
}
// The map page with the list in one of its sizes. A tile always starts at the prices right now.
const SHORT = 0, FULL = 2;
const openList = (change, h = FULL) => go({ type: 'map', page: true, h, cmp: { ...START, ...change } });

// ---- Current location → walking time ----
function locate() {
  if (!navigator.geolocation) return say(t('この端末では位置情報を使えません'));
  navigator.geolocation.getCurrentPosition(pos => {
    userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    map?.me(userPos);
    refresh();
    rerender();
  }, () => say(t('位置情報を取得できませんでした。ブラウザの設定で位置情報を許可してください。')), { enableHighAccuracy: true, timeout: 10000 });
}

// Straight-line distance × 1.25 for streets, at 80 m per minute (the usual Japanese walking-time standard).
const walkMeters = s => (userPos ? distance(userPos, s) * 1.25 : null);
const walk = s => { const m = walkMeters(s); return m == null ? null : walkText(m); };

const DRAW = { filters: openFilters, search: openSearch };
function rerender() { if (!view) return; const top = panel.scrollTop; DRAW[view.type](); panel.scrollTop = top; }

// Identity: 人数 stepper + 区分. Shared by the small sheet and the plan page.
const countStepper = () => stepper('count', me.count === 1 ? t('1名') : t('{n}名', { n: me.count }), { less: t('1人減らす'), more: t('1人増やす'), min: me.count <= 1, max: me.count >= 20 });
const customerChips = () => chipRow(CUSTOMER_KEYS.map(k => chip(`data-customer="${k}"`, custName(k), me.customer === k)));
function applyIdentity(b) {
  if (b.dataset.count) me.count = Math.min(20, Math.max(1, me.count + +b.dataset.count));
  else if (b.dataset.customer) me.customer = b.dataset.customer;
  else return false;
  saveMe(me);
  refresh(); // the max-price filter and the plan total depend on who is going
  return true;
}
// ---- Small sheets: who is going, settings, and the first start ----
const THEMES = { blue: '青', teal: '青緑', violet: '紫', pink: 'ピンク', gray: 'グレー' };
const themeNow = () => (THEMES[document.documentElement.dataset.theme] ? document.documentElement.dataset.theme : 'blue');
const savedNote = () => `<p class="meta">${t('この端末に保存されます')}</p>`;
const whoBody = () => `<div class="line"><span class="label">${t('人数')}</span>${countStepper()}</div><p class="meta">${t('1名は1名料金、2名以上はグループ料金で計算')}</p>
  <p class="label">${t('区分')}</p>${customerChips()}`;
const langBody = () => `<p class="label">${icon('globe')}${t('言語')}${getLang() === 'en' ? '' : ' · Language'}</p>${chipRow(Object.entries(LANGS).map(([k, v]) => chip(`data-lang="${k}"`, v, getLang() === k)))}`;
function applyLang(b) {
  if (!b.dataset.lang) return false;
  setLang(b.dataset.lang);
  refresh();
  rerender();
  return true;
}
const SMALL = {
  who: {
    draw: () => ({ title: t('だれと行く？'), body: whoBody() + savedNote() }),
    tap: b => { if (applyIdentity(b)) { small.el.redraw(); rerender(); } },
  },
  settings: {
    draw: () => ({ title: t('設定'), body: `${langBody()}<p class="label">${t('テーマの色')}</p>${chipRow(Object.entries(THEMES).map(([k, name]) =>
      chip(`data-pick="${k}"`, `<i class="swatch" data-theme="${k}"></i>${t(name)}`, themeNow() === k)))}${savedNote()}` }),
    tap: b => {
      if (b.dataset.pick) { saveTheme(document.documentElement.dataset.theme = b.dataset.pick); paintBar(); }
      else if (!applyLang(b)) return;
      small.el.redraw();
    },
  },
  // The list's ⓘ: every mark beside a price in it, in words
  marks: {
    draw: () => ({ title: t('料金の見方'), body: `<ul class="notes"><li>${esc(meLabel())} · ${t('1人あたり（円・税込）')}</li>${markNotes(marksOf(rank(cmp.mode, cmp.at).ranked.filter(x => ofChain(x.shop)).map(x => x.main.row)))}
      <li>${t('地図のピンでは印を省いています')}</li><li>${t('対象は「このエリアで検索」した範囲の店舗。地図を動かして検索し直すと変わります')}</li></ul>` }),
  },
};
// Before anything was ever saved: the language and who is going, because every price depends on it.
function askFirst() {
  const el = openLayer('ask', () => ({ title: 'K-map', body: `${langBody()}<h3>${t('だれと行く？')}</h3>${whoBody()}<p class="meta">${t('あとから変更できます')}</p>`, foot: mainButton(t('いまの料金を見る'), 'data-start') }), b => {
    if (b.dataset.start === undefined) { if (applyLang(b) || applyIdentity(b)) el.redraw(); return; }
    saveSeen();
    closeLayer(el);
    $('area-name').focus({ preventScroll: true });
  });
}

// Filters: a sheet with 44 px chips (the popover was 672 px tall with 19 machine chips and a 13 px slider).
// Machines start as the two families; single models fold away. Filters apply as you tap; the pinned button
// says how many shops are left and closes the sheet.
const brands = Object.keys(BRAND_NAMES);
const machines = [...new Set(shops.flatMap(s => s.machines))].sort();
const families = [...new Set(machines.map(family))].filter(f => !machines.includes(f));
const PRICE_CAPS = [null, 200, 300, 500]; // いまの30分, per person
let modelsOpen = false;
function openFilters() {
  const pick = (kind, value, label, on, pre = '') => chip(`data-${kind}="${esc(value)}"`, pre + esc(label), on);
  const inBrand = b => inArea.filter(s => s.brand === b).length;
  const models = machines.filter(m => !families.includes(m));
  const pickedModels = models.filter(m => filters.machines.has(m)).length;
  paint(`
    <div class="panel-head"><h2>${t('絞り込み')}</h2><button class="reset-link" data-reset>${t('リセット')}</button>${closeButton()}</div>
    <p class="label">${t('ブランド')}</p>
    ${chipRow(brands.filter(inBrand).map(b => pick('brand', b, `${brandName(b)} ${inBrand(b)}`, filters.brands.has(b), chainMark(b, 'small'))))}
    <p class="label">${t('機種')}</p>
    ${chipRow(families.map(f => pick('machine', f, t('{f}系すべて', { f }), filters.machines.has(f))))}
    ${fold(`${t('機種を選ぶ（{n}）', { n: models.length })}${pickedModels ? ` · ${t('{n}件選択中', { n: pickedModels })}` : ''}`,
      chipRow(models.map(m => pick('machine', m, m, filters.machines.has(m)))), { cls: 'models', open: modelsOpen || pickedModels })}
    <p class="label">${t('上限料金')} <span class="meta">${t('いまの30分・{me}', { me: esc(meLabel()) })}</span></p>
    ${chipRow(PRICE_CAPS.map(y => pick('cap', y ?? '', y == null ? t('指定なし') : t('{yen}以下', { yen: yenText(y) }), filters.maxYen === y)))}
    ${filters.maxYen != null ? `<p class="meta">${t('いま30分料金のない店舗（営業時間外など）は除外されます')}</p>` : ''}
    <div class="sheet-foot">${mainButton(t('{n}店を表示', { n: shown.length }), `data-done ${shown.length ? '' : 'disabled'}`)}</div>`);
  panel.querySelector('.models').ontoggle = e => (modelsOpen = e.target.open);
  panel.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.done !== undefined) return nav.back();
    if (b.dataset.reset !== undefined) resetFilters();
    else if (b.dataset.cap !== undefined) filters.maxYen = b.dataset.cap ? +b.dataset.cap : null;
    else {
      const set = b.dataset.brand ? filters.brands : b.dataset.machine ? filters.machines : null;
      if (!set) return;
      const v = b.dataset.brand ?? b.dataset.machine;
      set.has(v) ? set.delete(v) : set.add(v);
    }
    refresh();
    openFilters();
  };
}

// ---- Search by name: all shops in Japan, not only the searched area ----
// Full/half width, case, katakana/hiragana and spaces don't matter. Kana doesn't find kanji (なんば ≠ 難波): the data
// has no readings. Every word must appear in the name, chain or address; name matches come first, then the nearest.
const plain = s => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const SEARCH_MAX = 30;
let searchQ = '';
function openSearch() {
  paint(`
    <div class="cmp-head">
      <div class="panel-head"><h2>${t('店舗を検索')}</h2>${closeButton()}</div>
      <input type="search" class="search-input" value="${esc(searchQ)}" placeholder="${t('店名・地名・チェーン名')}" aria-label="${t('店舗を検索')}" enterkeyhint="search" autocomplete="off">
    </div>
    <div class="search-results"></div>`);
  const input = panel.querySelector('.search-input'), results = panel.querySelector('.search-results');
  const city = s => s.address?.split(/\s+/)[0].replace(/[0-9０-９].*$/, ''); // up to the street number
  const draw = () => {
    searchQ = input.value;
    const words = searchQ.split(/\s+/).map(plain).filter(Boolean);
    if (!words.length) return (results.innerHTML = `<p class="meta">${t('全国{n}店舗から探せます', { n: shops.length })}</p>`);
    const hits = [];
    for (const s of shops) {
      const name = plain(`${s.name}${BRAND_NAMES[s.brand]}${brandName(s.brand)}`), all = name + plain(s.address ?? '');
      if (words.every(w => all.includes(w))) hits.push({ s, rank: words.every(w => name.includes(w)) ? 0 : 1 });
    }
    hits.sort((a, b) => a.rank - b.rank || (walkMeters(a.s) ?? 0) - (walkMeters(b.s) ?? 0));
    results.innerHTML = !hits.length ? `<p class="meta">${t('見つかりませんでした。漢字の地名や住所の一部（例：梅田、中央区）でも探せます')}</p>`
      : `${hits.slice(0, SEARCH_MAX).map(({ s }) => listRow({ attrs: `data-id="${esc(s.id)}"`, lead: chainMark(s.brand), title: esc(s.name),
          meta: [esc(brandName(s.brand)), esc(city(s)), walk(s)].filter(Boolean).join(' · ') })).join('')}
        ${hits.length > SEARCH_MAX ? `<p class="meta">${t('ほか{n}店舗。もう少し詳しく入力してください', { n: hits.length - SEARCH_MAX })}</p>` : ''}`;
  };
  input.oninput = draw;
  input.onkeydown = e => e.key === 'Enter' && input.blur(); // put the keyboard away to see the results
  results.onclick = e => { const b = e.target.closest('.row'); if (b) openShop(b.dataset.id); };
  draw();
  if (!searchQ) input.focus(); // coming back to earlier results: no keyboard over them
}

// ---- Plan page: the total first, then the visit ----
// Total for the chosen plan at a shop: { e, total } — total is null when some part has no listed price.
function planTotal(s) {
  const e = estimateFor(s);
  return { e, total: e.perPerson != null ? e.perPerson * me.count : null };
}
const smallWords = text => text.replace(/[^\d,]+/g, '<small>$&</small>'); // "約3,080円" with large figures
// The deep tile: the shop, its total and how it is made up; without a shop, the visit and what is missing.
function planTile(s) {
  if (!s) return `<div class="tile deep"><b class="when">${planShort()}</b><span class="sub todo">${t('店を選ぶと合計が出ます')}</span></div>`;
  const priced = hasPrices(s), { e, total } = priced ? planTotal(s) : {};
  return `<div class="tile deep"><span class="plan-line"><button class="plan-shop" data-id="${esc(s.id)}">${chainMark(s.brand, 'small')}<b>${esc(s.name)}</b>${icon('go')}</button>${iconButton('x', t('店舗の選択を解除'), 'data-clear')}</span>
    <span class="total${total == null ? ' words' : ''}">${total != null ? smallWords(t('約{yen}', { yen: yenText(total) })) : priced ? t('計算できません') : t('料金を確認')}</span>
    <span class="sub">${dots([total != null && t('1人 {yen} × {n}名', { yen: yenText(e.perPerson), n: me.count }), esc(custName(me.customer)), walk(s)])}</span></div>`;
}
// What stands in the way, in amber, and a cheaper free time with a one-tap switch.
// A saved plan is never changed by itself: a start more than half an hour ago is only said, 今に戻す is at the top.
function planLines(s) {
  const past = Date.now() - planStart() > HALF_MS ? warnLine(t('開始時刻を過ぎています。')) : '';
  if (!s) return past;
  if (!hasPrices(s)) return `${past}${periodLine(s, plan.date) || warnLine(s.price_error ? t('この店舗の料金表はアプリで読み取れないため掲載していません。') : t('この店舗の料金はアプリに掲載していません（公式サイトの料金表が画像・PDFのため）。'))}${officialLink(s)}`;
  const { e } = planTotal(s), free = e.cheaperFree, less = free && e.perPerson != null && free.row.yen != null ? e.perPerson - free.row.yen : null;
  return `${past}${periodLine(s, plan.date)}
    ${e.mode === 'time' && e.missing ? warnLine(e.segs.some(g => g.yen != null) ? t('一部の時間帯に料金の掲載がありません。掲載分のみ：1人 {yen}', { yen: yenText(e.partial) }) : t('この時間の料金は掲載されていません。')) : ''}
    ${e.mode === 'free' && !e.pick ? warnLine(e.options.length && e.options.every(o => o.late) ? t('この開始時刻から使えるフリータイムがありません（最終受付を過ぎています）。') : t('この開始時刻に使えるフリータイムの掲載がありません。')) : ''}
    ${less == null ? '' : `<div class="hint"><span><b>${t('{name}なら1人{yen}', { name: esc(sName(free.entry)), yen: cell(free.row, true) })}</b><span class="sub">${dots([untilText(free.entry), t('1人{yen}安い', { yen: yenText(less) })])}</span></span>
      ${secondButton(t('切り替える'), `data-free="${esc(free.key)}"`)}<ul class="notes mark-notes">${markNotes(marksOf([free.row]))}</ul></div>`}`;
}
// The free times of the chosen shop; those past their last entry are off and say so.
function freeChoices(s) {
  if (plan.mode !== 'free') return '';
  if (!s) return `<p class="meta">${t('店舗を選ぶと、使えるフリータイムが表示されます。')}</p>`;
  if (!hasPrices(s)) return '';
  const { e } = planTotal(s);
  return e.options.length ? `<div class="frees">${e.options.map(o => chip(`data-free="${esc(o.key)}" ${o.late ? 'disabled' : ''}`,
    `<span><b>${esc(sName(o.entry))}</b> ${dots([slotText(o.entry.slot), o.last && t('最終受付 {time}', { time: slotText(o.last) }), o.late && t('受付終了'), o.row.slot_note && esc(o.row.slot_note)])}</span>
    <span class="fo-price"><b>${cell(o.row, true)}</b><span class="meta">${t('/人')}</span></span>`, e.pick?.key === o.key)).join('')}</div>` : '';
}
// How the estimate was made, folded. The row names the marks inside: +1D is a drink that comes on top of the total.
function planBreakdown(s) {
  if (!s || !hasPrices(s)) return '';
  const { e } = planTotal(s);
  const lines = e.mode === 'time'
    ? e.segs.map(g => (g.cp ? `${hm(g.from)}–${hm(g.to)} ${esc(sName(g.cp.entry))} ${esc(dayName(g.cp.entry, g.cp.day))}：${cell(g.cp.row, true)} × ${g.count}`
      : `${hm(g.from)}–${hm(g.to)}：${t('料金の掲載なし（営業時間外の可能性）')}`))
    : e.pick ? [`${esc(sName(e.pick.entry))} ${slotText(e.pick.entry.slot)}：${cell(e.pick.row, true)}`] : [];
  const marks = marksOf(e.mode === 'time' ? e.segs.map(g => g.cp?.row) : [e.pick?.row]);
  const signs = [marks.fallback && '＊', marks.substitute.size && '†', marks.drink && '+1D'].filter(Boolean).join(' ');
  return fold(`${t('計算の内訳')}${signs ? ` · ${signs}` : ''}`, `<ul class="notes">${lines.map(l => `<li>${l}</li>`).join('')}
      <li>${t('目安です。部屋の追加料金・有料ドリンクコース・時間帯をまたぐ際の扱いなどで実際の金額は変わります。')}</li>
      ${markNotes(marks)}
      <li>${t('全員が「{type}」として計算。料金は{date}時点', { type: custName(me.customer), date: esc(s.prices_as_of) })}</li></ul>`);
}
// Drawn in pieces, and only those that changed. The two pickers are never replaced: that would shut one that is open.
const planInputs = { date: $('plan-date'), start: $('plan-start') };
function drawPlan(same = true) {
  const s = byId(plan.shopId), byTime = plan.mode === 'time', time = { time: hm(planStart()) };
  const put = (id, html) => { const el = $(id); if (!same || el.drawn !== html) redraw(el, el.drawn = html, same); };
  label('plan-back', 'back', t('戻る'));
  $('plan-title').textContent = t('プラン');
  $('plan-now').textContent = t('今に戻す');
  const top = $('plan-top'), was = top.offsetHeight;
  put('plan-top', planTile(s) + planLines(s) + seg('mode', [['time', t('時間で指定')], ['free', t('フリータイム')]], plan.mode, t('利用方法')));
  if (same && planBody.scrollTop) planBody.scrollTop += top.offsetHeight - was; // a line more or less up there does not move what is under the finger
  $('plan-when').textContent = t('いつ');
  planInputs.date.min = jst(new Date()).ymd;
  for (const [k, text, name] of [['date', dateText(plan.date), t('日付')], ['start', time.time, t('開始')]]) {
    const input = planInputs[k];
    if (input.value !== plan[k]) input.value = plan[k];
    input.previousElementSibling.textContent = text;
    input.setAttribute('aria-label', name);
  }
  put('plan-size', `<b>${byTime ? t('長さ・人数') : t('人数')}</b>${byTime ? stepper('blocks', durationLabel(plan.blocks), { less: t('30分減らす'), more: t('30分増やす'), min: plan.blocks <= 1, max: plan.blocks >= 24 }) : ''}${countStepper()}`);
  put('plan-rest', `${freeChoices(s)}<p class="label">${t('区分')}</p>${customerChips()}${planBreakdown(s)}`);
  put('plan-foot', mainButton(s ? t('このプランの時間で比較（{time}）', time) : t('{time}に安い店を選ぶ', time), 'data-compare-plan'));
}
for (const [k, input] of Object.entries(planInputs)) {
  input.parentElement.insertAdjacentHTML('afterbegin', icon('clock'));
  input.onclick = () => input.showPicker?.(); // desktop browsers open the picker only from its icon otherwise
  input.onchange = () => { // a cleared picker gives '', and not every phone's picker keeps to `min`
    if (!input.value || (k === 'date' && input.value < jst(new Date()).ymd)) return void (input.value = plan[k]);
    plan[k] = input.value;
    planChanged();
  };
}
planPage.onclick = e => {
  const b = e.target.closest('button');
  if (!b || applyIdentity(b)) return;
  const d = b.dataset;
  if (d.comparePlan !== undefined) return openList({ at: 'plan', mode: plan.mode === 'free' ? 'free' : '30min' });
  if (d.id) return openShop(d.id);
  if (d.clear !== undefined) plan.shopId = null;
  else if (d.now !== undefined) Object.assign(plan, nowParts()); // today, this minute
  else if (d.mode) plan.mode = d.mode;
  else if (d.blocks) plan.blocks = Math.min(24, Math.max(1, plan.blocks + +d.blocks));
  else if (d.free) Object.assign(plan, { mode: 'free', freeKey: d.free });
  else return;
  planChanged();
  if (d.clear !== undefined) $('plan-title').focus({ preventScroll: true }); // its × is gone
};
function planChanged() {
  savePlan(plan);
  refresh();
}

// ---- Shop page: the map strip, the price right now, then the rest ----
// The customer column to show: mine, else the closest type this shop has.
function myColumn(shop) {
  const present = CUSTOMER_KEYS.filter(c => shop.prices.some(x => x.customer === c));
  return { present, mine: present.includes(me.customer) ? me.customer : (CUSTOMER_SUBS[me.customer] ?? []).find(c => present.includes(c)) ?? null };
}
// Slot cell: name, いま when it can be used now, time window and last entry (最終受付).
// Columns whose last entry differs are named: "受付〜15:00（平日）・14:00（休日）".
function slotHead(r, d) {
  // A 土日祝 exception (last_entry_alt) for the very days of a holiday column is that column's time; others stay extra.
  const cols = [{ key: 'weekday', day: null, label: t('平日') }, ...r.otherCols.map(c => ({ ...c, label: r.otherCols.length > 1 ? otherLabel(c) : t('休日') }))];
  const time = new Map(), extra = new Map();
  for (const c of cols) {
    const row = Object.values(r[c.key]).find(x => x.last_entry);
    if (!time.has(c.label)) time.set(c.label, row?.last_entry ?? null);
    const alt = row?.last_entry_alt;
    if (!alt) continue;
    const same = cols.find(x => x.day === alt.day);
    if (same) time.set(same.label, alt.time); else extra.set(otherLabel({ day: alt.day, label: null }), alt.time);
  }
  const lasts = [...time, ...extra].filter(([, x]) => x);
  const last = !lasts.length ? null : lasts.length === time.size && new Set(lasts.map(([, x]) => x)).size === 1 ? slotText(lasts[0][1])
    : lasts.map(([label, x]) => `${slotText(x)}（${label}）`).join('・');
  return `<th class="slot"><b>${esc(sName(r))}</b>${d ? ` <span class="now-badge">${t('いま')}</span>` : ''}<br><span class="meta">${slotText(r.slot)}${last ? ` · <span class="whole">${t('受付〜{time}', { time: last })}</span>` : ''}</span></th>`;
}
// Holiday columns, said once under the table: "休日＝土・日・祝（夜 30分は金・土・日・祝・祝前日）".
function holidayLine(rows) {
  const groups = new Map();
  for (const r of rows) for (const c of r.otherCols) { const l = otherLabel(c); groups.set(l, [...(groups.get(l) ?? []), r]); }
  if (!groups.size) return '';
  const names = rows.map(r => sName(r));
  const plan = r => (names.filter(n => n === sName(r)).length > 1 ? `${sName(r)} ${slotText(r.slot).split('–')[0]}〜` : sName(r)); // same name twice: add the start
  const [main, ...rest] = [...groups].sort((a, b) => b[1].length - a[1].length);
  // Day labels contain commas in English, so plans are joined with " / " and groups with "; " there.
  const p = getLang() === 'en' ? { plans: ' / ', groups: '; ', eq: ' = ', open: ' (', close: ')' } : { plans: '・', groups: '、', eq: '＝', open: '（', close: '）' };
  const more = rest.map(([l, rs]) => t('{plans}は{days}', { plans: [...new Set(rs.map(plan))].join(p.plans), days: l }));
  return `<p class="meta day-legend">${t('休日')}${p.eq}${esc(main[0])}${more.length ? `${p.open}${esc(more.join(p.groups))}${p.close}` : ''}</p>`;
}
// Two tiles for one customer type: the 30分 price right now, large, and the cheapest free time or pack that can still be entered.
const TILE = (id, cls, head, body) => `<div class="tile ${cls}" id="${id}"><b>${head}</b>${body}</div>`;
const tilePrice = r => (r.yen == null ? `<span class="mid words">${esc(r.text)}</span>` : `<span class="mid">${figure(r)}</span>`); // the site's own words where it gives no number
function nowHero(shop, p, col, now) {
  if (!now) return TILE('s-now', 'deep', t('いま 30分'), `<span class="sub what">${t('いまの時間帯の30分料金は掲載されていません')}</span>`);
  // A date column (Big Echo year-end tables) is named by the day itself, not 平日
  const dayWord = now.row.dates && now.row.day_label ? dateText(jst(new Date()).ymd) : dayName(now.entry, now.day);
  return TILE('s-now', 'deep', t('いま 30分'), `${tilePrice(now.row)}<span class="sub"><span class="what">${esc(sName(now.entry))} · ${esc(dayWord)}</span> ${now.row.yen == null ? '' : drinkSign(now.row)}</span>
    <span class="sub who">${esc(t('{n}名・{type}', { n: p === 'solo' ? 1 : Math.max(2, me.count), type: custLabel(shop, col) }))}</span>`);
}
const freeTile = free => TILE('s-free', '', t('いまフリー'), !free ? `<span class="sub">${t('受付できるものなし')}</span>`
  : `${tilePrice(free.row)}<span class="sub"><span class="what">${esc(sName(free.entry))}</span> ${drinkSign(free.row)}</span>
    <span class="sub">${[untilText(free.entry), free.last && t('受付〜{time}', { time: slotText(free.last) })].filter(Boolean).map(x => `<span class="piece">${x}</span>`).join(' · ')}</span>`);
// One customer type's table (平日 / 休日 per slot). The type is chosen with chips above it: the wide every-type
// table scrolled sideways (676 px in 345). A slot with a third day column gets an extra line for it. Under it, everything the marks mean.
function cardTable(shop, p, col, mine, rows, tiles) {
  const at = new Date();
  // いま: the column usable right now — 30分 while the slot runs, free time and packs until their last entry.
  const nowKey = r => {
    const k = whichDay(r, at, holidays);
    const row = k && r[k][col];
    if (row?.yen == null) return null;
    return r.plan === '30min' || !lastEntry(r, row, at, holidays).late ? k : null;
  };
  const marks = marksOf([...tiles, ...rows.flatMap(r => [r.weekday[col], ...r.otherCols.map(c => r[c.key][col])])]);
  if (rows.length && col === mine && mine !== me.customer) marks.substitute.add(mine);
  const td = (x, on) => `<td class="${on ? 'now' : ''}${x && x.yen == null ? ' words' : ''}">${cell(x)}</td>`;
  const explained = `<ul class="notes mark-notes">${markNotes(marks, col === mine ? me.customer : col)}</ul>`;
  if (!rows.length) return warnLine(t('今日の料金は掲載されていません。')) + explained;
  // Big Echo year-end tables price by date: today's column is named by the date, and there is no 休日 column
  const byDate = rows.every(r => !r.otherCols.length && Object.values(r.weekday).every(x => x.dates && x.day_label));
  return `<div class="card"><table class="prices">
    <thead><tr><th class="slot"></th><th>${byDate ? esc(dateText(jst(at).ymd)) : t('平日')}</th><th>${byDate ? '' : t('休日')}</th></tr></thead>
    <tbody>${rows.map(r => { const d = nowKey(r); return `<tr>${slotHead(r, d)}
      ${td(r.weekday[col], d === 'weekday')}${td(r.other[col], d === 'other')}</tr>
      ${r.otherCols.slice(1).map(c => `<tr class="sub"><th class="slot"><span class="meta">${esc(otherLabel(c))}</span></th><td></td>${td(r[c.key][col], d === c.key)}</tr>`).join('')}`; }).join('')}</tbody></table>
    ${holidayLine(rows)}${explained}</div>`;
}

const BACK_TO = { map: () => t('比較に戻る'), search: () => t('検索に戻る') }; // from anywhere else: 戻る
// The shop that is open. p and col are what is looked at (1 / 2+ people, price type): for looking only, never saved, back to mine when who is going changes.
let shopView = null; // { shop, from, me, p, col, hours }
function drawShop(same = true) {
  const { shop: s, from } = shopView, now = new Date(), today = jst(now).ymd;
  const hasSolo = s.prices.some(p => p.party === 'solo');
  const { present, mine } = myColumn(s);
  if (shopView.me !== party() + me.customer) Object.assign(shopView, { me: party() + me.customer, p: hasSolo ? party() : 'group', col: mine ?? present[0] });
  const { p, col } = shopView;
  const chosen = plan.shopId === s.id;
  const slotNotes = [...new Set(s.prices.filter(x => x.slot_note).map(x => `${sName(x)}：${x.slot_note}`))];
  // Where the short plan name dropped real information, the site's own heading.
  const headings = [...new Set(s.prices.map(x => nameNote(x) && `${sName(x)}（${slotText(x.slot)}）：${t('公式の表記')}「${x.name}」`).filter(Boolean))];
  const notes = [...s.notes, ...slotNotes, ...headings];
  const hours = hoursText(s.hours), long = hours.length > 24; // long hours (Big Echo: 4 lines) fold to one; tap to read
  let prices = '';
  if (hasPrices(s)) {
    const who = { party: p, customer: col === mine ? me.customer : col, holidays }; // my own column keeps its † substitute mark
    const price = currentPrice(s, { ...who, now }), free = freeOptions(s, { ...who, start: now }).find(o => !o.late && o.row.yen != null);
    // shortcut: today's calendar table; between midnight and 5:00 on a period's first/last day the tiles (yesterday's) may differ. Split by slot start if that confuses anyone.
    const rows = slotTable(s, p, today).filter(r => r.weekday[col] || r.otherCols.some(c => r[c.key][col]));
    prices = `${rows.length || price || free ? `<div class="two">${nowHero(s, p, col, price)}${freeTile(free)}</div>` : ''}
      ${hasSolo ? seg('party', [['solo', t('1名')], ['group', t('2名以上')]], p, t('料金表の人数')) : ''}
      ${present.length > 1 ? chipRow(present.map(c => chip(`data-col="${c}"`, `${esc(custLabel(s, c))}${c === mine && mine !== me.customer ? '†' : ''}${c === me.customer ? t('（あなた）') : ''}`, c === col)), { attrs: `role="group" aria-label="${t('区分')}"` }) : ''}
      <div class="price-area">${cardTable(s, p, col, mine, rows, [price?.row, free?.row])}</div>
      <p class="meta price-line">${t('料金（円・税込）')}${s.prices.every(x => x.drinks_included) ? ` · ${t('ドリンク飲み放題')}` : ''}</p>`;
  } else {
    prices = `${inSpecial(s, today) ? '' : `<p class="meta">${s.price_error ? t('この店舗の料金表はアプリで読み取れないため掲載していません。') : t('この店舗の料金表は公式サイトで画像・PDFとして公開されているため、アプリには掲載していません。')}</p>`}${s.price_url && s.price_url !== s.source_url ? officialLink(s) : ''}`;
  }
  const back = BACK_TO[from]?.() ?? t('戻る');
  label('shop-back', 'back', back).title = back;
  fill($('shop-links'), mapsLink(s) + shopLink(s));
  const html = `<p class="s-chain sub">${chainMark(s.brand, 'small')}${dots([esc(brandName(s.brand)), walk(s), !long && hours && `<span class="hours">${esc(hours)}</span>`])}</p>
    <h1 id="shop-name" tabindex="-1">${esc(s.name)}</h1>
    ${long ? `<button class="hours sub" data-hours aria-expanded="${!!shopView.hours}"><span>${esc(hours)}</span>${icon('down')}</button>` : ''}
    ${periodLine(s, today)}
    ${prices}
    ${s.machines.length ? `<ul class="chips">${s.machines.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
    ${notes.length ? fold(t('お店からの注意（{n}）', { n: notes.length }), `<ul class="notes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`) : ''}
    ${hasPrices(s) ? (s.manual ? manualNote(s) : `<p class="meta source">${t('料金は{date}時点 · 最終確認 {checked}', { date: esc(s.prices_as_of), checked: esc(s.fetched_at) })}</p>`) : ''}`;
  if (!same || shopBody.drawn !== html) redraw(shopBody, shopBody.drawn = html, same);
  const foot = mainButton(chosen ? `${icon('check')}${t('選択中')}` : t('この店にする'), `data-choose aria-pressed="${chosen}"`) + bookLink(s);
  if ($('shop-foot').drawn !== foot) redraw($('shop-foot'), $('shop-foot').drawn = foot);
}
shopPage.onclick = e => {
  const b = e.target.closest('button');
  if (!b || !shopView) return;
  const d = b.dataset, s = shopView.shop;
  if (d.choose !== undefined) {
    const chosen = plan.shopId === s.id;
    plan.shopId = chosen ? null : s.id;
    savePlan(plan);
    refresh();
    if (!chosen) say(t('「{name}」をプランに設定しました', { name: s.name }), { label: t('プランを開く'), run: openPlan });
    return;
  }
  if (d.party) shopView.p = d.party;
  else if (d.col) shopView.col = d.col;
  else if (d.hours !== undefined) shopView.hours = !shopView.hours;
  else return;
  drawShop();
};

// ---- The list: what you could pay at a moment (right now, or the plan's start), cheapest first, over the map ----
// One list: each chain's cheapest carries a チェーン最安 tag (a separate per-chain section repeated the same rows).
// "·" between pieces is drawn by the style sheet, so it never starts a line (.dots).
const dots = pieces => `<span class="dots"><span>${pieces.filter(Boolean).map(x => `<span>${x}</span>`).join(' ')}</span></span>`;
function drawHead() {
  $('map-title').textContent = cmp.at === 'plan' ? t('{when}の最安', { when: t('{date} {time}', { date: dateText(plan.date), time: hm(planStart()) }) }) : t('いまの最安');
  fill($('map-who'), `<span>${esc(meLabel())}</span>${icon('down')}`);
  $('map-who').title = t('人数と区分を変更');
}
let rowsTurn = 0;
function drawList(same = true) {
  const { mode, brand, at } = cmp, atPlan = at === 'plan', half = mode === '30min', { ranked, none } = rank(mode, at);
  const list = ranked.filter(x => ofChain(x.shop)), rest = none.filter(x => ofChain(x.shop));
  const two = (a, b) => `${a} <small>${b}</small>`, count = m => t('{n}店', { n: rank(m, at).ranked.length });
  redraw($('when'), seg('at', [['now', two(t('いま'), hm(new Date()))], ['plan', two(t('プラン'), hm(planStart()))]], at, t('いつの料金'))
    + seg('mode', [['30min', two(t('30分'), count('30min'))], ['free', two(t('フリータイム'), count('free'))]], mode, t('プラン')), same);
  redraw($('chains'), chipRow([chip('data-brand=""', `${t('全て')} ${ranked.length}`, !brand), ...brands.map(b => [b, ranked.filter(x => x.shop.brand === b).length]).filter(([b, n]) => n || b === brand)
    .map(([b, n]) => chip(`data-brand="${b}"`, `${chainMark(b, 'small')}${esc(brandName(b))} ${n}`, brand === b))], { scroll: true }), same);
  $('list-unit').textContent = t('1人あたり（円・税込）');
  $('list-grip').setAttribute('aria-label', t('シートの大きさを変える'));
  label('list-info', 'info', t('料金の見方'));
  const seen = new Set(), best = x => !brand && !seen.has(x.shop.brand) && seen.add(x.shop.brand); // first row of each chain
  const when = o => (half ? [`${esc(sName(o.entry))} ${slotText(o.entry.slot)}`] : [esc(sName(o.entry)), untilText(o.entry), o.last && t('受付〜{time}', { time: slotText(o.last) })]);
  const row = (x, i) => { const o = x.main, r = o.row, tags = [best(x) && t('チェーン最安'), plan.shopId === x.shop.id && t('選択中')].filter(Boolean);
    return listRow({ attrs: `data-id="${esc(x.shop.id)}"`, lead: `<span class="rank">${i + 1}</span>${chainMark(x.shop.brand)}`, title: esc(x.shop.name),
      meta: dots([walk(x.shop), ...when(o)]) + (tags.length ? `<span class="tags">${tags.map(g => `<span class="tag">${g}</span>`).join(' ')}</span>` : ''),
      end: `<span class="rr-price"><strong>${figure(r)}</strong><span>${drinkSign(r)} ${half ? t('/30分') : t('/人')}</span></span>` }); };
  const why = x => (x.reason === 'special' ? t('特別料金期間・店頭で確認') : x.reason === 'no_prices' ? t('料金は公式サイトで') : half ? t('営業時間外など') : t('受付時間外など'));
  // All of Tokyo is 450 rows: the first ones at once, the rest after they are on screen.
  const now = same && listBody.scrollTop > 0 ? list.length : 40, later = list.slice(now);
  const turn = ++rowsTurn;
  if (later.length) requestAnimationFrame(() => setTimeout(() => turn === rowsTurn && listBody.querySelector('.card').insertAdjacentHTML('beforeend', later.map((x, i) => row(x, now + i)).join('')), 50));
  redraw(listBody, `${list.length ? `<div class="card">${list.slice(0, now).map(row).join('')}</div>`
    : emptyState((shown.length ? [atPlan ? t('この時間に使えるこのプランの料金がありません。') : t('いま使えるこのプランの料金がありません。')] : noShops()).join('<br>'),
      filtersOn() ? secondButton(t('リセット'), 'data-reset') : map ? secondButton(t('地図を動かす'), 'data-to-map') : '')}
    ${rest.length ? fold(atPlan ? t('この時間に料金のない店舗（{n}）', { n: rest.length }) : t('いま料金のない店舗（{n}）', { n: rest.length }),
      `<div class="card">${rest.map(x => listRow({ attrs: `data-id="${esc(x.shop.id)}"`, lead: chainMark(x.shop.brand), title: esc(x.shop.name), meta: why(x) })).join('')}</div>`) : ''}`, same);
}
function setCmp(change) { Object.assign(cmp, change); nav.keep({ cmp: { ...cmp } }); choose(); }
const choose = () => (hm(new Date()) === ranks.minute ? drawChoice() : refresh()); // the prices of this minute are worked out already
mapPage.onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.at) setCmp({ at: d.at });
  else if (d.mode) setCmp({ mode: d.mode });
  else if (d.brand !== undefined) setCmp({ brand: d.brand || null });
  else if (d.id) openShop(d.id);
  else if (d.reset !== undefined) { resetFilters(); refresh(); listBox.focus(); }
  else if (d.toMap !== undefined) sizeList(SHORT);
};

// ---- What is open (ui.js keeps the steps; this makes the screen match them) ----
const closeButton = () => iconButton('x', t('閉じる'), 'data-home'); // back to the map page or home; ← goes one step
const go = v => nav.open(v, { scroll: (view ? panel : shopBody).scrollTop });
const openShop = id => go({ type: 'card', shop: id, page: true });
const openPlan = () => go({ type: 'plan', page: true });
const toggle = type => (view?.type === type ? nav.back() : go({ type }));
// The empty map was tapped: the panel over it goes, or the list goes short. On the shop and plan pages only beside it (wide screens), not in the strip.
function emptyMapTapped() {
  if (view) nav.home();
  else if (!shopView && !planOnTop()) sizeList(SHORT);
  else if (wide.matches) nav.back();
}
// The page that is seen: home, the map page or the shop page, and the map's box in it. In the tile it is zoomed out one step, so the
// third of the height still shows most of the area. On wide screens the map stays beside the column.
// The plan has no map: it lies over the page it was opened from, which stays as it is under it, so pageNow() leaves it out.
const mapless = v => v.type === 'plan';
const pageNow = () => nav.trail.findLast(v => v.page && !mapless(v))?.type;
const planOpen = () => nav.trail.some(mapless), planOnTop = () => nav.trail.findLast(v => v.page)?.type === 'plan';
const PLACES = { map: 'map-wrap', card: 'strip' };
async function place(atOnce, still) {
  const { classList } = document.body, was = classList.contains('on-map'), on = nav.trail.some(v => v.type === 'map'), shop = pageNow() === 'card', wasShop = classList.contains('on-shop');
  const wasPlan = classList.contains('on-plan'), wasTop = classList.contains('plan-top'), at = type => nav.trail.findLastIndex(v => v.type === type), plan = at('plan') > at('map'); // the map page opened from the plan covers it
  // Back from the plan to a shop: the shop is there at once, but the plan still shrinks. What the plan covered, or a shop covering the plan, just goes.
  for (const [el, name, before, after, quick] of [[mapPage, 'on-map', was, on, atOnce], [shopPage, 'on-shop', wasShop, shop, atOnce || (!shop && wasTop)], [planPage, 'on-plan', wasPlan, plan, plan ? atOnce : still || !wasTop]]) {
    if (before === after) continue;
    if (after) growFrom(el);
    el.classList.toggle('still', !!quick);
    el.classList.toggle('leaving', !after && !quick);
    classList.toggle(name, after);
    if (!after && el !== mapPage) Promise.allSettled(el.getAnimations().map(a => a.finished)).then(() => el.classList.remove('leaving'));
  }
  classList.toggle('plan-top', planOnTop());
  if (was && !on && !shop && !wide.matches) { // the map leaves its page after the page has shrunk into the tile
    await Promise.allSettled(mapPage.getAnimations().map(a => a.finished));
    mapPage.classList.remove('leaving');
    if (pageNow()) return;
  }
  const tile = !pageNow() && !wide.matches, box = $(wide.matches ? 'map-wrap' : PLACES[pageNow()] ?? 't-map');
  if (mapBox.parentElement === box && map?.placed) return;
  box.prepend(mapBox);
  (box === strip ? strip : $('map-wrap')).append(areaBtn);
  mapBox.inert = tile;
  if (!map) return;
  map.placed = true;
  if (box !== strip) map.show({ ...spot, zoom: spot.zoom - (tile ? 1 : 0) });
}
let before = null; // where the map was when a shop was opened over the list
let small = null; // the small sheet that is open: { type, el }
function show({ back = false, still = false, changed = false }) {
  const page = nav.trail.findLast(v => v.type === 'map'), fresh = page && (!listOpen || (changed && page === nav.trail.at(-1)));
  if (!!page !== listOpen || fresh) { // the list opens, or goes: until then the pins are those of home
    listOpen = false; // drawn once, by freshList
    Object.assign(cmp, START, page?.cmp);
    choose();
    listOpen = !!page;
    if (fresh) freshList(page.h);
  }
  const { trail } = nav, top = trail.at(-1), at = trail.findLastIndex(v => !SMALL[v.type]), open = trail[at];
  const shopAt = pageNow() === 'card' ? trail.findLastIndex(v => v.page && !mapless(v)) : -1, was = shopView?.shop, wasIn = mapBox.parentElement;
  if (shopAt >= 0 && !before && listOpen) before = map?.where;
  shopView = shopAt < 0 ? null : was?.id === trail[shopAt].shop ? shopView : { shop: byId(trail[shopAt].shop), from: trail[shopAt - 1]?.type };
  const newPlan = planOpen() && !document.body.classList.contains('on-plan') && !back;
  place(still || (back && (shopAt >= 0 || planOnTop())), still); // back to a shop or the plan: it is there at once, under the page that goes
  if (newPlan) { drawPlan(false); planBody.scrollTop = 0; }
  if (shopView && shopView.shop !== was) {
    drawShop(false);
    shopBody.scrollTop = back ? trail[shopAt].scroll ?? 0 : 0;
    map?.focus(shopView.shop, wasIn !== mapBox.parentElement);
  } else if (!shopView && was) {
    map?.clearFocus();
    if (before && listOpen) map.show(before);
    before = null;
  }
  if (small?.type !== top?.type) {
    if (small) closeLayer(small.el, still);
    small = SMALL[top?.type] ? { type: top.type, el: openLayer('small', SMALL[top.type].draw, SMALL[top.type].tap, still) } : null;
  }
  if (!open || open.page) {
    closePanel();
    drawHead();
    if (open && !back && !small) $({ card: 'shop-name', plan: 'plan-title' }[open.type] ?? 'map-title').focus({ preventScroll: true });
    return;
  }
  if (open.type === panel.dataset.view && !changed) return; // only a small sheet over it came or went
  view = { type: open.type };
  drawHead();
  DRAW[view.type]();
  panel.scrollTop = back ? open.scroll ?? 0 : 0;
  if (!back && !panel.contains(document.activeElement)) panel.querySelector('h2').focus({ preventScroll: true });
}
function paint(html) {
  panel.onclick = null; // the filters set their own
  sheet.hidden = false;
  const same = panel.dataset.view === view.type;
  panel.dataset.view = view.type;
  redraw(panel, html.replace('<h2>', '<h2 tabindex="-1">'), same);
}
function closePanel() {
  view = null;
  sheet.hidden = true;
  panel.dataset.view = '';
  panel.onclick = null;
}

// ---- Sizes: the list over the map, and the panels of the old look. Drag the grip and it settles at the nearest size; tap it for the next ----
// Not saved: the tile decides how the list opens. (kmap.sheet, the old app's size, is left alone and no longer read.)
function resizer(handle, { heights, height, drag, settle }) {
  let from = null, moved = false;
  handle.onpointerdown = e => { from = { y: e.clientY, h: height() }; moved = false; handle.setPointerCapture(e.pointerId); };
  handle.onpointermove = e => {
    if (!from || !(moved ||= Math.abs(from.y - e.clientY) > 6)) return; // a few px of wobble is still a tap
    const all = heights();
    drag(Math.min(all.at(-1), Math.max(all[0], from.h + from.y - e.clientY)));
  };
  handle.onpointerup = handle.onpointercancel = () => {
    if (from && moved) { const now = height(), all = heights(); settle(all.indexOf(all.reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a)))); }
    from = null;
  };
  handle.onclick = () => {
    if (moved) return (moved = false); // the click that ends a drag
    const now = height();
    settle(Math.max(0, heights().findIndex(h => h > now + 2))); // after the largest, the smallest
  };
}
// The list: short (two shops), half, full (the chain chips stay in sight).
let listSize = SHORT;
const listHeights = () => { const h = stage.clientHeight, full = h - 64; return [Math.min(190, full), Math.min(full, Math.max(190, Math.round(h * 0.52))), full]; };
const listHeight = px => stage.style.setProperty('--h', `${px}px`);
function sizeList(size) {
  listSize = size;
  mapPage.dataset.size = size;
  mapPage.classList.remove('dragging');
  listHeight(listHeights()[size]);
  const open = nav.trail.at(-1);
  if (listOpen && open?.type === 'map' && open.h !== size) nav.keep({ h: size });
}
function freshList(size) { // a new opening: its own size at once, at the top, the chosen chain in sight
  mapPage.classList.add('dragging');
  sizeList(size);
  mapPage.classList.add('dragging'); listBox.offsetHeight; mapPage.classList.remove('dragging'); // reading the height makes the browser skip the movement
  listBody.scrollTop = 0;
  drawList(false);
  const row = $('chains').firstElementChild, chosen = row.querySelector('[aria-pressed="true"]');
  row.scrollLeft = cmp.brand ? chosen.offsetLeft - 40 : 0;
}
resizer($('list-grip'), { heights: listHeights, height: () => parseFloat(stage.style.getPropertyValue('--h')), settle: sizeList, drag: h => { mapPage.classList.add('dragging'); listHeight(h); } });
const SHEETS = [0.35, 0.55, 0.78], setSheet = h => { sheet.style.setProperty('--sheet-h', `${Math.round(h)}px`); };
resizer(grip, { heights: () => SHEETS.map(f => f * innerHeight), height: () => sheet.offsetHeight, drag: setSheet, settle: i => setSheet(SHEETS[i] * innerHeight) });
addEventListener('resize', () => sizeList(listSize));

// ---- Start ----
$('search-btn').onclick = () => toggle('search');
$('filter-btn').onclick = $('map-filter').onclick = () => toggle('filters');
$('settings-btn').onclick = () => go({ type: 'settings' });
$('t-now').onclick = $('map-who').onclick = () => go({ type: 'who' });
$('t-map-btn').onclick = () => openList({}, map ? SHORT : FULL);
$('t-free').onclick = () => openList({ mode: 'free', brand: null });
$('t-plan').onclick = $('map-plan').onclick = openPlan;
$('loc-btn').onclick = locate;
$('list-info').onclick = () => go({ type: 'marks' });
$('zoom-in').onclick = () => map.zoom(1);
$('zoom-out').onclick = () => map.zoom(-1);
$('zoom-in').hidden = $('zoom-out').hidden = true; // until there is a map
areaBtn.onclick = () => { setArea(map.view); saveView(spot); listBody.scrollTop = 0; if (shopView) openList({}, SHORT); }; // saved only here: a start alone saves nothing
setArea(loadView()?.center ? loadView() : { center: { lat: 34.6695, lng: 135.5015 }, zoom: 15 }); // where the last search was; the first time Namba / Shinsaibashi
place(true);
wide.onchange = () => { place(true); if (shopView) map?.focus(shopView.shop, true); };
setInterval(refresh, 60_000); // "now" prices move with the clock
nav.start(show);
// The map comes from another server (index.html): in its own time, wherever the user is by then. Without the clustering add-on: plain pins.
const seconds = n => new Promise(ok => setTimeout(ok, n * 1000));
outside.map.then(async ok => {
  if (!ok) return mapMissing();
  await Promise.race([outside.groups, seconds(4)]);
  noMap = false;
  mapBox.innerHTML = mapBox.drawn = '';
  map = makeMap();
  $('zoom-in').hidden = $('zoom-out').hidden = false;
  refresh();
  map.show(spot); // a map without a place can't go to a shop
  place(true);
  if (userPos) map.me(userPos);
  if (shopView) map.focus(shopView.shop, true);
});
seconds(8).then(() => map ?? mapMissing());
function mapMissing() { noMap = true; renderHome(); }
$('home').classList.remove('loading');
$('home').inert = false;
if (isNew) askFirst();
