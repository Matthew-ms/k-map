// Shared by screenshot.js and check-ui.js: Playwright's Chromium and a small server for this folder.
// Needs Playwright with Chromium: preinstalled in cloud sessions; locally `npm i --no-save playwright` and
// `npx playwright install chromium`.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;

let playwright;
try { playwright = createRequire(import.meta.url)('playwright'); } catch {
  console.error('Playwright not found: npm i --no-save playwright && npx playwright install chromium');
  process.exit(2);
}
export const { devices } = playwright;
// Cloud sessions reach the internet only through their proxy, which Chromium doesn't pick up by itself.
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' };
export const launch = () => playwright.chromium.launch(proxy ? { proxy } : {});

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Serves this folder on a free port (no dependency); the app is plain files.
// swap: { served path: file sent instead }; patch: [served path, text, text sent instead].
export async function serve({ swap = {}, patch } = {}) {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1);
    if (!path || path.endsWith('/')) path += 'index.html';
    const file = join(ROOT, swap[path] ?? path);
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    let body;
    try { body = await readFile(file); } catch { return res.writeHead(404).end(); } // read first: headers can only be sent once
    if (patch?.[0] === path) body = body.toString().replaceAll('\r\n', '\n').replace(patch[1], () => patch[2]);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}
