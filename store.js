// What is saved on the phone. Names and shapes are fixed (docs/ui-functions.md, section 3): people already have these.
// Nothing is ever deleted, and storage that throws (private mode) only means nothing is remembered.
//   kmap.lang      the language, plain text
//   kmap.identity  { count, customer }; older: { party, customer }
//   kmap.plan      { date, start, mode, blocks, freeKey, shopId }
//   kmap.view      { center: { lat, lng }, zoom }
//   kmap.sheet     share of the screen height, 0.25–0.78
//   kmap.theme     teal / violet / pink / gray, plain text; read in index.html before the first paint, anything else is blue
//   kmap.seen      true once the first-start sheet was closed
import { jst } from './price.js';

const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const setText = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const set = (k, v) => setText(k, JSON.stringify(v));

// Nothing saved at all: ask before anything is saved. Storage that throws says no, or the sheet would come back every time.
export const firstStart = () => { try { return ['lang', 'identity', 'plan', 'view', 'sheet', 'theme', 'seen'].every(k => localStorage.getItem(`kmap.${k}`) === null); } catch { return false; } };
export const saveSeen = () => set('kmap.seen', true);
export const saveTheme = name => setText('kmap.theme', name);
export const loadLang = () => { try { return localStorage.getItem('kmap.lang'); } catch { return null; } };
export const saveLang = l => setText('kmap.lang', l);

export function loadMe(types) {
  const me = { count: 1, customer: 'student_member' }, saved = get('kmap.identity') ?? {};
  if (saved.party && !saved.count) saved.count = saved.party === 'group' ? 2 : 1; // older saved format
  if (saved.count >= 1) me.count = saved.count;
  if (types.includes(saved.customer)) me.customer = saved.customer;
  return me;
}
export const saveMe = me => set('kmap.identity', me);

const HALF_MS = 30 * 60e3;
const pad = n => String(n).padStart(2, '0');
export const nowParts = (d = new Date()) => { const j = jst(d); return { date: j.ymd, start: `${pad(Math.floor(j.min / 60))}:${pad(j.min % 60)}` }; };
export function loadPlan() {
  const plan = { date: null, start: null, mode: 'time', blocks: 4, freeKey: null, shopId: null, ...get('kmap.plan') };
  if (!plan.date || plan.date < jst(new Date()).ymd) Object.assign(plan, nowParts(new Date(Math.ceil((Date.now() + 1) / HALF_MS) * HALF_MS))); // next half hour
  return plan;
}
export const savePlan = plan => set('kmap.plan', plan);

export const loadView = () => get('kmap.view');
export const saveView = v => set('kmap.view', v);
export const loadSheet = () => get('kmap.sheet');
export const saveSheet = f => set('kmap.sheet', f);
