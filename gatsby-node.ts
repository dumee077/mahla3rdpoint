import path from 'node:path';
import { writeFileSync } from 'node:fs';
import type { GatsbyNode } from 'gatsby';
import { indexable, siteUrl } from './src/lib/config';
import { publishedLocales } from './src/lib/i18n';
import { alternates, pageUrl, routePaths, sitemapPaths } from './src/lib/seo';

export const onCreateWebpackConfig: GatsbyNode['onCreateWebpackConfig'] = ({ actions }) => {
  actions.setWebpackConfig({ resolve: { alias: { '@': path.resolve('src') } } });
};

export const createPages: GatsbyNode['createPages'] = ({ actions }) => {
  const component = path.resolve('src/templates/page.tsx');
  for (const locale of publishedLocales) for (const route of routePaths) {
    actions.createPage({ path: `/${locale.code}/${route ? `${route}/` : ''}`, component, context: { locale: locale.code, route } });
  }
  // The bare domain shows the home page directly; its canonical URL is /en/.
  actions.createPage({ path: '/', component, context: { locale: 'en', route: '' } });
};

// Files Cloudflare Pages and crawlers read from the site root.
export const onPostBuild: GatsbyNode['onPostBuild'] = () => {
  const out = (file: string, body: string) => writeFileSync(path.join('public', file), body);
  const today = new Date().toISOString().slice(0, 10);
  const priority = (route: string) => (route === '' ? '1.0' : route.includes('/') ? '0.6' : ['privacy', 'terms'].includes(route) ? '0.3' : '0.8');
  const urls = indexable ? publishedLocales.flatMap(locale => sitemapPaths.map(route => [
    '  <url>', `    <loc>${pageUrl(locale.code, route)}</loc>`,
    ...alternates(route).map(item => `    <xhtml:link rel="alternate" hreflang="${item.hrefLang}" href="${item.href}"/>`),
    `    <lastmod>${today}</lastmod>`, `    <changefreq>${route === '' || route === 'journal' ? 'weekly' : 'monthly'}</changefreq>`, `    <priority>${priority(route)}</priority>`, '  </url>',
  ].join('\n'))) : [];
  out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`);
  out('robots.txt', indexable
    ? `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n');
  out('_redirects', [
    ...['contact', 'about', 'method', 'booking', 'birth-chart', 'work-with-mahla', 'academy', 'journal', 'privacy', 'terms', 'portal', 'sign-in', 'sign-up'].map(p => `/${p} /en/${p}/ 301`),
    '/articles/what-is-the-3rd-point /en/journal/a-position-beyond-duality/ 301',
    '/articles/quantum-scheduling-lunar-cycles /en/journal/a-different-relationship-with-timing/ 301',
    '/articles/what-is-the-matrix /en/journal/recognising-the-pattern/ 301',
    '/articles /en/journal/ 301', '/classes /en/academy/ 301', '/en/services /en/work-with-mahla/ 301',
  ].join('\n') + '\n');
  out('_headers', [
    '/*', '  X-Content-Type-Options: nosniff', '  Referrer-Policy: strict-origin-when-cross-origin', '  X-Frame-Options: DENY', '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '/media/*', '  Cache-Control: public, max-age=604800', '/art/*', '  Cache-Control: public, max-age=604800',
    '/*.js', '  Cache-Control: public, max-age=31536000, immutable', '/*.css', '  Cache-Control: public, max-age=31536000, immutable', '/static/*', '  Cache-Control: public, max-age=31536000, immutable',
    '/admin/*', '  X-Robots-Tag: noindex', '  Cache-Control: no-store',
    '/sw.js', '  Cache-Control: public, max-age=0, must-revalidate', '/sitemap.xml', '  Content-Type: application/xml; charset=utf-8',
    // Preview deployments on *.pages.dev must not be indexed.
    'https://:project.pages.dev/*', '  X-Robots-Tag: noindex', 'https://:version.:project.pages.dev/*', '  X-Robots-Tag: noindex',
  ].join('\n') + '\n');
};
