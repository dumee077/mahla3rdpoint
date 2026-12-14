import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BrandLogo } from '@/components/brand-logo';
import { editablePath, flatten, type Overrides } from '@/lib/content';
import { publishedLocales, rawDictionary } from '@/lib/i18n';
import '../../styles/globals.css';
import '../../styles/aura.css';
import '../../styles/admin.css';

type Status = 'unpaid' | 'pending' | 'confirmed' | 'cancelled' | 'completed';
interface Payment { tx: string; amount: number; currency: string; at: number }
interface Booking { id: string; ref: string; service: string; start: number; minutes: number; status: Status; name: string; email: string; phone: string; timezone: string; created: number; price?: number; paid?: number; hold?: number; payments?: Payment[]; notes?: string; adminNote?: string }
interface DayHours { on: boolean; start: string; end: string }
interface Settings { timezone: string; slotStep: number; minNoticeHours: number; maxDaysAhead: number; bufferMinutes: number; durations: Record<string, number>; week: DayHours[]; blocked: string[]; prices: Record<string, number>; paymentHoldMinutes: number }

const serviceNames: Record<string, string> = { 'strategic-deep-dive': 'Strategic Deep Dive', 'matrix-audit': 'Matrix Audit', 'sovereign-flow': 'Sovereign Flow', 'natal-map': 'The Natal Map' };
const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const filters = ['upcoming', 'pending', 'unpaid', 'confirmed', 'past', 'cancelled', 'all'] as const;
const statusLabel = (b: Booking, now: number) => (b.status === 'unpaid' ? ((b.hold || 0) > now ? 'awaiting payment' : 'payment expired') : b.status);
type Filter = typeof filters[number];

const tabs = ['bookings', 'availability', 'members', 'classes', 'messages', 'content'] as const;
type Tab = typeof tabs[number];
class Unauthorised extends Error {}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, { credentials: 'same-origin', ...init, headers: init?.body ? { 'Content-Type': 'application/json' } : undefined });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== 'login') throw new Unauthorised();
  if (!response.ok) throw new Error((data as { error?: string }).error || 'Request failed.');
  return data as T;
}
const when = (ms: number, timeZone?: string) => new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });

export default function Admin() {
  const [auth, setAuth] = useState<'checking' | 'out' | 'in'>('checking');
  const [tab, setTab] = useState<Tab>('bookings');
  useEffect(() => { api('me').then(() => setAuth('in')).catch(() => setAuth('out')); }, []);
  const signOut = useCallback(() => { api('logout', { method: 'POST' }).catch(() => {}).finally(() => setAuth('out')); }, []);
  const expired = useCallback((error: unknown) => { if (error instanceof Unauthorised) { setAuth('out'); return true; } return false; }, []);

  return <div className="admin">
    <header className="admin-header"><a href="/en/" aria-label="Back to website"><BrandLogo/></a><span className="eyebrow">ADMIN</span>{auth === 'in' && <button type="button" className="admin-button quiet" onClick={signOut}>Sign out</button>}</header>
    <main className="admin-main">
      {auth === 'checking' && <p role="status">Loading...</p>}
      {auth === 'out' && <Login onDone={() => setAuth('in')}/>}
      {auth === 'in' && <>
        <nav className="admin-tabs" aria-label="Sections">{tabs.map(name => <button type="button" key={name} className={tab === name ? 'selected' : ''} aria-current={tab === name ? 'page' : undefined} onClick={() => setTab(name)}>{name[0].toUpperCase() + name.slice(1)}</button>)}</nav>
        {tab === 'bookings' ? <Bookings expired={expired}/> : tab === 'availability' ? <Availability expired={expired}/> : tab === 'members' ? <Members expired={expired}/> : tab === 'classes' ? <Classes expired={expired}/> : tab === 'messages' ? <Messages expired={expired}/> : <Content expired={expired}/>}
      </>}
    </main>
  </div>;
}
export function Head() { return <><html lang="en"/><title>Admin | MAHLA</title><meta name="robots" content="noindex, nofollow"/></>; }

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try { await api('login', { method: 'POST', body: JSON.stringify({ password: new FormData(event.currentTarget).get('password') }) }); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Sign in failed.'); } finally { setBusy(false); }
  }
  return <form className="admin-card admin-login" onSubmit={submit}><h1>Sign in</h1><p>Enter the admin password to manage bookings.</p><label>Password<input name="password" type="password" autoComplete="current-password" required autoFocus/></label>{error && <p role="alert" className="form-error">{error}</p>}<button className="admin-button" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button></form>;
}

