import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeImages } from '../crawler/karaokekan.js';
import { outsidePeriod } from '../crawler/common.js';
import { pricesOn } from '../price.js';

const U = n => `https://karaokekan.net/shop2price/image/17/${n}`;
const typed = { [U(0)]: 'sheetA', [U(3)]: 'sheetB' };
const notices = { notice1204: { from: '2026-12-04', to: '2027-01-03' }, notice1127: { from: '2026-11-27', to: '2027-01-11' }, zero: { none: 'カラ館ゼロ' } };

test('Karaoke-kan 17 (2026-12-17): a year-end notice in place of the sheets gives the period, no warning', () => {
  const r = judgeImages([{ url: U(1), sha: 'notice1204' }, { url: U(4), sha: 'notice1204' }, { url: U(7), sha: 'zero' }], typed, notices);
  assert.deepEqual(r.changes, []); // hidden sheets are expected while a notice shows
  assert.deepEqual([r.period.from, r.period.to], ['2026-12-04', '2027-01-03']);
});

test('Karaoke-kan images: unchanged, renumbered, changed, new and gone', () => {
  assert.deepEqual(judgeImages([{ url: U(0), sha: 'sheetA' }, { url: U(3), sha: 'sheetB' }], typed, notices), { changes: [], period: null });
  assert.deepEqual(judgeImages([{ url: U(1), sha: 'sheetA' }, { url: U(4), sha: 'sheetB' }], typed, notices).changes, []); // only renumbered
  assert.deepEqual(judgeImages([{ url: U(0), sha: 'sheetA2' }, { url: U(3), sha: 'sheetB' }], typed, notices).changes, [`changed ${U(0)}`]); // 222
  assert.deepEqual(judgeImages([{ url: U(0), sha: 'sheetA' }, { url: U(5), sha: 'what' }], typed, notices).changes, [`new ${U(5)} (sha1 what)`, `gone ${U(3)}`]);
  assert.deepEqual(judgeImages([{ url: U(0), sha: null }], { [U(0)]: 'sheetA' }, notices).changes, [`unreadable ${U(0)}`]);
  // Two notices that disagree: no period, a warning
  const r = judgeImages([{ url: U(1), sha: 'notice1204' }, { url: U(4), sha: 'notice1127' }], typed, notices);
  assert.equal(r.period, null);
  assert.match(r.changes.join(), /different periods/);
});

test('typed prices hold before and after the period, not during it', () => {
  const rows = outsidePeriod([{ yen: 300 }, { yen: 500, dates: ['2026-12-20~'] }], { from: '2026-12-04', to: '2027-01-03' });
  assert.deepEqual(rows[0].dates, ['~2026-12-03', '2027-01-04~']);
  assert.deepEqual(rows[1].dates, ['2026-12-20~']); // already dated rows keep their dates
  assert.equal(pricesOn([rows[0]], '2026-12-03').length, 1);
  assert.equal(pricesOn([rows[0]], '2026-12-04').length, 0);
  assert.equal(pricesOn([rows[0]], '2027-01-03').length, 0);
  assert.equal(pricesOn([rows[0]], '2027-01-04').length, 1);
});
