// Text edited in the admin Content tab since the last build is fetched once per visit
// and laid over the built-in text, so edits show without a redeploy.
import { useEffect, useMemo, useState } from 'react';
import type { Dictionary } from '@/content/en';
import { baked } from '@/content/overrides';
import { applyOverrides, type Overrides } from './content';
import { getDictionary, rawDictionary } from './i18n';

const STORE = 'mahla-content';
let live: Overrides | null = null;
let request: Promise<void> | null = null;
const listeners = new Set<() => void>();
const publish = (content: Overrides) => { live = content; listeners.forEach(listener => listener()); };
function load() {
  request ||= fetch('/api/content').then(response => (response.ok ? response.json() : null)).then(result => {
    if (!result?.content) return;
    try { sessionStorage.setItem(STORE, JSON.stringify(result.content)); } catch {}
    publish(result.content);
  }).catch(() => {});
}
const same = (a: Record<string, string> = {}, b: Record<string, string> = {}) => { const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]); };

export function useDictionary(locale: string): Dictionary {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const listener = () => setVersion(count => count + 1);
    listeners.add(listener);
    // Use what this visit already fetched straight away, then refresh.
    if (!live) { try { const saved = sessionStorage.getItem(STORE); if (saved) publish(JSON.parse(saved)); } catch {} }
    load();
    return () => { listeners.delete(listener); };
  }, []);
  // The first render always uses the built text, so it matches the page as delivered.
  return useMemo(() => (!live || same(live[locale], baked[locale]) ? getDictionary(locale) : applyOverrides(rawDictionary(locale), live[locale])), [locale, version]);
}
