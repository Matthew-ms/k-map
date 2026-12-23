import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, boundsAt, inBounds, areaName } from '../geo.js';

const NAMBA = { lat: 34.6695, lng: 135.5015 };
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

test('distance: a degree of latitude, Namba to Umeda, and the same spot', () => {
  near(distance({ lat: 34, lng: 135 }, { lat: 35, lng: 135 }), 111195, 1);
  near(distance(NAMBA, { lat: 34.7025, lng: 135.4959 }), 3705, 10);
  assert.equal(distance(NAMBA, NAMBA), 0);
});

// Figures from Leaflet's own getBounds(), read in the browser; scripts/check-ui.js compares the two again on every run.
test('area: what a 359 × 676 px map shows around Namba at zoom 15', () => {
  const b = boundsAt(NAMBA, 15, { x: 359, y: 676 });
  near(b.east - b.west, 359 / (256 * 2 ** 15) * 360, 1e-9);
  near((b.north - b.south) / (b.east - b.west), 676 / 359 * Math.cos(NAMBA.lat * Math.PI / 180), 1e-4);
  assert.ok(inBounds(b, NAMBA));
  assert.ok(!inBounds(b, { lat: b.north + 1e-6, lng: NAMBA.lng }));
  assert.ok(!inBounds(b, { lat: NAMBA.lat, lng: b.west - 1e-6 }));
  const closer = boundsAt(NAMBA, 16, { x: 359, y: 676 });
  near((b.east - b.west) / (closer.east - closer.west), 2, 1e-9);
});

test('area name: city + ward, county + town, city, ward, town; the traps', () => {
  for (const [address, name] of [
    ['大阪府 大阪市 中央区難波 ３丁目 １−１', '大阪市中央区'], ['神奈川県横浜市保土ケ谷区星川1-1', '横浜市保土ケ谷区'],
    ['三重県四日市市諏訪栄町7-1', '四日市市'], ['石川県野々市市本町1-1', '野々市市'], ['広島県廿日市市駅前1-1', '廿日市市'],
    ['千葉県市川市市川1-4-10', '市川市'], ['千葉県市原市五井1-1', '市原市'],
    ['東京都 東村山 市栄町2-3', '東村山市'], ['東京都武蔵村山市本町1-1', '武蔵村山市'], ['栃木県宇都宮市池上町3-11', '宇都宮市'],
    ['東京都新宿区市谷田町1-1', '新宿区'], ['京都府京都市下京区東塩小路町849', '京都市下京区'],
    ['福島県郡山市駅前2-1', '郡山市'], ['奈良県大和郡山市南郡山町1', '大和郡山市'],
    ['福岡県糟屋郡粕屋町1-1', '糟屋郡粕屋町'], ['群馬県佐波郡玉村町下新田1', '佐波郡玉村町'], ['北海道余市郡余市町黒川町1', '余市郡余市町'],
    ['沖縄県北谷町美浜1-1', '北谷町'], ['', null], [null, null], ['1-2-3', null],
  ]) assert.equal(areaName(address), name, address);
});
