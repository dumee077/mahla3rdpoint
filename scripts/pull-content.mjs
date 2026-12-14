// Runs before each build: fetches the text edits saved in the admin Content tab and writes them
// into src/content/overrides.ts, so the built pages (and search engines) get the edited text.
// If the site cannot be reached, the file from the last build is kept.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const site = (process.env.GATSBY_SITE_URL || 'https://mahla3rdpoint.com').replace(/\/$/, '');
try {
  const { content } = JSON.parse(execFileSync('curl', ['-fsS', '-m', '15', `${site}/api/content`], { encoding: 'utf8' }));
  if (!content || typeof content !== 'object') throw new Error('unexpected response');
  const count = Object.values(content).reduce((total, edits) => total + Object.keys(edits).length, 0);
  writeFileSync('src/content/overrides.ts', `// Text edits made in the admin Content tab, as they were at the last build.
// Written by scripts/pull-content.mjs before each build; edits made since are applied in the browser.
import type { Overrides } from '../lib/content.ts';
export const baked: Overrides = ${JSON.stringify(content, null, 2)};
`);
  console.log(`Content edits included in this build: ${count}`);
} catch (error) {
  console.warn(`Could not fetch content edits (${error.message.split('\n')[0]}); keeping the last saved set.`);
}
