// Distance, the searched area and its name, without the map library: they must work when Leaflet does not load.

const RAD = Math.PI / 180, EARTH = 6371000; // the radius Leaflet uses, so walking times stay the same
// Straight-line distance in metres between two { lat, lng }.
export function distance(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lng - a.lng) * RAD / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.sqrt(h));
}

// The area a map of `size` { x, y } px shows around `center` at `zoom` (web map tiles: the world is 256 px wide at zoom 0).
export function boundsAt(center, zoom, size) {
  const world = 256 * 2 ** zoom, dLng = size.x / 2 / world * 360;
  const y = Math.asinh(Math.tan(center.lat * RAD)), dy = size.y / 2 / world * 2 * Math.PI;
  const lat = v => Math.atan(Math.sinh(v)) / RAD;
  return { south: lat(y - dy), north: lat(y + dy), west: center.lng - dLng, east: center.lng + dLng };
}
export const inBounds = (b, s) => s.lat >= b.south && s.lat <= b.north && s.lng >= b.west && s.lng <= b.east;

// "大阪府 大阪市 中央区難波…" → 大阪市中央区: city + ward, county + town, city, ward, or town. null when there is none.
// 市 inside a name (四日市市, 野々市市, 廿日市市) is listed: by rule alone, 市川市市川 would run on past 市川市.
const COUNTY = /^.{1,4}?郡(?!市|山市|上市).+?[町村](?![町村])/;
const CITY = /^(?:四日市市|野々市市|廿日市市|[^区]+?市)(?:[^0-9０-９町丁]{1,4}?区)?/;
const REST = /^(?:[^市町村]{1,5}?区|.{1,6}?[町村])/;
export function areaName(address) {
  const a = (address ?? '').replace(/\s+/g, '').replace(/^(?:東京都|北海道|京都府|大阪府|.{2,3}?県)/, '');
  return (a.match(COUNTY) ?? a.match(CITY) ?? a.match(REST))?.[0] ?? null;
}
