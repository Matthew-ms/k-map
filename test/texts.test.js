import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

globalThis.document = { documentElement: {} }; // i18n.js sets the page's language when it loads
const { DICT, setLang, t } = await import('../i18n.js');
const ROOT = new URL('../', import.meta.url);
const appFiles = (await readdir(ROOT)).filter(f => f.endsWith('.js') && !['i18n.js', 'sw.js'].includes(f));
const source = (await Promise.all(appFiles.map(f => readFile(new URL(f, ROOT), 'utf8')))).join('\n');
const JAPANESE_IN_CHINESE = ['ジャンカラ', 'ビッグエコー', 'まねきねこ', 'カラオケ館']; // chain names stay Japanese there

// Counts a text in any quoted string, so texts reached through a table (CUSTOMER_JA, BRAND_NAMES) count too.
test('texts: every translated text is still used by the app', () => {
  const unused = Object.keys({ ...DICT.en, ...DICT['zh-Hant'] }).filter(k => !source.includes(`'${k.replaceAll('\n', '\\n')}'`));
  assert.deepEqual(unused, []);
});

// shortcut: sees only t('…') with a plain text; add a rule here when a text is chosen inside the brackets.
test("texts: every t('…') has an English and a Chinese text", () => {
  const used = [...new Set([...source.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replaceAll('\\n', '\n')))];
  assert.ok(used.length > 100, `only ${used.length} texts found`);
  for (const lang of ['en', 'zh-Hant']) assert.deepEqual(used.filter(k => !(k in DICT[lang])), [], lang);
});

test('texts: both languages hold the same texts, but for the chain names', () => {
  const en = Object.keys(DICT.en), zh = Object.keys(DICT['zh-Hant']);
  assert.deepEqual(en.filter(k => !zh.includes(k)).sort(), [...JAPANESE_IN_CHINESE].sort());
  assert.deepEqual(zh.filter(k => !en.includes(k)), []);
});

test('texts: one shop and one person are singular in English', () => {
  setLang('en');
  assert.deepEqual([1, 2, 11, 21].map(n => t('{n}店', { n })), ['1 shop', '2 shops', '11 shops', '21 shops']);
  assert.deepEqual([1, 11].map(n => t('{n}名・{type}', { n, type: 'General' })), ['1 person · General', '11 ppl · General']);
  assert.equal(t('地図 {n}店', { n: 1 }), 'Map, 1 shop');
  setLang('ja');
});
