import { services } from '../../src/content/services.ts';
import { editablePath, flatten, type Overrides } from '../../src/lib/content.ts';
import { publishedLocales, rawDictionary } from '../../src/lib/i18n.ts';
import { bookableServices, defaultSettings, isPaidInFull, hashPassword, isTimezone, memberTokenId, newSalt, normaliseSettings, openSlots, PASSWORD_MIN, safeEqual, signMember, signSession, validEmail, verifyMember, verifySession, webhookSignature, type Busy, type Settings } from '../lib.ts';

// Minimal shapes of the Cloudflare runtime objects this file uses.
interface KVListKey { name: string; metadata?: unknown }
interface KV {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { metadata?: unknown; expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; cursor?: string }): Promise<{ keys: KVListKey[]; list_complete: boolean; cursor?: string }>;
}
// DVNET_HOST is the merchant's own DV.net domain, for example https://pay.example.com, or cloud.dv.net for DV.net cloud
interface Env { BOOKINGS: KV; ADMIN_PASSWORD?: string; SESSION_SECRET?: string; DVNET_HOST?: string; DVNET_API_KEY?: string; DVNET_WEBHOOK_SECRET?: string }
interface Context { request: Request; env: Env }

// unpaid: waiting for a USDT payment; the time is held only until `hold`.
type Status = 'unpaid' | 'pending' | 'confirmed' | 'cancelled' | 'completed';
// Summary kept in KV metadata so the whole list is one read. Notes live in the value.
interface Summary { id: string; ref: string; service: string; start: number; minutes: number; status: Status; name: string; email: string; phone: string; timezone: string; created: number; price: number; paid: number; hold: number; userId?: string }
interface Payment { tx: string; key: string; amount: number; currency: string; at: number }
interface Booking extends Summary { notes: string; adminNote: string; updated: number; payUrl: string; payments: Payment[] }

const statuses: Status[] = ['unpaid', 'pending', 'confirmed', 'cancelled', 'completed'];
const holdsSlot = (item: { status: Status; hold?: number }, now: number) => item.status === 'pending' || item.status === 'confirmed' || (item.status === 'unpaid' && (item.hold || 0) > now);
const busyEntry = (item: Summary): Busy[number] => [item.start, item.start + item.minutes * 60000, item.status === 'unpaid' ? item.hold : 0];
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
const summarise = ({ notes: _n, adminNote: _a, updated: _u, payUrl: _p, payments: _y, ...summary }: Booking): Summary => summary;
async function saveBooking(env: Env, booking: Booking) {
  await env.BOOKINGS.put(`booking:${booking.id}`, JSON.stringify(booking), { metadata: summarise(booking) });
}
// "busy" is a small derived index of held time ranges, so the public slots endpoint is two cheap reads.
// KV lists can lag briefly, so the booking that was just written is applied explicitly.
async function rebuildBusy(env: Env, changed?: Summary, removedId?: string) {
  const all = (await listBookings(env)).filter(item => item.id !== changed?.id && item.id !== removedId);
  if (changed) all.push(changed);
  const now = Date.now();
  const busy: Busy = all.filter(item => holdsSlot(item, now) && item.start > now - 86400000).map(busyEntry);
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
  const active = existing.filter(item => holdsSlot(item, now) && item.start > now - 86400000);
  if (active.filter(item => item.email === email).length >= 3) return fail(429, 'You already have several open requests. Please contact Mahla directly.');
  const busy: Busy = active.map(busyEntry);
  if (!openSlots(settings, service, busy, now).includes(start)) return fail(409, 'That time is no longer available. Please choose another.');
  const member = await currentMember({ request, env });
  const id = crypto.randomUUID();
  // Every session is paid in full before it is confirmed; one without a price cannot be booked online.
  const price = dvConfigured(env) ? settings.prices[service] || 0 : 0;
  if (!(price > 0)) return json({ error: 'This session cannot be booked online yet. Please contact Mahla.', code: 'unpriced' }, 409);
  let payUrl = '';
  {
    payUrl = await dvPayUrl(env, { id, amount: price, email, ip: request.headers.get('CF-Connecting-IP') || '' });
    if (!payUrl) return fail(502, 'The payment service is unavailable right now. Please try again shortly or contact Mahla.');
  }
  const booking: Booking = {
    id, ref: `M-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`, service, start, minutes: settings.durations[service], status: price > 0 ? 'unpaid' : 'pending',
    name, email, phone, timezone: isTimezone(data.timezone) ? data.timezone : 'UTC', created: now, updated: now, notes, adminNote: '',
    price, paid: 0, hold: price > 0 ? now + settings.paymentHoldMinutes * 60000 : 0, payUrl, payments: [],
    ...(member ? { userId: member.id } : {}),
  };
  await saveBooking(env, booking);
  await rebuildBusy(env, summarise(booking));
  return json({ ok: true, ref: booking.ref, start: booking.start, minutes: booking.minutes, ...(price > 0 ? { id, payUrl, price, hold: booking.hold } : {}) }, 201);
}

