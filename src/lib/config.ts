// Public marketing origin. Override with GATSBY_SITE_URL for previews.
export const siteUrl = (process.env.GATSBY_SITE_URL || 'https://mahla3rdpoint.com').replace(/\/$/, '');
// Set GATSBY_SITE_INDEXABLE=false to keep a preview build out of search engines.
export const indexable = process.env.GATSBY_SITE_INDEXABLE !== 'false';
// Origin of the existing booking / account application. It must differ from siteUrl,
// otherwise booking and sign-in hand-offs would loop back into this marketing site.
export const legacyOrigin = (process.env.GATSBY_LEGACY_ORIGIN || 'https://app.mahla3rdpoint.com').replace(/\/$/, '');
// The older member app (birth chart tool, class listing, its sign-in). Its server is offline,
// so links to it stay hidden until GATSBY_LEGACY_LIVE=true is set at build time.
export const legacyLive = process.env.GATSBY_LEGACY_LIVE === 'true';
export const business = {
  email: 'mahlashahsvn@gmail.com',
  telegram: 'https://t.me/Mahlathe3rdpoint',
  instagram: 'https://www.instagram.com/mahla3rdpoint/',
  booking: `${legacyOrigin}/booking`, classes: `${legacyOrigin}/classes`,
  chart: `${legacyOrigin}/dashboard/chart`, signIn: `${legacyOrigin}/sign-in`,
};
