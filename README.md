# MAHLA | The Third Point

Gatsby 5 marketing site for https://mahla3rdpoint.com, hosted on Cloudflare Pages.

## Commands

| Command | Purpose |
|---|---|
| `npm run develop` | Local development at http://localhost:8000/en/ |
| `npm run build` | Static build into `public/` |
| `npm run serve` | Serve the built site at http://localhost:9000 |
| `npm run typecheck` / `npm test` | Type and content checks |
| `npm run deploy` | Build and upload to the `mahla3rdpoint` Pages project |

`npm run deploy` needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the shell environment. Never commit them.

## Structure

- `src/content/` typed copy, services, articles and videos.
- `src/components/` page sections and interactive components.
- `src/templates/page.tsx` renders every route and its `<head>` through the Gatsby Head API.
- `src/lib/seo.ts` titles, descriptions, canonical URLs and the list of routes.
- `gatsby-node.ts` creates the pages and writes `sitemap.xml`, `robots.txt`, `_redirects` and `_headers`.
- `static/` images, video and the Open Graph image (`og-image.jpg`).
- `src/images/icon.png` source for the favicon set and web manifest.

## Configuration

See `.env.example`. `GATSBY_LEGACY_ORIGIN` is the existing booking and account application; booking, classes, chart and sign-in buttons hand off to it, so it must be a different origin from the marketing site.
