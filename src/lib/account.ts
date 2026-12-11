import type { Dictionary } from '@/content/en';

export type Member = { id: string; name: string; email: string; phone: string; created: number };
export type MemberBooking = { id: string; ref: string; service: string; start: number; minutes: number; status: 'unpaid' | 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'expired'; price: number; paid: number; hold: number; payUrl: string };
export type SavedChart = { id: string; name: string; date: string; time: string; place: string; lat: number; lon: number; zone: string; houses: 'placidus' | 'whole'; created: number };
export type MemberClass = { id: string; title: string; summary: string; when: string; price: string; open: boolean; status: '' | 'requested' | 'accepted' | 'declined'; link: string };
export class AccountError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}
// Calls /api/account/<path>. Failures carry a short code that maps to a translated message.
export async function accountApi<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/account/${path}`, { method, credentials: 'same-origin', ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}) });
  } catch { throw new AccountError('network'); }
  const result = await response.json().catch(() => null);
  // A plain hint (not a credential) so the header can offer "Your space" without a request on every page.
  if (result?.user) remember(true); else if (result?.code === 'auth' || path === 'logout' || path === 'delete') remember(false);
  if (!response.ok || !result) throw new AccountError((result && result.code) || (response.status === 404 ? 'unavailable' : 'invalid'));
  return result as T;
}
export function accountMessage(d: Dictionary, error: unknown) {
  const errors = d.x.account.errors as Record<string, string>;
  return errors[error instanceof AccountError ? error.code : 'invalid'] || errors.invalid;
}
const HINT = 'mahla-member';
function remember(signedIn: boolean) { try { if (signedIn) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT); } catch {} }
export function seemsSignedIn() { try { return localStorage.getItem(HINT) === '1'; } catch { return false; } }
