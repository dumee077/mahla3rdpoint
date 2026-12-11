import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from '@/components/link';
import type { Dictionary } from '@/content/en';
import { dateLocale, localPath } from '@/lib/i18n';
import { accountApi, accountMessage, type SavedChart } from '@/lib/account';
import type { BodyKey, Chart } from '@/lib/astro';

type Astro = typeof import('@/lib/astro');
type City = [name: string, ascii: string, local: string, country: string, lat: number, lon: number, zone: number];
type Cities = { zones: string[]; cities: City[] };
type Place = { label: string; lat: number; lon: number; zone: string };

// Text-style glyphs (U+FE0E keeps phones from swapping in colour emoji).
const signGlyphs = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'].map(glyph => `${glyph}︎`);
const bodyGlyphs: Record<BodyKey, string> = { sun: '☉', moon: '☽', mercury: '☿', venus: '♀︎', mars: '♂︎', jupiter: '♃', saturn: '♄', uranus: '♅', neptune: '♆', pluto: '♇', node: '☊' };
const elements = ['fire', 'earth', 'air', 'water'];
const aspectColour: Record<string, string> = { conjunction: '#6d5a7d', opposition: '#b0455a', square: '#b0455a', trine: '#3f7f66', sextile: '#4a79a8' };
const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

let cityData: Promise<Cities> | null = null;
const loadCities = () => (cityData ||= fetch('/data/cities.json').then(response => { if (!response.ok) throw new Error(); return response.json() as Promise<Cities>; }).catch(error => { cityData = null; throw error; }));

function Wheel({ chart, title }: { chart: Chart; title: string }) {
  const size = 600, c = size / 2;
  const start = chart.asc ?? 0; // the Ascendant sits at nine o'clock; without a birth time, 0 Aries does
  const at = (lon: number, r: number) => { const a = (180 + lon - start) * Math.PI / 180; return [c + r * Math.cos(a), c - r * Math.sin(a)] as const; };
  const line = (lon: number, r1: number, r2: number) => { const [x1, y1] = at(lon, r1), [x2, y2] = at(lon, r2); return { x1, y1, x2, y2 }; };
  // Spread glyphs that would overlap, keeping their order around the wheel.
  const shown = useMemo(() => {
    const items = chart.placements.map(p => ({ ...p, at: p.lon })).sort((a, b) => a.lon - b.lon);
    for (let pass = 0; pass < 40; pass++) for (let i = 0; i < items.length; i++) {
      const a = items[i], b = items[(i + 1) % items.length];
      const gap = ((b.at - a.at) % 360 + 360) % 360;
      if (gap < 9 && items.length > 1) { const push = (9 - gap) / 2; a.at -= push; b.at += push; }
    }
    return items;
  }, [chart]);
  const lonOf = (body: BodyKey) => chart.placements.find(p => p.body === body)!.lon;
  return <svg className="chart-wheel" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={title}>
    <circle cx={c} cy={c} r={292} className="wheel-rim"/>
    {signGlyphs.map((glyph, i) => {
      const [x1, y1] = at(i * 30, 292), [x2, y2] = at(i * 30 + 30, 292), [x3, y3] = at(i * 30 + 30, 248), [x4, y4] = at(i * 30, 248), [gx, gy] = at(i * 30 + 15, 270);
      return <g key={i}><path className={`wheel-sign ${elements[i % 4]}`} d={`M${x1} ${y1}A292 292 0 0 0 ${x2} ${y2}L${x3} ${y3}A248 248 0 0 1 ${x4} ${y4}Z`}/><text x={gx} y={gy} className="wheel-glyph">{glyph}</text></g>;
    })}
    {Array.from({ length: 72 }, (_, i) => <line key={i} {...line(i * 5, 248, i % 2 ? 244 : 240)} className="wheel-tick"/>)}
    <circle cx={c} cy={c} r={248} className="wheel-ring"/><circle cx={c} cy={c} r={150} className="wheel-ring"/>
    {chart.cusps?.map((cusp, i) => {
      const width = ((chart.cusps![(i + 1) % 12] - cusp) % 360 + 360) % 360, [nx, ny] = at(cusp + width / 2, 163);
      return <g key={i}><line {...line(cusp, 150, 248)} className={i % 3 === 0 ? 'wheel-angle' : 'wheel-cusp'}/><text x={nx} y={ny} className="wheel-house">{i + 1}</text></g>;
    })}
    {chart.aspects.map(aspect => { const [x1, y1] = at(lonOf(aspect.a), 150), [x2, y2] = at(lonOf(aspect.b), 150); return <line key={aspect.a + aspect.b} x1={x1} y1={y1} x2={x2} y2={y2} stroke={aspectColour[aspect.type]} strokeWidth={aspect.orb < 2 ? 1.6 : 1} opacity={aspect.type === 'conjunction' ? 0 : 0.75}/>; })}
    {shown.map(p => { const [x, y] = at(p.at, 208), [tx, ty] = at(p.lon, 248), [ux, uy] = at(p.at, 226); return <g key={p.body}><line x1={tx} y1={ty} x2={ux} y2={uy} className="wheel-lead"/><text x={x} y={y} className="wheel-planet">{bodyGlyphs[p.body]}</text></g>; })}
    {chart.asc !== null && <><text {...(([x, y]) => ({ x, y }))(at(chart.asc, 132))} className="wheel-axis">AC</text><text {...(([x, y]) => ({ x, y }))(at(chart.mc!, 132))} className="wheel-axis">MC</text></>}
  </svg>;
}

