// Birth chart calculation: tropical zodiac, geocentric positions from astronomy-engine,
// Placidus or whole-sign houses, and the five major aspects.
import * as Astronomy from 'astronomy-engine';

export const bodies = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'node'] as const;
export type BodyKey = typeof bodies[number];
export type HouseSystem = 'placidus' | 'whole';
export const aspectTypes = [
  { key: 'conjunction', angle: 0, orb: 8 }, { key: 'opposition', angle: 180, orb: 8 }, { key: 'trine', angle: 120, orb: 7 },
  { key: 'square', angle: 90, orb: 7 }, { key: 'sextile', angle: 60, orb: 5 },
] as const;
export type AspectKey = typeof aspectTypes[number]['key'];
export interface Placement { body: BodyKey; lon: number; sign: number; degree: number; retrograde: boolean; house: number }
export interface Aspect { a: BodyKey; b: BodyKey; type: AspectKey; orb: number }
export interface Chart { placements: Placement[]; aspects: Aspect[]; asc: number | null; mc: number | null; cusps: number[] | null; houses: HouseSystem | null }

const rad = Math.PI / 180;
export const norm = (deg: number) => ((deg % 360) + 360) % 360;
const sin = (deg: number) => Math.sin(deg * rad), cos = (deg: number) => Math.cos(deg * rad), tan = (deg: number) => Math.tan(deg * rad);
const names: Record<Exclude<BodyKey, 'node'>, Astronomy.Body> = {
  sun: Astronomy.Body.Sun, moon: Astronomy.Body.Moon, mercury: Astronomy.Body.Mercury, venus: Astronomy.Body.Venus, mars: Astronomy.Body.Mars,
  jupiter: Astronomy.Body.Jupiter, saturn: Astronomy.Body.Saturn, uranus: Astronomy.Body.Uranus, neptune: Astronomy.Body.Neptune, pluto: Astronomy.Body.Pluto,
};

// Apparent geocentric longitude on the true ecliptic of date (what the tropical zodiac measures).
function longitude(body: BodyKey, time: Astronomy.AstroTime) {
  if (body === 'node') { // mean lunar north node (Meeus, Astronomical Algorithms ch. 47)
    const T = time.tt / 36525;
    return norm(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T + (T * T * T) / 467441 - (T * T * T * T) / 60616000);
  }
  const vector = Astronomy.GeoVector(names[body], time, true);
  return norm(Astronomy.SphereFromVector(Astronomy.RotateVector(Astronomy.Rotation_EQJ_ECT(time), vector)).lon);
}
// Ecliptic longitude of the point of the ecliptic that has the given right ascension.
const fromRa = (ra: number, obliquity: number) => norm(Math.atan2(sin(ra), cos(ra) * cos(obliquity)) / rad);

export function angles(time: Astronomy.AstroTime, latitude: number, longitudeEast: number) {
  const obliquity = Astronomy.e_tilt(time).tobl;
  const ramc = norm(Astronomy.SiderealTime(time) * 15 + longitudeEast);
  const mc = fromRa(ramc, obliquity);
  const asc = norm(Math.atan2(cos(ramc), -(sin(ramc) * cos(obliquity) + tan(latitude) * sin(obliquity))) / rad);
  return { obliquity, ramc, mc, asc };
}
// Placidus: each intermediate cusp is the ecliptic point that has covered a third or two thirds
// of its own semi-arc; found by iteration because the semi-arc depends on the cusp's declination.
function placidus(ramc: number, obliquity: number, latitude: number, asc: number, mc: number) {
  const cusp = (offset: number, fraction: number, below: boolean) => {
    let ra = ramc + offset;
    for (let i = 0; i < 50; i++) {
      const declination = Math.asin(sin(obliquity) * sin(fromRa(ra, obliquity))) / rad;
      const x = tan(latitude) * tan(declination);
      if (Math.abs(x) >= 1) return NaN; // circumpolar: Placidus is undefined
      const diurnal = 90 + Math.asin(x) / rad;
      const next = below ? ramc + 180 - fraction * (180 - diurnal) : ramc + fraction * diurnal;
      if (Math.abs(next - ra) < 1e-7) { ra = next; break; }
      ra = next;
    }
    return fromRa(ra, obliquity);
  };
  const c11 = cusp(30, 1 / 3, false), c12 = cusp(60, 2 / 3, false), c2 = cusp(120, 2 / 3, true), c3 = cusp(150, 1 / 3, true);
  if ([c11, c12, c2, c3].some(Number.isNaN)) return null;
  return [asc, c2, c3, norm(mc + 180), norm(c11 + 180), norm(c12 + 180), norm(asc + 180), norm(c2 + 180), norm(c3 + 180), mc, c11, c12];
}
export function houseOf(lon: number, cusps: number[]) {
  for (let i = 0; i < 12; i++) if (norm(lon - cusps[i]) < norm(cusps[(i + 1) % 12] - cusps[i])) return i + 1;
  return 1;
}

