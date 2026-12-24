// The shared pieces every screen is built from, and going back. Each control exists once, here; its look is in style.css.
// Pieces return HTML text. `attrs` is ready-made attribute text ('data-mode="free"'); labels from data go through esc() first.
import { t } from './i18n.js';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

// ---- Icons: drawn, one line weight ----
const PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  filter: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M10.3 3h3.4l.6 2.6 1.9 1.1 2.5-.8 1.7 3-1.9 1.8v2.2l1.9 1.8-1.7 3-2.5-.8-1.9 1.1-.6 2.6h-3.4l-.6-2.6-1.9-1.1-2.5.8-1.7-3 1.9-1.8v-2.2L3.6 8.9l1.7-3 2.5.8 1.9-1.1z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  back: '<path d="m15 5-7 7 7 7"/>', go: '<path d="m9 5 7 7-7 7"/>', down: '<path d="m6 9 6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  minus: '<path d="M6 12h12"/>', plus: '<path d="M6 12h12M12 6v12"/>', check: '<path d="m5 12 5 5 9-10"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  tel: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  loc: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  warn: '<path d="M12 4 2.5 20h19zM12 10v4M12 17h.01"/>',
};
export const icon = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

// ---- Controls ----
export const iconButton = (name, label, attrs = '') => `<button class="ib" ${attrs} aria-label="${label}">${icon(name)}</button>`;
export const chip = (attrs, label, on) => `<button class="chip" ${attrs} aria-pressed="${!!on}">${label}</button>`;
// A choice in a form wraps; a filter above a list scrolls sideways and fades at the edge where there is more.
export const chipRow = (chips, { scroll = false, attrs = '' } = {}) => `<div class="chip-row${scroll ? ' side' : ''}" ${attrs}>${chips.join('')}</div>`;
// Pick one of two to four, with a marker that slides to it. options: [value, label]; a tap carries data-<key>="value".
export const seg = (key, options, value, label) => `<div class="seg" role="group" aria-label="${label}" style="--n:${options.length};--at:${options.findIndex(o => o[0] === value)}"><i></i>${
  options.map(([v, l]) => `<button data-${key}="${v}" aria-pressed="${v === value}">${l}</button>`).join('')}</div>`;
export const stepper = (key, text, { less, more, min, max }) => `<span class="step">${iconButton('minus', less, `data-${key}="-1" ${min ? 'disabled' : ''}`)}<b>${text}</b>${
  iconButton('plus', more, `data-${key}="1" ${max ? 'disabled' : ''}`)}</span>`;
// The main button (one per screen) and the second one, both also as links.
const button = cls => (label, attrs = '') => (/\bhref=/.test(attrs) ? `<a class="${cls}" ${attrs}>${label}</a>` : `<button class="${cls}" ${attrs}>${label}</button>`);
export const mainButton = button('main'), secondButton = button('second');
export const warnLine = html => `<div class="alert">${icon('warn')}<span>${html}</span></div>`;
export const fold = (summary, body, { cls = '', open = false } = {}) => `<details class="fold ${cls}" ${open ? 'open' : ''}><summary>${summary}${icon('down')}</summary>${body}</details>`;
const MARKS = { jankara: 'ジ', bigecho: 'BE', manekineko: 'ま', karaokekan: '館' };
export const chainMark = (brand, size = '') => `<span class="mark ${size}" data-chain="${esc(brand)}" aria-hidden="true">${MARKS[brand] ?? '?'}</span>`;
export const listRow = ({ attrs, lead = '', title, meta = '', end = '' }) => `<button class="row" ${attrs}>${lead}<span class="row-main"><b>${title}</b><span class="meta">${meta}</span></span>${end}</button>`;
export const emptyState = (text, action = '') => `<div class="empty"><p>${text}</p>${action}</div>`;

