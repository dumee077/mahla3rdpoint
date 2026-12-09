import type { ReactNode } from 'react';
import { indexable, siteUrl } from '@/lib/config';
import { getLocale, publishedLocales } from '@/lib/i18n';
import { alternates, pageTitle, pageUrl, siteName, type PageSeo } from '@/lib/seo';

// Rendered through Gatsby's Head API, so every tag is present in the static HTML.
export function Seo({ locale, path, seo, schema, children }: { locale: string; path: string; seo: PageSeo; schema?: object[]; children?: ReactNode }) {
  const config = getLocale(locale);
  const title = pageTitle(path, seo);
  const url = pageUrl(locale, path);
  const image = `${siteUrl}${seo.image}`;
  const robots = indexable && seo.index ? 'index, follow, max-image-preview:large' : 'noindex, nofollow';
  return <>
    <html lang={locale} dir={config?.direction || 'ltr'} data-script={config?.script || 'latin'} data-scroll-behavior="smooth"/>
    <title>{title}</title>
    <meta name="description" content={seo.description}/>
    <meta name="robots" content={robots}/>
    <meta name="author" content="Mahla"/>
    <link rel="canonical" href={url}/>
    {alternates(path).map(item => <link key={item.hrefLang} rel="alternate" hrefLang={item.hrefLang} href={item.href}/>)}
    <meta property="og:type" content={seo.type}/>
    <meta property="og:site_name" content={siteName}/>
    <meta property="og:title" content={title}/>
    <meta property="og:description" content={seo.description}/>
    <meta property="og:url" content={url}/>
    <meta property="og:locale" content={config?.og || 'en_US'}/>
    {publishedLocales.filter(item => item.code !== locale).map(item => <meta key={item.code} property="og:locale:alternate" content={item.og}/>)}
    <meta property="og:image" content={image}/>
    {seo.image === '/og-image.jpg' && <><meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/><meta property="og:image:type" content="image/jpeg"/></>}
    <meta property="og:image:alt" content={siteName}/>
    <meta name="twitter:card" content="summary_large_image"/>
    <meta name="twitter:title" content={title}/>
    <meta name="twitter:description" content={seo.description}/>
    <meta name="twitter:image" content={image}/>
    {schema?.map((item, i) => <script key={i} type="application/ld+json">{JSON.stringify(item).replace(/</g, '\\u003c')}</script>)}
    {children}
  </>;
}
