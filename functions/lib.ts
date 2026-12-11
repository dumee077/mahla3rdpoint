// Shared booking logic for the Pages Functions API. Pure functions only, so tests can import it.
export interface DayHours { on: boolean; start: string; end: string }
export interface Settings {
  timezone: string;            // timezone the weekly hours are written in
  slotStep: number;            // minutes between slot start times
  minNoticeHours: number;      // earliest bookable time from now
  maxDaysAhead: number;        // how far ahead visitors can book
  bufferMinutes: number;       // gap kept around existing bookings
  durations: Record<string, number>; // session length per service slug, minutes
  week: DayHours[];            // index 0 = Sunday
  blocked: string[];           // YYYY-MM-DD dates with no availability
  prices: Record<string, number>;    // full price per service in USDT, paid at booking; 0 means not bookable online
  paymentHoldMinutes: number;  // how long an unpaid booking keeps its time
}
// expires: 0 for a firm hold, otherwise the time an unpaid hold lapses.
export type Busy = [start: number, end: number, expires?: number][];

export const bookableServices = ['strategic-deep-dive', 'matrix-audit', 'sovereign-flow', 'natal-map'];
export const defaultSettings: Settings = {
  timezone: 'UTC', slotStep: 60, minNoticeHours: 24, maxDaysAhead: 60, bufferMinutes: 15,
  durations: { 'strategic-deep-dive': 120, 'matrix-audit': 60, 'sovereign-flow': 60, 'natal-map': 90 },
  week: [0, 1, 2, 3, 4, 5, 6].map(day => ({ on: day >= 1 && day <= 5, start: '10:00', end: '17:00' })),
  blocked: [],
  prices: { 'strategic-deep-dive': 0, 'matrix-audit': 0, 'sovereign-flow': 0, 'natal-map': 0 },
  paymentHoldMinutes: 60,
};

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const isTime = (value: unknown): value is string => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
export function isTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 60) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true; } catch { return false; }
}

// Accepts anything (stored JSON or admin input) and returns a complete, safe settings object.
export function normaliseSettings(input: unknown): Settings {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Settings>;
  const d = defaultSettings;
  const week = d.week.map((fallback, i) => {
    const day = Array.isArray(raw.week) ? raw.week[i] : undefined;
    if (!day || typeof day !== 'object') return { ...fallback };
    const start = isTime(day.start) ? day.start : fallback.start;
    const end = isTime(day.end) ? day.end : fallback.end;
    return { on: Boolean(day.on) && toMinutes(end) > toMinutes(start), start, end };
  });
  const durations: Record<string, number> = {};
  const prices: Record<string, number> = {};
  for (const slug of bookableServices) {
    durations[slug] = clamp(raw.durations?.[slug], 15, 480, d.durations[slug]);
    const price = Number(raw.prices?.[slug]);
    prices[slug] = Number.isFinite(price) && price > 0 ? Math.min(100000, Math.round(price * 100) / 100) : 0;
  }
  const stepOptions = [15, 30, 45, 60, 90, 120];
  const step = Number(raw.slotStep);
  return {
    timezone: isTimezone(raw.timezone) ? raw.timezone : d.timezone,
    slotStep: stepOptions.includes(step) ? step : d.slotStep,
    minNoticeHours: clamp(raw.minNoticeHours, 0, 720, d.minNoticeHours),
    maxDaysAhead: clamp(raw.maxDaysAhead, 1, 180, d.maxDaysAhead),
    bufferMinutes: clamp(raw.bufferMinutes, 0, 240, d.bufferMinutes),
    durations, week, prices,
    paymentHoldMinutes: clamp(raw.paymentHoldMinutes, 15, 1440, d.paymentHoldMinutes),
    blocked: Array.isArray(raw.blocked) ? [...new Set(raw.blocked.filter(isDate))].sort().slice(0, 400) : [],
  };
}

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Offset (ms) of a timezone from UTC at a given instant.
function offsetAt(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(instant / 1000) * 1000;
}
// A wall-clock date and time in a timezone, as a UTC timestamp. Returns null for times
// that do not exist on that day (the hour skipped when clocks go forward).
export function zonedToUtc(date: string, minutes: number, timeZone: string): number | null {
  const [y, m, d] = date.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  let utc = wall - offsetAt(wall, timeZone);
  utc = wall - offsetAt(utc, timeZone);
  return utc + offsetAt(utc, timeZone) === wall ? utc : null;
}
// The calendar date (YYYY-MM-DD) of an instant in a timezone.
export function dateIn(instant: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
}
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// Every open start time (UTC ms) for a service, given current settings and existing bookings.
export function openSlots(settings: Settings, service: string, busy: Busy, now: number): number[] {
  const minutes = settings.durations[service];
  if (!minutes) return [];
  const earliest = now + settings.minNoticeHours * 3600000;
  const buffer = settings.bufferMinutes * 60000;
  const blocked = new Set(settings.blocked);
  const today = dateIn(now, settings.timezone);
  const slots: number[] = [];
  for (let i = 0; i <= settings.maxDaysAhead; i++) {
    const date = addDays(today, i);
    const hours = settings.week[new Date(`${date}T00:00:00Z`).getUTCDay()];
    if (!hours.on || blocked.has(date)) continue;
    for (let t = toMinutes(hours.start); t + minutes <= toMinutes(hours.end); t += settings.slotStep) {
      const start = zonedToUtc(date, t, settings.timezone);
      if (start === null || start < earliest) continue;
      const end = start + minutes * 60000;
      if (busy.some(([from, to, expires]) => (!expires || expires > now) && start < to + buffer && end > from - buffer)) continue;
      slots.push(start);
    }
  }
  return slots;
}

