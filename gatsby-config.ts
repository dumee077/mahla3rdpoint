import type { GatsbyConfig } from 'gatsby';
import { siteUrl } from './src/lib/config';

const config: GatsbyConfig = {
  siteMetadata: { siteUrl, title: 'MAHLA | The Third Point' },
  trailingSlash: 'always',
  jsxRuntime: 'automatic',
  plugins: [
    {
      // Generates the favicon set, apple-touch-icon and web app manifest from one source icon.
      resolve: 'gatsby-plugin-manifest',
      options: {
        name: 'MAHLA | The Third Point', short_name: 'MAHLA', description: 'Astrology, strategic reflection and sovereign coaching.',
        start_url: '/en/', lang: 'en', display: 'minimal-ui',
        background_color: '#f2efe7', theme_color: '#0c2822',
        icon: 'src/images/icon.png',
      },
    },
  ],
};
export default config;
