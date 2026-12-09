import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSettings, normaliseSettings, openSlots, signSession, verifySession, zonedToUtc, type Busy } from '../functions/lib.ts';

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
