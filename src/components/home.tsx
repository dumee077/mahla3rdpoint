import { MotionClip } from './motion-clip';
import { Crown } from './crown';
import { CloudIntro } from './cloud-intro';
import { JourneyStats } from './journey-stats';
import { VideoLibrary } from './video-library';
import Link from '@/components/link';
import type { Dictionary } from '@/content/en';
import { localPath, localServices } from '@/lib/i18n';
import { Action, Display, Eyebrow } from './primitives';
import { AboutPreview, FinalThreshold, JournalPreview, MethodSteps } from './editorial';
import { LivingHero } from './living-hero';

export function Home({ locale, d }: { locale: string; d: Dictionary }) {
  const x = d.x;
  return <div className="aura-home">
    <LivingHero locale={locale} d={d}/><JourneyStats d={d}/>
    <CloudIntro><div className="intro-cloud intro-cloud-left" aria-hidden="true"/><div className="intro-cloud intro-cloud-right" aria-hidden="true"/><Eyebrow>{x.intro.eyebrow}</Eyebrow><h2>{x.intro.title}<br/><em>{x.intro.accent}</em></h2><p>{d.manifesto.body}</p><Crown className="tiny-star"/></CloudIntro>
    <section className="pathways section-pad" id="method"><div className="section-heading"><div><Eyebrow>{x.path.eyebrow}</Eyebrow><Display>{x.path.title}<br/><em>{x.path.accent}</em></Display></div><p>{d.method.intro}</p></div><MethodSteps d={d}/><Action href={localPath(locale, '/method')}>{x.path.cta}</Action></section>
    <section className="aura-spread"><div className="aura-poster"><span className="eyebrow">{x.aura.eyebrow}</span><div className="aura-halo" aria-hidden="true"><i/><i/><i/><span>☉</span></div><p>{x.aura.word1}<br/><em>{x.aura.word2}</em></p><small>{x.aura.small}</small></div><div className="aura-spread-copy"><Eyebrow>{x.aura.label}</Eyebrow><h2>{x.aura.title}<br/>{x.aura.title2} <em>{x.aura.accent}</em></h2><p>{d.sovereignty.body}</p><div className="architecture-index">{d.sovereignty.fields.map((field, i) => <details key={field.title}><summary><span className="eyebrow">0{i + 1}</span><span>{field.title}</span><span className="plus" aria-hidden="true">+</span></summary><p>{field.body}</p></details>)}</div></div></section>
    <section className="offer-section section-pad" id="services"><div className="section-heading"><div><Eyebrow>{x.offer.eyebrow}</Eyebrow><Display>{x.offer.title}<br/><em>{x.offer.accent}</em></Display></div><p>{d.work.body}</p></div><div className="offer-grid">{localServices(d).slice(0, 3).map((service, i) => <Link key={service.slug} className={`offer-card offer-${i}`} href={localPath(locale, `/services/${service.slug}`)}><div className="offer-top"><span className="eyebrow">0{i + 1} / {service.duration}</span><span className="round-arrow">↗</span></div><div className="service-image"><MotionClip src={`/media/review/service-pin-${i}.mp4`} poster={`/media/review/service-luxury-${i}.webp`} label={`${service.title}, ${x.offer.artwork}`}/></div><h3>{service.title}</h3><p>{service.description}</p><span className="offer-bottom">{x.offer.explore} <span>↗</span></span></Link>)}</div><div className="section-tail"><p>{d.work.priceNote}</p><Link href={localPath(locale, '/work-with-mahla')}>{x.offer.all} ↗</Link></div></section>
    <AboutPreview locale={locale} d={d}/>
    <section className="video-chapter section-pad"><div className="section-heading"><div><Eyebrow>{x.video.eyebrow}</Eyebrow><Display>{x.video.title}<br/><em>{x.video.accent}</em></Display></div><a className="text-link" href="https://www.youtube.com/@the3rdpoint" target="_blank" rel="noreferrer">{x.video.channel} ↗</a></div><VideoLibrary locale={locale} d={d}/></section>
    <JournalPreview locale={locale} d={d}/>
    <section className="space-teaser section-pad"><div><Eyebrow>{x.teaser.eyebrow}</Eyebrow><Display>{x.teaser.title}<br/><em>{x.teaser.accent}</em></Display><p>{x.teaser.body}</p><Action href={localPath(locale, '/sign-in')}>{x.teaser.cta}</Action><Link className="text-link preview-link" href={localPath(locale, '/sign-up')}>{x.account.auth.signUp} ↗</Link></div><div className="space-mini" aria-hidden="true"><span className="eyebrow">{x.teaser.mini}</span><p>{x.teaser.miniTitle}<br/><em>{x.teaser.miniAccent}</em></p><div className="mini-grid"><span>☉<small>{x.teaser.map}</small></span><span>☽<small>{x.teaser.sessions}</small></span><span>✧<small>{x.teaser.learning}</small></span></div></div></section>
    <FinalThreshold locale={locale} d={d}/>
  </div>;
}
