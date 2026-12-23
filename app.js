import { slotTable, currentPrice, whichDay, jst, estimate, slotName, nameNote, lastEntry, CUSTOMER_SUBS, rankNow, daySet, coversDay, inSpecial } from './price.js';
import { t, LANGS, getLang, setLang, trWords, dayText, dateText, yenText, walkText } from './i18n.js';
import { firstStart, saveSeen, saveTheme, loadMe, saveMe, loadPlan, savePlan, nowParts, loadView, saveView, loadSheet, saveSheet } from './store.js';
import { distance, boundsAt, inBounds, areaName } from './geo.js';
import { esc, icon, chip, chipRow, seg, stepper, mainButton, secondButton, warnLine, fold, chainMark, listRow, emptyState, iconButton, press, say, redraw, growFrom, openLayer, closeLayer, nav } from './ui.js';

const BRAND_NAMES = { jankara: 'ジャンカラ', bigecho: 'ビッグエコー', manekineko: 'まねきねこ', karaokekan: 'カラオケ館' };
const CUSTOMER_KEYS = ['student_member', 'student', 'member', 'senior', 'general'];
const CUSTOMER_JA = { student_member: '学生会員', student: '学生', member: '会員', senior: 'シニア', general: '一般' };
const DAY_JA = { weekend_holiday: '土日祝', sun_holiday: '日祝', fri_sun_hol_eve: '金土日祝祝前', fri_sat_hol_eve: '金土祝前' };
const HALF_MS = 30 * 60e3;
const $ = id => document.getElementById(id);
const isNew = firstStart(); // asked before anything is saved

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
const marksOf = rows => ({ fallback: rows.some(r => r?.fallback), substitute: new Set(rows.map(r => r?.substitute).filter(Boolean)), drink: rows.some(r => r && r.drinks_included === false) });
const markNotes = m => [
  m.fallback && t('＊1名料金の記載なし・2名以上の料金を表示'),
  m.substitute.size && t('†{me}の料金がない店舗は、{used}の料金を表示', { me: custName(me.customer), used: [...m.substitute].map(custName).join('・') }),
  m.drink && t('+1D：ドリンク1杯の注文が別途必要（1ドリンクオーダー制）'),
].filter(Boolean).map(n => `<li>${n}</li>`).join('');
const hasPrices = s => s.prices.length > 0;
// Limited-time prices (年末年始…), said in amber on the card and the plan for day `ymd`: a "special prices, ask staff"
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
// The shop's own page and Google Maps: 44 px icon buttons beside the name (they used to take a 67 px row above prices).
const iconLink = (href, label, title, name) => `<a class="icon-link" href="${esc(href)}" ${OUT} aria-label="${title}" title="${title}">${icon(name)}${label}</a>`;
const shopLink = s => iconLink(s.source_url, t('公式'), t('店舗ページを開く'), 'ext');
// Live availability isn't public: link to the chain's own booking (or the shop's phone), and to Google Maps
// (reviews, photos, directions; its "popular times" chart was missing for the shops checked on 2026-10-27).
// The booking link sits in the card's pinned foot, next to この店にする.
const bookLink = s => (s.booking_url ? secondButton(`${t('空き状況・予約')}${icon('ext')}`, `href="${esc(s.booking_url)}" ${OUT}`)
  : s.tel ? secondButton(`${t('電話で空き確認')}${icon('tel')}`, `href="tel:${esc(s.tel)}"`) : '');