// `utc` is the birth instant in milliseconds. Without a known birth time there are no houses or angles.
export function computeChart(input: { utc: number; latitude: number; longitude: number; timeKnown: boolean; houses?: HouseSystem }): Chart {
  const time = Astronomy.MakeTime(new Date(input.utc));
  const earlier = time.AddDays(-1 / 24), later = time.AddDays(1 / 24);
  let asc: number | null = null, mc: number | null = null, cusps: number[] | null = null, system: HouseSystem | null = null;
  if (input.timeKnown) {
    const a = angles(time, input.latitude, input.longitude);
    asc = a.asc; mc = a.mc;
    if (input.houses !== 'whole') { cusps = placidus(a.ramc, a.obliquity, input.latitude, a.asc, a.mc); system = cusps && 'placidus'; }
    if (!cusps) { const first = Math.floor(a.asc / 30) * 30; cusps = Array.from({ length: 12 }, (_, i) => norm(first + i * 30)); system = 'whole'; }
  }
  const placements: Placement[] = bodies.map(body => {
    const lon = longitude(body, time);
    const motion = norm(longitude(body, later) - longitude(body, earlier) + 180) - 180;
    return { body, lon, sign: Math.floor(lon / 30), degree: lon % 30, retrograde: body !== 'node' && motion < 0, house: cusps ? houseOf(lon, cusps) : 0 };
  });
  const aspects: Aspect[] = [];
  for (let i = 0; i < placements.length; i++) for (let j = i + 1; j < placements.length; j++) {
    const gap = Math.abs(norm(placements[i].lon - placements[j].lon + 180) - 180);
    // Without a birth time the Moon may be up to about 6.5 degrees off, so its aspects are left out.
    if (!input.timeKnown && (placements[i].body === 'moon' || placements[j].body === 'moon')) continue;
    const match = aspectTypes.find(type => Math.abs(gap - type.angle) <= (placements[j].body === 'node' ? Math.min(type.orb, 4) : type.orb));
    if (match) aspects.push({ a: placements[i].body, b: placements[j].body, type: match.key, orb: Math.abs(gap - match.angle) });
  }
  aspects.sort((x, y) => x.orb - y.orb);
  return { placements, aspects, asc, mc, cusps, houses: system };
}

// The UTC instant of a wall-clock time in an IANA time zone (historical offsets included).
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, zone: string) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // setUTCFullYear keeps years below 100 from being read as 19xx.
  const fixed = new Date(wall); fixed.setUTCFullYear(year);
  const target = fixed.getTime();
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', era: 'short' });
  const shown = (instant: number) => {
    const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    const date = new Date(Date.UTC(2000, Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)));
    date.setUTCFullYear(parts.era === 'BC' ? 1 - Number(parts.year) : Number(parts.year));
    return date.getTime();
  };
  let guess = target;
  for (let i = 0; i < 3; i++) guess += target - shown(guess);
  return guess;
}
export const formatDegree = (degree: number) => { const total = Math.round(degree * 60); const d = Math.floor(total / 60) % 30; return `${d}°${String(total % 60).padStart(2, '0')}′`; };
