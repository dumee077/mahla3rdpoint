// Builds static/data/cities.json for the birth chart place search from the GeoNames
// cities15000 dataset (CC BY 4.0, geonames.org). Run: node scripts/build-cities.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const file = join(dirname(require.resolve('cities-15000-structured')), 'cities15000.txt');
const zones = [];
const zoneIndex = name => { let i = zones.indexOf(name); if (i < 0) i = zones.push(name) - 1; return i; };
const arabic = /^[؀-ۿ‌ ]+$/;
const rows = [];
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const f = line.split('\t');
  if (f.length < 18 || !f[17]) continue;
  const name = f[1], ascii = f[2];
  // One Persian/Arabic spelling, when GeoNames has one, so the search works in those scripts too.
  const local = f[3].split(',').find(alt => arabic.test(alt) && alt.length > 1) || '';
  rows.push([name, ascii === name ? '' : ascii, local, f[8], Math.round(f[4] * 1000) / 1000, Math.round(f[5] * 1000) / 1000, zoneIndex(f[17]), Number(f[14]) || 0]);
}
rows.sort((a, b) => b[7] - a[7]); // largest first, so the best match comes first
writeFileSync('static/data/cities.json', JSON.stringify({ zones, cities: rows.map(row => row.slice(0, 7)) }));
console.log(`${rows.length} cities, ${zones.length} time zones`);