// A choice made without a redraw: marks the pressed button and slides the marker.
export function press(b) {
  const all = [...b.parentElement.querySelectorAll('button')];
  all.forEach(x => x.setAttribute('aria-pressed', x === b));
  b.parentElement.style.setProperty('--at', all.indexOf(b));
}

// ---- Message at the foot of the screen, with an optional button { label, run } ----
let quiet;
export function say(text, action) {
  const box = document.getElementById('toast');
  box.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${action.label}</button>` : ''}`;
  const clear = () => (box.innerHTML = '');
  if (action) box.querySelector('button').onclick = () => { clear(); action.run(); };
  clearTimeout(quiet);
  quiet = setTimeout(clear, action ? 8000 : 4000);
}

// ---- Redrawing in place: scroll position, focus and open folds stay, and a marker slides from where it was ----
const nameOf = el => [...el.attributes].filter(a => a.name === 'id' || a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
export function redraw(box, html, same = true) {
  const all = q => [...box.querySelectorAll(q)], at = s => s.style.getPropertyValue('--at');
  const focus = same && box.contains(document.activeElement) && nameOf(document.activeElement);
  const top = box.scrollTop, folds = same ? all('details').map(d => d.open) : [], sides = same ? all('.side').map(e => e.scrollLeft) : [];
  const markers = same ? Object.fromEntries(all('.seg').map(s => [s.ariaLabel ?? s.getAttribute('aria-label'), at(s)])) : {};
  box.innerHTML = html;
  for (const s of all('.seg')) {
    const now = at(s), was = markers[s.getAttribute('aria-label')];
    if (was === undefined || was === now) continue;
    s.style.setProperty('--at', was); s.offsetWidth; s.style.setProperty('--at', now); // reading the width makes the browser draw the old place first
  } // before anything below measures the page, or the marker is drawn at its new place already
  all('details').forEach((d, i) => { if (folds[i]) d.open = true; });
  all('.side').forEach((e, i) => { e.scrollLeft = sides[i] ?? 0; fade(e); });
  if (same) box.scrollTop = top;
  if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
}
const fade = e => {
  e.style.setProperty('--fade-l', e.scrollLeft > 1 ? '28px' : '0px');
  e.style.setProperty('--fade-r', e.scrollLeft + e.clientWidth < e.scrollWidth - 1 ? '28px' : '0px');
};
const fadeAll = () => document.querySelectorAll('.side').forEach(fade);
addEventListener('scroll', e => e.target.classList?.contains('side') && fade(e.target), true);
addEventListener('resize', fadeAll);
document.fonts?.ready.then(fadeAll); // the letters change the widths

// ---- Layers: a small sheet ("small") or a full page ("page") over everything ----
// An "ask" is a small sheet that only its own button closes: no ×, no closing beside it, Escape does nothing.
// draw() gives { title, body, foot }; tap(button) gets every tap inside. What is behind is inert, so focus stays inside.
let layers = [], tapped = null;
document.addEventListener('click', e => { tapped = e.target.closest?.('button, a, [role=button]') ?? null; }, true);
const onlyTop = () => { for (const e of document.body.children) if (e.id !== 'toast') e.inert = layers.length > 0 && e !== layers.at(-1); };
// A page grows out of what was tapped.
export function growFrom(el) {
  const from = tapped?.getBoundingClientRect();
  if (from) for (const [k, v] of [['t', from.top], ['r', innerWidth - from.right], ['b', innerHeight - from.bottom], ['l', from.left]]) el.style.setProperty(`--from-${k}`, `${Math.max(0, v)}px`);
}
export function openLayer(kind, draw, tap, still) {
  const el = document.createElement('div'), ask = kind === 'ask';
  el.className = `layer ${kind}${still ? ' still' : ''}`;
  const rest = '<div class="layer-body"></div><div class="foot"></div>';
  el.innerHTML = kind === 'page' ? `<section class="page"><header>${iconButton('back', '', 'data-back')}<h1 tabindex="-1"></h1></header>${rest}</section>`
    : `<div class="veil" ${ask ? '' : 'data-back'}></div><section class="pop" role="dialog" aria-modal="true"><header><h2 tabindex="-1"></h2>${ask ? '' : iconButton('x', '', 'data-back')}</header>${rest}</section>`;
  const [box, title, body, foot] = ['section', 'h1, h2', '.layer-body', '.foot'].map(q => el.querySelector(q));
  el.redraw = () => {
    const d = draw();
    title.textContent = d.title;
    box.setAttribute('aria-label', d.title);
    el.querySelector('header .ib')?.setAttribute('aria-label', kind === 'page' ? t('戻る') : t('閉じる'));
    redraw(body, d.body);
    redraw(foot, d.foot ?? '');
  };
  growFrom(el);
  document.body.append(el);
  el.redraw();
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.back === undefined) tap?.(b); });
  layers.push(el);
  onlyTop();
  title.focus({ preventScroll: true });
  return el;
}
export function closeLayer(el, still) {
  layers = layers.filter(x => x !== el);
  onlyTop();
  el.inert = true;
  el.classList.add('leaving');
  if (still) return el.remove();
  Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)).then(() => el.remove(), () => el.remove()); // none with reduced motion: at once
}

