import { useEffect, useState, type FormEvent } from 'react';
import { navigate } from 'gatsby';
import { Crown } from './crown';
import Link from '@/components/link';
import type { Dictionary } from '@/content/en';
import { business, legacyLive } from '@/lib/config';
import { localPath } from '@/lib/i18n';
import { accountApi, accountMessage } from '@/lib/account';

// Only same-site paths are accepted as a place to return to after signing in.
function returnPath(locale: string) {
  const next = new URLSearchParams(window.location.search).get('next') || '';
  return /^\/[a-z]{2}\/[\w\-/?=&]*$/.test(next) ? next : localPath(locale, '/portal');
}

export function AuthPage({ locale, d, mode }: { locale: string; d: Dictionary; mode: 'sign-in' | 'sign-up' }) {
  const art = d.x.signin, t = d.x.account.auth;
  const register = mode === 'sign-up';
  const [state, setState] = useState<'checking' | 'idle' | 'sending'>('checking');
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => {
    setQuery(window.location.search);
    // Already signed in: go straight through.
    accountApi('me').then(() => navigate(returnPath(locale), { replace: true })).catch(() => setState('idle'));
  }, [locale]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState('sending'); setError('');
    try {
      await accountApi(register ? 'register' : 'login', 'POST', Object.fromEntries(form));
      navigate(returnPath(locale), { replace: true });
    } catch (problem) { setError(accountMessage(d, problem)); setState('idle'); }
  }

  const busy = state !== 'idle';
  return <section className="sign-in-page auth-page">
    <div className="sign-in-art" aria-hidden="true"><div className="aura-halo"><i/><i/><i/><Crown/></div><p>{art.art[0]}<br/><em>{art.art[1]}</em><br/>{art.art[2]}</p><small>{art.artSmall}</small></div>
    <div className="sign-in-panel">
      <span className="eyebrow">{register ? t.signUpEyebrow : t.signInEyebrow}</span>
      <h1>{register ? t.signUpTitle : t.signInTitle}<br/><em>{register ? t.signUpAccent : t.signInAccent}</em></h1>
      <p>{register ? t.signUpBody : t.signInBody}</p>
      <form className="auth-form" onSubmit={submit} aria-busy={busy}>
        {register && <label>{t.name}<input name="name" autoComplete="name" required minLength={2} maxLength={60}/></label>}
        <label>{t.email}<input name="email" type="email" autoComplete="email" required maxLength={120} dir="ltr"/></label>
        <label>{t.password}
          <span className="auth-password"><input name="password" type={visible ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : 1} maxLength={200} dir="ltr" aria-describedby={register ? 'password-hint' : undefined}/><button type="button" className="text-button" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? t.hide : t.show}</button></span>
          {register && <small id="password-hint">{t.passwordHint}</small>}
        </label>
        {register && <label className="auth-hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>}
        {register && <label className="checkbox-label"><input type="checkbox" required/><span>{t.agree} <Link href={localPath(locale, '/terms')}>{t.terms}</Link> {t.and} <Link href={localPath(locale, '/privacy')}>{t.privacy}</Link>.</span></label>}
        <p className="auth-error" role="alert">{error}</p>
        <button className="pill primary" type="submit" disabled={busy}>{state === 'sending' ? t.busy : register ? t.signUp : t.signIn}</button>
      </form>
      <p className="auth-switch">{register ? t.haveAccount : t.newHere} <Link href={`${localPath(locale, register ? '/sign-in' : '/sign-up')}${query}`}>{register ? t.signIn : t.signUp}</Link></p>
      {!register && <div className="auth-forgot"><button type="button" className="text-button" aria-expanded={forgot} onClick={() => setForgot(!forgot)}>{t.forgot}</button>{forgot && <p>{t.forgotBody} <Link href={localPath(locale, '/contact')}>{art.contact} ↗</Link></p>}</div>}
      {legacyLive && <div className="sign-in-help"><a href={business.signIn}>{t.legacy} ↗</a></div>}
    </div>
  </section>;
}
