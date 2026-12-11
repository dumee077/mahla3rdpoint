import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Dictionary } from '@/content/en';
import Link from '@/components/link';
import { dateLocale, localPath, localServices } from '@/lib/i18n';
import { Eyebrow, PointMark } from './primitives';

type Offer = { slug: string; title: string; minutes: number; price: number; slots: number[] };
type Done = { ref: string; start: number; service: string };
// A booking that is waiting for (or has just received) its USDT payment.
type Pay = { id: string; ref: string; status: string; service: string; slug?: string; start: number; price: number; paid: number; hold: number; payUrl: string };
const STORE = 'mahla-pending-booking';
const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const pad = (n: number) => String(n).padStart(2, '0');
// Local calendar date key for an instant, in the visitor's own timezone.
const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export function BookingFlow({ locale, d }: { locale: string; d: Dictionary }) {
  const t = d.booking;
  const dl = dateLocale(locale);
  const services = localServices(d);
  const titleOf = (slug: string, fallback: string) => services.find(item => item.slug === slug)?.title || fallback;
  const timeLabel = (ms: number) => new Date(ms).toLocaleTimeString(dl, { hour: 'numeric', minute: '2-digit' });
  const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(dl, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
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
  const [pay, setPay] = useState<Pay | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Signed-in members get their details filled in, and the booking is linked to their account.
  const [member, setMember] = useState<{ name: string; email: string; phone: string } | null>(null);

  async function load() {
    try {
      const response = await fetch('/api/booking/slots');
      if (!response.ok) throw new Error();
      const list = ((await response.json()) as { services: Offer[] }).services;
      setOffers(list); setLoadError(false);
      // Start on a session that can be booked, unless the link asked for a particular one.
      if (!new URLSearchParams(window.location.search).get('service')) setSelected(current => (list.find(item => item.slug === current)?.price ? current : list.find(item => item.price > 0)?.slug || current));
    } catch { setLoadError(true); }
  }
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('service');
    if (requested) setSelected(requested);
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    fetch('/api/account/me').then(response => (response.ok ? response.json() : null)).then(result => result?.user && setMember(result.user)).catch(() => {});
    load();
    // Returning from the payment page: pick the reservation back up.
    try { const saved = localStorage.getItem(STORE); if (saved) refresh(saved); } catch {}
  }, []);

  async function refresh(id: string) {
    try {
      const response = await fetch(`/api/booking/status?id=${encodeURIComponent(id)}`);
      if (response.status === 404) { forget(); return; }
      if (response.ok) { setPay((await response.json()) as Pay); setNow(Date.now()); }
    } catch {}
  }
  function forget() { try { localStorage.removeItem(STORE); } catch {} setPay(null); setSlot(null); load(); }
  // While payment is outstanding, check every few seconds for the confirmation.
  const waiting = pay?.status === 'unpaid' && pay.hold > now;
  useEffect(() => {
    if (!pay || !waiting) return;
    const timer = window.setInterval(() => refresh(pay.id), 8000);
    return () => window.clearInterval(timer);
  }, [pay?.id, waiting]); // eslint-disable-line react-hooks/exhaustive-deps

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
      const result = (await response.json()) as { ref?: string; error?: string; code?: string; id?: string; payUrl?: string; price?: number; hold?: number };
      if (!response.ok || !result.ref) { setError(result.code === 'unpriced' ? t.onRequestBody : result.error || t.unavailable); if (response.status === 409) { setSlot(null); load(); } return; }
      if (result.id && result.payUrl) {
        try { localStorage.setItem(STORE, result.id); } catch {}
        setPay({ id: result.id, ref: result.ref, status: 'unpaid', service: offer.title, slug: offer.slug, start: slot, price: result.price || 0, paid: 0, hold: result.hold || 0, payUrl: result.payUrl }); setNow(Date.now());
      } else setDone({ ref: result.ref, start: slot, service: titleOf(offer.slug, offer.title) });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch { setError(t.unavailable); } finally { setState('idle'); }
  }

  if (pay) {
    const paid = pay.status === 'confirmed' || pay.status === 'completed', review = pay.status === 'pending', open = pay.status === 'unpaid' && pay.hold > now;
    const rows = <dl><div><dt>{t.reference}</dt><dd>{pay.ref}</dd></div><div><dt>{titleOf(pay.slug || '', pay.service)}</dt><dd>{dateLabel(pay.start)}, {timeLabel(pay.start)}</dd></div>{open && <><div><dt>{t.amount}</dt><dd>{money(pay.price)} {t.price}</dd></div>{pay.paid > 0 && <div><dt>{t.received}</dt><dd>{money(pay.paid)} {t.price}</dd></div>}<div><dt>{t.heldUntil}</dt><dd>{timeLabel(pay.hold)}</dd></div></>}</dl>;
    if (paid || review) return <div className="booking-done" role="status"><PointMark/><h2>{t.paidTitle}</h2><p className="body-large">{paid ? t.paidBody : t.reviewBody}</p>{rows}<button type="button" className="text-button" onClick={forget}>{t.another}</button></div>;
    if (!open) return <div className="booking-done" role="status"><PointMark/><h2>{t.expiredTitle}</h2><p className="body-large">{t.expiredBody}</p>{rows}<button type="button" className="text-button" onClick={forget}>{t.another}</button></div>;
    return <div className="booking-done booking-pay"><Eyebrow>{t.payStep}</Eyebrow><h2>{t.payTitle}</h2><p className="body-large">{t.payBody}</p>{rows}<a className="action" href={pay.payUrl} target="_blank" rel="noopener noreferrer"><span>{t.payCta}</span><PointMark/></a><p className="booking-waiting" role="status"><i aria-hidden="true"/>{t.waiting}</p><p className="form-note">{t.payNote}</p><button type="button" className="text-button" onClick={forget}>{t.cancelPay}</button></div>;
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
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, i + 1).toLocaleDateString(dl, { weekday: 'short' })); // 1 Jan 2024 is a Monday
  const times = byDay.get(day) || [];
  const detail = services.find(item => item.slug === offer.slug);

  return <div className="booking-flow booking-engine">
    <div>
      <fieldset><legend className="eyebrow">{t.choose}</legend>{offers.map(item => { const info = services.find(service => service.slug === item.slug); return <label className={`booking-option ${item.slug === offer.slug ? 'selected' : ''}`} key={item.slug}><input type="radio" name="pathway" value={item.slug} checked={item.slug === offer.slug} onChange={() => setSelected(item.slug)}/><span><small>{item.minutes} {t.minutes}{` · ${item.price > 0 ? `${money(item.price)} ${t.price}` : t.onRequest}`}</small><strong>{info?.title || item.title}</strong><span>{info?.description}</span></span><PointMark/></label>; })}</fieldset>
    </div>
    <div className="booking-summary">
      <Eyebrow>{t.pickTime}</Eyebrow>
      <h2>{detail?.title || offer.title}</h2>
      {detail && <p>{detail.detail}</p>}
      {offer.price > 0 && <p className="booking-price"><span>{t.sessionPrice}</span><strong>{money(offer.price)} {t.price}</strong><small>{t.priceTerms}</small></p>}
      {!(offer.price > 0) ? <div className="booking-status booking-request"><strong>{t.onRequest}</strong><p>{t.onRequestBody}</p><Link className="pill primary" href={localPath(locale, '/contact')}>{t.helpCta} ↗</Link></div> : keys.length === 0 ? <p className="booking-status" role="status">{t.noSlots}</p> : <>
        <div className="booking-calendar">
          <div className="calendar-head"><button type="button" onClick={() => shift(-1)} disabled={!hasEarlier} aria-label={t.previous}>‹</button><strong aria-live="polite">{first.toLocaleDateString(dl, { month: 'long', year: 'numeric' })}</strong><button type="button" onClick={() => shift(1)} disabled={!hasLater} aria-label={t.nextMonth}>›</button></div>
          <div className="calendar-grid" role="group" aria-label={t.pickTime}>
            {weekdays.map(name => <span className="calendar-weekday" key={name} aria-hidden="true">{name}</span>)}
            {cells.map((n, i) => { if (n === null) return <span key={`blank-${i}`}/>; const key = `${monthKey}-${pad(n)}`; const open = byDay.has(key); return <button type="button" key={key} disabled={!open} className={key === day ? 'selected' : ''} aria-pressed={key === day} aria-label={new Date(first.getFullYear(), first.getMonth(), n).toLocaleDateString(dl, { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => { setDay(key); setSlot(null); }}>{n}</button>; })}
          </div>
        </div>
        <div className="booking-times">
          {times.length ? <><p className="eyebrow">{t.timesFor} {new Date(times[0]).toLocaleDateString(dl, { weekday: 'long', day: 'numeric', month: 'long' })}</p><div className="time-grid">{times.map(start => <button type="button" key={start} className={start === slot ? 'selected' : ''} aria-pressed={start === slot} onClick={() => setSlot(start)}>{timeLabel(start)}</button>)}</div></> : <p className="form-note">{t.noSlotsDay}</p>}
          <p className="form-note">{t.timezone}: {timezone.replace(/_/g, ' ') || '-'}</p>
        </div>
      </>}
      {slot !== null && <form className="booking-form" onSubmit={submit}>
        <Eyebrow>{t.details}</Eyebrow>
        <p className="booking-chosen"><span>{dateLabel(slot)}, {timeLabel(slot)}</span><button type="button" className="text-button" onClick={() => setSlot(null)}>{t.change}</button></p>
        <label>{t.name}<input name="name" key={member?.email} defaultValue={member?.name} autoComplete="name" required minLength={2} maxLength={60}/></label>
        <label>{t.email}<input name="email" type="email" key={member?.email} defaultValue={member?.email} autoComplete="email" required maxLength={120}/></label>
        <label>{t.phone}<input name="phone" type="tel" key={member?.email} defaultValue={member?.phone} autoComplete="tel" maxLength={30}/></label>
        <label>{t.notes}<textarea name="notes" rows={4} maxLength={1500}/></label>
        <label className="booking-hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
        <label className="checkbox-label"><input type="checkbox" name="consent" required/><span>{t.consent}</span></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" className="action" disabled={state === 'sending'}><span>{state === 'sending' ? t.busy : `${t.payNow} · ${money(offer.price)} ${t.price}`}</span><PointMark/></button>
      </form>}
      {error && slot === null && <p role="alert" className="form-error">{error}</p>}
      <p className="form-note">{t.payNote}</p>
    </div>
  </div>;
}
