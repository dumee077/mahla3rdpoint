import { services } from '../../src/content/services.ts';
import { bookableServices, defaultSettings, isTimezone, normaliseSettings, openSlots, safeEqual, signSession, verifySession, type Busy, type Settings } from '../lib.ts';

// Minimal shapes of the Cloudflare runtime objects this file uses.
interface KVListKey { name: string; metadata?: unknown }
interface KV {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { metadata?: unknown; expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; cursor?: string }): Promise<{ keys: KVListKey[]; list_complete: boolean; cursor?: string }>;
}
interface Env { BOOKINGS: KV; ADMIN_PASSWORD?: string; SESSION_SECRET?: string }
interface Context { request: Request; env: Env }

type Status = 'pending' | 'confirmed' | 'cancelled' | 'completed';
// Summary kept in KV metadata so the whole list is one read. Notes live in the value.
interface Summary { id: string; ref: string; service: string; start: number; minutes: number; status: Status; name: string; email: string; phone: string; timezone: string; created: number }
interface Booking extends Summary { notes: string; adminNote: string; updated: number }

const statuses: Status[] = ['pending', 'confirmed', 'cancelled', 'completed'];
const holdsSlot = (status: Status) => status === 'pending' || status === 'confirmed';
const SESSION_HOURS = 12;
const COOKIE = 'mahla_admin';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers } });
const fail = (status: number, error: string) => json({ error }, status);
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max) : '');
const serviceTitle = (slug: string) => services.find(item => item.slug === slug)?.title || slug;

