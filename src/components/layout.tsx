import type { ReactNode } from 'react';
import { getDictionary } from '@/lib/i18n';
import type { Dictionary } from '@/content/en';
import { Navigation } from './navigation';
import { Footer } from './footer';
import '../styles/globals.css';
import '../styles/aura.css';
import '../styles/review-polish.css';
import '../styles/booking.css';
import '../styles/account.css';
import '../styles/rtl.css';

export function Layout({ locale, children, d = getDictionary(locale) }: { locale: string; children: ReactNode; d?: Dictionary }) {
  return <><Navigation locale={locale} d={d}/><main id="main" tabIndex={-1}>{children}</main><Footer locale={locale} d={d}/></>;
}