// Friendly names for the groups of text, in the order they are listed.
const sectionNames: Record<string, string> = {
  'x.hero': 'Home: top of page', 'x.stats': 'Home: numbers', 'x.intro': 'Home: introduction', manifesto: 'Home: manifesto', 'x.path': 'Home: the method', method: 'The method (steps)',
  'x.aura': 'Home: sovereignty poster', sovereignty: 'Sovereignty', 'x.offer': 'Home: packages heading', work: 'Work with Mahla page', services: 'Packages (names and descriptions)',
  about: 'About', 'x.video': 'Videos', journal: 'Journal', articles: 'Journal articles', threshold: 'Closing banner', 'x.teaser': 'Home: member space teaser',
  booking: 'Booking page', contact: 'Contact page', academy: 'Academy page', 'x.academyArt': 'Academy artwork words', chart: 'Birth chart page', legal: 'Privacy and terms',
  brand: 'Brand line', nav: 'Menu', 'x.navLinks': 'Header links', footer: 'Footer', ui: 'Buttons and small labels', 'x.signin': 'Sign-in page artwork', 'x.space': 'Member space',
  'x.account': 'Member space: forms, charts, classes', seo: 'Search engine titles and descriptions', 'x.home': 'Other', 'x.signIn': 'Other', 'x.motion': 'Other', 'x.notFoundTitle': 'Other',
};
const sectionOf = (path: string) => { const parts = path.split('.'); const key = parts[0] === 'x' ? `x.${parts[1]}` : parts[0]; return sectionNames[key] || key; };
const sectionOrder = [...new Set(Object.values(sectionNames))];
// "method.steps.0.title" -> "steps › 1 › title"
const fieldLabel = (path: string) => path.split('.').slice(path.startsWith('x.') ? 2 : 1).map(part => (/^\d+$/.test(part) ? String(Number(part) + 1) : part.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ').toLowerCase())).join(' › ') || path;

// A simple editor for the words on the site: pick a language, find the text, change it, save.
function Content({ expired }: { expired: (error: unknown) => boolean }) {
  const [content, setContent] = useState<Overrides | null>(null);
  const [locale, setLocale] = useState('en');
  const [section, setSection] = useState(sectionOrder[0]);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(''); const [error, setError] = useState(''); const [saved, setSaved] = useState('');
  useEffect(() => { api<{ content: Overrides }>('content').then(data => setContent(data.content)).catch(e => { if (!expired(e)) setError((e as Error).message); }); }, [expired]);
  const fields = useMemo(() => { const english = new Map(flatten(rawDictionary('en'))); return flatten(rawDictionary(locale)).filter(([path]) => editablePath(path)).map(([path, original]) => ({ path, original, english: english.get(path) || '', section: sectionOf(path) })); }, [locale]);
  const edits = content?.[locale] || {};
  const needle = query.trim().toLowerCase();
  const shown = fields.filter(field => (needle.length >= 2 ? `${edits[field.path] ?? ''}\n${field.original}\n${field.english}`.toLowerCase().includes(needle) : field.section === section));
  const rtl = publishedLocales.find(item => item.code === locale)?.direction === 'rtl';
  const key = (path: string) => `${locale}:${path}`;
  async function save(path: string, value: string | null) {
    setBusy(path); setError(''); setSaved('');
    try {
      setContent((await api<{ content: Overrides }>('content', { method: 'PUT', body: JSON.stringify({ locale, path, value }) })).content);
      setDrafts(current => { const next = { ...current }; delete next[key(path)]; return next; });
      setSaved(path);
    } catch (e) { if (!expired(e)) setError((e as Error).message); }
    setBusy('');
  }
  const count = Object.keys(edits).length;
  return <section className="admin-card content-editor">
    <h2>Website text</h2>
    <p>Change the words on the site. Pick a language, then choose a part of the site or search for the words you want to change. A saved change shows on the live site within about a minute. Layout, images and links are not edited here.</p>
    <div className="content-controls">
      <label>Language<select value={locale} onChange={event => { setLocale(event.target.value); setSaved(''); }}>{publishedLocales.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
      <label>Part of the site<select value={section} disabled={needle.length >= 2} onChange={event => setSection(event.target.value)}>{sectionOrder.map(name => <option key={name}>{name}</option>)}</select></label>
      <label>Search all text<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Type words you see on the page"/></label>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {!content ? <p role="status">Loading...</p> : <>
      <p className="content-count">{needle.length >= 2 ? `${shown.length} match${shown.length === 1 ? '' : 'es'}` : `${shown.length} pieces of text`} · {count} edited in this language</p>
      <ul className="content-fields">{shown.slice(0, 80).map(field => {
        const current = edits[field.path] ?? field.original, draft = drafts[key(field.path)] ?? current, changed = draft !== current, isEdited = field.path in edits;
        return <li key={field.path} className={isEdited ? 'edited' : ''}>
          <label><span>{needle.length >= 2 ? `${field.section} › ` : ''}{fieldLabel(field.path)}{isEdited && <em>edited</em>}</span>
            <textarea dir={rtl ? 'rtl' : 'ltr'} lang={locale} rows={Math.min(10, Math.max(1, Math.ceil(draft.length / 70) + (draft.match(/\n/g) || []).length))} maxLength={6000} value={draft} onChange={event => { setDrafts({ ...drafts, [key(field.path)]: event.target.value }); setSaved(''); }}/></label>
          {locale !== 'en' && <small className="content-ref">English: {field.english}</small>}
          {isEdited && <small className="content-ref" dir={rtl ? 'rtl' : 'ltr'}>Original: {field.original}</small>}
          <div className="member-row-actions">
            <button type="button" className="admin-button" disabled={!changed || !draft.trim() || busy === field.path} onClick={() => save(field.path, draft)}>{busy === field.path ? 'Saving...' : 'Save'}</button>
            {changed && <button type="button" className="admin-button quiet" onClick={() => setDrafts(current => { const next = { ...current }; delete next[key(field.path)]; return next; })}>Undo typing</button>}
            {isEdited && <button type="button" className="admin-button quiet" disabled={busy === field.path} onClick={() => save(field.path, null)}>Reset to original</button>}
            {saved === field.path && <span className="content-saved" role="status">Saved</span>}
          </div>
        </li>;
      })}</ul>
      {shown.length > 80 && <p>Showing the first 80. Type more of the text to narrow it down.</p>}
      {shown.length === 0 && <p>No text matches. Try fewer words, or check the language.</p>}
    </>}
  </section>;
}
interface Enrolment { userId: string; name: string; email: string; at: number; status: 'requested' | 'accepted' | 'declined' }
interface Course { id: string; title: string; summary: string; when: string; price: string; link: string; open: boolean; enrolments: Enrolment[] }
// Classes shown in the member space. Members ask for a place; accepting them reveals the joining link.
function Classes({ expired }: { expired: (error: unknown) => boolean }) {
  const [list, setList] = useState<Course[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // class id, or 'new'
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (path: string, init?: RequestInit) => {
    setBusy(true); setError('');
    try { setList((await api<{ classes: Course[] }>(path, init)).classes); setBusy(false); return true; }
    catch (e) { if (!expired(e)) setError((e as Error).message); setBusy(false); return false; }
  };
  useEffect(() => { run('classes'); }, []);
  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = { title: form.get('title'), summary: form.get('summary'), when: form.get('when'), price: form.get('price'), link: form.get('link'), open: form.get('open') === 'on' };
    if (await run(id === 'new' ? 'classes' : `classes/${id}`, { method: id === 'new' ? 'POST' : 'PATCH', body: JSON.stringify(data) })) setEditing(null);
  }
  const form = (course?: Course) => <form className="class-form" onSubmit={event => save(event, course?.id || 'new')}>
    <label>Title<input name="title" defaultValue={course?.title} required minLength={2} maxLength={100}/></label>
    <label>Description<textarea name="summary" defaultValue={course?.summary} rows={4} maxLength={1000}/></label>
    <label>When (shown as written, e.g. "Saturdays from 10 January, 6 pm Tehran time")<input name="when" defaultValue={course?.when} maxLength={120}/></label>
    <label>Price (shown as written)<input name="price" defaultValue={course?.price} maxLength={60}/></label>
    <label>Joining link (https, shown only to accepted members)<input name="link" type="url" defaultValue={course?.link} maxLength={300} placeholder="https://"/></label>
    <label className="checkbox-label"><input type="checkbox" name="open" defaultChecked={course ? course.open : true}/><span>Open to new requests</span></label>
    <div className="member-row-actions"><button className="admin-button" type="submit" disabled={busy}>Save</button><button type="button" className="admin-button quiet" onClick={() => setEditing(null)}>Cancel</button></div>
  </form>;
  return <section className="admin-card">
    <h2>Classes</h2>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {editing === 'new' ? form() : <button type="button" className="admin-button" onClick={() => setEditing('new')}>Add a class</button>}
    {!list ? <p role="status">Loading...</p> : list.length === 0 ? <p>No classes yet. Add one and it appears in every member's space.</p> : <ul className="member-rows class-rows">{list.map(course => <li key={course.id}>
      {editing === course.id ? form(course) : <>
        <div><strong>{course.title}</strong><small>{[course.when, course.price, course.open ? 'Open' : 'Closed to new requests', course.link ? 'Link set' : 'No joining link yet'].filter(Boolean).join(' · ')}</small></div>
        <div className="member-row-actions"><button type="button" className="admin-button quiet" onClick={() => setEditing(course.id)}>Edit</button><button type="button" className="admin-button quiet danger" disabled={busy} onClick={() => window.confirm(`Delete "${course.title}" and its requests?`) && run(`classes/${course.id}`, { method: 'DELETE' })}>Delete</button></div>
        <ul className="enrolments">{course.enrolments.length === 0 ? <li><small>No requests yet.</small></li> : course.enrolments.map(entry => <li key={entry.userId}>
          <span><strong>{entry.name}</strong> <a href={`mailto:${entry.email}`}>{entry.email}</a> <small>{new Date(entry.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</small></span>
          <span className={`status ${entry.status === 'accepted' ? 'confirmed' : entry.status === 'declined' ? 'cancelled' : 'pending'}`}>{entry.status}</span>
          <span className="member-row-actions">{(['accepted', 'declined'] as const).filter(status => status !== entry.status).map(status => <button type="button" key={status} className="admin-button quiet" disabled={busy} onClick={() => run(`classes/${course.id}/enrolments/${entry.userId}`, { method: 'PATCH', body: JSON.stringify({ status }) })}>{status === 'accepted' ? 'Accept' : 'Decline'}</button>)}</span>
        </li>)}</ul>
      </>}
    </li>)}</ul>}
  </section>;
}
interface Note { id: string; name: string; email: string; subject: string; message: string; at: number; read: boolean }
// Messages sent from the Support tab of the member space. Replies go by email.
function Messages({ expired }: { expired: (error: unknown) => boolean }) {
  const [list, setList] = useState<Note[] | null>(null);
  const [error, setError] = useState('');
  const run = (path: string, init?: RequestInit) => api<{ messages: Note[] }>(path, init).then(data => setList(data.messages)).catch(e => { if (!expired(e)) setError((e as Error).message); });
  useEffect(() => { run('messages'); }, []);
  return <section className="admin-card">
    <h2>Messages{list ? ` (${list.filter(note => !note.read).length} unread)` : ''}</h2>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {!list ? <p role="status">Loading...</p> : list.length === 0 ? <p>No messages yet.</p> : <ul className="member-rows note-rows">{list.map(note => <li key={note.id} className={note.read ? 'read' : ''}>
      <div><strong>{note.subject || 'Message'}</strong><small>{note.name} · <a href={`mailto:${note.email}`}>{note.email}</a> · {when(note.at)}</small><p>{note.message}</p></div>
      <div className="member-row-actions"><a className="admin-button quiet" href={`mailto:${note.email}?subject=${encodeURIComponent(`Re: ${note.subject || 'Your message'}`)}`}>Reply by email</a><button type="button" className="admin-button quiet" onClick={() => run(`messages/${note.id}`, { method: 'PATCH' })}>{note.read ? 'Mark unread' : 'Mark read'}</button><button type="button" className="admin-button quiet danger" onClick={() => window.confirm('Delete this message?') && run(`messages/${note.id}`, { method: 'DELETE' })}>Delete</button></div>
    </li>)}</ul>}
  </section>;
}
interface MemberRow { id: string; name: string; email: string; created: number }
// People who created an account on the site. A reset gives a temporary password to pass on to them.
function Members({ expired }: { expired: (error: unknown) => boolean }) {
  const [list, setList] = useState<MemberRow[] | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState('');
  const [temporary, setTemporary] = useState<{ id: string; password: string } | null>(null);
  const fail = (e: unknown) => { if (!expired(e)) setError((e as Error).message); };
  useEffect(() => { api<{ members: MemberRow[] }>('members').then(data => setList(data.members.sort((a, b) => b.created - a.created))).catch(fail); }, []);
  async function reset(member: MemberRow) {
    if (!window.confirm(`Set a new temporary password for ${member.email}? Their current password stops working.`)) return;
    setBusy(member.id); setError('');
    try { setTemporary({ id: member.id, password: (await api<{ password: string }>(`members/${member.id}/password`, { method: 'POST' })).password }); } catch (e) { fail(e); }
    setBusy('');
  }
  async function remove(member: MemberRow) {
    if (!window.confirm(`Delete the account for ${member.email}? Their bookings are kept.`)) return;
    setBusy(member.id); setError('');
    try { await api(`members/${member.id}`, { method: 'DELETE' }); setList(current => (current || []).filter(item => item.id !== member.id)); } catch (e) { fail(e); }
    setBusy('');
  }
  return <section className="admin-card">
    <h2>Members{list ? ` (${list.length})` : ''}</h2>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {!list ? <p role="status">Loading...</p> : list.length === 0 ? <p>No one has created an account yet.</p> : <ul className="member-rows">{list.map(member => <li key={member.id}>
      <div><strong>{member.name}</strong><a href={`mailto:${member.email}`}>{member.email}</a><small>Joined {new Date(member.created).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</small>
        {temporary?.id === member.id && <p className="member-temp">Temporary password: <code>{temporary.password}</code><br/>Send this to the member. It is shown only once.</p>}</div>
      <div className="member-row-actions"><button type="button" className="admin-button quiet" disabled={busy === member.id} onClick={() => reset(member)}>Reset password</button><button type="button" className="admin-button quiet danger" disabled={busy === member.id} onClick={() => remove(member)}>Delete</button></div>
    </li>)}</ul>}
  </section>;
}
function Bookings({ expired }: { expired: (error: unknown) => boolean }) {
  const [list, setList] = useState<Booking[] | null>(null);
  const [filter, setFilter] = useState<Filter>('upcoming');
  const [open, setOpen] = useState<Booking | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const load = useCallback(() => api<{ bookings: Booking[] }>('bookings').then(data => setList(data.bookings)).catch(e => { if (!expired(e)) setError(e.message); }), [expired]);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const all = list || []; const week = now + 7 * 86400000;
    return { pending: all.filter(b => b.status === 'pending').length, upcoming: all.filter(b => b.status === 'confirmed' && b.start > now).length, week: all.filter(b => (b.status === 'confirmed' || b.status === 'pending') && b.start > now && b.start < week).length, total: all.length };
  }, [list, now]);
  const shown = useMemo(() => (list || []).filter(b => {
    const live = b.status === 'pending' || b.status === 'confirmed' || (b.status === 'unpaid' && (b.hold || 0) > now);
    if (filter === 'upcoming') return live && b.start + b.minutes * 60000 > now;
    if (filter === 'past') return b.status === 'completed' || (live && b.start + b.minutes * 60000 <= now);
    return filter === 'all' || b.status === filter;
  }).sort((a, b) => (filter === 'past' || filter === 'cancelled' ? b.start - a.start : a.start - b.start)), [list, filter, now]);

  async function expand(booking: Booking) {
    if (open?.id === booking.id) { setOpen(null); return; }
    setOpen(booking);
    try { const data = await api<{ booking: Booking }>(`bookings/${booking.id}`); setOpen(current => (current?.id === booking.id ? data.booking : current)); } catch (e) { expired(e); }
  }
  async function change(booking: Booking, patch: { status?: Status; adminNote?: string }) {
    setBusy(true); setError('');
    try {
      const data = await api<{ booking: Booking }>(`bookings/${booking.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setList(current => (current || []).map(item => (item.id === booking.id ? data.booking : item))); setOpen(data.booking);
    } catch (e) { if (!expired(e)) setError(e instanceof Error ? e.message : 'Update failed.'); } finally { setBusy(false); }
  }
  async function remove(booking: Booking) {
    if (!window.confirm(`Permanently delete the booking for ${booking.name}? This cannot be undone.`)) return;
    setBusy(true);
    try { await api(`bookings/${booking.id}`, { method: 'DELETE' }); setList(current => (current || []).filter(item => item.id !== booking.id)); setOpen(null); }
    catch (e) { if (!expired(e)) setError(e instanceof Error ? e.message : 'Delete failed.'); } finally { setBusy(false); }
  }

  if (!list) return error ? <p role="alert" className="form-error">{error}</p> : <p role="status">Loading bookings...</p>;
  return <>
    <div className="admin-stats"><div><strong>{counts.pending}</strong><span>Awaiting confirmation</span></div><div><strong>{counts.upcoming}</strong><span>Confirmed upcoming</span></div><div><strong>{counts.week}</strong><span>Next 7 days</span></div><div><strong>{counts.total}</strong><span>All bookings</span></div></div>
    <div className="admin-filters" role="group" aria-label="Filter bookings">{filters.map(name => <button type="button" key={name} className={filter === name ? 'selected' : ''} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}</button>)}<button type="button" className="refresh" onClick={() => load()}>Refresh</button></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {shown.length === 0 ? <p className="admin-empty">No bookings here yet.</p> : <ul className="admin-list">{shown.map(b => { const isOpen = open?.id === b.id; const full = isOpen ? open! : b; return <li key={b.id} className={`admin-card booking-row ${isOpen ? 'open' : ''}`}>
      <button type="button" className="booking-row-head" aria-expanded={isOpen} onClick={() => expand(b)}>
        <span className="row-when"><strong>{when(b.start)}</strong><small>{b.minutes} min · {serviceNames[b.service] || b.service}</small></span>
        <span className="row-who"><strong>{b.name}</strong><small>{b.email}</small></span>
        <span className={`status status-${b.status}`}>{statusLabel(b, now)}</span>
      </button>
      {isOpen && <div className="booking-row-body">
        <dl>
          <div><dt>Reference</dt><dd>{full.ref}</dd></div>
          <div><dt>Client's local time</dt><dd>{when(full.start, full.timezone)} ({full.timezone.replace(/_/g, ' ')})</dd></div>
          <div><dt>Email</dt><dd><a href={`mailto:${full.email}?subject=${encodeURIComponent(`Your session with Mahla (${full.ref})`)}`}>{full.email}</a></dd></div>
          {full.phone && <div><dt>Phone / Telegram</dt><dd>{full.phone}</dd></div>}
          <div><dt>Requested</dt><dd>{when(full.created)}</dd></div>
          {(full.price || 0) > 0 && <div className="wide"><dt>Payment (USDT)</dt><dd>{full.paid || 0} of {full.price} received{full.status === 'unpaid' ? ((full.hold || 0) > now ? `. Time held until ${when(full.hold || 0)}` : '. Payment window closed, time released') : ''}{(full.payments || []).map(item => `\n${item.amount} ${item.currency} · ${when(item.at)} · tx ${item.tx}`).join('')}</dd></div>}
          <div className="wide"><dt>Client's notes</dt><dd>{full.notes === undefined ? 'Loading...' : full.notes || 'None'}</dd></div>
        </dl>
        <form onSubmit={event => { event.preventDefault(); change(full, { adminNote: String(new FormData(event.currentTarget).get('adminNote') || '') }); }}><label>Private note<textarea name="adminNote" rows={2} maxLength={1500} defaultValue={full.adminNote || ''} key={`${full.id}-${full.adminNote === undefined}`}/></label><button className="admin-button quiet" disabled={busy}>Save note</button></form>
        <div className="row-actions">
          {full.status !== 'confirmed' && <button type="button" className="admin-button" disabled={busy} onClick={() => change(full, { status: 'confirmed' })}>Confirm</button>}
          {full.status === 'confirmed' && <button type="button" className="admin-button" disabled={busy} onClick={() => change(full, { status: 'completed' })}>Mark completed</button>}
          {full.status !== 'cancelled' && <button type="button" className="admin-button quiet" disabled={busy} onClick={() => change(full, { status: 'cancelled' })}>Cancel booking</button>}
          <button type="button" className="admin-button danger" disabled={busy} onClick={() => remove(full)}>Delete</button>
        </div>
        <p className="form-note">Confirming or cancelling does not email the client. Use the email link above to let them know.</p>
      </div>}
    </li>; })}</ul>}
  </>;
}

function Availability({ expired }: { expired: (error: unknown) => boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [blockDate, setBlockDate] = useState('');
  const [payments, setPayments] = useState(true);
  useEffect(() => { api<{ settings: Settings; payments: boolean }>('settings').then(data => { setS(data.settings); setPayments(data.payments); }).catch(e => { if (!expired(e)) setError(e.message); }); }, [expired]);
  const zones = useMemo(() => { try { return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf('timeZone'); } catch { return []; } }, []);
  if (!s) return error ? <p role="alert" className="form-error">{error}</p> : <p role="status">Loading settings...</p>;
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setMessage(''); };
  const setDay = (i: number, patch: Partial<DayHours>) => set({ week: s.week.map((day, n) => (n === i ? { ...day, ...patch } : day)) });
  const invalid = s.week.some(day => day.on && day.end <= day.start);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { const data = await api<{ settings: Settings }>('settings', { method: 'PUT', body: JSON.stringify(s) }); setS(data.settings); setMessage('Saved. The booking page now shows these times.'); }
    catch (e) { if (!expired(e)) setError(e instanceof Error ? e.message : 'Save failed.'); } finally { setBusy(false); }
  }
  const number = (label: string, key: 'minNoticeHours' | 'maxDaysAhead' | 'bufferMinutes' | 'paymentHoldMinutes', min: number, max: number, hint: string) => <label>{label}<input type="number" min={min} max={max} required value={s[key]} onChange={event => set({ [key]: Number(event.target.value) } as Partial<Settings>)}/><small>{hint}</small></label>;
  return <form className="admin-settings" onSubmit={save}>
    <section className="admin-card"><h2>Weekly hours</h2><p>Hours are in the timezone chosen below. Visitors see them converted to their own.</p>
      <label>Timezone<select value={s.timezone} onChange={event => set({ timezone: event.target.value })}>{[...new Set(['UTC', s.timezone, ...zones])].map(zone => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}</select></label>
      <div className="week">{[1, 2, 3, 4, 5, 6, 0].map(i => { const day = s.week[i]; return <div className="week-row" key={i}><label className="checkbox-label"><input type="checkbox" checked={day.on} onChange={event => setDay(i, { on: event.target.checked })}/><span>{dayNames[i]}</span></label>{day.on ? <span className="hours"><input type="time" aria-label={`${dayNames[i]} opens`} value={day.start} required onChange={event => setDay(i, { start: event.target.value })}/><span aria-hidden="true">to</span><input type="time" aria-label={`${dayNames[i]} closes`} value={day.end} required onChange={event => setDay(i, { end: event.target.value })}/></span> : <span className="hours closed">Closed</span>}</div>; })}</div>
      {invalid && <p role="alert" className="form-error">Closing time must be after opening time.</p>}
    </section>
    <section className="admin-card"><h2>Session lengths</h2><p>Minutes reserved for each kind of session.</p>
      <div className="grid-2">{Object.keys(s.durations).map(slug => <label key={slug}>{serviceNames[slug] || slug}<input type="number" min={15} max={480} step={5} required value={s.durations[slug]} onChange={event => set({ durations: { ...s.durations, [slug]: Number(event.target.value) } })}/></label>)}</div>
    </section>
    <section className="admin-card"><h2>Prices and payment</h2><p>Full price in USDT for each session. Visitors pay the whole amount through DV.net when they book, and the booking confirms itself once the payment arrives. A session left at 0 shows “Price on request” and cannot be booked online.</p>
      {!payments && <p role="alert" className="form-error">The DV.net payment connection is not set up, so no session can be booked online.</p>}
      <div className="grid-2">{Object.keys(s.durations).map(slug => <label key={slug}>{serviceNames[slug] || slug} (USDT)<input type="number" min={0} max={100000} step="0.01" required value={s.prices[slug] ?? 0} onChange={event => set({ prices: { ...s.prices, [slug]: Number(event.target.value) } })}/></label>)}
        {number('Payment window (minutes)', 'paymentHoldMinutes', 15, 1440, 'How long a time stays reserved while waiting for payment.')}
      </div>
    </section>
    <section className="admin-card"><h2>Booking rules</h2>
      <div className="grid-2">
        <label>Start times every<select value={s.slotStep} onChange={event => set({ slotStep: Number(event.target.value) })}>{[15, 30, 45, 60, 90, 120].map(n => <option key={n} value={n}>{n} minutes</option>)}</select><small>How often a session can begin.</small></label>
        {number('Minimum notice (hours)', 'minNoticeHours', 0, 720, 'Earliest a visitor can book from now.')}
        {number('Book ahead (days)', 'maxDaysAhead', 1, 180, 'How far into the future dates are offered.')}
        {number('Gap between sessions (minutes)', 'bufferMinutes', 0, 240, 'Breathing room kept around each booking.')}
      </div>
    </section>
    <section className="admin-card"><h2>Days off</h2><p>Dates with no availability, such as holidays.</p>
      <div className="block-add"><label>Date<input type="date" value={blockDate} onChange={event => setBlockDate(event.target.value)}/></label><button type="button" className="admin-button quiet" disabled={!blockDate || s.blocked.includes(blockDate)} onClick={() => { set({ blocked: [...s.blocked, blockDate].sort() }); setBlockDate(''); }}>Add day off</button></div>
      {s.blocked.length > 0 && <ul className="blocked">{s.blocked.map(date => <li key={date}><span>{new Date(`${date}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</span><button type="button" aria-label={`Remove ${date}`} onClick={() => set({ blocked: s.blocked.filter(item => item !== date) })}>Remove</button></li>)}</ul>}
    </section>
    <div className="admin-save">{error && <p role="alert" className="form-error">{error}</p>}{message && <p role="status" className="saved">{message}</p>}<button className="admin-button" disabled={busy || invalid}>{busy ? 'Saving...' : 'Save availability'}</button></div>
  </form>;
}
