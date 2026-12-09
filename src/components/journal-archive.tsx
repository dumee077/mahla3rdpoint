import Link from '@/components/link';
import { useState } from 'react';
import type { Dictionary } from '@/content/en';
import { localArticles, localPath } from '@/lib/i18n';
export function JournalArchive({ locale, d }: { locale: string; d: Dictionary }) {
  // categories[0] is the "all" filter; the rest match each article's category text.
  const all = d.journal.categories[0];
  const [category, setCategory] = useState(all);
  const filtered = localArticles(d).filter(article => category === all || article.category === category);
  return <div><div className="journal-filters" role="group" aria-label={d.ui.filter}>{d.journal.categories.map(item => <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div><div className="journal-archive" aria-live="polite">{filtered.length ? filtered.map(article => <Link className="archive-row" href={localPath(locale, `/journal/${article.slug}`)} key={article.slug}><span className="eyebrow">{article.number}</span><div className="archive-image"><img src={`/media/${article.image}.webp`} alt="" width="800" height="450" loading="lazy"/></div><div><p className="eyebrow">{article.category}</p><h2>{article.title}</h2><p>{article.excerpt}</p><span className="text-link">{d.ui.read} ↗</span></div></Link>) : <p>{d.journal.empty}</p>}</div></div>;
}
