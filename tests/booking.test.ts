import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSettings, isPaidInFull, normaliseSettings, openSlots, signSession, verifySession, webhookSignature, zonedToUtc, type Busy } from '../functions/lib.ts';

const monday = Date.UTC(2027, 0, 4, 0, 0); // Monday 4 January 2027, 00:00 UTC
const iso = (ms: number) => new Date(ms).toISOString();

test('wall-clock times convert to UTC across daylight saving', () => {
  assert.equal(iso(zonedToUtc('2027-01-15', 600, 'Europe/London')!), '2027-01-15T10:00:00.000Z');
  assert.equal(iso(zonedToUtc('2027-07-15', 600, 'Europe/London')!), '2027-07-15T09:00:00.000Z');
  assert.equal(iso(zonedToUtc('2027-01-15', 600, 'Asia/Tehran')!), '2027-01-15T06:30:00.000Z');
  assert.equal(zonedToUtc('2027-03-28', 90, 'Europe/London'), null); // 01:30 does not exist that night
});
test('slots respect hours, notice, blocked dates and weekends', () => {
  const settings = normaliseSettings({ ...defaultSettings, minNoticeHours: 24, maxDaysAhead: 7, blocked: ['2027-01-06'] });
  const slots = openSlots(settings, 'strategic-deep-dive', [], monday).map(iso);
  assert.equal(slots[0], '2027-01-05T10:00:00.000Z');           // nothing inside the notice window
  assert.ok(slots.includes('2027-01-05T15:00:00.000Z'));        // 120 minutes still fits before 17:00
  assert.ok(!slots.includes('2027-01-05T16:00:00.000Z'));       // would run past closing
  assert.ok(!slots.some(slot => slot.startsWith('2027-01-06'))); // blocked date
  assert.ok(!slots.some(slot => slot.startsWith('2027-01-09') || slot.startsWith('2027-01-10'))); // weekend
});
test('existing bookings and their buffer remove overlapping slots', () => {
  const settings = normaliseSettings({ ...defaultSettings, bufferMinutes: 15 });
  const busy: Busy = [[Date.UTC(2027, 0, 5, 12), Date.UTC(2027, 0, 5, 13)]];
  const slots = openSlots(settings, 'matrix-audit', busy, monday).map(iso);
  assert.ok(slots.includes('2027-01-05T10:00:00.000Z'));
  for (const hour of ['11', '12', '13']) assert.ok(!slots.includes(`2027-01-05T${hour}:00:00.000Z`));
  assert.ok(slots.includes('2027-01-05T14:00:00.000Z'));
});
test('settings input is sanitised', () => {
  const s = normaliseSettings({ timezone: 'Not/AZone', slotStep: 7, maxDaysAhead: 99999, week: [{ on: true, start: '18:00', end: '09:00' }], blocked: ['nope', '2027-02-01'], durations: { 'matrix-audit': 5 } });
  assert.equal(s.timezone, 'UTC'); assert.equal(s.slotStep, 60); assert.equal(s.maxDaysAhead, 180);
  assert.equal(s.week[0].on, false); assert.deepEqual(s.blocked, ['2027-02-01']); assert.equal(s.durations['matrix-audit'], 15);
});
test('admin sessions verify only with the right secret and before expiry', async () => {
  const token = await signSession('secret', 2000);
  assert.equal(await verifySession('secret', token, 1000), true);
  assert.equal(await verifySession('secret', token, 3000), false);
  assert.equal(await verifySession('other', token, 1000), false);
  assert.equal(await verifySession('secret', `9999.${token.split('.')[1]}`, 1000), false);
});
test('unpaid holds block a slot only until they expire', () => {
  const settings = normaliseSettings(defaultSettings);
  const slot = Date.UTC(2027, 0, 5, 10);
  const held: Busy = [[slot, slot + 3600000, monday + 60000]];
  assert.ok(!openSlots(settings, 'matrix-audit', held, monday).includes(slot));
  assert.ok(openSlots(settings, 'matrix-audit', held, monday + 120000).includes(slot));
});
test('prices are sanitised and payment completeness allows rate rounding', () => {
  const s = normaliseSettings({ prices: { 'matrix-audit': 149.999, 'natal-map': -5, 'sovereign-flow': 'x' }, paymentHoldMinutes: 5 });
  assert.equal(s.prices['matrix-audit'], 150); assert.equal(s.prices['natal-map'], 0); assert.equal(s.prices['sovereign-flow'], 0); assert.equal(s.paymentHoldMinutes, 15);
  assert.equal(isPaidInFull(149, 150), true); assert.equal(isPaidInFull(140, 150), false); assert.equal(isPaidInFull(0, 0), false);
});
test('webhook signature is sha256 of body plus secret', async () => {
  // printf '%s' '{"a":1}secret' | sha256sum
  assert.equal(await webhookSignature('{"a":1}', 'secret'), '95c28504456d6b33d318930a54f904d648bc8aa88448003ecc99a03838c99c5d');
  assert.notEqual(await webhookSignature('{"a":1}', 'secret'), await webhookSignature('{"a":2}', 'secret'));
});

test('member passwords hash with a salt and sessions end when the password changes', async () => {
  const { hashPassword, newSalt, signMember, verifyMember, memberTokenId } = await import('../functions/lib.ts');
  const salt = newSalt();
  const hash = await hashPassword('correct horse', salt);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(await hashPassword('correct horse', salt), hash);
  assert.notEqual(await hashPassword('correct horse', newSalt()), hash);
  assert.notEqual(await hashPassword('wrong horse', salt), hash);
  const id = '123e4567-e89b-42d3-a456-426614174000', now = Date.now();
  const token = await signMember('secret', id, 1, now + 1000);
  assert.equal(memberTokenId(token, now), id);
  assert.equal(await verifyMember('secret', token, 1, now), true);
  assert.equal(await verifyMember('secret', token, 2, now), false); // password changed
  assert.equal(await verifyMember('other', token, 1, now), false);
  assert.equal(await verifyMember('secret', token, 1, now + 2000), false); // expired
  assert.equal(await verifyMember('secret', token.replace(id, id.replace('1', '2')), 1, now), false);
});
