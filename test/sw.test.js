import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Runs sw.js with stand-ins for the network and the saved copies.
const code = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
async function ask(network, kept) {
  const on = {}, puts = [];
  const caches = { open: async () => ({ put: async r => puts.push(r.url) }), match: async () => kept };
  new Function('self', 'caches', 'fetch', code)({ addEventListener: (k, f) => (on[k] = f) }, caches, network);
  let answer;
  on.fetch({ request: { method: 'GET', url: 'https://x.test/data/shops.json' }, respondWith: p => (answer = p) });
  const res = await Promise.resolve(answer).catch(() => undefined);
  await new Promise(r => setTimeout(r));
  return { body: res && await res.text(), puts };
}

test('offline worker: a good answer is used and saved', async () => {
  assert.deepEqual(await ask(async () => new Response('new'), new Response('old')), { body: 'new', puts: ['https://x.test/data/shops.json'] });
});
test('offline worker: no connection or an error page gives the saved copy, and saves nothing', async () => {
  assert.deepEqual(await ask(async () => { throw new Error('offline'); }, new Response('old')), { body: 'old', puts: [] });
  assert.deepEqual(await ask(async () => new Response('gone', { status: 404 }), new Response('old')), { body: 'old', puts: [] });
  assert.deepEqual(await ask(async () => new Response('gone', { status: 404 })), { body: 'gone', puts: [] }); // nothing saved: the app sees the 404
});