const mapsLink = s => {
  const name = s.name.includes(BRAND_NAMES[s.brand]) ? s.name : `${BRAND_NAMES[s.brand]} ${s.name}`;
  // Street address only: the building and floor ("…ビル3〜4階") make Google show a list instead of the shop.
  const q = encodeURIComponent(`${name} ${s.address?.split(/\s+/)[0] ?? `${s.lat},${s.lng}`}`);
  return iconLink(`https://www.google.com/maps/search/?api=1&query=${q}`, t('地図'), t('Googleマップ'), 'map');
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
const planSummary = () => {
  const s = planStart();
  return plan.mode === 'free'
    ? t('{date} {start}〜 フリータイム', { date: dateText(plan.date), start: hm(s) })
    : t('{date} {start}〜{end}（{dur}）', { date: dateText(plan.date), start: hm(s), end: hm(new Date(s.getTime() + plan.blocks * HALF_MS)), dur: durationLabel(plan.blocks) });
};

// ---- Map: one Leaflet map, whose box moves between the home tile and the map page ----
// Nothing outside makeMap() uses the map library: without it everything but the map itself still works (`map` is null).
const sheet = $('panel'), panel = $('panel-body'), grip = $('grip'), areaBtn = $('area-btn'), mapBox = $('map'), mapPage = $('map-page');
const still = matchMedia('(prefers-reduced-motion: reduce)'); // then the map jumps instead of flying
const wide = matchMedia('(min-width: 768px)'); // the map stays beside the board
const FOCUS_ZOOM = 17;
function makeMap() {
  const lmap = L.map(mapBox, { zoomControl: false, zoomAnimation: !still.matches, fadeAnimation: !still.matches, markerZoomAnimation: !still.matches });
  L.control.zoom({ zoomInText: icon('plus'), zoomOutText: icon('minus') }).addTo(lmap);
  const move = (center, zoom) => lmap.setView(center, zoom, still.matches ? { animate: false } : undefined);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(lmap);
  // Badge pins: the chain's mark on its colour inside a white ring, in a 44 px tap box. The planned shop's pin is bigger.
  const pinIcon = (s, big) => L.divIcon({ className: 'pin-wrap', iconSize: [44, 44], html: chainMark(s.brand, `pin${big ? ' big' : ''}`) });
  const pinOf = new Map(shops.map(s => [s, L.marker([s.lat, s.lng], { icon: pinIcon(s, false), title: s.name, keyboard: false }).on('click', () => go({ type: 'card', shop: s.id }))]));
  // Pins closer than a fingertip merge into a count bubble; tapping it zooms in, and shops in one building fan out.
  // Without the clustering add-on (CDN blocked), plain pins: overlapping, but the map still works.
  const pins = (L.markerClusterGroup ? L.markerClusterGroup({ maxClusterRadius: 40, showCoverageOnHover: false, spiderfyOnMaxZoom: true, animate: !still.matches,
    iconCreateFunction: c => L.divIcon({ className: 'pin-wrap', iconSize: [48, 48],
      html: `<span class="cluster" aria-label="${t('{n}店舗（拡大）', { n: c.getChildCount() })}">${c.getChildCount()}</span>` }) }) : L.layerGroup()).addTo(lmap);
  let bigPin = null, focusPin = null, dot, ref, quietUntil = 0, drawn;
  // "Search this area" appears only when the user really changed the view: zoomed, or moved the centre by
  // more than 10% of the screen. Programmatic moves reset the reference; a resize (e.g. a phone's address
  // bar sliding away) keeps the centre and zoom, so it doesn't count.
  const setRef = () => (ref = { center: lmap.getCenter(), zoom: lmap.getZoom() });
  // A time window, not a counter: an interrupted or zero-length pan never fires moveend, which would leave a counter stuck.
  const quietly = fn => { quietUntil = Date.now() + 700; fn(); };
  lmap.on('moveend', () => {
    if (Date.now() < quietUntil) { setRef(); return; }
    if (!ref) return;
    const size = lmap.getSize();
    const shift = lmap.latLngToContainerPoint(ref.center).distanceTo(size.divideBy(2));
    if (lmap.getZoom() !== ref.zoom || shift > Math.min(size.x, size.y) * 0.1) areaBtn.hidden = false;
  });
  lmap.on('click', closeSheet);
  const clearFocus = () => { focusPin?.remove(); focusPin = null; };
  return {
    clearFocus,
    get view() { setRef(); return ref; },
    show({ center, zoom }) { quietly(() => { lmap.invalidateSize({ pan: false }); lmap.setView(center, zoom, { animate: false }); }); areaBtn.hidden = true; }, // after its box moved
    draw(list, planned) {
      const now = getLang() + list.map(s => s.id); // the same shops: left alone, or the minute clock would shut an opened group
      if (now !== drawn) {
        drawn = now;
        pins.clearLayers();
        pins.addLayers ? pins.addLayers(list.map(s => pinOf.get(s))) : list.forEach(s => pins.addLayer(pinOf.get(s)));
      }
      if (bigPin === planned) return;
      if (bigPin) pinOf.get(bigPin).setIcon(pinIcon(bigPin, false)).setZIndexOffset(0);
      if (planned) pinOf.get(planned).setIcon(pinIcon(planned, true)).setZIndexOffset(1000);
      bigPin = planned;
    },
    me(pos) {
      dot ??= L.circleMarker(pos, { radius: 8, className: 'me-dot', interactive: false }).addTo(lmap);
      dot.setLatLng(pos);
      move(pos, Math.max(lmap.getZoom(), 16));
    },
    // Opening a shop (pin, search, comparison, plan) zooms the map to street level with the shop above the sheet
    // (phone), its pin drawn large on top: visible even inside a count bubble, filtered out, or outside
    // the searched area. Outside it, the comparison keeps its shops; "search this area" appears instead (owner's choice).
    focus(s) {
      const z = Math.max(lmap.getZoom(), FOCUS_ZOOM), size = lmap.getSize();
      const target = L.point(size.x / 2, wide.matches ? size.y / 2 : Math.max(40, (size.y - sheet.offsetHeight) / 2));
      const center = lmap.unproject(lmap.project([s.lat, s.lng], z).add(size.divideBy(2)).subtract(target), z); // puts the shop at target
      clearFocus();
      focusPin = L.marker([s.lat, s.lng], { icon: pinIcon(s, true), zIndexOffset: 2000, keyboard: false }).addTo(lmap);
      quietly(() => move(center, z));
      if (!inBounds(area, s)) areaBtn.hidden = false;
    },
  };
}

// 30分 price for my identity at this moment (null when no 30分 slot is running, e.g. closed)
const nowPrice = s => currentPrice(s, { party: party(), customer: me.customer, holidays });
const estimateFor = s => estimate(s, { party: party(), customer: me.customer, start: planStart(), mode: plan.mode, blocks: plan.blocks, freeKey: plan.freeKey, holidays });

// ---- Filters (this visit only) ----
const filters = { brands: new Set(), machines: new Set(), maxYen: null };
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
let spot, area, inArea = [], shown = [], userPos = null, view = null;
function setArea(where) {
  spot = where;
  area = boundsAt(spot.center, spot.zoom, { x: $('map-wrap').clientWidth, y: $('map-wrap').clientHeight });
  inArea = shops.filter(s => inBounds(area, s));
  areaBtn.hidden = true;
  refresh();
}
function refresh() {
  shown = inArea.filter(passes);
  map?.draw(shown, byId(plan.shopId) ?? null);
  renderHome();
  if (view?.type === 'compare') openCompare();
}
// What could be paid at a moment, cheapest first; at the same price the nearer shop first (when the location is known).
// Home and the comparison both use this, so they never disagree.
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
const label = (id, name, text) => { const b = $(id); fill(b, icon(name)); b.setAttribute('aria-label', text); return b; };
const fill = (el, html) => { if (el.drawn !== html) el.innerHTML = el.drawn = html; };
function placeName() { // the commonest city or ward in the area
  const n = {};
  for (const s of inArea) { const a = areaName(s.address); if (a) n[a] = (n[a] ?? 0) + 1; }
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] ?? 'K-map';
}
function renderHome() {
  const now = new Date(), { ranked } = rankShown('30min', now), best = ranked[0], free = rankShown('free', now).ranked[0], mapText = t('地図 {n}店', { n: shown.length });
  const active = filters.brands.size + filters.machines.size + (filters.maxYen != null);
  $('area-name').textContent = placeName();
  label('search-btn', 'search', t('店舗を検索'));
  fill(label('filter-btn', 'filter', active ? t('絞り込み（{n}）', { n: active }) : t('絞り込み')), icon('filter') + (active ? `<span class="count">${active}</span>` : ''));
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
  $('map-title').textContent = mapText;
  label('map-back', 'back', t('戻る'));
  label('loc-btn', 'loc', t('現在地')).title = t('現在地');
  areaBtn.textContent = t('このエリアで検索');
  if (!map) fill(mapBox, `<p class="no-map">${icon('warn')}${t('地図を読み込めませんでした')}</p>`);
  fill($('t-free'), head(t('フリータイム')) + (free ? `<span class="mid">${figure(free.main.row)}</span><span class="shop-line"><b class="name">${esc(free.shop.name)}</b>${drinkSign(free.main.row)}</span>
    <span class="sub">${[untilText(free.main.entry), walk(free.shop)].filter(Boolean).map(x => `<span class="piece">${x}</span>`).join(' · ')}</span>` : `<span class="sub">${t('受付できるものなし')}</span>`));
  const s = byId(plan.shopId), total = s && hasPrices(s) ? planTotal(s).total : null;
  fill($('t-plan'), head(t('プラン')) + (s ? `${total != null ? `<span class="mid">${t('約{yen}', { yen: yenText(total) }).replace(/[^\d,]+/g, '<small>$&</small>')}</span>` : `<span class="when">${t('料金を確認')}</span>`}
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
// A list tile always starts at the prices right now
const openList = change => go({ type: 'compare', cmp: { at: 'now', ...change } });

// ---- Current location → walking time ----
function locate() {
  if (!navigator.geolocation) return say(t('この端末では位置情報を使えません'));
  navigator.geolocation.getCurrentPosition(pos => {
    userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    map?.me(userPos);
    renderHome();
    rerender();
  }, () => say(t('位置情報を取得できませんでした。ブラウザの設定で位置情報を許可してください。')), { enableHighAccuracy: true, timeout: 10000 });
}

// Straight-line distance × 1.25 for streets, at 80 m per minute (the usual Japanese walking-time standard).
const walkMeters = s => (userPos ? distance(userPos, s) * 1.25 : null);
const walk = s => { const m = walkMeters(s); return m == null ? null : walkText(m); };

const DRAW = { compare: openCompare, plan: openPlan, filters: openFilters, search: openSearch, card: () => openCard(view.shop) };
function rerender() { if (!view) return; const top = panel.scrollTop; DRAW[view.type](); panel.scrollTop = top; }

// Identity: 人数 stepper + 区分. Shared by the small sheet and the plan editor.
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
  if (view?.type !== 'compare') rerender(); // refresh() redraws the comparison itself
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
      if (b.dataset.pick) saveTheme(document.documentElement.dataset.theme = b.dataset.pick);
      else if (!applyLang(b)) return;
      small.el.redraw();
    },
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
    if (b.dataset.reset !== undefined) { filters.brands.clear(); filters.machines.clear(); filters.maxYen = null; }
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
  results.onclick = e => { const b = e.target.closest('.row'); if (b) go({ type: 'card', shop: b.dataset.id }); };
  draw();
  if (!searchQ) input.focus(); // coming back to earlier results: no keyboard over them
}

// ---- Plan: opened from its tile ----
// Total for the chosen plan at a shop: { e, total } — total is null when some part has no listed price.
function planTotal(s) {
  const e = estimateFor(s);
  return { e, total: e.perPerson != null ? e.perPerson * me.count : null };
}
// The total first and large (it used to sit last, partly off screen), then the cheaper-plan hint right under it.
function planHero(s) {
  if (!s) return `<div class="plan-hero">${warnLine(t('店舗が未選択です。地図のピンから店舗を開き「この店にする」を押してください。'))}</div>`;
  const shopLine = `<div class="plan-line"><button class="shop-link plan-shop" data-id="${esc(s.id)}">${chainMark(s.brand, 'small')}${esc(s.name)}</button>${walk(s) ? ` <span class="meta">${walk(s)}</span>` : ''}${iconButton('x', t('店舗の選択を解除'), 'data-clear')}</div>`;
  if (!hasPrices(s)) return `<div class="plan-hero">${shopLine}${periodLine(s, plan.date) || warnLine(s.price_error ? t('この店舗の料金表はアプリで読み取れないため掲載していません。') : t('この店舗の料金はアプリに掲載していません（公式サイトの料金表が画像・PDFのため）。'))}${officialLink(s)}</div>`;
  const { e, total } = planTotal(s);
  const per = e.perPerson;
  return `<div class="plan-hero">${shopLine}${periodLine(s, plan.date)}
      <p class="total">${total != null ? t('約{yen}', { yen: yenText(total) }) : t('計算できません')}</p>
      <p class="meta">${per != null ? t('1人 {yen} × {n}名', { yen: yenText(per), n: me.count }) + ' · ' : ''}${esc(custName(me.customer))}</p>
      ${e.mode === 'time' && e.missing ? warnLine(t('一部の時間帯に料金の掲載がありません。掲載分のみ：1人 {yen}', { yen: yenText(e.partial) })) : ''}
      ${e.mode === 'free' && !e.pick ? warnLine(e.options.length ? t('この開始時刻から使えるフリータイムがありません（最終受付を過ぎています）。') : t('この開始時刻から使えるフリータイムがありません。')) : ''}
    </div>
    ${e.mode === 'time' && e.cheaperFree ? `<div class="hint"><span>${t('{name}（〜{end}）なら1人{yen}で、こちらの方が安くなります。', { name: esc(sName(e.cheaperFree.entry)), end: slotText(e.cheaperFree.entry.slot).split('–')[1], yen: yenText(e.cheaperFree.row.yen) })}</span>
      ${secondButton(t('切り替える'), `data-free="${esc(e.cheaperFree.key)}"`)}</div>` : ''}`;
}
// How the estimate was made, below the controls.
function planBreakdown(s) {
  if (!s || !hasPrices(s)) return '';
  const { e } = planTotal(s);
  const lines = e.mode === 'time'
    ? e.segs.map(g => (g.cp ? `${hm(g.from)}–${hm(g.to)} ${esc(sName(g.cp.entry))} ${esc(dayName(g.cp.entry, g.cp.day))}：${cell(g.cp.row, true)} × ${g.count}`
      : `${hm(g.from)}–${hm(g.to)}：${t('料金の掲載なし（営業時間外の可能性）')}`))
    : e.pick ? [`${esc(sName(e.pick.entry))} ${slotText(e.pick.entry.slot)}：${cell(e.pick.row, true)}`] : [];
  const used = e.mode === 'time' ? e.segs.map(g => g.cp?.row) : [e.pick?.row];
  return `<ul class="notes">${lines.map(l => `<li>${l}</li>`).join('')}
      <li>${t('目安です。部屋の追加料金・有料ドリンクコース・時間帯をまたぐ際の扱いなどで実際の金額は変わります。')}</li>
      ${markNotes(marksOf(used))}
      <li>${t('全員が「{type}」として計算。料金は{date}時点', { type: custName(me.customer), date: esc(s.prices_as_of) })}</li></ul>`;
}

function openPlan() {
  const s = plan.shopId && byId(plan.shopId);
  const e = s && hasPrices(s) && plan.mode === 'free' ? estimateFor(s) : null;
  // The visit as a sentence of chips; the phone's own date / time picker opens under each chip (16 px: no zoom).
  const picker = (id, type, value, text, extra = '') => `<label class="chip"><span>${text}</span><input type="${type}" id="${id}" value="${value}" ${extra} aria-label="${type === 'date' ? t('日付') : t('開始')}"></label>`;
  paint(`
    <div class="panel-head"><h2>${t('プラン')}</h2>${closeButton()}</div>
    ${planHero(s)}
    ${seg('mode', [['time', t('時間で指定')], ['free', t('フリータイム')]], plan.mode, t('利用方法'))}
    <div class="plan-sentence">
      ${getLang() === 'en' ? `<span>${t('から')}</span>` : ''}
      ${picker('plan-date', 'date', plan.date, esc(dateText(plan.date)), `min="${jst(new Date()).ymd}"`)}
      ${picker('plan-start', 'time', plan.start, esc(hm(planStart())))}
      ${getLang() === 'en' ? '' : `<span>${t('から')}</span>`}
      ${plan.mode === 'time' ? stepper('blocks', durationLabel(plan.blocks), { less: t('30分減らす'), more: t('30分増やす'), min: plan.blocks <= 1, max: plan.blocks >= 24 }) : ''}
      <button class="now-link" data-now>${t('今に戻す')}</button>
    </div>
    ${plan.mode === 'free' ? (e ? (e.options.length ? `<div class="free-options">${e.options.map(o => `
        <button data-free="${esc(o.key)}" aria-pressed="${e.pick?.key === o.key}" ${o.late ? 'class="late" disabled' : ''}>
          <span><b>${esc(sName(o.entry))}</b> ${slotText(o.entry.slot)}<br><span class="meta">${o.last ? t('最終受付 {time}', { time: slotText(o.last) }) : ''}${o.late ? ` · ${t('受付終了')}` : ''}${o.row.slot_note ? ` · ${esc(o.row.slot_note)}` : ''}</span></span>
          <span class="fo-price">${cell(o.row, true)}<span class="meta">${t('/人')}</span></span>
        </button>`).join('')}</div>` : warnLine(t('この開始時刻に使えるフリータイムの掲載がありません。')))
      : `<p class="meta">${t('店舗を選ぶと、使えるフリータイムが表示されます。')}</p>`) : ''}
    <div class="line"><span class="label">${t('人数')}</span>${countStepper()}</div>
    ${customerChips()}
    ${planBreakdown(s)}
    <div class="sheet-foot">${mainButton(t('このプランの時間で比較（{time}）', { time: hm(planStart()) }), 'data-compare-plan')}</div>`);
  for (const id of ['plan-date', 'plan-start']) {
    const input = panel.querySelector(`#${id}`);
    input.onclick = () => input.showPicker?.(); // desktop browsers open the picker only from its icon otherwise
    input.onchange = ev => { if (!ev.target.value) return; plan[id === 'plan-date' ? 'date' : 'start'] = ev.target.value; planChanged(); }; // a cleared picker gives ''
  }
  panel.querySelector('.plan-shop')?.addEventListener('click', () => go({ type: 'card', shop: s.id }));
  panel.onclick = ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.comparePlan !== undefined) { cmp.at = 'plan'; return go({ type: 'compare', cmp: { ...cmp } }); }
    if (applyIdentity(b)) return openPlan();
    if (b.dataset.clear !== undefined) { plan.shopId = null; planChanged(); return refresh(); } // the pin shrinks too
    if (b.dataset.now !== undefined) Object.assign(plan, nowParts()); // today, this minute
    else if (b.dataset.mode) plan.mode = b.dataset.mode;
    else if (b.dataset.blocks) plan.blocks = Math.min(24, Math.max(1, plan.blocks + +b.dataset.blocks));
    else if (b.dataset.free) Object.assign(plan, { mode: 'free', freeKey: b.dataset.free });
    else return;
    planChanged();
  };
}
function planChanged() {
  savePlan(plan);
  renderHome();
  openPlan();
}

