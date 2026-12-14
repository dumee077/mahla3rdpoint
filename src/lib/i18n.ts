import { en, type DeepPartial, type Dictionary } from '../content/en.ts';
import { services, type Service } from '../content/services.ts';
import { articles, type Article } from '../content/articles.ts';
import { fa } from '../content/fa.ts';
import { ar } from '../content/ar.ts';
import { fr } from '../content/fr.ts';
import { de } from '../content/de.ts';
import { es } from '../content/es.ts';
import { baked } from '../content/overrides.ts';
import { applyOverrides } from './content.ts';
export type TranslationStatus = 'missing' | 'draft' | 'machine-translated' | 'reviewed' | 'published';
export type LocaleConfig = { code: string; name: string; direction: 'ltr' | 'rtl'; script: string; status: TranslationStatus; dictionary?: DeepPartial<Dictionary>; og: string; dates: string };
export const locales: LocaleConfig[] = [
  // `dates` is the tag used to format dates: Gregorian calendar and Latin digits everywhere,
  // so they match the booking calendar grid.
  { code: 'en', name: 'English', direction: 'ltr', script: 'latin', status: 'published', dictionary: en, og: 'en_US', dates: 'en' },
  { code: 'fa', name: 'فارسی', direction: 'rtl', script: 'arabic', status: 'published', dictionary: fa, og: 'fa_IR', dates: 'fa-u-ca-gregory-nu-latn' },
  { code: 'ar', name: 'العربية', direction: 'rtl', script: 'arabic', status: 'published', dictionary: ar, og: 'ar_AR', dates: 'ar-u-ca-gregory-nu-latn' },
  { code: 'fr', name: 'Français', direction: 'ltr', script: 'latin', status: 'published', dictionary: fr, og: 'fr_FR', dates: 'fr' },
  { code: 'de', name: 'Deutsch', direction: 'ltr', script: 'latin', status: 'published', dictionary: de, og: 'de_DE', dates: 'de' },
  { code: 'es', name: 'Español', direction: 'ltr', script: 'latin', status: 'published', dictionary: es, og: 'es_ES', dates: 'es' },
];
export const publishedLocales = locales.filter(locale => locale.status === 'published');
export const getLocale = (code: string) => locales.find(locale => locale.code === code && locale.status === 'published');
function mergeFallback<T>(fallback: T, translation?: DeepPartial<T>): T {
  if (!translation) return fallback;
  const result = { ...fallback };
  for (const key in translation) {
    const value = (translation as any)[key];
    if (value === undefined || value === null) continue;
    (result as any)[key] = typeof value === 'object' && !Array.isArray(value)
      ? mergeFallback((fallback as any)[key] ?? {}, value as any) : value as any;
  }
  return result;
}
const cache = new Map<string, Dictionary>();
// The text as written in src/content, before any edits from the admin Content tab.
export function rawDictionary(code: string): Dictionary {
  if (!cache.has(code)) cache.set(code, code === 'en' ? en : mergeFallback(en, getLocale(code)?.dictionary));
  return cache.get(code)!;
}
const edited = new Map<string, Dictionary>();
// The text with the edits that were saved when the site was last built.
export function getDictionary(code: string): Dictionary {
  if (!edited.has(code)) edited.set(code, applyOverrides(rawDictionary(code), baked[getLocale(code) ? code : 'en']));
  return edited.get(code)!;
}
export const dateLocale = (code: string) => getLocale(code)?.dates || 'en';
// Services and articles with their text in the given language.
export const localServices = (d: Dictionary): Service[] => services.map(item => ({ ...item, ...d.services[item.slug] }));
export const localArticles = (d: Dictionary): Article[] => articles.map(item => ({ ...item, ...d.articles[item.slug] }));
// Every page is served with a trailing slash; any ?query or #hash is kept after it.
export function localPath(locale: string, path = '') {
  const [, route = '', suffix = ''] = /^([^?#]*)(.*)$/.exec(path === '/' ? '' : path) || [];
  return `/${locale}${route.replace(/\/$/, '')}/${suffix}`;
}
export function switchLocalePath(path: string, locale: string) {
  if (!publishedLocales.some(item => item.code === locale)) return path;
  const segments = path.split('/');
  if (locales.some(item => item.code === segments[1])) segments[1] = locale;
  else segments.splice(1, 0, locale);
  return segments.join('/') || `/${locale}`;
}
