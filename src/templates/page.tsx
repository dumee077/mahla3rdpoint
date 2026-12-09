import type { HeadProps, PageProps } from 'gatsby';
import type { ReactNode } from 'react';
import { getDictionary } from '@/lib/i18n';
import { business, siteUrl } from '@/lib/config';
import { pageSeo, pageTitle, pageUrl, siteName } from '@/lib/seo';
import { services } from '@/content/services';
import { articles } from '@/content/articles';
import { Layout } from '@/components/layout';
import { Seo } from '@/components/seo';
import { Home } from '@/components/home';
import { SignInPage } from '@/components/sign-in';
import { SpacePreview } from '@/components/space-preview';
import { AboutPage, AcademyPage, ArticlePage, BookingPage, ChartPage, ContactPage, JournalPage, LegalPage, MethodPage, ServicePage, WorkPage } from '@/components/pages';

type Context = { locale: string; route: string };

export default function MarketingPage({ pageContext: { locale, route: path } }: PageProps<object, Context>) {
  const d = getDictionary(locale);
  const props = { locale, d };
  const service = services.find(item => path === `services/${item.slug}`);
  const article = articles.find(item => path === `journal/${item.slug}`);
  let content: ReactNode = null;
  if (service) content = <ServicePage {...props} service={service}/>;
  else if (article) content = <ArticlePage {...props} article={article}/>;
  else switch (path) {
    case '': content = <Home {...props}/>; break;
    case 'method': content = <MethodPage {...props}/>; break;
    case 'work-with-mahla': content = <WorkPage {...props}/>; break;
    case 'about': content = <AboutPage {...props}/>; break;
    case 'contact': content = <ContactPage {...props}/>; break;
    case 'booking': content = <BookingPage {...props}/>; break;
    case 'academy': content = <AcademyPage {...props}/>; break;
    case 'birth-chart': content = <ChartPage {...props}/>; break;
    case 'sign-in': content = <SignInPage locale={locale}/>; break;
    case 'portal': content = <SpacePreview locale={locale}/>; break;
    case 'journal': content = <JournalPage {...props}/>; break;
    case 'privacy': content = <LegalPage {...props} kind="privacy"/>; break;
    case 'terms': content = <LegalPage {...props} kind="terms"/>; break;
  }
  return <Layout locale={locale}>{content}</Layout>;
}

export function Head({ pageContext: { locale, route: path } }: HeadProps<object, Context>) {
  const seo = pageSeo(path);
  if (!seo) return null;
  const d = getDictionary(locale);
  const url = pageUrl(locale, path);
  const person = { '@type': 'Person', name: 'Mahla', url: pageUrl('en', 'about'), sameAs: [business.instagram, business.telegram, 'https://www.youtube.com/@the3rdpoint'] };
  const service = services.find(item => path === `services/${item.slug}`);
  const article = articles.find(item => path === `journal/${item.slug}`);
  const schema: object[] = [];
  if (service) schema.push({ '@context': 'https://schema.org', '@type': 'Service', name: service.title, description: service.detail, url, provider: person });
  else if (article) schema.push({ '@context': 'https://schema.org', '@type': 'Article', headline: article.title, description: article.excerpt, image: `${siteUrl}${seo.image}`, articleSection: article.category, author: person, publisher: { '@type': 'Organization', name: siteName, logo: { '@type': 'ImageObject', url: `${siteUrl}/og-image.jpg` } }, mainEntityOfPage: url });
  else if (path === 'about') schema.push({ '@context': 'https://schema.org', ...person, description: d.about.body, image: `${siteUrl}/art/mahla-portrait.webp` });
  else if (path === '') schema.push({ '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: `${siteUrl}/`, inLanguage: locale, description: seo.description }, { '@context': 'https://schema.org', '@type': 'ProfessionalService', name: siteName, url: `${siteUrl}/`, image: `${siteUrl}/og-image.jpg`, email: business.email, founder: person, sameAs: person.sameAs });
  else schema.push({ '@context': 'https://schema.org', '@type': 'WebPage', name: pageTitle(path, seo), description: seo.description, url });
  if (path) {
    const parts = path.split('/');
    const crumbs = [{ name: 'Home', item: pageUrl(locale, '') }, ...parts.map((_, i) => { const sub = parts.slice(0, i + 1).join('/'); const info = pageSeo(sub); return info ? { name: info.title, item: pageUrl(locale, sub) } : null; }).filter((c): c is { name: string; item: string } => c !== null)];
    schema.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })) });
  }
  return <Seo locale={locale} path={path} seo={seo} schema={schema}/>;
}
