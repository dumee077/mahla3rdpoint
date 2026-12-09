import { Crown } from './crown';
import Link from '@/components/link';
import type { Dictionary } from '@/content/en';
import { business } from '@/lib/config';
import { localPath } from '@/lib/i18n';
export function SignInPage({ locale, d }: { locale: string; d: Dictionary }) {
  const t = d.x.signin;
  return <section className="sign-in-page"><div className="sign-in-art" aria-hidden="true"><div className="aura-halo"><i/><i/><i/><Crown/></div><p>{t.art[0]}<br/><em>{t.art[1]}</em><br/>{t.art[2]}</p><small>{t.artSmall}</small></div><div className="sign-in-panel"><span className="eyebrow">{t.eyebrow}</span><h1>{t.title}<br/><em>{t.accent}</em></h1><p>{t.body}</p><a className="pill primary" href={business.signIn}>{t.cta} <span>↗</span></a><p className="sign-in-note">{t.note}</p><Link className="text-link" href={localPath(locale, '/portal')}>{t.preview}</Link><div className="sign-in-help"><span>{t.help}</span><Link href={localPath(locale, '/contact')}>{t.contact} ↗</Link></div></div></section>;
}