// ---- DV.net USDT payments -------------------------------------------------
const dvConfigured = (env: Env) => Boolean(env.DVNET_HOST && env.DVNET_API_KEY && env.DVNET_WEBHOOK_SECRET);
// Always HTTPS, except a local stand-in server during development.
const dvBase = (env: Env) => { const host = (env.DVNET_HOST || '').trim(); return `${/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(`${host}/`) ? 'http' : 'https'}://${host.replace(/^https?:\/\//, '').replace(/\/.*$/, '')}`; };
// Creates (or fetches) the DV.net wallet for this booking and returns its hosted payment page.
// The booking id is the store_external_id, so the webhook can be matched back to the booking.
async function dvPayUrl(env: Env, order: { id: string; amount: number; email: string; ip: string }) {
  try {
    const response = await fetch(`${dvBase(env)}/api/v1/external/wallet`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Api-Key': env.DVNET_API_KEY! },
      body: JSON.stringify({ amount: order.amount, store_external_id: order.id, email: order.email, locale: 'en', ...(/^\d{1,3}(\.\d{1,3}){3}$/.test(order.ip) ? { ip: order.ip } : {}) }),
    });
    if (!response.ok) { console.error('DV.net wallet request failed', response.status); return ''; }
    const result = (await response.json()) as { data?: { pay_url?: string }; pay_url?: string };
    const url = result.data?.pay_url || result.pay_url || '';
    return /^https:\/\//.test(url) ? url : '';
  } catch (error) { console.error('DV.net wallet request error', error); return ''; }
}
// Public status for the visitor who holds the booking id (an unguessable UUID).
async function bookingStatus({ request, env }: Context) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail(404, 'Not found.');
  const booking = (await env.BOOKINGS.get(`booking:${id}`, 'json')) as Booking | null;
  if (!booking) return fail(404, 'Not found.');
  return json({ id, ref: booking.ref, status: booking.status, service: serviceTitle(booking.service), slug: booking.service, start: booking.start, minutes: booking.minutes, price: booking.price || 0, paid: booking.paid || 0, hold: booking.hold || 0, payUrl: booking.status === 'unpaid' ? booking.payUrl : '' });
}
async function dvWebhook({ request, env }: Context) {
  if (!env.DVNET_WEBHOOK_SECRET) return fail(503, 'Payments are not configured.');
  const raw = await request.text();
  const sign = (request.headers.get('X-Sign') || '').trim().toLowerCase();
  if (!sign || !safeEqual(sign, await webhookSignature(raw, env.DVNET_WEBHOOK_SECRET))) return fail(401, 'Invalid signature.');
  const ok = () => json({ success: true }); // DV.net retries until it receives exactly this
  let event: Record<string, any>;
  try { event = JSON.parse(raw); } catch { return ok(); }
  const now = Date.now();
  const load = async (id: unknown) => (typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id) ? ((await env.BOOKINGS.get(`booking:${id}`, 'json')) as Booking | null) : null);

  if (event.unconfirmed_type === 'PaymentNotConfirmed') {
    // Payment seen on the network but not yet confirmed: keep the time held a little longer.
    const booking = await load(event.unconfirmed_wallet?.unconfirmed_store_external_id);
    if (booking && booking.status === 'unpaid' && booking.hold < now + 2 * 3600000) {
      booking.hold = now + 2 * 3600000; booking.updated = now;
      await saveBooking(env, booking); await rebuildBusy(env, summarise(booking));
    }
    return ok();
  }
  if (event.type !== 'PaymentReceived') return ok();
  const booking = await load(event.wallet?.store_external_id);
  if (!booking) return ok();
  const transactions = Array.isArray(event.transactions) ? event.transactions : [event.transactions || {}];
  let added = false;
  for (const tx of transactions) {
    const hash = text(String(tx.tx_hash ?? ''), 120), key = text(String(tx.bc_uniq_key ?? ''), 60);
    const amount = Number(tx.amount_usd ?? event.amount);
    if (!hash || !Number.isFinite(amount) || amount <= 0) continue;
    booking.payments = booking.payments || [];
    if (booking.payments.some(item => item.tx === hash && item.key === key)) continue; // already credited
    booking.payments.push({ tx: hash, key, amount, currency: text(String(tx.currency_id ?? tx.currency ?? ''), 40), at: now });
    booking.paid = Math.round(((booking.paid || 0) + amount) * 100) / 100;
    added = true;
  }
  if (!added) return ok();
  if (booking.status === 'unpaid' && isPaidInFull(booking.paid, booking.price)) {
    // If the hold lapsed and someone else took the time, leave it for Mahla to resolve.
    const end = booking.start + booking.minutes * 60000;
    const clash = booking.hold <= now && (await listBookings(env)).some(item => item.id !== booking.id && holdsSlot(item, now) && booking.start < item.start + item.minutes * 60000 && end > item.start);
    booking.status = clash ? 'pending' : 'confirmed';
    if (clash) booking.adminNote = `${booking.adminNote ? `${booking.adminNote}\n` : ''}Paid after the payment window closed and the time now overlaps another booking. Please contact the client.`;
  }
  booking.updated = now;
  await saveBooking(env, booking);
  await rebuildBusy(env, summarise(booking));
  return ok();
}

