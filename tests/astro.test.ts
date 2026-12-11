import assert from 'node:assert/strict';
import test from 'node:test';
import { angles, computeChart, houseOf, norm, zonedToUtc } from '../src/lib/astro.ts';
import * as Astronomy from 'astronomy-engine';

const near = (actual: number, expected: number, tolerance: number, label: string) => assert.ok(Math.abs(norm(actual - expected + 180) - 180) <= tolerance, `${label}: ${actual.toFixed(3)} vs ${expected}`);

test('planet longitudes match published positions for 1 January 2000, 12:00 UT', () => {
  const chart = computeChart({ utc: Date.UTC(2000, 0, 1, 12), latitude: 51.4779, longitude: 0, timeKnown: true });
  const expected: Record<string, number> = { sun: 280.37, moon: 223.32, mercury: 271.89, venus: 241.57, mars: 327.96, jupiter: 25.25, saturn: 40.4, uranus: 314.81, neptune: 303.19, pluto: 251.45, node: 125.04 };
  for (const placement of chart.placements) near(placement.lon, expected[placement.body], 0.1, placement.body);
  assert.equal(chart.placements.find(p => p.body === 'sun')!.sign, 9); // Capricorn
  assert.ok(chart.placements.every(p => p.house >= 1 && p.house <= 12));
});
test('retrograde motion is detected', () => {
  // Mercury was retrograde on 1 January 2023 and direct on 1 March 2023.
  const mercury = (utc: number) => computeChart({ utc, latitude: 0, longitude: 0, timeKnown: false }).placements.find(p => p.body === 'mercury')!;
  assert.equal(mercury(Date.UTC(2023, 0, 1)).retrograde, true);
  assert.equal(mercury(Date.UTC(2023, 2, 1)).retrograde, false);
});
test('angles and Placidus cusps are consistent', () => {
  // On the equator with 0 Aries culminating, 0 Cancer rises.
  for (const [latitude, longitude, utc] of [[35.69, 51.42, Date.UTC(1990, 5, 15, 3, 30)], [51.5, -0.12, Date.UTC(1985, 10, 2, 22, 5)], [-33.87, 151.2, Date.UTC(2001, 1, 20, 9)], [6.93, 79.85, Date.UTC(1978, 7, 9, 0, 45)]] as const) {
    const chart = computeChart({ utc, latitude, longitude, timeKnown: true });
    assert.equal(chart.houses, 'placidus');
    const cusps = chart.cusps!;
    assert.equal(cusps[0], chart.asc); assert.equal(cusps[9], chart.mc);
    // Cusps run forward through the zodiac and each house is narrower than half the circle.
    let total = 0;
    for (let i = 0; i < 12; i++) { const width = norm(cusps[(i + 1) % 12] - cusps[i]); assert.ok(width > 5 && width < 90, `house ${i + 1} width ${width}`); total += width; }
    near(total, 360, 1e-6, 'sum of houses');
    // The Ascendant is east of the Midheaven.
    assert.ok(norm(chart.asc! - chart.mc!) > 20 && norm(chart.asc! - chart.mc!) < 160);
    // The rising point really is on the eastern horizon: altitude 0, azimuth in the east.
    const time = Astronomy.MakeTime(new Date(utc));
    const tilt = Astronomy.e_tilt(time).tobl * Math.PI / 180, l = chart.asc! * Math.PI / 180;
    const ra = Math.atan2(Math.sin(l) * Math.cos(tilt), Math.cos(l)) * 12 / Math.PI, dec = Math.asin(Math.sin(tilt) * Math.sin(l)) * 180 / Math.PI;
    const horizon = Astronomy.Horizon(time, new Astronomy.Observer(latitude, longitude, 0), (ra + 24) % 24, dec);
    assert.ok(Math.abs(horizon.altitude) < 0.05, `ascendant altitude ${horizon.altitude}`);
    assert.ok(horizon.azimuth > 0 && horizon.azimuth < 180, `ascendant azimuth ${horizon.azimuth}`);
    // Each intermediate cusp sits at the stated fraction of its own semi-arc (the Placidus definition).
    const hourAngle = (lon: number) => { const r = lon * Math.PI / 180; const a = Math.atan2(Math.sin(r) * Math.cos(tilt), Math.cos(r)) * 180 / Math.PI; return norm(angles(time, latitude, longitude).ramc - a + 180) - 180; };
    const semiArc = (lon: number) => { const d = Math.asin(Math.sin(tilt) * Math.sin(lon * Math.PI / 180)); return Math.acos(-Math.tan(latitude * Math.PI / 180) * Math.tan(d)) * 180 / Math.PI; };
    near(-hourAngle(cusps[10]) / semiArc(cusps[10]), 1 / 3, 1e-4, 'cusp 11');
    near(-hourAngle(cusps[11]) / semiArc(cusps[11]), 2 / 3, 1e-4, 'cusp 12');
    near(-hourAngle(cusps[0]) / semiArc(cusps[0]), 1, 1e-4, 'cusp 1');
  }
  const equator = angles(Astronomy.MakeTime(new Date(Date.UTC(2000, 0, 1, 12))), 0, 0);
  near(equator.asc, norm(Math.atan2(Math.cos(equator.ramc * Math.PI / 180), -Math.sin(equator.ramc * Math.PI / 180) * Math.cos(equator.obliquity * Math.PI / 180)) * 180 / Math.PI), 1e-9, 'equator asc');
});
test('polar births fall back to whole-sign houses, and unknown times have no houses', () => {
  const polar = computeChart({ utc: Date.UTC(1995, 5, 21, 12), latitude: 69.65, longitude: 18.96, timeKnown: true });
  assert.equal(polar.houses, 'whole');
  assert.equal(polar.cusps![0] % 30, 0);
  assert.equal(houseOf(polar.asc!, polar.cusps!), 1);
  const unknown = computeChart({ utc: Date.UTC(1995, 5, 21, 12), latitude: 0, longitude: 0, timeKnown: false });
  assert.equal(unknown.cusps, null); assert.equal(unknown.asc, null);
  assert.ok(unknown.aspects.every(a => a.a !== 'moon' && a.b !== 'moon'));
});
test('local birth times convert to UTC with the historical offset', () => {
  assert.equal(zonedToUtc(1990, 6, 15, 8, 0, 'Asia/Tehran'), Date.UTC(1990, 5, 15, 4, 30)); // no summer time in Iran in 1990
  assert.equal(zonedToUtc(1992, 6, 15, 8, 0, 'Asia/Tehran'), Date.UTC(1992, 5, 15, 3, 30)); // +04:30 summer time
  assert.equal(zonedToUtc(2020, 1, 10, 12, 0, 'Asia/Colombo'), Date.UTC(2020, 0, 10, 6, 30));
  assert.equal(zonedToUtc(1985, 7, 4, 9, 15, 'Europe/London'), Date.UTC(1985, 6, 4, 8, 15));
  assert.equal(zonedToUtc(1960, 12, 25, 23, 30, 'America/New_York'), Date.UTC(1960, 11, 26, 4, 30));
});
