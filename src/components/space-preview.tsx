import { Crown } from './crown';
import Link from '@/components/link';
import { useState } from 'react';
import type { Dictionary } from '@/content/en';
import { business } from '@/lib/config';
import { localPath } from '@/lib/i18n';

// Tab order: overview, birth charts, bookings, classes, support, settings.
const icons = ['⊙', '☉', '◷', '◇', '?', '⚙'];
export function SpacePreview({ locale, d }: { locale: string; d: Dictionary }) {
  const t = d.x.space;
  const [active, setActive] = useState(0);
  const signIn = localPath(locale, '/sign-in');
  return <section className="space-preview"><div className="preview-banner"><span>{t.banner}</span><p>{t.bannerBody}</p><Link href={signIn}>{d.x.signIn} ↗</Link></div><div className="space-layout"><aside className="space-sidebar"><Crown className="space-emblem"/><p>{t.side}<br/><em>{t.sideAccent}</em></p><nav aria-label={t.navLabel}>{t.tabs.map((tab, i) => <button key={tab} aria-current={active === i ? 'page' : undefined} onClick={() => setActive(i)}><span aria-hidden="true">{icons[i]}</span>{tab}<span className="sidebar-arrow">↗</span></button>)}</nav><Link href={localPath(locale)}>← {t.back}</Link></aside><div className="space-content"><div className="space-heading"><div><span className="eyebrow">{t.eyebrow}</span><h1>{active === 0 ? t.title : t.tabs[active]}</h1></div></div>
    {active === 0 ? <><div className="dashboard-welcome"><div><span className="eyebrow">{t.moment}</span><h2>{t.pause}<br/><em>{t.pauseAccent}</em></h2><Link className="pill primary" href={signIn}>{t.continue} ↗</Link></div><div className="dashboard-orbits" aria-hidden="true"><i/><i/><i/><Crown/></div></div><div className="dashboard-grid">{t.cards.map((card, i) => <button key={card.title} className={`dashboard-card ${i === 0 ? 'chart-tile' : ''}`} onClick={() => setActive(i + 1)}><span className="eyebrow">{card.eyebrow}</span><h3>{card.title}</h3><p>{card.body}</p><span className="tile-link">{card.link} ↗</span></button>)}</div><div className="reflection-note"><Crown/><div><span className="eyebrow">{t.questionLabel}</span><p>{t.question}</p></div></div></> : <div className="space-empty"><span aria-hidden="true">{active === 1 ? '☉' : active === 2 ? '◷' : '✧'}</span><h2>{t.emptyTitles[active]}</h2><p>{active === 4 ? t.supportBody : t.emptyBody}</p><Link className="pill primary" href={active === 4 ? localPath(locale, '/contact') : signIn}>{active === 4 ? d.x.signin.contact : d.x.teaser.cta} ↗</Link>{active === 3 && <a className="text-link" href={business.classes}>{t.browse}</a>}{active === 2 && <Link className="text-link" href={localPath(locale, '/booking')}>{t.consultations}</Link>}</div>}
    </div></div></section>;
}