// ---- Member accounts ------------------------------------------------------
// user:<id> holds the account; email:<address> points at the id. Emails are not verified,
// so a member only ever sees bookings made while signed in (linked by userId), never by email match.
// Birth details only; the chart itself is calculated in the browser.
interface BirthChart { id: string; name: string; date: string; time: string; place: string; lat: number; lon: number; zone: string; houses: 'placidus' | 'whole'; created: number }
interface Member { id: string; name: string; email: string; phone: string; salt: string; hash: string; version: number; created: number; updated: number; charts?: BirthChart[] }
// Classes Mahla offers. Members ask for a place; the joining link is shown only once Mahla accepts.
interface Enrolment { userId: string; name: string; email: string; at: number; status: 'requested' | 'accepted' | 'declined' }
interface Course { id: string; title: string; summary: string; when: string; price: string; link: string; open: boolean; created: number; enrolments: Enrolment[] }
interface Note { id: string; userId: string; name: string; email: string; subject: string; message: string; at: number; read: boolean }
const MAX_CHARTS = 20;
async function readCourses(env: Env) { return ((await env.BOOKINGS.get('classes', 'json')) as Course[] | null) || []; }
async function readInbox(env: Env) { return ((await env.BOOKINGS.get('inbox', 'json')) as Note[] | null) || []; }
const memberCourses = (courses: Course[], id: string) => courses.filter(course => course.open || course.enrolments.some(entry => entry.userId === id)).map(course => {
  const status = course.enrolments.find(entry => entry.userId === id)?.status || '';
  return { id: course.id, title: course.title, summary: course.summary, when: course.when, price: course.price, open: course.open, status, link: status === 'accepted' ? course.link : '' };
});
function parseChart(data: Record<string, unknown>): Omit<BirthChart, 'id' | 'created'> | null {
  const name = text(data.name, 60), date = text(data.date, 10), time = text(data.time, 5), place = text(data.place, 120), zone = text(data.zone, 60);
  const lat = Number(data.lat), lon = Number(data.lon);
  const [year, month, day] = date.split('-').map(Number);
  const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && year >= 1800 && new Date(Date.UTC(year, month - 1, day)).getUTCDate() === day && month >= 1 && month <= 12 && Date.UTC(year, month - 1, day) <= Date.now() + 86400000;
  if (name.length < 1 || !real || !place || !(time === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !isTimezone(zone)) return null;
  return { name, date, time, place, lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000, zone, houses: data.houses === 'whole' ? 'whole' : 'placidus' };
}
const MEMBER_COOKIE = 'mahla_member';
const MEMBER_DAYS = 30;
const publicMember = ({ id, name, email, phone, created }: Member) => ({ id, name, email, phone, created });
const everything = async (env: Env, member: Member) => ({ user: publicMember(member), bookings: await memberBookings(env, member.id), charts: member.charts || [], classes: memberCourses(await readCourses(env), member.id) });
const memberCookie = (token: string, maxAge: number) => `${MEMBER_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const err = (status: number, code: string, error: string) => json({ error, code }, status);
async function saveMember(env: Env, member: Member) {
  await env.BOOKINGS.put(`user:${member.id}`, JSON.stringify(member), { metadata: { id: member.id, name: member.name, email: member.email, created: member.created } });
}
async function currentMember({ request, env }: Context): Promise<Member | null> {
  if (!env.SESSION_SECRET) return null;
  const token = cookie(request, MEMBER_COOKIE);
  const id = memberTokenId(token, Date.now());
  if (!id) return null;
  const member = (await env.BOOKINGS.get(`user:${id}`, 'json')) as Member | null;
  return member && (await verifyMember(env.SESSION_SECRET, token, member.version, Date.now())) ? member : null;
}
async function startSession(env: Env, member: Member, status = 200) {
  const token = await signMember(env.SESSION_SECRET!, member.id, member.version, Date.now() + MEMBER_DAYS * 86400000);
  return json({ ok: true, user: publicMember(member) }, status, { 'Set-Cookie': memberCookie(token, MEMBER_DAYS * 86400) });
}
// Counts attempts per visitor address; returns true once the limit is reached.
async function limited(env: Env, key: string, max: number) { return Number((await env.BOOKINGS.get(key, 'json')) || 0) >= max; }
async function bump(env: Env, key: string, ttl: number) { await env.BOOKINGS.put(key, JSON.stringify(Number((await env.BOOKINGS.get(key, 'json')) || 0) + 1), { expirationTtl: ttl }); }
async function memberBookings(env: Env, id: string) {
  const mine = (await listBookings(env)).filter(item => item.userId === id).sort((a, b) => b.start - a.start).slice(0, 50);
  const now = Date.now();
  return Promise.all(mine.map(async item => {
    const open = item.status === 'unpaid' && item.hold > now;
    const payUrl = open ? ((await env.BOOKINGS.get(`booking:${item.id}`, 'json')) as Booking | null)?.payUrl || '' : '';
    // An unpaid booking whose payment window closed no longer holds its time.
    return { id: item.id, ref: item.ref, service: item.service, start: item.start, minutes: item.minutes, status: item.status === 'unpaid' && !open ? 'expired' : item.status, price: item.price || 0, paid: item.paid || 0, hold: item.hold || 0, payUrl };
  }));
}
// Deleting an account removes the sign-in, saved charts, class requests and messages.
// Bookings stay with Mahla (they are appointments) but lose the link to the account.
async function removeMember(env: Env, member: Member) {
  for (const item of (await listBookings(env)).filter(entry => entry.userId === member.id)) {
    const booking = (await env.BOOKINGS.get(`booking:${item.id}`, 'json')) as Booking | null;
    if (booking) { delete booking.userId; await saveBooking(env, booking); }
  }
  const courses = await readCourses(env);
  if (courses.some(course => course.enrolments.some(entry => entry.userId === member.id))) {
    for (const course of courses) course.enrolments = course.enrolments.filter(entry => entry.userId !== member.id);
    await env.BOOKINGS.put('classes', JSON.stringify(courses));
  }
  const inbox = await readInbox(env);
  if (inbox.some(note => note.userId === member.id)) await env.BOOKINGS.put('inbox', JSON.stringify(inbox.filter(note => note.userId !== member.id)));
  await env.BOOKINGS.delete(`email:${member.email}`);
  await env.BOOKINGS.delete(`user:${member.id}`);
}
async function account(context: Context, parts: string[]) {
  const { request, env } = context;
  const method = request.method;
  if (!env.SESSION_SECRET) return err(503, 'unavailable', 'Accounts are not available right now.');
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const signedOut = { 'Set-Cookie': memberCookie('', 0) };

  if (parts[0] === 'register' && method === 'POST') {
    const data = await body(request);
    if (!data) return err(400, 'invalid', 'Invalid request.');
    if (text(data.website, 200)) return err(400, 'invalid', 'Invalid request.'); // honeypot
    const name = text(data.name, 60), email = text(data.email, 120).toLowerCase(), password = typeof data.password === 'string' ? data.password : '';
    if (name.length < 2) return err(400, 'name', 'Please enter your name.');
    if (!validEmail(email)) return err(400, 'email', 'Please enter a valid email address.');
    if (password.length < PASSWORD_MIN || password.length > 200) return err(400, 'weak', `Please choose a password of at least ${PASSWORD_MIN} characters.`);
    if (await limited(env, `signup:${ip}`, 5)) return err(429, 'rate', 'Too many attempts. Please try again later.');
    if (await env.BOOKINGS.get(`email:${email}`, 'json')) return err(409, 'exists', 'An account with this email already exists. Please sign in.');
    await bump(env, `signup:${ip}`, 3600);
    const salt = newSalt(), now = Date.now();
    const member: Member = { id: crypto.randomUUID(), name, email, phone: text(data.phone, 30), salt, hash: await hashPassword(password, salt), version: 1, created: now, updated: now };
    await saveMember(env, member);
    await env.BOOKINGS.put(`email:${email}`, JSON.stringify(member.id));
    return startSession(env, member, 201);
  }
  if (parts[0] === 'login' && method === 'POST') {
    const key = `member-fail:${ip}`;
    if (await limited(env, key, 8)) return err(429, 'rate', 'Too many attempts. Try again in 15 minutes.');
    const data = await body(request);
    const email = text(data?.email, 120).toLowerCase(), password = typeof data?.password === 'string' ? data.password.slice(0, 200) : '';
    const id = validEmail(email) ? ((await env.BOOKINGS.get(`email:${email}`, 'json')) as string | null) : null;
    const member = id ? ((await env.BOOKINGS.get(`user:${id}`, 'json')) as Member | null) : null;
    // Hash even when there is no such account, so the response time does not reveal which emails exist.
    const hash = await hashPassword(password, member?.salt || '00000000000000000000000000000000');
    if (!member || !safeEqual(hash, member.hash)) { await bump(env, key, 900); return err(401, 'credentials', 'The email or password is not correct.'); }
    return startSession(env, member);
  }
  if (parts[0] === 'logout' && method === 'POST') return json({ ok: true }, 200, signedOut);

  const member = await currentMember(context);
  if (!member) return json({ error: 'Please sign in.', code: 'auth' }, 401, signedOut);
  if (parts[0] === 'me' && method === 'GET') return json(await everything(env, member));
  if (parts[0] === 'charts') {
    const charts = member.charts || [];
    if (!parts[1] && method === 'POST') {
      const data = await body(request);
      const chart = data && parseChart(data);
      if (!chart) return err(400, 'chart', 'Please check the birth details.');
      if (charts.length >= MAX_CHARTS) return err(409, 'full', 'You have reached the number of charts you can save. Delete one to add another.');
      member.charts = [{ ...chart, id: crypto.randomUUID(), created: Date.now() }, ...charts];
      await saveMember(env, member);
      return json({ ok: true, charts: member.charts }, 201);
    }
    if (parts[1] && method === 'DELETE') {
      member.charts = charts.filter(chart => chart.id !== parts[1]);
      await saveMember(env, member);
      return json({ ok: true, charts: member.charts });
    }
  }
  if (parts[0] === 'classes' && parts[1] && (parts[2] === 'join' || parts[2] === 'leave') && method === 'POST') {
    const courses = await readCourses(env);
    const course = courses.find(item => item.id === parts[1]);
    if (!course) return err(404, 'missing', 'Not found.');
    const existing = course.enrolments.find(entry => entry.userId === member.id);
    if (parts[2] === 'join') {
      if (!course.open && !existing) return err(409, 'closed', 'This class is not taking new requests.');
      if (!existing) course.enrolments.push({ userId: member.id, name: member.name, email: member.email, at: Date.now(), status: 'requested' });
    } else course.enrolments = course.enrolments.filter(entry => entry.userId !== member.id);
    await env.BOOKINGS.put('classes', JSON.stringify(courses));
    return json({ ok: true, classes: memberCourses(courses, member.id) });
  }
  if (parts[0] === 'messages' && method === 'POST') {
    const data = await body(request);
    const message = text(data?.message, 2000);
    if (message.length < 10) return err(400, 'message', 'Please write a little more so Mahla can help.');
    if (await limited(env, `note:${member.id}`, 5)) return err(429, 'rate', 'Too many messages. Please try again later.');
    await bump(env, `note:${member.id}`, 3600);
    const inbox = await readInbox(env);
    inbox.unshift({ id: crypto.randomUUID(), userId: member.id, name: member.name, email: member.email, subject: text(data?.subject, 80), message, at: Date.now(), read: false });
    await env.BOOKINGS.put('inbox', JSON.stringify(inbox.slice(0, 300)));
    return json({ ok: true }, 201);
  }
  if (parts[0] === 'profile' && method === 'PATCH') {
    const data = await body(request);
    if (!data) return err(400, 'invalid', 'Invalid request.');
    const name = text(data.name, 60);
    if (name.length < 2) return err(400, 'name', 'Please enter your name.');
    member.name = name; member.phone = text(data.phone, 30); member.updated = Date.now();
    await saveMember(env, member);
    return json({ ok: true, user: publicMember(member) });
  }
  if ((parts[0] === 'password' && method === 'POST') || (parts[0] === 'delete' && method === 'POST')) {
    const key = `member-fail:${ip}`;
    if (await limited(env, key, 8)) return err(429, 'rate', 'Too many attempts. Try again in 15 minutes.');
    const data = await body(request);
    const current = typeof data?.current === 'string' ? data.current.slice(0, 200) : '';
    if (!safeEqual(await hashPassword(current, member.salt), member.hash)) { await bump(env, key, 900); return err(401, 'current', 'Your current password is not correct.'); }
    if (parts[0] === 'delete') {
      // Bookings stay with Mahla (they are appointments), but lose the link to the account.
      await removeMember(env, member);
      return json({ ok: true }, 200, signedOut);
    }
    const next = typeof data?.next === 'string' ? data.next : '';
    if (next.length < PASSWORD_MIN || next.length > 200) return err(400, 'weak', `Please choose a password of at least ${PASSWORD_MIN} characters.`);
    member.salt = newSalt(); member.hash = await hashPassword(next, member.salt); member.version += 1; member.updated = Date.now();
    await saveMember(env, member);
    return startSession(env, member);
  }
  // A member can cancel their own upcoming session.
  if (parts[0] === 'bookings' && parts[2] === 'cancel' && method === 'POST' && /^[0-9a-f-]{36}$/.test(parts[1] || '')) {
    const booking = (await env.BOOKINGS.get(`booking:${parts[1]}`, 'json')) as Booking | null;
    if (!booking || booking.userId !== member.id) return err(404, 'missing', 'Booking not found.');
    if (!['unpaid', 'pending', 'confirmed'].includes(booking.status) || booking.start <= Date.now()) return err(409, 'closed', 'This booking can no longer be cancelled here. Please contact Mahla.');
    booking.status = 'cancelled'; booking.updated = Date.now();
    booking.adminNote = `${booking.adminNote ? `${booking.adminNote}\n` : ''}Cancelled by the client from their account${booking.paid ? ` (paid ${booking.paid} USDT, refund to arrange)` : ''}.`;
    await saveBooking(env, booking);
    await rebuildBusy(env, summarise(booking));
    return json({ ok: true, bookings: await memberBookings(env, member.id) });
  }
  return err(404, 'missing', 'Not found.');
}

// ---- Editable page text ---------------------------------------------------
// One KV entry holds every edit: locale -> dotted path -> text. Only paths that exist as text
// in the site's built-in content can be saved.
const textPaths = new Set(flatten(rawDictionary('en')).map(([path]) => path).filter(editablePath));
async function readContent(env: Env): Promise<Overrides> { return ((await env.BOOKINGS.get('content', 'json')) as Overrides | null) || {}; }
async function saveText(env: Env, data: Record<string, unknown> | null) {
  const locale = text(data?.locale, 5), path = text(data?.path, 160);
  if (!publishedLocales.some(item => item.code === locale) || !textPaths.has(path)) return fail(400, 'That text cannot be edited.');
  const content = await readContent(env);
  const edits = { ...(content[locale] || {}) };
  // Line breaks are kept (some headings use them); other control characters are dropped.
  const value = typeof data?.value === 'string' ? data.value.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').replace(/\u2014/g, ', ').trim().slice(0, 6000) : '';
  if (data?.value === null) delete edits[path];
  else if (!value) return fail(400, 'Text cannot be empty. Use reset to go back to the original.');
  else edits[path] = value;
  if (Object.keys(edits).length) content[locale] = edits; else delete content[locale];
  await env.BOOKINGS.put('content', JSON.stringify(content));
  return json({ content });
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
    if (method === 'GET') return json({ settings: await readSettings(env), payments: dvConfigured(env) });
    if (method === 'PUT') {
      const data = await body(request);
      if (!data) return fail(400, 'Invalid request.');
      const settings = normaliseSettings(data);
      await env.BOOKINGS.put('settings', JSON.stringify(settings));
      return json({ settings, payments: dvConfigured(env) });
    }
  }
  if (parts[0] === 'content') {
    if (method === 'GET') return json({ content: await readContent(env) });
    if (method === 'PUT') return saveText(env, await body(request));
  }
  if (parts[0] === 'classes') {
    const courses = await readCourses(env);
    const save = async () => { await env.BOOKINGS.put('classes', JSON.stringify(courses)); return json({ classes: courses }); };
    if (!parts[1] && method === 'GET') return json({ classes: courses });
    const data = method === 'POST' || method === 'PATCH' ? await body(request) : null;
    const fields = (course: Course) => {
      if (data!.title !== undefined) course.title = text(data!.title, 100);
      if (data!.summary !== undefined) course.summary = text(data!.summary, 1000);
      if (data!.when !== undefined) course.when = text(data!.when, 120);
      if (data!.price !== undefined) course.price = text(data!.price, 60);
      if (data!.link !== undefined) { const link = text(data!.link, 300); course.link = /^https:\/\//.test(link) ? link : ''; }
      if (data!.open !== undefined) course.open = Boolean(data!.open);
    };
    if (!parts[1] && method === 'POST') {
      if (!data || text(data.title, 100).length < 2) return fail(400, 'Please give the class a title.');
      if (courses.length >= 50) return fail(409, 'Too many classes. Delete an old one first.');
      const course: Course = { id: crypto.randomUUID(), title: '', summary: '', when: '', price: '', link: '', open: true, created: Date.now(), enrolments: [] };
      fields(course); courses.unshift(course);
      return save();
    }
    const course = courses.find(item => item.id === parts[1]);
    if (!course) return fail(404, 'Class not found.');
    if (!parts[2] && method === 'PATCH') { if (!data) return fail(400, 'Invalid request.'); fields(course); if (course.title.length < 2) return fail(400, 'Please give the class a title.'); return save(); }
    if (!parts[2] && method === 'DELETE') { courses.splice(courses.indexOf(course), 1); return save(); }
    if (parts[2] === 'enrolments' && parts[3] && method === 'PATCH') {
      const entry = course.enrolments.find(item => item.userId === parts[3]);
      if (!entry || !data || !['requested', 'accepted', 'declined'].includes(data.status as string)) return fail(400, 'Invalid request.');
      entry.status = data.status as Enrolment['status'];
      return save();
    }
    return fail(404, 'Not found.');
  }
  if (parts[0] === 'messages') {
    let inbox = await readInbox(env);
    if (!parts[1] && method === 'GET') return json({ messages: inbox });
    const note = inbox.find(item => item.id === parts[1]);
    if (!note) return fail(404, 'Message not found.');
    if (method === 'PATCH') note.read = !note.read;
    else if (method === 'DELETE') inbox = inbox.filter(item => item !== note);
    else return fail(404, 'Not found.');
    await env.BOOKINGS.put('inbox', JSON.stringify(inbox));
    return json({ messages: inbox });
  }
  if (parts[0] === 'members') {
    if (!parts[1] && method === 'GET') {
      const members: unknown[] = [];
      let cursor: string | undefined;
      do {
        const page = await env.BOOKINGS.list({ prefix: 'user:', cursor });
        for (const key of page.keys) if (key.metadata) members.push(key.metadata);
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return json({ members });
    }
    const member = /^[0-9a-f-]{36}$/.test(parts[1] || '') ? ((await env.BOOKINGS.get(`user:${parts[1]}`, 'json')) as Member | null) : null;
    if (!member) return fail(404, 'Member not found.');
    // Reset: set a temporary password to pass on to the member; signs them out everywhere.
    if (parts[2] === 'password' && method === 'POST') {
      const temporary = [...crypto.getRandomValues(new Uint8Array(9))].map(byte => 'abcdefghjkmnpqrstuvwxyz23456789'[byte % 31]).join('').replace(/(.{3})(.{3})/, '$1-$2-');
      member.salt = newSalt(); member.hash = await hashPassword(temporary, member.salt); member.version += 1; member.updated = Date.now();
      await saveMember(env, member);
      return json({ ok: true, password: temporary });
    }
    if (!parts[2] && method === 'DELETE') {
      await removeMember(env, member);
      return json({ ok: true });
    }
    return fail(404, 'Not found.');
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
    if (parts[0] === 'account') return account(context, parts.slice(1));
    // Public: the edited text is what every visitor sees anyway. Cached briefly at the edge and in browsers.
    if (parts[0] === 'content' && !parts[1] && method === 'GET') return json({ content: await readContent(env) }, 200, { 'Cache-Control': 'public, max-age=60' });
    if (parts[0] === 'booking' && parts[1] === 'slots' && method === 'GET') {
      const settings = await readSettings(env);
      const busy = await readBusy(env);
      const now = Date.now();
      const pay = dvConfigured(env);
      return json({
        timezone: settings.timezone, maxDaysAhead: settings.maxDaysAhead, holdMinutes: settings.paymentHoldMinutes,
        services: bookableServices.map(slug => ({ slug, title: serviceTitle(slug), minutes: settings.durations[slug], price: pay ? settings.prices[slug] || 0 : 0, slots: pay && settings.prices[slug] > 0 ? openSlots(settings, slug, busy, now) : [] })),
      });
    }
    if (parts[0] === 'booking' && !parts[1] && method === 'POST') return createBooking(context);
    if (parts[0] === 'booking' && parts[1] === 'status' && method === 'GET') return bookingStatus(context);
    if (parts[0] === 'dvnet' && parts[1] === 'webhook' && method === 'POST') return dvWebhook(context);
    return fail(404, 'Not found.');
  } catch (error) {
    console.error(error);
    return fail(500, 'Something went wrong. Please try again.');
  }
}
