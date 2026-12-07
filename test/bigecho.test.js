import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayTokens, dateRanges, parseShopPage } from '../crawler/bigecho.js';

const page = (h4, firstRow, dayCols, rows) => `<div class="shop-detail"><div class="price"><h3>お一人様30分料金</h3><h4>${h4}</h4>
  <table><thead><tr><td>${firstRow}</td></tr></thead><tbody><tr><td></td>${dayCols.map(d => `<td>${d}</td>`).join('')}</tr>
  ${rows.map(([th, ...tds]) => `<tr><th>${th}</th>${tds.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;

test('Big Echo day labels with a 平日 / 週末 word in front', () => {
  assert.deepEqual([...dayTokens('週末（土・日・祝日）')].sort(), ['sat', 'sun', 'hol'].sort());
  assert.deepEqual([...dayTokens('【週末】土・日・祝')].sort(), ['sat', 'sun', 'hol'].sort());
  assert.deepEqual([...dayTokens('平日（月～金・祝前日）')].sort(), ['mon', 'tue', 'wed', 'thu', 'fri', 'eve'].sort());
  assert.deepEqual([...dayTokens('【平日】月〜金・祝前')].sort(), ['mon', 'tue', 'wed', 'thu', 'fri', 'eve'].sort());
  assert.deepEqual([...dayTokens('平日')].sort(), ['mon', 'tue', 'wed', 'thu', 'fri'].sort()); // a lone 平日 still means Mon–Fri
  assert.equal(dayTokens('週末'), null); // which days a lone 週末 means is not written: not a day label
});

test('Big Echo: time range in the table\'s first row (甲府駅南店 layout)', () => {
  const html = page('昼【30分料金】', '【OPEN～18:00】1ドリンクオーダー制', ['月～金・祝前日', '土・日・祝日'], [['一般', '200円', '300円']]);
  const { prices, skipped } = parseShopPage(html, '10:00-5:00');
  assert.deepEqual(skipped, []);
  assert.deepEqual(prices.map(p => [p.plan, p.customer, p.slot, p.yen]), [['30min', 'general', '10:00-18:00', 200], ['30min', 'general', '10:00-18:00', 300]]);
});

test('Big Echo: rows that don\'t fit the day columns are reported, not silently dropped', () => {
  const html = page('30分料金 OPEN〜18:00', 'ドリンクバー付', ['月～金', '何でもない日'], [['一般', '200円', '300円']]);
  const { prices, skipped } = parseShopPage(html, '10:00-5:00');
  assert.equal(prices.length, 0);
  assert.deepEqual(skipped, ['30分料金 OPEN〜18:00（列の数が合わない行 1）']);
});

test('Big Echo: a drink rule in the heading counts (鹿児島新栄店 layout); conditional prices are skipped', () => {
  const both = page('昼30分料金(1ドリンクオーダー制)', '10:00～18:00', ['月～金', '土・日・祝日'], [['一般', '200円', '300円']])
    + page('昼30分料金(ドリンクバー付き)', '10:00～18:00', ['月～金', '土・日・祝日'], [['一般', '250円', '350円']]);
  assert.deepEqual(parseShopPage(both, '10:00-5:00').prices.map(p => [p.yen, p.drinks_included]), [[200, false], [300, false], [250, true], [350, true]]);
  const pass = parseShopPage(page('30分料金 OPEN〜17:59 (学生パスポート利用時)', 'ドリンクバー付', ['月～金', '土・日・祝日'], [['学割', '168円', '288円']]), '10:00-5:00');
  assert.deepEqual([pass.prices.length, pass.skipped], [0, ['30分料金 OPEN〜17:59 (学生パスポート利用時)（条件付きの料金）']]);
});

test('Big Echo: an entry window in the first row is not a slot, and a 2-hour plan is not a 30-minute price (京成大久保駅前店)', () => {
  const html = page('2時間ドリンクバー付：おはカラプラン', '2時間ドリンクバー付：平日 受付時間10：00～11：59', ['月～金'], [['会員', '600円']]);
  assert.equal(parseShopPage(html, '10:00-5:00').prices.length, 0);
});

test('Big Echo: limited plans under a 30分 section are not 30-minute prices (淀屋橋駅前店, 千早店)', () => {
  const html = (h4, firstRow) => page(h4, firstRow, ['月～金', '土・日・祝日'], [['学割', '550円', '990円']]).replace('お一人様30分料金', '30分料金（税込）');
  const limited = parseShopPage(html('OPEN～20:00 【月～木限定】ハッピーアワー飲み放題', '20時までのご入室で2時間'), '10:00-5:00');
  assert.deepEqual([limited.prices.length, limited.skipped], [0, ['OPEN~20:00 【月~木限定】ハッピーアワー飲み放題（条件付きの料金）']]);
  // No time in the heading: the first row's time is only trusted for a 30分 table, not for a plan like this one.
  assert.equal(parseShopPage(html('学生限定プラン', 'OPEN～22:00まで※小中学生は18時まで'), '10:00-5:00').prices.length, 0);
});

test('Big Echo: days in the heading, columns by drink plan (武蔵新城店, 札幌山鼻店 layouts)', () => {
  const table = (h4, firstRow, cols, rows) => `<h4>${h4}</h4><table><thead><tr><td>${firstRow}</td></tr></thead><tbody>
    <tr><td></td>${cols.map(c => `<td>${c}</td>`).join('')}</tr>${rows.map(([th, ...tds]) => `<tr><th>${th}</th>${tds.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const html = `<div class="shop-detail"><div class="price"><h3>お一人様30分室料</h3>
    ${table('月〜金', 'OPEN〜18:00', ['1ドリンクオーダー制', 'ドリンクバー付'], [['一般', '170円', '270円']])}
    ${table('18:00~CLOSE(土・日・祝前日)', '', ['1ドリンクオーダー制', 'ドリンクバー付き'], [['学割', '-', '385円']])}
    ${table('土・日・祝日', 'OPEN〜18:00', ['ドリンクバー付'], [['一般', '410円']])}</div></div>`;
  const { prices, skipped } = parseShopPage(html, '10:00-5:00');
  assert.deepEqual(skipped, []);
  assert.deepEqual(prices.map(p => [p.customer, p.slot, p.day, p.yen ?? p.text, p.drinks_included]), [
    ['general', '10:00-18:00', 'weekday', 170, false], ['general', '10:00-18:00', 'weekday', 270, true],
    ['student', '18:00-05:00', 'sun+sat+eve', '-', false], ['student', '18:00-05:00', 'sun+sat+eve', 385, true],
    ['general', '10:00-18:00', 'sun+sat+hol', 410, true],
  ]);
  assert.equal(prices[0].weekday_days, 'mon+tue+wed+thu+fri'); // a lone 月〜金 table has no Saturday price
});

test('Big Echo: every spelling of the one-drink rule, and who the notes spare from it (高知中央公園店, 天神西通り店, 阪急東通り店)', () => {
  const read = (firstRow, note) => parseShopPage(page('30分料金 OPEN〜18:00', firstRow, ['月～金', '土・日・祝日'],
    [['学割', '100円', '150円'], ['シニア', '120円', '170円'], ['会員', '150円', '200円'], ['一般', '200円', '250円']]).replace('</tbody>', `<tr><td>${note}</td></tr></tbody>`), '10:00-5:00')
    .prices.filter(p => p.day === 'weekday').map(p => [p.customer, p.drinks_included]);
  for (const rule of ['ワンドリンクオーダー制', 'ワンオーダー制', '1オーダー制', '1ドリンクオーダー制']) {
    assert.deepEqual(read(rule, ''), [['student', false], ['senior', false], ['member', false], ['general', false]], rule);
  }
  assert.deepEqual(read('ワンドリンクオーダー制', '・学生会員様、シニア会員様はワンドリンク不要。ドリンクバー付となっております。'),
    [['student', true], ['senior', true], ['member', false], ['general', false]]);
  assert.deepEqual(read('', '※一般のお客様はワンドリンクオーダー制となります。'), [['student', true], ['senior', true], ['member', true], ['general', false]]);
  assert.deepEqual(read('ドリンクバー付', '※ワンドリンク不要'), [['student', true], ['senior', true], ['member', true], ['general', true]]);
});

test('Big Echo: a pack named only in the first row is a pack, not a 30-minute price (白河店)', () => {
  const html = page('OPEN〜18:00', 'ドリンクバー付', ['月〜金・祝前日', '土・日・祝日'], [['学割', '160円', '210円']])
    + page('OPEN〜18:00', 'ドリンクバー付き３Hパック', ['土・日・祝日'], [['学割', '1,160円']])
    + page('OPEN〜18:00', 'ドリンクバー付き5Hパック', ['土・日・祝日'], [['学割', '2,000円']]);
  assert.deepEqual(parseShopPage(html, '10:00-5:00').prices.map(p => [p.plan, p.name, p.day, p.yen]), [
    ['30min', '30分', 'weekday', 160], ['30min', '30分', 'sun+sat+hol', 210],
    ['pack', '3時間パック', 'sun+sat+hol', 1160], ['pack', '5時間パック', 'sun+sat+hol', 2000]]);
});

test('Big Echo: a ドリンクバー付 table includes drinks despite the footnote explaining 1ドリンクオーダー制 (国際通り店)', () => {
  const read = (firstRow, note) => parseShopPage(page('18:00〜CLOSE', firstRow, ['日～木・祝日', '金・土・祝前日'], [['会員', '460円', '550円'], ['一般', '550円', '680円']])
    .replace('</tbody>', `<tr><td>${note}</td></tr></tbody>`), '10:00-5:00').prices.filter(p => p.day === 'weekday').map(p => [p.customer, p.drinks_included]);
  const footnote = '※1ドリンクオーダー制とは、室料とは別料金でお一人様一品以上のドリンクのご注文をいただく制度です。';
  assert.deepEqual(read('ドリンクバー付', footnote), [['member', true], ['general', true]]);
  assert.deepEqual(read('1ドリンクオーダー制', footnote), [['member', false], ['general', false]]);
  // only 一般 orders one (阪急東通り店 夕方フリータイム)
  assert.deepEqual(read('ドリンクバー付', '※一般のお客様はワンドリンクオーダー制となります。'), [['member', true], ['general', false]]);
});

const fixture = n => readFileSync(new URL(`./fixtures/bigecho-${n}.html`, import.meta.url), 'utf8');
const yen = (prices, q) => prices.filter(p => Object.entries(q).every(([k, v]) => p[k] === v)).map(p => p.yen);

test('year-end tables with date columns: each column\'s prices carry its dates (戸田公園五差路店, 2026-12)', () => {
  const r = parseShopPage(fixture(5087), '10:00-5:00', '2026-12-07');
  const day30 = r.prices.filter(p => p.plan === '30min' && p.slot === '10:00-18:00' && p.customer === 'general' && p.party === 'group');
  assert.deepEqual(day30.map(p => [p.yen, p.dates.join(',')]).slice(0, 2), [
    [400, '2026-12-01~2026-12-04,2026-12-06~2026-12-11'],
    [450, '2026-12-05~2026-12-05,2026-12-13~2026-12-17'],
  ]);
  assert.ok(day30.some(p => p.dates.includes('2027-01-01~2027-01-03'))); // across the new year
  assert.ok(r.prices.every(p => p.dates && !/12\/1|1\/3/.test(p.name))); // the 【12/1(火)~1/3(日)】 prefix is not part of a name
  assert.deepEqual(yen(r.prices, { name: '朝フリータイム 土・日・祝日は9:00から', customer: 'general' }), [2100, 2900]);
  assert.equal(r.prices.find(p => p.plan === 'free_time' && p.period === '朝').last_entry, '12:30'); // from the table's first row
  assert.equal(r.special_period, undefined);
});

test('"11/27~1/4迄特別料金 詳細は店員に" with emptied tables: no prices, the period is kept (京成大久保駅前店, 2026-12)', () => {
  const r = parseShopPage(fixture(5211), '10:00-5:00', '2026-12-07');
  assert.equal(r.prices.length, 0);
  assert.deepEqual([r.special_period.from, r.special_period.to], ['2026-11-27', '2027-01-04']);
  assert.match(r.special_period.text, /特別料金/);
});

test('a notice "12/24~12/25は特別料金" over normal tables: those prices hold only outside the period', () => {
  const r = parseShopPage(page('OPEN〜18:00（12/24~12/25は特別料金となります）', '1ドリンクオーダー制', ['月～金', '土・日・祝日'], [['一般', '400円', '500円']]), '10:00-5:00', '2026-12-07');
  assert.deepEqual(r.prices.map(p => p.yen), [400, 500]);
  assert.ok(r.prices.every(p => p.dates.join() === '~2026-12-23,2026-12-26~'));
});

test('the period notice in the shop info, outside the price tab (恵比寿南店, 2026-12)', () => {
  const r = parseShopPage(fixture(5175), '10:00-5:00', '2026-12-07');
  assert.deepEqual([r.special_period.from, r.special_period.to], ['2026-11-27', '2027-01-11']);
});

test('a year-end table the reader can\'t place: no prices at all, not the normal tables beside it (銀座数寄屋橋店 layout)', () => {
  const html = page('【昼30分】OPEN〜18:00', '1ドリンクオーダー制', ['月～金', '土・日・祝日'], [['一般', '400円', '500円']])
    + page('【昼30分】年末料金①', '1ドリンクオーダー制', ['12/5ほか'], [['一般', '600円']]);
  const r = parseShopPage(html, '10:00-5:00', '2026-12-07');
  assert.equal(r.prices.length, 0);
  assert.equal(r.seasonal, true);
  assert.equal(parseShopPage(page('【昼30分】OPEN〜18:00', '1ドリンクオーダー制', ['月～金', '土・日・祝日'], [['一般', '400円', '500円']]), '10:00-5:00').seasonal, false);
});

test('date labels: "12/1~12/4・12/6~12/11", "12/12" and day labels stay apart', () => {
  assert.deepEqual(dateRanges('12/1~12/4・12/6~12/11', '2026-12-07'), ['2026-12-01~2026-12-04', '2026-12-06~2026-12-11']);
  assert.deepEqual(dateRanges('12/31(木)・1/1~1/3', '2026-12-07'), ['2026-12-31~2026-12-31', '2027-01-01~2027-01-03']);
  assert.equal(dateRanges('土・日・祝日', '2026-12-07'), null);
  assert.equal(dateRanges('12/5 ほか', '2026-12-07'), null);
});

test('period notices in other wordings: 年末料金, 年末年始料金, 特別料金期間 before the dates (神田南口, 瑞江, 池袋西口)', () => {
  const read = notice => parseShopPage(`<div class="shop-detail"><dd>${notice}</dd><div class="price"></div></div>`, '10:00-5:00', '2026-12-07').special_period;
  assert.deepEqual(read('★年末料金のお知らせ★ 2026年11月27日~2027年1月4日の期間は、年末料金でのご案内となります。'), { from: '2026-11-27', to: '2027-01-04', text: read('★年末料金のお知らせ★ 2026年11月27日~2027年1月4日の期間は、年末料金でのご案内となります。').text });
  assert.equal(read('店舗からのお知らせ 2026年12月4日~2027年1月3日まで年末年始料金となります。').from, '2026-12-04');
  assert.equal(read('<style>.n-date{font-size:21px}</style>期間限定 特別料金期間のお知らせ 2026年11月27日(金) ~ 2027年1月3日(日)').to, '2027-01-03');
  assert.equal(read('※ゴールデンウィーク・お盆・年末年始などの特別期間は料金が異なる場合がございます。'), undefined); // boilerplate, no dates
  assert.equal(read('2026年4月1日~2026年4月30日 新機種導入キャンペーン'), undefined); // dates without a price word
  assert.equal(read('お得なコースも御座います。 11月27日から1月3日まで料金変更致します。').to, '2027-01-03'); // 五井駅前店
});

test('a skipped table with dates in its own rows counts as year-end (呉駅前店: "月〜金 12/7~12/11 | 土・日 12/12~12/31")', () => {
  const html = page('OPEN〜18:00', '昼30分 ドリンクバー無料', ['月〜金 12/7~12/11', '土・日 12/12~12/31'], [['一般', '400円', '500円']])
    + page('18:00〜CLOSE', '1ドリンクオーダー制', ['月～木', '金・土・日・祝日'], [['一般', '450円', '550円']]);
  const r = parseShopPage(html, '10:00-5:00', '2026-12-07');
  assert.deepEqual([r.seasonal, r.prices.length], [true, 0]);
  // The standard line about busy seasons in a skipped table's notes is not a dated table (日立店)
  const std = page('OPEN〜18:00', '1ドリンクオーダー制', ['月～木', '何でもない日'], [['一般', '400円', '500円']]).replace('</tbody>', '<tr><td>※ゴールデンウィークや年末年始などの繁忙期は料金が異なります</td></tr></tbody>')
    + page('18:00〜CLOSE', '1ドリンクオーダー制', ['月～木', '金・土・日・祝日'], [['一般', '450円', '550円']]);
  assert.equal(parseShopPage(std, '10:00-5:00', '2026-12-07').seasonal, false);
});
