import { siteUrl } from './config.ts';
import { getDictionary, localArticles, localServices, publishedLocales } from './i18n.ts';
import { services } from '../content/services.ts';
import { articles } from '../content/articles.ts';

export const siteName = 'MAHLA | The Third Point';
export const defaultOgImage = '/og-image.jpg';

export interface PageSeo { title: string; description: string; type: 'website' | 'article'; index: boolean; image: string }

// Keep whole sentences where possible, otherwise cut on a word boundary.
function clip(text: string, max = 158) {
  if (text.length <= max) return text;
  const sentences = text.match(/[^.?!]+[.?!]+/g) || [];
  let out = '';
  for (const sentence of sentences) { if ((out + sentence).length > max) break; out += sentence; }
  return out.trim() || `${text.slice(0, text.lastIndexOf(' ', max - 3))}...`;
}
const staticPaths = ['', 'method', 'work-with-mahla', 'about', 'contact', 'booking', 'academy', 'birth-chart', 'journal', 'privacy', 'terms', 'sign-in', 'sign-up', 'portal'];
const hidden = new Set(['sign-in', 'sign-up', 'portal']);

export const routePaths = [...staticPaths, ...services.map(item => `services/${item.slug}`), ...articles.map(item => `journal/${item.slug}`)];
export const sitemapPaths = routePaths.filter(path => !hidden.has(path));

export function pageUrl(locale: string, path: string) { return `${siteUrl}/${locale}/${path ? `${path}/` : ''}`; }
export function pageTitle(path: string, seo: PageSeo) { return path ? `${seo.title} | MAHLA` : seo.title; }
export function alternates(path: string) {
  return [...publishedLocales.map(item => ({ hrefLang: item.code, href: pageUrl(item.code, path) })), { hrefLang: 'x-default', href: pageUrl('en', path) }];
}
export function pageSeo(path: string, locale = 'en'): PageSeo | undefined {
  const d = getDictionary(locale);
  const base = { type: 'website' as const, index: !hidden.has(path), image: defaultOgImage };
  const service = localServices(d).find(item => path === `services/${item.slug}`);
  if (service) return { ...base, title: `${service.title}: ${service.description.replace(/\.$/, '')}`, description: clip(service.detail) };
  const article = localArticles(d).find(item => path === `journal/${item.slug}`);
  if (article) return { ...base, type: 'article', title: article.title.replace(/\.$/, ''), description: clip(`${article.excerpt} ${article.paragraphs[0]}`), image: `/media/${article.image}.webp` };
  const entry = d.seo[path || 'home'];
  return staticPaths.includes(path) && entry ? { ...base, title: entry[0], description: entry[1] } : undefined;
}
