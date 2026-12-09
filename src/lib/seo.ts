import { siteUrl } from './config.ts';
import { publishedLocales } from './i18n.ts';
import { services } from '../content/services.ts';
import { articles } from '../content/articles.ts';

export const siteName = 'MAHLA | The Third Point';
export const defaultOgImage = '/og-image.jpg';

export interface PageSeo { title: string; description: string; type: 'website' | 'article'; index: boolean; image: string }

// Search titles stay under roughly 60 characters and descriptions under 160.
const entries: Record<string, [string, string]> = {
  '': [`${siteName}: Astrology and Sovereign Coaching`, 'Astrology, strategic reflection and sovereign coaching with Mahla. See the pattern, change your position and move forward with clarity.'],
  method: ['The Third Point Method', 'The Third Point method: observe the pattern, change your position and design your direction. A way to see the system before you choose your next step.'],
  'work-with-mahla': ['Work with Mahla: Private Consultations', 'Private consultations with Mahla. Choose a Strategic Deep Dive, Matrix Audit, Sovereign Flow, Natal Map reading or the Academy.'],
  about: ['About Mahla', 'Mahla brings together astrology, sovereignty coaching and creative inquiry. Meet the voice behind the Third Point.'],
  contact: ['Contact Mahla', 'Contact Mahla for private sessions, collaborations or a question about the work. Reach out by email, Telegram or Instagram.'],
  booking: ['Book a Private Session', 'Choose the pathway that fits where you are now and continue to booking for current availability and pricing.'],
  academy: ['The Academy: Astrology and Sovereignty Classes', 'Structured learning with Mahla exploring astrology, sovereignty, identity and the Third Point method.'],
  'birth-chart': ['The Natal Map: Birth Chart Interpretation', 'A personal birth chart interpretation with Mahla: a map for self-reflection, timing and pattern recognition.'],
  journal: ['Journal: Notes from the Third Point', 'Observations on identity, timing and the patterns that shape a life. Articles and videos from Mahla.'],
  privacy: ['Privacy', 'How the MAHLA website handles your information: no advertising trackers and no automatic contact submission service.'],
  terms: ['Terms', 'Terms for the MAHLA website. Astrology and coaching are reflective, interpretive practices and not a substitute for professional advice.'],
  'sign-in': ['Sign in', 'Sign in to your existing MAHLA account for your charts, sessions and learning.'],
  portal: ['Your Private Space', 'Your charts, sessions and learning, together in your MAHLA account.'],
};
// Keep whole sentences where possible, otherwise cut on a word boundary.
function clip(text: string, max = 158) {
  if (text.length <= max) return text;
  const sentences = text.match(/[^.?!]+[.?!]+/g) || [];
  let out = '';
  for (const sentence of sentences) { if ((out + sentence).length > max) break; out += sentence; }
  return out.trim() || `${text.slice(0, text.lastIndexOf(' ', max - 3))}...`;
}
const hidden = new Set(['sign-in', 'portal']);

export const routePaths = [...Object.keys(entries), ...services.map(item => `services/${item.slug}`), ...articles.map(item => `journal/${item.slug}`)];
export const sitemapPaths = routePaths.filter(path => !hidden.has(path));

export function pageUrl(locale: string, path: string) { return `${siteUrl}/${locale}/${path ? `${path}/` : ''}`; }
export function pageTitle(path: string, seo: PageSeo) { return path ? `${seo.title} | MAHLA` : seo.title; }
export function alternates(path: string) {
  return [...publishedLocales.map(item => ({ hrefLang: item.code, href: pageUrl(item.code, path) })), { hrefLang: 'x-default', href: pageUrl('en', path) }];
}
export function pageSeo(path: string): PageSeo | undefined {
  const base = { type: 'website' as const, index: !hidden.has(path), image: defaultOgImage };
  const service = services.find(item => path === `services/${item.slug}`);
  if (service) return { ...base, title: `${service.title}: ${service.description.replace(/\.$/, '')}`, description: clip(service.detail) };
  const article = articles.find(item => path === `journal/${item.slug}`);
  if (article) return { ...base, type: 'article', title: article.title.replace(/\.$/, ''), description: clip(`${article.excerpt} ${article.paragraphs[0]}`), image: `/media/${article.image}.webp` };
  const entry = entries[path];
  return entry && { ...base, title: entry[0], description: entry[1] };
}