// ---- Shop card: prices first ----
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
  return `<th class="slot"><b>${esc(sName(r))}</b>${d ? ` <span class="now-badge">${t('いま')}</span>` : ''}<br><span class="meta">${slotText(r.slot)}${last ? ` · ${t('受付〜{time}', { time: last })}` : ''}</span></th>`;
}
// Holiday columns, said once above the table: "休日＝土・日・祝（夜 30分は金・土・日・祝・祝前日）".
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
// The price right now for one customer type, large: the first thing on the card.
function nowHero(shop, p, col, mine) {
  const now = currentPrice(shop, { party: p, customer: col === mine ? me.customer : col, holidays }); // my own column keeps its † substitute mark
  if (!now) return `<div class="now-hero none">${t('いまの時間帯の30分料金は掲載されていません')}</div>`;
  // A date column (Big Echo year-end tables) is named by the day itself, not 平日
  const dayWord = now.row.dates && now.row.day_label ? dateText(jst(new Date()).ymd) : dayName(now.entry, now.day);
  return `<div class="now-hero"><span class="now-badge">${t('いま')}</span>
    <span class="nh-main"><b>${esc(sName(now.entry))} · ${esc(dayWord)}</b><span class="meta">${esc(t('{n}名・{type}', { n: p === 'solo' ? 1 : Math.max(2, me.count), type: custLabel(shop, col) }))}</span></span>
    <span class="nh-price">${cell(now.row, true)}</span></div>`;
}
// One customer type's table (平日 / 休日 per slot). The type is chosen with chips above it: the wide every-type
// table scrolled sideways (676 px in 345). A slot with a third day column gets an extra line for it.
function cardTable(shop, p, col) {
  const { mine } = myColumn(shop);
  const at = new Date();
  // ponytail: today's calendar table; between midnight and 5:00 on a period's first/last day the hero (yesterday's) may differ
  const rows = slotTable(shop, p, jst(at).ymd).filter(r => r.weekday[col] || r.otherCols.some(c => r[c.key][col]));
  // いま: the column usable right now — 30分 while the slot runs, free time and packs until their last entry.
  const nowKey = r => {
    const k = whichDay(r, at, holidays);
    const row = k && r[k][col];
    if (row?.yen == null) return null;
    return r.plan === '30min' || !lastEntry(r, row, at, holidays).late ? k : null;
  };
  const marks = marksOf(rows.flatMap(r => [r.weekday[col], ...r.otherCols.map(c => r[c.key][col])]));
  if (col === mine && mine !== me.customer) marks.substitute.add(mine);
  if (!rows.length) return nowHero(shop, p, col, mine) + warnLine(t('今日の料金は掲載されていません。'));
  // Big Echo year-end tables price by date: today's column is named by the date, and there is no 休日 column
  const byDate = rows.every(r => !r.otherCols.length && Object.values(r.weekday).every(x => x.dates && x.day_label));
  return `${nowHero(shop, p, col, mine)}${holidayLine(rows)}<table class="prices mine">
    <thead><tr><th class="slot"></th><th>${byDate ? esc(dateText(jst(at).ymd)) : t('平日')}</th><th>${byDate ? '' : t('休日')}</th></tr></thead>
    <tbody>${rows.map(r => { const d = nowKey(r); return `<tr>${slotHead(r, d)}
      <td class="${d === 'weekday' ? 'now' : ''}">${cell(r.weekday[col])}</td><td class="${d === 'other' ? 'now' : ''}">${cell(r.other[col])}</td></tr>
      ${r.otherCols.slice(1).map(c => `<tr class="sub"><th class="slot"><span class="meta">${esc(otherLabel(c))}</span></th><td></td><td class="${d === c.key ? 'now' : ''}">${cell(r[c.key][col])}</td></tr>`).join('')}`; }).join('')}</tbody></table>
    <ul class="notes">${markNotes(marks)}</ul>`;
}

