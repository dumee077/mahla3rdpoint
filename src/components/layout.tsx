import type { ReactNode } from 'react';
import { getDictionary } from '@/lib/i18n';
import { Navigation } from './navigation';
import { Footer } from './footer';
import '../styles/globals.css';
import '../styles/aura.css';
import '../styles/review-polish.css';
import '../styles/booking.css';
import '../styles/account.css';
import '../styles/rtl.css';

export function Layout({ locale, children }: { locale: string; children: ReactNode }) {
  const d = getDictionary(locale);
  return <><Navigation locale={locale} d={d}/><main id="main" tabIndex={-1}>{children}</main><Footer locale={locale} d={d}/></>;
}