async function readSettings(env: Env): Promise<Settings> { return normaliseSettings((await env.BOOKINGS.get('settings', 'json')) || defaultSettings); }
async function listBookings(env: Env): Promise<Summary[]> {
  const out: Summary[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BOOKINGS.list({ prefix: 'booking:', cursor });
    for (const key of page.keys) if (key.metadata) out.push(key.metadata as Summary);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}
const summarise = ({ notes: _n, adminNote: _a, updated: _u, ...summary }: Booking): Summary => summary;
async function saveBooking(env: Env, booking: Booking) {
  await env.BOOKINGS.put(`booking:${booking.id}`, JSON.stringify(booking), { metadata: summarise(booking) });
}
// "busy" is a small derived index of held time ranges, so the public slots endpoint is two cheap reads.
// KV lists can lag briefly, so the booking that was just written is applied explicitly.
async function rebuildBusy(env: Env, changed?: Summary, removedId?: string) {
  const all = (await listBookings(env)).filter(item => item.id !== changed?.id && item.id !== removedId);
  if (changed) all.push(changed);
  const cutoff = Date.now() - 86400000;
  const busy: Busy = all.filter(item => holdsSlot(item.status) && item.start > cutoff).map(item => [item.start, item.start + item.minutes * 60000]);
  await env.BOOKINGS.put('busy', JSON.stringify(busy));
}
async function readBusy(env: Env): Promise<Busy> { return ((await env.BOOKINGS.get('busy', 'json')) as Busy | null) || []; }

function cookie(request: Request, name: string) {
  return (request.headers.get('Cookie') || '').split(/;\s*/).map(part => part.split('=')).find(([key]) => key === name)?.[1];
}
async function isAdmin({ request, env }: Context) {
  return Boolean(env.SESSION_SECRET) && verifySession(env.SESSION_SECRET!, cookie(request, COOKIE), Date.now());
}
// Browsers send Origin on cross-site writes; reject anything that is not this site.
function sameOrigin(request: Request) {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}
async function body(request: Request): Promise<Record<string, unknown> | null> {
  try { const raw = await request.text(); if (raw.length > 20000) return null; const data = JSON.parse(raw); return data && typeof data === 'object' ? data : null; } catch { return null; }
}

async function createBooking({ request, env }: Context) {
  const data = await body(request);
  if (!data) return fail(400, 'Invalid request.');
  if (text(data.website, 200)) return json({ ok: true, ref: 'M-000000' }); // honeypot: pretend success
  const service = text(data.service, 40);
  const name = text(data.name, 60), email = text(data.email, 120).toLowerCase(), phone = text(data.phone, 30), notes = text(data.notes, 1500);
  const start = Number(data.start);
  if (!bookableServices.includes(service)) return fail(400, 'Please choose a session.');
  if (name.length < 2) return fail(400, 'Please enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(400, 'Please enter a valid email address.');
  const settings = await readSettings(env);
  const existing = await listBookings(env);
  const now = Date.now();
  const active = existing.filter(item => holdsSlot(item.status) && item.start > now - 86400000);
  if (active.filter(item => item.email === email).length >= 3) return fail(429, 'You already have several open requests. Please contact Mahla directly.');
  const busy: Busy = active.map(item => [item.start, item.start + item.minutes * 60000]);
  if (!openSlots(settings, service, busy, now).includes(start)) return fail(409, 'That time is no longer available. Please choose another.');
  const id = crypto.randomUUID();
  const booking: Booking = {
    id, ref: `M-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`, service, start, minutes: settings.durations[service], status: 'pending',
    name, email, phone, timezone: isTimezone(data.timezone) ? data.timezone : 'UTC', created: now, updated: now, notes, adminNote: '',
  };
  await saveBooking(env, booking);
  await rebuildBusy(env, summarise(booking));
  return json({ ok: true, ref: booking.ref, start: booking.start, minutes: booking.minutes }, 201);
}

async function login({ request, env }: Context) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return fail(503, 'Admin access is not configured.');
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = `login-fail:${ip}`;
  const fails = Number((await env.BOOKINGS.get(key, 'json')) || 0);
  if (fails >= 5) return fail(429, 'Too many attempts. Try again in 15 minutes.');
  const data = await body(request);
  if (!data || !safeEqual(text(data.password, 200), env.ADMIN_PASSWORD)) {
    await env.BOOKINGS.put(key, JSON.stringify(fails + 1), { expirationTtl: 900 });
    return fail(401, 'Incorrect password.');
  }
  const expires = Date.now() + SESSION_HOURS * 3600000;
  const token = await signSession(env.SESSION_SECRET, expires);
  return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}` });
}

async function admin(context: Context, parts: string[]) {
  const { request, env } = context;
  const method = request.method;
  if (parts[0] === 'login' && method === 'POST') return login(context);
  if (parts[0] === 'logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  if (!(await isAdmin(context))) return fail(401, 'Please sign in.');
  if (parts[0] === 'me') return json({ ok: true });

  if (parts[0] === 'settings') {
    if (method === 'GET') return json({ settings: await readSettings(env) });
    if (method === 'PUT') {
      const data = await body(request);
      if (!data) return fail(400, 'Invalid request.');
      const settings = normaliseSettings(data);
      await env.BOOKINGS.put('settings', JSON.stringify(settings));
      return json({ settings });
    }
  }
  if (parts[0] === 'bookings') {
    if (!parts[1] && method === 'GET') return json({ bookings: (await listBookings(env)).sort((a, b) => a.start - b.start) });
    const id = parts[1];
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) return fail(404, 'Not found.');
    const booking = (await env.BOOKINGS.get(`booking:${id}`, 'json')) as Booking | null;
    if (!booking) return fail(404, 'Booking not found.');
    if (method === 'GET') return json({ booking });
    if (method === 'PATCH') {
      const data = await body(request);
      if (!data) return fail(400, 'Invalid request.');
      if (data.status !== undefined) {
        if (!statuses.includes(data.status as Status)) return fail(400, 'Unknown status.');
        booking.status = data.status as Status;
      }
      if (data.adminNote !== undefined) booking.adminNote = text(data.adminNote, 1500);
      booking.updated = Date.now();
      await saveBooking(env, booking);
      await rebuildBusy(env, summarise(booking));
      return json({ booking });
    }
    if (method === 'DELETE') {
      await env.BOOKINGS.delete(`booking:${id}`);
      await rebuildBusy(env, undefined, id);
      return json({ ok: true });
    }
  }
  return fail(404, 'Not found.');
}

export async function onRequest(context: Context): Promise<Response> {
  const { request, env } = context;
  try {
    if (!env.BOOKINGS) return fail(503, 'Booking storage is not configured.');
    const parts = new URL(request.url).pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const method = request.method;
    if (method !== 'GET' && !sameOrigin(request)) return fail(403, 'Cross-site request blocked.');
    if (parts[0] === 'admin') return admin(context, parts.slice(1));
    if (parts[0] === 'booking' && parts[1] === 'slots' && method === 'GET') {
      const settings = await readSettings(env);
      const busy = await readBusy(env);
      const now = Date.now();
      return json({
        timezone: settings.timezone, maxDaysAhead: settings.maxDaysAhead,
        services: bookableServices.map(slug => ({ slug, title: serviceTitle(slug), minutes: settings.durations[slug], slots: openSlots(settings, slug, busy, now) })),
      });
    }
    if (parts[0] === 'booking' && !parts[1] && method === 'POST') return createBooking(context);
    return fail(404, 'Not found.');
  } catch (error) {
    console.error(error);
    return fail(500, 'Something went wrong. Please try again.');
  }
}
