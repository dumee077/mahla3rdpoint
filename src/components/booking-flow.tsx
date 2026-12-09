import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Dictionary } from '@/content/en';
import { services } from '@/content/services';
import { Eyebrow, PointMark } from './primitives';

type Offer = { slug: string; title: string; minutes: number; slots: number[] };
type Done = { ref: string; start: number; service: string };
const pad = (n: number) => String(n).padStart(2, '0');
// Local calendar date key for an instant, in the visitor's own timezone.
const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const timeLabel = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dateLabel = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function BookingFlow({ d }: { d: Dictionary }) {
  const t = d.booking;
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState('strategic-deep-dive');
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const [day, setDay] = useState('');
  const [slot, setSlot] = useState<number | null>(null);
  const [state, setState] = useState<'idle' | 'sending'>('idle');
  const [error, setError] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const [timezone, setTimezone] = useState('');

  async function load() {
    try {
      const response = await fetch('/api/booking/slots');
      if (!response.ok) throw new Error();
      setOffers(((await response.json()) as { services: Offer[] }).services); setLoadError(false);
    } catch { setLoadError(true); }
  }
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('service');
    if (requested) setSelected(requested);
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    load();
  }, []);

  const offer = offers?.find(item => item.slug === selected) || offers?.[0];
  const byDay = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const start of offer?.slots || []) { const key = dayKey(start); map.set(key, [...(map.get(key) || []), start]); }
    return map;
  }, [offer]);
  // Whenever the session changes, jump to the first date that has an open time.
  useEffect(() => {
    const first = offer?.slots[0];
    setSlot(null);
    if (first === undefined) { setDay(''); return; }
    const date = new Date(first);
    setDay(dayKey(first)); setMonth({ y: date.getFullYear(), m: date.getMonth() });
  }, [offer]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!offer || slot === null) return;
    const form = new FormData(event.currentTarget);
    setState('sending'); setError('');
    try {
      const response = await fetch('/api/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service: offer.slug, start: slot, timezone, name: form.get('name'), email: form.get('email'), phone: form.get('phone'), notes: form.get('notes'), website: form.get('website') }) });
      const result = (await response.json()) as { ref?: string; error?: string };
      if (!response.ok || !result.ref) { setError(result.error || t.unavailable); if (response.status === 409) { setSlot(null); load(); } return; }
      setDone({ ref: result.ref, start: slot, service: offer.title });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch { setError(t.unavailable); } finally { setState('idle'); }
  }

  if (done) return <div className="booking-done" role="status"><PointMark/><h2>{t.successTitle}</h2><p className="body-large">{t.successBody}</p><dl><div><dt>{t.reference}</dt><dd>{done.ref}</dd></div><div><dt>{done.service}</dt><dd>{dateLabel(done.start)}, {timeLabel(done.start)}</dd></div></dl><button type="button" className="text-button" onClick={() => { setDone(null); setSlot(null); load(); }}>{t.another}</button></div>;
  if (loadError) return <p className="booking-status" role="alert">{t.unavailable}</p>;
  if (!offers || !offer) return <p className="booking-status" role="status">{t.loading}</p>;

  const first = month ? new Date(month.y, month.m, 1) : new Date();
  const cells: (number | null)[] = [...Array((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate() }, (_, i) => i + 1)];
  const keys = [...byDay.keys()];
  const monthKey = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
  const hasEarlier = keys.some(key => key.slice(0, 7) < monthKey), hasLater = keys.some(key => key.slice(0, 7) > monthKey);
  const shift = (by: number) => { const next = new Date(first.getFullYear(), first.getMonth() + by, 1); setMonth({ y: next.getFullYear(), m: next.getMonth() }); };
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, i + 1).toLocaleDateString([], { weekday: 'short' })); // 1 Jan 2024 is a Monday
  const times = byDay.get(day) || [];
  const detail = services.find(item => item.slug === offer.slug);

  return <div className="booking-flow booking-engine">
    <div>
      <fieldset><legend className="eyebrow">{t.choose}</legend>{offers.map(item => { const info = services.find(service => service.slug === item.slug); return <label className={`booking-option ${item.slug === offer.slug ? 'selected' : ''}`} key={item.slug}><input type="radio" name="pathway" value={item.slug} checked={item.slug === offer.slug} onChange={() => setSelected(item.slug)}/><span><small>{item.minutes} {t.minutes}</small><strong>{item.title}</strong><span>{info?.description}</span></span><PointMark/></label>; })}</fieldset>
    </div>
    <div className="booking-summary">
      <Eyebrow>{t.pickTime}</Eyebrow>
      <h2>{offer.title}</h2>
      {detail && <p>{detail.detail}</p>}
      {keys.length === 0 ? <p className="booking-status" role="status">{t.noSlots}</p> : <>
        <div className="booking-calendar">
          <div className="calendar-head"><button type="button" onClick={() => shift(-1)} disabled={!hasEarlier} aria-label={t.previous}>‹</button><strong aria-live="polite">{first.toLocaleDateString([], { month: 'long', year: 'numeric' })}</strong><button type="button" onClick={() => shift(1)} disabled={!hasLater} aria-label={t.nextMonth}>›</button></div>
          <div className="calendar-grid" role="group" aria-label={t.pickTime}>
            {weekdays.map(name => <span className="calendar-weekday" key={name} aria-hidden="true">{name}</span>)}
            {cells.map((n, i) => { if (n === null) return <span key={`blank-${i}`}/>; const key = `${monthKey}-${pad(n)}`; const open = byDay.has(key); return <button type="button" key={key} disabled={!open} className={key === day ? 'selected' : ''} aria-pressed={key === day} aria-label={new Date(first.getFullYear(), first.getMonth(), n).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => { setDay(key); setSlot(null); }}>{n}</button>; })}
          </div>
        </div>
        <div className="booking-times">
          {times.length ? <><p className="eyebrow">{t.timesFor} {new Date(times[0]).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</p><div className="time-grid">{times.map(start => <button type="button" key={start} className={start === slot ? 'selected' : ''} aria-pressed={start === slot} onClick={() => setSlot(start)}>{timeLabel(start)}</button>)}</div></> : <p className="form-note">{t.noSlotsDay}</p>}
          <p className="form-note">{t.timezone}: {timezone.replace(/_/g, ' ') || '-'}</p>
        </div>
      </>}
      {slot !== null && <form className="booking-form" onSubmit={submit}>
        <Eyebrow>{t.details}</Eyebrow>
        <p className="booking-chosen"><span>{dateLabel(slot)}, {timeLabel(slot)}</span><button type="button" className="text-button" onClick={() => setSlot(null)}>{t.change}</button></p>
        <label>{t.name}<input name="name" autoComplete="name" required minLength={2} maxLength={60}/></label>
        <label>{t.email}<input name="email" type="email" autoComplete="email" required maxLength={120}/></label>
        <label>{t.phone}<input name="phone" type="tel" autoComplete="tel" maxLength={30}/></label>
        <label>{t.notes}<textarea name="notes" rows={4} maxLength={1500}/></label>
        <label className="booking-hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
        <label className="checkbox-label"><input type="checkbox" name="consent" required/><span>{t.consent}</span></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" className="action" disabled={state === 'sending'}><span>{state === 'sending' ? t.busy : t.submit}</span><PointMark/></button>
      </form>}
      {error && slot === null && <p role="alert" className="form-error">{error}</p>}
      <p className="form-note">{t.note}</p>
    </div>
  </div>;
}
