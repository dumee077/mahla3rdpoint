import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { navigate } from 'gatsby';
import { Crown } from './crown';
import Link from '@/components/link';
import type { Dictionary } from '@/content/en';
import { business } from '@/lib/config';
import { dateLocale, localPath, localServices } from '@/lib/i18n';
import { accountApi, accountMessage, type Member, type MemberBooking, type MemberClass, type SavedChart } from '@/lib/account';
import { BirthCharts } from './birth-chart';

// Tab order: overview, birth charts, bookings, classes, support, settings.
const icons = ['⊙', '☉', '◷', '◇', '?', '⚙'];
type Me = { user: Member; bookings: MemberBooking[]; charts: SavedChart[]; classes: MemberClass[] };
const tabNames = ['overview', 'charts', 'bookings', 'classes', 'support', 'settings'];
const live = (item: MemberBooking, now: number) => item.start > now && ['unpaid', 'pending', 'confirmed'].includes(item.status);

export function MemberSpace({ locale, d }: { locale: string; d: Dictionary }) {
  const t = d.x.space, p = d.x.account.portal, a = d.x.account.auth, k = d.x.account.classes, u = d.x.account.support;
  const dl = dateLocale(locale);
  const services = localServices(d);
  const [me, setMe] = useState<Me | null>(null);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ form: string; text: string; bad?: boolean } | null>(null);
  const signIn = `${localPath(locale, '/sign-in')}?next=${encodeURIComponent(localPath(locale, '/portal'))}`;

  useEffect(() => {
    const wanted = tabNames.indexOf(new URLSearchParams(window.location.search).get('tab') || '');
    if (wanted > 0) setActive(wanted);
    accountApi<Me>('me').then(setMe).catch(problem => {
      if (problem?.code === 'auth') navigate(`${localPath(locale, '/sign-in')}?next=${encodeURIComponent(window.location.pathname + window.location.search)}`, { replace: true }); else setError(accountMessage(d, problem));
    });
  }, []);
  // Any call that finds the session gone sends the visitor back to sign in.
  function failed(problem: unknown, form: string) {
    if ((problem as { code?: string })?.code === 'auth') { navigate(signIn, { replace: true }); return; }
    setNote({ form, text: accountMessage(d, problem), bad: true });
  }
  async function signOut() { await accountApi('logout', 'POST').catch(() => {}); navigate(localPath(locale, '/sign-in')); }
  async function cancel(id: string) {
    setBusy(id); setNote(null);
    try { const result = await accountApi<{ bookings: MemberBooking[] }>(`bookings/${id}/cancel`, 'POST'); setMe(current => current && { ...current, bookings: result.bookings }); setAsking(''); }
    catch (problem) { failed(problem, id); }
    setBusy('');
  }
  async function enrol(id: string, action: 'join' | 'leave') {
    setBusy(id); setNote(null);
    try { const result = await accountApi<{ classes: MemberClass[] }>(`classes/${id}/${action}`, 'POST'); setMe(current => current && { ...current, classes: result.classes }); }
    catch (problem) { failed(problem, id); }
    setBusy('');
  }
  async function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    setBusy('support'); setNote(null);
    try { await accountApi('messages', 'POST', Object.fromEntries(new FormData(element))); element.reset(); setNote({ form: 'support', text: u.sent }); }
    catch (problem) { failed(problem, 'support'); }
    setBusy('');
  }
  async function send(event: FormEvent<HTMLFormElement>, form: 'profile' | 'password' | 'delete') {
    event.preventDefault();
    const element = event.currentTarget;
    setBusy(form); setNote(null);
    try {
      const data = Object.fromEntries(new FormData(element));
      if (form === 'delete') { await accountApi('delete', 'POST', data); navigate(localPath(locale)); return; }
      const result = await accountApi<{ user: Member }>(form, form === 'profile' ? 'PATCH' : 'POST', data);
      setMe(current => current && { ...current, user: result.user });
      if (form === 'password') element.reset();
      setNote({ form, text: form === 'profile' ? p.saved : p.changed });
    } catch (problem) { failed(problem, form); }
    setBusy('');
  }

  if (!me) return <section className="space-preview"><div className="space-loading" role="status">{error ? <><p>{error}</p><Link className="pill primary" href={signIn}>{a.signIn} ↗</Link></> : <p>{p.loading}</p>}</div></section>;

  const now = Date.now();
  const title = (slug: string) => services.find(item => item.slug === slug)?.title || slug;
  const when = (ms: number) => `${new Date(ms).toLocaleDateString(dl, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${new Date(ms).toLocaleTimeString(dl, { hour: 'numeric', minute: '2-digit' })}`;
  const upcoming = me.bookings.filter(item => live(item, now)).sort((x, y) => x.start - y.start);
  const past = me.bookings.filter(item => !live(item, now));
  const next = upcoming[0];
  const booking = (item: MemberBooking) => <li key={item.id} className="member-booking">
    <div><h3>{title(item.service)}</h3><p>{when(item.start)} · {item.minutes} {d.booking.minutes}</p><small>{p.reference} <bdi>{item.ref}</bdi>{item.price > 0 && <> · <bdi>{item.price} USDT</bdi></>}</small></div>
    <span className={`member-status ${item.status}`}>{p.statuses[item.status]}</span>
    {live(item, now) && <div className="member-booking-actions">
      {item.payUrl && <a className="pill primary" href={item.payUrl} target="_blank" rel="noopener noreferrer">{p.pay} ↗</a>}
      {asking === item.id
        ? <span className="member-ask">{p.cancelAsk} <button type="button" className="text-button" disabled={busy === item.id} onClick={() => cancel(item.id)}>{p.cancelYes}</button> <button type="button" className="text-button" onClick={() => setAsking('')}>{p.cancelNo}</button></span>
        : <button type="button" className="text-button" onClick={() => { setAsking(item.id); setNote(null); }}>{p.cancel}</button>}
      {note?.form === item.id && <p className="auth-error" role="alert">{note.text}</p>}
    </div>}
  </li>;
  const message = (form: string) => <p className={note?.form === form && !note.bad ? 'auth-ok' : 'auth-error'} role="status">{note?.form === form ? note.text : ''}</p>;
  const empty = (symbol: string, heading: string, body: string, action: ReactNode) => <div className="space-empty"><span aria-hidden="true">{symbol}</span><h2>{heading}</h2><p>{body}</p>{action}</div>;

  return <section className="space-preview member-space"><div className="space-layout">
    <aside className="space-sidebar"><Crown className="space-emblem"/><p>{t.side}<br/><em>{t.sideAccent}</em></p>
      <nav aria-label={d.ui.portal}>{t.tabs.map((tab, i) => <button key={tab} aria-current={active === i ? 'page' : undefined} onClick={() => { setActive(i); setNote(null); }}><span aria-hidden="true">{icons[i]}</span>{tab}<span className="sidebar-arrow">↗</span></button>)}</nav>
      <button type="button" className="text-button member-signout" onClick={signOut}>{p.signOut}</button>
      <Link href={localPath(locale)}>← {t.back}</Link>
    </aside>
    <div className="space-content">
      <div className="space-heading"><div><span className="eyebrow">{t.eyebrow}</span><h1>{active === 0 ? <>{p.welcome} <bdi>{me.user.name.split(' ')[0]}</bdi>.</> : t.tabs[active]}</h1></div></div>
      {active === 0 && <>
        <div className="dashboard-welcome"><div><span className="eyebrow">{p.next}</span>
          {next ? <><h2>{title(next.service)}</h2><p className="member-next">{when(next.start)}</p><span className={`member-status ${next.status}`}>{p.statuses[next.status]}</span><div className="member-next-actions">{next.payUrl && <a className="pill primary" href={next.payUrl} target="_blank" rel="noopener noreferrer">{p.pay} ↗</a>}<button type="button" className="text-link" onClick={() => setActive(2)}>{p.viewAll}</button></div></>
            : <><h2>{t.pause}<br/><em>{t.pauseAccent}</em></h2><p className="member-next">{p.noUpcoming}</p><Link className="pill primary" href={localPath(locale, '/booking')}>{p.book} ↗</Link></>}
        </div><div className="dashboard-orbits" aria-hidden="true"><i/><i/><i/><Crown/></div></div>
        <div className="dashboard-grid">{t.cards.map((card, i) => <button key={card.title} className={`dashboard-card ${i === 0 ? 'chart-tile' : ''}`} onClick={() => setActive(i + 1)}><span className="eyebrow">{card.eyebrow}</span><h3>{card.title}</h3><p>{card.body}</p><span className="tile-link">{card.link} ↗</span></button>)}</div>
        <div className="reflection-note"><Crown/><div><span className="eyebrow">{t.questionLabel}</span><p>{t.question}</p></div></div>
      </>}
      {active === 1 && <BirthCharts locale={locale} d={d} charts={me.charts} onChange={charts => setMe(current => current && { ...current, charts })} onAuth={() => navigate(signIn, { replace: true })}/>}
      {active === 2 && (me.bookings.length === 0
        ? empty('◷', p.noBookings, p.noBookingsBody, <Link className="pill primary" href={localPath(locale, '/booking')}>{p.book} ↗</Link>)
        : <div className="member-bookings">
          {upcoming.length > 0 && <><h2 className="eyebrow">{p.upcoming}</h2><ul>{upcoming.map(booking)}</ul></>}
          {past.length > 0 && <><h2 className="eyebrow">{p.past}</h2><ul className="past">{past.map(booking)}</ul></>}
          <Link className="pill" href={localPath(locale, '/booking')}>{p.book} ↗</Link>
        </div>)}
      {active === 3 && <div className="member-classes"><p className="chart-intro">{k.intro}</p>
        {me.classes.length === 0 ? empty('✧', t.emptyTitles[3], k.none, <Link className="pill primary" href={localPath(locale, '/academy')}>{d.academy.label} ↗</Link>)
          : <ul>{me.classes.map(item => <li key={item.id} className="member-booking">
            <div><h3 dir="auto">{item.title}</h3>{item.when && <p dir="auto">{item.when}{item.price && <> · {item.price}</>}</p>}{item.summary && <p className="class-summary" dir="auto">{item.summary}</p>}</div>
            {item.status ? <span className={`member-status ${item.status === 'accepted' ? 'confirmed' : item.status === 'declined' ? 'cancelled' : 'unpaid'}`}>{k[item.status]}</span> : !item.open ? <span className="member-status cancelled">{k.closed}</span> : null}
            <div className="member-booking-actions">
              {!item.status && item.open && <button type="button" className="pill primary" disabled={busy === item.id} onClick={() => enrol(item.id, 'join')}>{k.request}</button>}
              {item.status === 'accepted' && (item.link ? <a className="pill primary" href={item.link} target="_blank" rel="noopener noreferrer">{k.join} ↗</a> : <span className="member-ask">{k.linkSoon}</span>)}
              {item.status && <button type="button" className="text-button" disabled={busy === item.id} onClick={() => enrol(item.id, 'leave')}>{k.leave}</button>}
              {note?.form === item.id && <p className="auth-error" role="alert">{note.text}</p>}
            </div>
          </li>)}</ul>}
      </div>}
      {active === 4 && <div className="member-settings"><form className="auth-form" onSubmit={write}><h2>{t.emptyTitles[4]}</h2><p>{u.intro}</p>
        <label>{u.subject}<input name="subject" maxLength={80}/></label>
        <label>{u.message}<textarea name="message" rows={6} required minLength={10} maxLength={2000}/></label>
        {message('support')}<button className="pill primary" type="submit" disabled={busy === 'support'}>{busy === 'support' ? a.busy : u.send}</button>
      </form><div className="auth-form support-direct"><h2>{u.direct}</h2><a href={`mailto:${business.email}`} dir="ltr">{business.email}</a><a href={business.telegram} target="_blank" rel="noopener noreferrer">Telegram ↗</a><a href={business.instagram} target="_blank" rel="noopener noreferrer">Instagram ↗</a><Link href={localPath(locale, '/contact')}>{d.x.signin.contact} ↗</Link></div></div>}
      {active === 5 && <div className="member-settings">
        <form className="auth-form" onSubmit={event => send(event, 'profile')}><h2>{p.profile}</h2>
          <label>{a.name}<input name="name" defaultValue={me.user.name} autoComplete="name" required minLength={2} maxLength={60}/></label>
          <label>{a.email}<input value={me.user.email} readOnly dir="ltr"/></label>
          <label>{a.phone}<input name="phone" type="tel" defaultValue={me.user.phone} autoComplete="tel" maxLength={30} dir="ltr"/></label>
          {message('profile')}<button className="pill primary" type="submit" disabled={busy === 'profile'}>{busy === 'profile' ? a.busy : p.save}</button>
          <small>{p.memberSince} {new Date(me.user.created).toLocaleDateString(dl, { month: 'long', year: 'numeric' })}</small>
        </form>
        <form className="auth-form" onSubmit={event => send(event, 'password')}><h2>{p.passwordTitle}</h2>
          <input type="text" name="username" autoComplete="username" value={me.user.email} readOnly hidden/>
          <label>{p.current}<input name="current" type="password" autoComplete="current-password" required maxLength={200} dir="ltr"/></label>
          <label>{p.newPassword}<input name="next" type="password" autoComplete="new-password" required minLength={8} maxLength={200} dir="ltr"/><small>{a.passwordHint}</small></label>
          {message('password')}<button className="pill primary" type="submit" disabled={busy === 'password'}>{busy === 'password' ? a.busy : p.change}</button>
        </form>
        <form className="auth-form member-delete" onSubmit={event => send(event, 'delete')}><h2>{p.deleteTitle}</h2><p>{p.deleteBody}</p>
          <label>{p.deleteConfirm}<input name="current" type="password" autoComplete="current-password" required maxLength={200} dir="ltr"/></label>
          {message('delete')}<button className="pill" type="submit" disabled={busy === 'delete'}>{busy === 'delete' ? a.busy : p.deleteCta}</button>
        </form>
      </div>}
    </div>
  </div></section>;
}