export function BirthCharts({ locale, d, charts, onChange, onAuth }: { locale: string; d: Dictionary; charts: SavedChart[]; onChange: (charts: SavedChart[]) => void; onAuth: () => void }) {
  const t = d.x.account.chart, a = d.x.account.auth;
  const [astro, setAstro] = useState<Astro | null>(null);
  const [openId, setOpenId] = useState('');
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [timeUnknown, setTimeUnknown] = useState(false);
  const [manual, setManual] = useState(false);
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [cities, setCities] = useState<Cities | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { import('@/lib/astro').then(setAstro).catch(() => setError(accountMessage(d, null))); }, []);
  const zones = useMemo(() => { try { return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf('timeZone'); } catch { return ['UTC']; } }, []);
  const country = useMemo(() => { try { const names = new Intl.DisplayNames([locale], { type: 'region' }); return (code: string) => names.of(code) || code; } catch { return (code: string) => code; } }, [locale]);

  const matches = useMemo(() => {
    const q = fold(query);
    if (!cities || q.length < 2 || place?.label === query) return [];
    const out: City[] = [];
    for (const city of cities.cities) { // already ordered by population
      if (fold(city[0]).startsWith(q) || (city[1] && fold(city[1]).startsWith(q)) || (city[2] && city[2].startsWith(query.trim()))) { out.push(city); if (out.length === 8) break; }
    }
    return out;
  }, [cities, query, place]);
  function typing(value: string) {
    setQuery(value); setPlace(null);
    if (!cities && value.trim().length >= 2) loadCities().then(setCities).catch(() => { setSearchFailed(true); setManual(true); });
  }
  const cityLabel = (city: City) => `${locale === 'fa' || locale === 'ar' ? city[2] || city[0] : city[0]}, ${country(city[3])}`;
  function choose(city: City) { const label = cityLabel(city); setPlace({ label, lat: city[4], lon: city[5], zone: cities!.zones[city[6]] }); setQuery(label); }
  function reset() { setAdding(false); setError(''); setQuery(''); setPlace(null); setManual(false); setTimeUnknown(false); }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const chosen = manual ? { label: String(form.get('placeName') || ''), lat: Number(form.get('lat')), lon: Number(form.get('lon')), zone: String(form.get('zone')) } : place;
    if (!chosen) { setError(t.pickPlace); return; }
    setBusy(true); setError('');
    try {
      const result = await accountApi<{ charts: SavedChart[] }>('charts', 'POST', { name: form.get('name'), date: form.get('date'), time: timeUnknown ? '' : form.get('time'), place: chosen.label, lat: chosen.lat, lon: chosen.lon, zone: chosen.zone, houses: form.get('houses') });
      onChange(result.charts); setOpenId(result.charts[0].id); reset(); top.current?.scrollIntoView({ block: 'start' });
    } catch (problem) { if ((problem as { code?: string })?.code === 'auth') onAuth(); else setError(accountMessage(d, problem)); }
    setBusy(false);
  }
  async function remove(id: string) {
    setBusy(true);
    try { onChange((await accountApi<{ charts: SavedChart[] }>(`charts/${id}`, 'DELETE')).charts); setOpenId(''); setAsking(false); }
    catch (problem) { if ((problem as { code?: string })?.code === 'auth') onAuth(); else setError(accountMessage(d, problem)); }
    setBusy(false);
  }

  const open = charts.find(chart => chart.id === openId);
  const computed = useMemo(() => {
    if (!open || !astro) return null;
    const [year, month, day] = open.date.split('-').map(Number), [hour, minute] = (open.time || '12:00').split(':').map(Number);
    try { return astro.computeChart({ utc: astro.zonedToUtc(year, month, day, hour, minute, open.zone), latitude: open.lat, longitude: open.lon, timeKnown: Boolean(open.time), houses: open.houses }); } catch { return null; }
  }, [open, astro]);
  // Birth dates are calendar dates, shown as entered whatever the visitor's own time zone is.
  const birthDate = (chart: SavedChart) => { const [y, m, day] = chart.date.split('-').map(Number); const date = new Date(Date.UTC(2000, m - 1, day, 12)); date.setUTCFullYear(y); return date.toLocaleDateString(dateLocale(locale), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  const birthLine = (chart: SavedChart) => <>{birthDate(chart)}{chart.time && <> · <bdi>{chart.time}</bdi></>} · {chart.place}</>;
  const where = (lon: number) => <><span className="chart-glyph" aria-hidden="true">{signGlyphs[Math.floor(lon / 30)]}</span> {t.signs[Math.floor(lon / 30)]} <bdi>{astro!.formatDegree(lon % 30)}</bdi></>;

  if (open) return <div className="chart-view" ref={top}>
    <button type="button" className="text-button chart-back" onClick={() => { setOpenId(''); setAsking(false); setError(''); }}>← {t.back}</button>
    <h2>{open.name}</h2><p className="chart-birth">{birthLine(open)}</p>
    {!computed ? <p role="status">{error || t.calculating}</p> : <>
      <div className="chart-big3">
        {(['sun', 'moon'] as const).map(body => { const p = computed.placements.find(item => item.body === body)!; return <div key={body}><span className="eyebrow">{t.bodies[body]}</span><strong>{t.signs[p.sign]}</strong><small><bdi>{astro!.formatDegree(p.degree)}</bdi></small></div>; })}
        <div><span className="eyebrow">{t.bodies.asc}</span>{computed.asc !== null ? <><strong>{t.signs[Math.floor(computed.asc / 30)]}</strong><small><bdi>{astro!.formatDegree(computed.asc % 30)}</bdi></small></> : <strong className="muted">?</strong>}</div>
      </div>
      {!open.time && <p className="chart-note">{t.unknownNote}</p>}
      {open.time && open.houses === 'placidus' && computed.houses === 'whole' && <p className="chart-note">{t.wholeFallback}</p>}
      <div className="chart-layout">
        <Wheel chart={computed} title={`${t.wheelAlt} ${open.name}`}/>
        <div className="chart-tables">
          <h3 className="eyebrow">{t.placements}</h3>
          <table><thead><tr><th>{t.planet}</th><th>{t.position}</th>{computed.cusps && <th>{t.house}</th>}</tr></thead><tbody>
            {computed.placements.map(p => <tr key={p.body}><th scope="row"><span className="chart-glyph" aria-hidden="true">{bodyGlyphs[p.body]}</span> {t.bodies[p.body]}</th><td>{where(p.lon)}{p.retrograde && <abbr title={t.retro}> ℞</abbr>}</td>{computed.cusps && <td>{p.house}</td>}</tr>)}
            {computed.asc !== null && <><tr><th scope="row"><span className="chart-glyph" aria-hidden="true">AC</span> {t.bodies.asc}</th><td>{where(computed.asc)}</td><td>1</td></tr><tr><th scope="row"><span className="chart-glyph" aria-hidden="true">MC</span> {t.bodies.mc}</th><td>{where(computed.mc!)}</td><td>10</td></tr></>}
          </tbody></table>
          <h3 className="eyebrow">{t.aspects}</h3>
          {computed.aspects.length === 0 ? <p>{t.noAspects}</p> : <ul className="chart-aspects">{computed.aspects.map(aspect => <li key={aspect.a + aspect.b}><i style={{ background: aspectColour[aspect.type] }} aria-hidden="true"/><span>{t.bodies[aspect.a]} · {t.aspectNames[aspect.type]} · {t.bodies[aspect.b]}</span><small><bdi>{astro!.formatDegree(aspect.orb)}</bdi></small></li>)}</ul>}
          {computed.houses && <p className="chart-system">{t.houses}: {t[computed.houses]}</p>}
        </div>
      </div>
      <p className="chart-note">{t.note}</p>
      <div className="chart-actions"><Link className="pill primary" href={`${localPath(locale, '/booking')}?service=natal-map`}>{t.bookCta} ↗</Link>
        {asking ? <span className="member-ask">{t.deleteAsk} <button type="button" className="text-button" disabled={busy} onClick={() => remove(open.id)}>{t.yes}</button> <button type="button" className="text-button" onClick={() => setAsking(false)}>{t.no}</button></span> : <button type="button" className="text-button" onClick={() => setAsking(true)}>{t.delete}</button>}
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </>}
  </div>;

  return <div className="chart-tool" ref={top}>
    <p className="chart-intro">{t.intro}</p>
    {charts.length > 0 && !adding && <ul className="chart-list">{charts.map(chart => <li key={chart.id}><button type="button" onClick={() => { setOpenId(chart.id); setError(''); }}><span aria-hidden="true">☉</span><span><strong>{chart.name}</strong><small>{birthLine(chart)}</small></span><span aria-hidden="true">↗</span></button></li>)}</ul>}
    {!adding && charts.length > 0 ? <button type="button" className="pill primary" onClick={() => setAdding(true)}>{t.add} +</button>
      : <form className="auth-form chart-form" onSubmit={create}>
        <h2>{t.add}</h2>
        <label>{t.name}<input name="name" required maxLength={60} autoComplete="off"/></label>
        <div className="chart-row"><label>{t.date}<input name="date" type="date" required min="1800-01-01" max={new Date().toISOString().slice(0, 10)} dir="ltr"/></label>
          <label>{t.time}<input name="time" type="time" required={!timeUnknown} disabled={timeUnknown} dir="ltr"/></label></div>
        <label className="checkbox-label"><input type="checkbox" checked={timeUnknown} onChange={event => setTimeUnknown(event.target.checked)}/><span>{t.unknown}</span></label>
        {timeUnknown && <p className="chart-hint">{t.unknownNote}</p>}
        {!manual ? <div className="chart-place"><label>{t.place}<input value={query} onChange={event => typing(event.target.value)} placeholder={t.placeHint} required autoComplete="off" role="combobox" aria-expanded={matches.length > 0} aria-controls="place-options" aria-autocomplete="list"/></label>
          {matches.length > 0 && <ul id="place-options" role="listbox">{matches.map(city => <li key={`${city[0]}${city[4]}${city[5]}`} role="option" aria-selected="false"><button type="button" onClick={() => choose(city)}>{cityLabel(city)}{(locale === 'fa' || locale === 'ar') && city[2] ? <small> {city[0]}</small> : null}</button></li>)}</ul>}
          {cities && fold(query).length >= 2 && !place && matches.length === 0 && <p className="chart-hint">{t.noPlace}</p>}
          <button type="button" className="text-button" onClick={() => setManual(true)}>{t.manual}</button></div>
        : <div className="chart-manual"><label>{t.place}<input name="placeName" required maxLength={120}/></label>
          <div className="chart-row"><label>{t.latitude}<input name="lat" type="number" step="0.001" min={-90} max={90} required dir="ltr" placeholder="35.694"/></label><label>{t.longitude}<input name="lon" type="number" step="0.001" min={-180} max={180} required dir="ltr" placeholder="51.422"/></label></div>
          <label>{t.zone}<select name="zone" required defaultValue="" dir="ltr"><option value="" disabled>...</option>{zones.map(zone => <option key={zone}>{zone}</option>)}</select></label>
          {!searchFailed && <button type="button" className="text-button" onClick={() => setManual(false)}>{t.search}</button>}</div>}
        <label>{t.houses}<select name="houses" defaultValue="placidus"><option value="placidus">{t.placidus}</option><option value="whole">{t.whole}</option></select></label>
        <p className="auth-error" role="alert">{error}</p>
        <div className="chart-form-actions"><button className="pill primary" type="submit" disabled={busy}>{busy ? a.busy : t.create}</button>{charts.length > 0 && <button type="button" className="text-button" onClick={reset}>{t.cancel}</button>}</div>
      </form>}
  </div>;
}
