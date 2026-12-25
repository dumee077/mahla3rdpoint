# MAHLA | The Third Point

> **The live site is published from `site/`, not built from `src/`.** `site/` is the
> finished redesign, supplied on 2026-12-25 as a prebuilt copy without source code.
> `npm run deploy` publishes `site/` together with the server code in `functions/`.
> `src/` is the previous design; `npm run deploy:source` would put it back, so do not
> use it unless the redesign has been ported into `src/`. Changes to the pages are
> made in `site/` directly. Text saved in the admin Content tab is listed from the
> old wording and may not apply to the new pages.

Gatsby 5 marketing site for https://mahla3rdpoint.com, hosted on Cloudflare Pages.

## Commands

| Command | Purpose |
|---|---|
| `npm run develop` | Local development at http://localhost:8000/en/ |
| `npm run build` | Static build into `public/` |
| `npm run serve` | Serve the built site at http://localhost:9000 |
| `npm run typecheck` / `npm test` | Type and content checks |
| `npm run preview` | Build and run the site with the booking API locally at http://localhost:8788 |
| `npm run deploy` | Build and upload to the `mahla3rdpoint` Pages project |

`npm run deploy` needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the shell environment. Never commit them.

## Structure

- `src/content/` typed copy, services, articles and videos.
- `src/components/` page sections and interactive components.
- `src/templates/page.tsx` renders every route and its `<head>` through the Gatsby Head API.
- `src/lib/seo.ts` titles, descriptions, canonical URLs and the list of routes.
- `gatsby-node.ts` creates the pages and writes `sitemap.xml`, `robots.txt`, `_redirects` and `_headers`.
- `functions/` booking API (Cloudflare Pages Functions). `functions/lib.ts` holds the slot and session logic.
- `src/pages/admin/` bookings dashboard, served at `/admin/`.
- `static/` images, video and the Open Graph image (`og-image.jpg`).
- `src/images/icon.png` source for the favicon set and web manifest.

## Configuration

See `.env.example`. `GATSBY_LEGACY_ORIGIN` is the existing booking and account application; booking, classes, chart and sign-in buttons hand off to it, so it must be a different origin from the marketing site.

## Booking engine

Visitors pick a session, date and time on `/en/booking/` and send a request. Each request holds its time as `pending` until it is confirmed, cancelled or deleted in the dashboard at `/admin/`. The dashboard also sets weekly hours, timezone, session lengths, notice period, gaps between sessions and days off.

- Data lives in the Cloudflare KV namespace bound as `BOOKINGS` (see `wrangler.toml`).
- The dashboard password and session signing key are Pages secrets. To change the password:

```bash
npx wrangler pages secret put ADMIN_PASSWORD --project-name=mahla3rdpoint
```

Then redeploy. Changing `SESSION_SECRET` the same way signs everyone out.
- For local work, create `.dev.vars` with `ADMIN_PASSWORD` and `SESSION_SECRET`, then run `npm run preview`.
- No emails are sent and no payment is taken. KV is eventually consistent, so two visitors requesting the same time within the same few seconds could both be accepted; both would show in the dashboard before anything is confirmed.

## Member accounts

Visitors can create an account at `/<locale>/sign-up/`, sign in at `/<locale>/sign-in/` and use their space at `/<locale>/portal/`.

- API: `/api/account/{register,login,logout,me,profile,password,delete}` and `/api/account/bookings/<id>/cancel`.
- Storage (same KV namespace): `user:<id>` for the account, `email:<address>` pointing at the id.
- Passwords are stored as salted PBKDF2-SHA256 hashes. Sessions are a signed, HttpOnly cookie (`mahla_member`, 30 days) that stops working when the password changes.
- A booking made while signed in is linked to the account. Emails are not verified, so bookings are never matched to an account by email alone.
- There is no email sending, so there is no self-service password reset. The admin dashboard has a Members tab where Mahla can issue a temporary password or delete an account.

## Member space features

- **Birth charts** (`src/lib/astro.ts`, `src/components/birth-chart.tsx`): tropical zodiac, positions from `astronomy-engine`, Placidus houses with a whole-sign fallback near the poles, mean lunar node, five major aspects. Only the birth details are stored (`charts` on the account); the chart is calculated in the browser. The place search uses `static/data/cities.json`, built from GeoNames cities15000 (CC BY 4.0) with `node scripts/build-cities.mjs`.
- **Classes**: Mahla adds classes in the admin dashboard (KV key `classes`). Members request a place; the joining link shows only after Mahla accepts.
- **Support**: messages from members are kept under the KV key `inbox` and read in the admin dashboard. Replies go by email.
- API: `/api/account/charts[/<id>]`, `/api/account/classes/<id>/{join,leave}`, `/api/account/messages`, `/api/admin/classes[...]`, `/api/admin/messages[/<id>]`.

## Editing the site's text (Content tab)

The admin dashboard has a Content tab where every piece of page text can be changed, per language.

- Edits are stored in KV under `content` (language, then the text's path, for example `x.hero.title`) and served from `/api/content`.
- Pages load the edits once per visit and show them over the built-in text, so a change appears within about a minute without a redeploy.
- `npm run build` first runs `scripts/pull-content.mjs`, which writes the current edits into `src/content/overrides.ts`. From then on the edited text is part of the built pages, which is what search engines and link previews read.
- Only text can be edited: link targets, images, layout and the journal category labels are fixed (`src/lib/content.ts`).

## USDT payments (DV.net)

When a session has a price (dashboard, Availability, "Prices and payment") and the three `DVNET_*` secrets are set, a booking is created as `unpaid`, the visitor is sent to the DV.net payment page, and the time is held for the payment window. DV.net then calls the webhook and the booking confirms itself once the full amount has arrived.

- Wallet creation: `POST https://<DVNET_HOST>/api/v1/external/wallet` with the booking id as `store_external_id`.
- Webhook URL to enter in the DV.net project settings: `https://mahla3rdpoint.com/api/dvnet/webhook`
- Webhooks are verified with `sha256(body + secret)` against the `X-Sign` header, and each transaction is credited once.
- A payment that arrives after the window closed, when the time has been taken by someone else, is recorded and left as `pending` for manual follow-up.
- To accept only USDT, enable only USDT currencies in the DV.net project.
