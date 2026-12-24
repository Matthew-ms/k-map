import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

// Runs sw.js with stand-ins for the network and the saved copies.
const code = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
async function ask(network, kept, url = 'https://x.test/data/shops.json', redirect = 'follow') {
  const on = {}, puts = [];
  const caches = { open: async () => ({ put: async r => puts.push(r.url ?? r) }), match: async () => kept };
  new Function('self', 'caches', 'fetch', code)({ addEventListener: (k, f) => (on[k] = f), location: { origin: 'https://x.test' } }, caches, network);
  let answer;
  on.fetch({ request: { method: 'GET', url, redirect }, respondWith: p => (answer = p) });
  const res = await Promise.resolve(answer).catch(() => undefined);
  await new Promise(r => setTimeout(r));
  return { body: res && await res.text(), puts };
}

test('offline worker: a good answer is used and saved', async () => {
  assert.deepEqual(await ask(async () => new Response('new'), new Response('old')), { body: 'new', puts: ['https://x.test/data/shops.json'] });
});
test('offline worker: asks the server again for our own files, and saves them without their version', async () => {
  const asked = [];
  const { puts } = await ask(async (r, o) => { asked.push([r.url ?? r, o?.cache]); return new Response('new'); }, undefined, 'https://x.test/app.js?v=18');
  assert.deepEqual([asked, puts], [[['https://x.test/app.js?v=18', 'no-cache']], ['https://x.test/app.js']]);
});
test('offline worker: a page that moved (/next → /next/) goes back to the browser as it is; browsers refuse one the worker followed', async () => {
  const asked = [], moved = { ok: false, type: 'opaqueredirect', text: async () => 'moved' };
  assert.deepEqual(await ask(async (r, o) => { asked.push(o.redirect); return moved; }, new Response('old'), 'https://x.test/next', 'manual'), { body: 'moved', puts: [] });
  assert.deepEqual(asked, ['manual']);
});
test('a new version: one number in sw.js and for every script and style of index.html', async () => {
  const root = new URL('../', import.meta.url), page = await readFile(new URL('index.html', root), 'utf8'), v = code.match(/kmap-v(\d+)/)[1];
  const own = (await readdir(root)).filter(f => /\.(js|css)$/.test(f) && f !== 'sw.js');
  assert.deepEqual(own.filter(f => !page.includes(`${f}?v=${v}"`)), []);
  assert.deepEqual(new Set([...page.matchAll(/\?v=(\d+)/g)].map(m => m[1])), new Set([v]));
});
test('offline worker: no connection or an error page gives the saved copy, and saves nothing', async () => {
  assert.deepEqual(await ask(async () => { throw new Error('offline'); }, new Response('old')), { body: 'old', puts: [] });
  assert.deepEqual(await ask(async () => new Response('gone', { status: 404 }), new Response('old')), { body: 'old', puts: [] });
  assert.deepEqual(await ask(async () => new Response('gone', { status: 404 })), { body: 'gone', puts: [] }); // nothing saved: the app sees the 404
});
test('offline worker: the map library comes from the saved copy first, even when its server hangs', { timeout: 2000 }, async () => {
  const cdn = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
  assert.deepEqual(await ask(() => new Promise(() => {}), new Response('old'), cdn), { body: 'old', puts: [] });
  assert.deepEqual(await ask(async () => new Response('new'), undefined, cdn), { body: 'new', puts: [cdn] });
});
test('offline worker: keeps every file of the app and of the map library', async () => {
  const root = new URL('../', import.meta.url), page = await readFile(new URL('index.html', root), 'utf8'), shell = code.match(/SHELL = \[([\s\S]*?)\]/)[1];
  const cdn = [...page.matchAll(/\$\{CDN\}([^`]+)/g)].map(m => `https://cdnjs.cloudflare.com/ajax/libs/${m[1]}`), own = (await readdir(root)).filter(f => /\.(js|css|html|webmanifest)$/.test(f) && f !== 'sw.js');
  assert.ok(cdn.length === 4 && own.length > 8);
  assert.deepEqual([...cdn, ...own].filter(f => !shell.includes(`'${f}'`)), []);
});