// ---- Going back ----
// Every page, panel and small sheet is one step in the browser's history, so ←, Escape, Android's Back and the iPhone's
// edge swipe all do the same. A step holds the trail: plain values for everything open, from home outwards ([] is home).
let trail = [], openers = [], show = () => {}, busy = null;
const write = how => history[how]({ trail }, '');
const steps = (n, next) => {
  busy = { next, timer: setTimeout(() => (busy = null), 1000) }; // the browser answers a moment later; never wait for ever
  history.go(-n);
};
export const nav = {
  get trail() { return trail; },
  // draw({ back, still, changed }) makes the screen match the trail. After a reload the app starts at home.
  start(draw) {
    show = draw;
    addEventListener('popstate', e => {
      const was = trail.length, next = busy?.next;
      clearTimeout(busy?.timer);
      busy = null;
      trail = e.state?.trail ?? [];
      show({ back: true, still: !!e.hasUAVisualTransition }); // the phone already moved the picture: no second movement
      if (trail.length < was) focusAgain(openers[trail.length]);
      next?.();
    });
    const left = history.state?.trail?.length;
    if (left) steps(left);
  },
  // Opens a view { type, …plain values }; `keep` is remembered with the view it leaves (its scroll position).
  // A view that is open already is gone back to, so tapping to and fro does not pile up steps, and two quick taps open one.
  open(view, keep) {
    if (busy) { busy.next = () => nav.open(view, keep); return; }
    const at = trail.findLastIndex((v, i) => v.type === view.type && (v.shop === view.shop || i === trail.length - 1));
    if (at >= 0) {
      const update = () => { if (Object.keys(view).some(k => view[k] !== trail[at][k])) { nav.keep(view); show({ changed: true }); } };
      return at === trail.length - 1 ? update() : steps(trail.length - 1 - at, update);
    }
    nav.keep(keep);
    openers[trail.length] = tapped;
    trail = [...trail, view];
    write('pushState');
    show({});
  },
  keep(values) { // changes what the current step remembers
    if (!trail.length) return;
    trail = [...trail.slice(0, -1), { ...trail.at(-1), ...values }];
    write('replaceState');
  },
  back() { if (trail.length && !busy) steps(1); },
  // Closes everything over the last view that is a page of its own ({ page: true }), or over home.
  home() { const n = trail.length - 1 - trail.findLastIndex(v => v.page); if (n && !busy) steps(n); },
};
function focusAgain(el) {
  if (el && !el.isConnected) { const name = nameOf(el); el = name ? document.querySelector(name) : null; } // redrawn since
  el?.focus({ preventScroll: true });
}
document.addEventListener('click', e => { if (e.target.closest?.('[data-back]')) nav.back(); else if (e.target.closest?.('[data-home]')) nav.home(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') nav.back(); });