// Signed admin session token: "<expiry>.<hmac>".
const encoder = new TextEncoder();
async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
  return [...signature].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
export function safeEqual(a: string, b: string) {
  const x = encoder.encode(a), y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ (y[i % (y.length || 1)] ?? 0);
  return diff === 0;
}
export async function signSession(secret: string, expires: number) { return `${expires}.${await hmac(secret, `admin:${expires}`)}`; }
export async function verifySession(secret: string, token: string | undefined, now: number) {
  const [expires, signature] = (token || '').split('.');
  if (!expires || !signature || !(Number(expires) > now)) return false;
  return safeEqual(signature, await hmac(secret, `admin:${expires}`));
}

// DV.net signs each webhook as sha256(rawBody + secretKey), hex encoded, in the X-Sign header.
export async function webhookSignature(rawBody: string, secret: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(rawBody + secret)));
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
// A payment counts as complete within 1% of the price, to allow for rate rounding.
export const isPaidInFull = (paid: number, price: number) => price > 0 && paid >= price * 0.99;

// ---- Member accounts ------------------------------------------------------
const hex = (bytes: Uint8Array) => [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = (value: string) => new Uint8Array((value.match(/../g) || []).map(pair => parseInt(pair, 16)));
export const PASSWORD_MIN = 8;
export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120;
export function newSalt() { return hex(crypto.getRandomValues(new Uint8Array(16))); }
// PBKDF2-SHA256, 100,000 rounds (the most the Workers runtime allows).
export async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: 100000 }, key, 256)));
}
// Member session: "<userId>.<expires>.<signature>". The signature covers the password version,
// so changing the password signs every other device out.
export async function signMember(secret: string, id: string, version: number, expires: number) {
  return `${id}.${expires}.${await hmac(secret, `member:${id}:${version}:${expires}`)}`;
}
export function memberTokenId(token: string | undefined, now: number) {
  const [id, expires, signature] = (token || '').split('.');
  return id && signature && /^[0-9a-f-]{36}$/.test(id) && Number(expires) > now ? id : '';
}
export async function verifyMember(secret: string, token: string | undefined, version: number, now: number) {
  const [id, expires, signature] = (token || '').split('.');
  if (!memberTokenId(token, now)) return false;
  return safeEqual(signature, await hmac(secret, `member:${id}:${version}:${expires}`));
}
