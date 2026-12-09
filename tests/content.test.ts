import assert from 'node:assert/strict';
import test from 'node:test';
import { getDictionary, getLocale, publishedLocales, switchLocalePath } from '../src/lib/i18n.ts';
import { services } from '../src/content/services.ts';
import { articles } from '../src/content/articles.ts';

test('locale switching preserves the equivalent page and query', () => {
  assert.equal(switchLocalePath('/fa/services/matrix-audit?ref=journal', 'en'), '/en/services/matrix-audit?ref=journal');
  assert.equal(switchLocalePath('/en/contact', 'en'), '/en/contact');
});
test('every language is published, falls back to English and stays complete', () => {
  assert.deepEqual(publishedLocales.map(locale => locale.code), ['en', 'fa', 'ar', 'fr', 'de', 'es']);
  assert.equal(getLocale('fa')?.direction, 'rtl');
  assert.equal(switchLocalePath('/en/contact', 'fa'), '/fa/contact');
  assert.equal(getDictionary('missing').hero.lines[0], 'NOT THIS.');
  const en = getDictionary('en');
  for (const { code } of publishedLocales) {
    const d = getDictionary(code);
    assert.equal(d.nav.length, en.nav.length);
    assert.equal(d.method.steps.length, en.method.steps.length);
    assert.equal(d.x.video.items.length, en.x.video.items.length);
    assert.deepEqual(Object.keys(d.seo).sort(), Object.keys(en.seo).sort());
    assert.ok(!JSON.stringify(d).includes('\u2014'), `${code} contains an em dash`);
    if (code !== 'en') {
      assert.notEqual(d.x.hero.title, en.x.hero.title);
      for (const slug of Object.keys(en.services)) assert.notEqual(d.services[slug].title, en.services[slug].title, `${code} ${slug}`);
      for (const slug of Object.keys(en.articles)) assert.ok(d.journal.categories.includes(d.articles[slug].category), `${code} ${slug} category`);
    }
  }
});
test('all pathway and article slugs are unique and prices are not fabricated', () => {
  assert.equal(new Set(services.map(service => service.slug)).size, services.length);
  assert.equal(new Set(articles.map(article => article.slug)).size, articles.length);
  assert.ok(services.every(service => service.price === null));
  assert.ok(articles.every(article => new URL(article.source).pathname.startsWith('/articles/')));
});