const BACK_TO = { compare: () => t('比較に戻る'), search: () => t('検索に戻る') }; // from anywhere else: 戻る
function openCard(s) {
  const { from } = view;
  const hasSolo = s.prices.some(p => p.party === 'solo');
  const { present, mine } = myColumn(s);
  let p = hasSolo ? party() : 'group', col = mine ?? present[0];
  const w = walk(s);
  const chosen = plan.shopId === s.id;
  const slotNotes = [...new Set(s.prices.filter(x => x.slot_note).map(x => `${sName(x)}：${x.slot_note}`))];
  // Where the short plan name dropped real information, the site's own heading.
  const headings = [...new Set(s.prices.map(x => nameNote(x) && `${sName(x)}（${slotText(x.slot)}）：${t('公式の表記')}「${x.name}」`).filter(Boolean))];
  const notes = [...s.notes, ...slotNotes, ...headings];
  const hours = [hoursText(s.hours), w].filter(Boolean).join(' · ');
  const typeChips = present.map(c => chip(`data-col="${c}"`, `${esc(custLabel(s, c))}${c === mine && mine !== me.customer ? '†' : ''}${c === me.customer ? t('（あなた）') : ''}`, c === col));
  paint(`
    <div class="panel-head">${from ? `<button class="back" data-back>${icon('back')}${BACK_TO[from]?.() ?? t('戻る')}</button>` : ''}${closeButton()}</div>
    <div class="card-head">
      <div class="ch-main">
        <p class="brand">${chainMark(s.brand, 'small')}${esc(brandName(s.brand))}</p>
        <h2>${esc(s.name)}</h2>
        ${hours.length > 24 ? `<button class="hours meta" aria-expanded="false"><span>${esc(hours)}</span>${icon('down')}</button>` : `<p class="meta">${esc(hours)}</p>`}
      </div>
      ${mapsLink(s)}${shopLink(s)}
    </div>
    ${periodLine(s, jst(new Date()).ymd)}
    ${!hasPrices(s) ? `${inSpecial(s, jst(new Date()).ymd) ? '' : `<p class="meta">${s.price_error ? t('この店舗の料金表はアプリで読み取れないため掲載していません。') : t('この店舗の料金表は公式サイトで画像・PDFとして公開されているため、アプリには掲載していません。')}</p>`}${s.price_url && s.price_url !== s.source_url ? officialLink(s) : ''}` : `
    <div class="card-controls side">
      ${hasSolo ? seg('party', [['solo', t('1名')], ['group', t('2名以上')]], p, t('料金表の人数')) : ''}
      ${present.length > 1 ? chipRow(typeChips, { attrs: `role="group" aria-label="${t('区分')}"` }) : ''}
    </div>
    <div class="price-area">${cardTable(s, p, col)}</div>
    <p class="meta">${t('料金（円・税込）')}${s.prices.every(x => x.drinks_included) ? ` · ${t('ドリンク飲み放題')}` : ''}</p>`}
    ${s.machines.length ? `<ul class="chips">${s.machines.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
    ${notes.length ? fold(t('お店からの注意（{n}）', { n: notes.length }), `<ul class="notes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`) : ''}
    ${hasPrices(s) ? (s.manual ? manualNote(s) : `<p class="meta source">${t('料金は{date}時点 · 最終確認 {checked}', { date: esc(s.prices_as_of), checked: esc(s.fetched_at) })}</p>`) : ''}
    <div class="sheet-foot">${mainButton(chosen ? `${icon('check')}${t('選択中')}` : t('この店にする'), `data-choose aria-pressed="${chosen}"`)}${bookLink(s)}</div>`);
  const drawPrices = () => (panel.querySelector('.price-area').innerHTML = cardTable(s, p, col));
  panel.querySelectorAll('[data-party]').forEach(b => b.onclick = () => { p = b.dataset.party; press(b); drawPrices(); });
  panel.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { col = b.dataset.col; press(b); drawPrices(); });
  const hoursBtn = panel.querySelector('.hours');
  if (hoursBtn) hoursBtn.onclick = () => hoursBtn.setAttribute('aria-expanded', hoursBtn.getAttribute('aria-expanded') !== 'true');
  panel.querySelector('[data-choose]').onclick = () => {
    plan.shopId = chosen ? null : s.id;
    savePlan(plan);
    refresh();
    openCard(s);
    if (!chosen) say(t('「{name}」をプランに設定しました', { name: s.name }), { label: t('プランを開く'), run: () => go({ type: 'plan' }) });
  };
}
// ---- Comparison: what you could pay at a moment (right now, or the plan's start), cheapest first ----
// One list: each chain's cheapest carries a チェーン最安 tag (a separate per-chain section repeated the same rows:
// 31 rows for 24 shops, 4.2 screens). The controls stay at the top while the list scrolls.
const cmp = { mode: '30min', brand: null, at: 'now' };
function openCompare() {
  const atPlan = cmp.at === 'plan', at = atPlan ? planStart() : new Date(), rank = mode => rankShown(mode, at);
  const { ranked, none } = rank(cmp.mode);
  const total = { '30min': cmp.mode === '30min' ? ranked.length : rank('30min').ranked.length, free: cmp.mode === 'free' ? ranked.length : rank('free').ranked.length };
  const list = ranked.filter(x => !cmp.brand || x.shop.brand === cmp.brand);
  const counts = Object.fromEntries(brands.map(b => [b, ranked.filter(x => x.shop.brand === b).length]));
  const seen = new Set();
  const best = x => !cmp.brand && !seen.has(x.shop.brand) && seen.add(x.shop.brand); // first row of each chain
  const marks = marksOf(list.map(x => x.main.row));
  const win = o => (cmp.mode === '30min' ? slotText(o.entry.slot)
    : `〜${slotText(o.entry.slot).split('–')[1]}${o.last ? ` ${t('受付〜{time}', { time: slotText(o.last) })}` : ''}`);
  const unit = cmp.mode === '30min' ? t('/30分') : t('/人');
  const row = (x, i) => listRow({ attrs: `data-id="${esc(x.shop.id)}"`, lead: `<span class="rank">${i + 1}</span>${chainMark(x.shop.brand)}`, title: esc(x.shop.name),
    meta: `${[walk(x.shop), `${esc(sName(x.main.entry))} ${win(x.main)}`].filter(Boolean).join(' · ')}${best(x) ? ` · <span class="tag">${t('チェーン最安')}</span>` : ''}${plan.shopId === x.shop.id ? ` · <span class="tag">${t('選択中')}</span>` : ''}`,
    end: `<span class="rr-price">${cell(x.main.row, true)}<span class="meta">${unit}</span></span>` });
  const noneShown = none.filter(x => !cmp.brand || x.shop.brand === cmp.brand);
  const planAt = t('{date} {time}', { date: dateText(plan.date), time: hm(planStart()) });
  paint(`
    <div class="cmp-head">
      <div class="panel-head"><h2>${atPlan ? t('{when}の最安', { when: planAt }) : t('いまの最安')}</h2>${closeButton()}</div>
      ${seg('at', [['now', t('いま {time}', { time: hm(new Date()) })], ['plan', t('プランの時刻')]], cmp.at, t('いつの料金'))}
      ${seg('mode', [['30min', t('30分')], ['free', t('フリータイム')]].map(([k, v]) => [k, `${v} · ${t('{n}店', { n: total[k] })}`]), cmp.mode, t('プラン'))}
      ${chipRow([chip('data-brand=""', `${t('全て')} ${ranked.length}`, !cmp.brand),
        ...brands.filter(b => counts[b] || b === cmp.brand).map(b => chip(`data-brand="${b}"`, `${chainMark(b, 'small')}${esc(brandName(b))} ${counts[b]}`, cmp.brand === b))], { scroll: true })}
    </div>
    ${list.length ? list.map(row).join('')
    : emptyState(shown.length ? (atPlan ? t('この時間に使えるこのプランの料金がありません。') : t('いま使えるこのプランの料金がありません。')) : noShops().join('<br>'))}
    ${noneShown.length ? fold(atPlan ? t('この時間に料金のない店舗（{n}）', { n: noneShown.length }) : t('いま料金のない店舗（{n}）', { n: noneShown.length }), `<ul class="no-price">${noneShown.map(x => `<li>${chainMark(x.shop.brand, 'small')}<button class="shop-link" data-id="${esc(x.shop.id)}">${esc(x.shop.name)}</button>
        <span class="meta">${x.reason === 'special' ? t('特別料金期間・店頭で確認') : x.reason === 'no_prices' ? t('料金は公式サイトで') : cmp.mode === '30min' ? t('営業時間外など') : t('受付時間外など')}</span></li>`).join('')}</ul>`) : ''}
    <ul class="notes"><li>${esc(meLabel())} · ${t('1人あたり（円・税込）')}</li>${markNotes(marks)}<li>${t('対象は「このエリアで検索」した範囲の店舗。地図を動かして検索し直すと変わります')}</li></ul>`);
  panel.querySelectorAll('[data-at]').forEach(b => b.onclick = () => setCmp({ at: b.dataset.at }));
  panel.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setCmp({ mode: b.dataset.mode }));
  panel.querySelectorAll('[data-brand]').forEach(b => b.onclick = () => setCmp({ brand: b.dataset.brand || null }));
  panel.querySelectorAll('.row, .shop-link').forEach(b => b.onclick = () => go({ type: 'card', shop: b.dataset.id }));
}
function setCmp(change) { Object.assign(cmp, change); nav.keep({ cmp: { ...cmp } }); openCompare(); }

// ---- What is open (ui.js keeps the steps; this makes the screen match them) ----
const MAP_PAGE = { type: 'map', page: true };
const closeButton = () => iconButton('x', t('閉じる'), 'data-home'); // back to the map page or home; ← goes one step
const go = v => nav.open(v, { scroll: panel.scrollTop });
const toggle = type => (view?.type === type ? nav.back() : go({ type }));
// The empty map was tapped: the sheet over it goes, the map stays.
function closeSheet() { if (view) wide.matches ? nav.home() : go(MAP_PAGE); }
// Home or the map page, and the map's box in the one that is seen. In the tile it is zoomed out one step, so the third of
// the height still shows most of the area.
const needsMap = () => nav.trail.some(v => ['map', 'compare', 'card'].includes(v.type));
async function place(atOnce) {
  const on = needsMap(), was = document.body.classList.contains('on-map');
  if (on !== was) {
    if (on) growFrom(mapPage);
    mapPage.classList.toggle('still', !!atOnce);
    mapPage.classList.toggle('leaving', !on && !atOnce);
    document.body.classList.toggle('on-map', on);
  }
  if (was && !on && !wide.matches) { // the map leaves its page after the page has shrunk into the tile
    await Promise.allSettled(mapPage.getAnimations().map(a => a.finished));
    mapPage.classList.remove('leaving');
    if (needsMap()) return;
  }
  const tile = !on && !wide.matches, box = $(tile ? 't-map' : 'map-wrap');
  if (mapBox.parentElement === box && map?.placed) return;
  box.prepend(mapBox);
  mapBox.inert = tile;
  if (!map) return;
  map.placed = true;
  map.show({ ...spot, zoom: spot.zoom - (tile ? 1 : 0) });
}
let small = null; // the small sheet that is open: { type, el }
function show({ back = false, still = false, changed = false }) {
  place(still);
  const { trail } = nav, top = trail.at(-1), at = trail.findLastIndex(v => !SMALL[v.type]), open = trail[at];
  if (small?.type !== top?.type) {
    if (small) closeLayer(small.el, still);
    small = SMALL[top?.type] ? { type: top.type, el: openLayer('small', SMALL[top.type].draw, SMALL[top.type].tap, still) } : null;
  }
  if (!open || open.type === 'map') {
    closePanel();
    if (open && !back && !small) $('map-title').focus({ preventScroll: true });
    return;
  }
  if (keyOf(open) === panel.dataset.view && !changed) return; // only a small sheet over it came or went
  view = { type: open.type, shop: open.shop && byId(open.shop), from: trail[at - 1]?.page ? null : trail[at - 1]?.type };
  if (open.cmp) Object.assign(cmp, open.cmp);
  DRAW[view.type]();
  panel.scrollTop = back ? open.scroll ?? 0 : 0;
  if (view.type === 'card') map?.focus(view.shop);
  if (!back && !panel.contains(document.activeElement)) panel.querySelector('h2').focus({ preventScroll: true });
}
const keyOf = v => v.type + (v.shop?.id ?? v.shop ?? '');
function paint(html) {
  panel.onclick = null; // the plan and the filters set their own
  if (view.type !== 'card') map?.clearFocus();
  sheet.hidden = false;
  const same = panel.dataset.view === keyOf(view);
  panel.dataset.view = keyOf(view);
  redraw(panel, html.replace('<h2>', '<h2 tabindex="-1">'), same);
}
function closePanel() {
  view = null;
  map?.clearFocus();
  sheet.hidden = true;
  panel.dataset.view = '';
  panel.onclick = null;
}

// ---- Sheet size on phones: drag the grip, or tap it to step small → half → full (saved on this device) ----
// Every sheet shares one size, so a shop opened from the comparison keeps it. The search sheet stays full (style.css).
const SHEET_MIN = 0.25, SHEET_MAX = 0.78, SHEET_STEPS = [0.35, 0.55, SHEET_MAX]; // of the screen height
const setSheet = f => {
  f = Math.min(SHEET_MAX, Math.max(SHEET_MIN, f));
  sheet.style.setProperty('--sheet-h', `${Math.round(f * innerHeight)}px`);
  sheet.classList.toggle('small', f < 0.5); // style.css: the comparison controls scroll away instead of filling the sheet
  return f;
};
const savedSheet = loadSheet();
if (savedSheet) setSheet(savedSheet);
const sheetDone = f => {
  saveSheet(f);
  if (view?.type === 'card') map?.focus(view.shop); // keep the shop's pin above the sheet's new edge
};
let drag = null;
grip.onpointerdown = e => { drag = { y: e.clientY, h: sheet.offsetHeight, f: null }; grip.setPointerCapture(e.pointerId); };
grip.onpointermove = e => {
  if (!drag) return;
  const dy = drag.y - e.clientY;
  if (drag.f != null || Math.abs(dy) > 6) drag.f = setSheet((drag.h + dy) / innerHeight); // a few px of wobble is still a tap
};
grip.onpointerup = grip.onpointercancel = () => { if (drag?.f != null) { sheetDone(drag.f); grip.dragged = true; } drag = null; };
grip.onclick = () => {
  if (grip.dragged) return (grip.dragged = false); // the click that ends a drag
  const now = sheet.offsetHeight / innerHeight;
  sheetDone(setSheet(SHEET_STEPS.find(s => s > now + 0.02) ?? SHEET_STEPS[0]));
};

// ---- Start ----
const map = window.L ? makeMap() : null;
$('search-btn').onclick = () => toggle('search');
$('filter-btn').onclick = () => toggle('filters');
$('settings-btn').onclick = () => go({ type: 'settings' });
$('t-now').onclick = () => go({ type: 'who' });
$('t-map-btn').onclick = () => go(MAP_PAGE);
$('t-free').onclick = () => openList({ mode: 'free', brand: null });
$('t-plan').onclick = () => toggle('plan');
$('loc-btn').onclick = locate;
areaBtn.onclick = () => { setArea(map.view); saveView(spot); }; // saved only here: a start alone saves nothing
setArea(loadView()?.center ? loadView() : { center: { lat: 34.6695, lng: 135.5015 }, zoom: 15 }); // where the last search was; the first time Namba / Shinsaibashi
place(true);
wide.onchange = () => place(true);
setInterval(refresh, 60_000); // "now" prices move with the clock
nav.start(show);
$('home').classList.remove('loading');
$('home').inert = false;
if (isNew) askFirst();
