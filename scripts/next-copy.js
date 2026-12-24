// Writes next/: a copy of the app to try on the phone at …/k-map/next/ while the normal app stays as it is.
//   node scripts/next-copy.js [folder]      # default: next/ in this folder
// It reads the normal app's data (../data/), and has no offline worker (its clean-up would delete the normal app's saved
// copy) and no manifest. It shares the saved settings with the normal app: same address, same storage.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = resolve(process.argv[2] ?? join(ROOT, 'next'));
const FILES = ['ui.js', 'price.js', 'store.js', 'geo.js', 'i18n.js', 'style.css', 'icon.svg'];
// Every text must be there exactly once: stops instead of writing a copy that is half right.
async function changed(file, changes) {
  let text = (await readFile(join(ROOT, file), 'utf8')).replaceAll('\r\n', '\n');
  for (const [from, to] of changes) {
    if (text.split(from).length !== 2) throw new Error(`${file}: expected once: ${from}`);
    text = text.replace(from, () => to);
  }
  return text;
}
const app = await changed('app.js', [["'data/shops.json'", "'../data/shops.json'"], ["'data/holidays.json'", "'../data/holidays.json'"]]);
const worker = (await readFile(join(ROOT, 'index.html'), 'utf8')).replaceAll('\r\n', '\n').match(/  <script>if \('serviceWorker'[\s\S]*?<\/script>\n/)?.[0] ?? 'the script that starts the offline worker';
const page = await changed('index.html', [['<title>K-map</title>', '<title>K-map next</title>'], ['  <link rel="manifest" href="manifest.webmanifest">\n', ''],
  ['href="icons/', 'href="../icons/'], ['content="K-map"', 'content="K-map next"'], [worker, '']]);
if (/serviceWorker|manifest/.test(page + app)) throw new Error('the offline worker or the manifest is still in the copy');

await mkdir(out, { recursive: true });
await writeFile(join(out, 'index.html'), page);
await writeFile(join(out, 'app.js'), app);
for (const f of FILES) await cp(join(ROOT, f), join(out, f));
console.log(`${out}: ${FILES.length + 2} files`);
