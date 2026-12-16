// The vouch form in _pages/ for GitHub Pages, which serves the development build under
// https://kinship-living.github.io/kin-web/: vouch/, an index linking it, a 404 page and .nojekyll (so files are served
// as they are). KIN_ENV defaults to devel.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { environment, secureHead } from './site.mjs';

const here = import.meta.dirname;
const env = environment(process.env.KIN_ENV ?? 'devel');
const site = join(here, '_pages');

execFileSync(process.execPath, [join(here, 'vouch', 'build.mjs')], { env: { ...process.env, KIN_ENV: env.name }, stdio: 'inherit' });
rmSync(site, { recursive: true, force: true });
mkdirSync(site);
cpSync(join(here, 'vouch', 'dist'), join(site, 'vouch'), { recursive: true });
// Development builds made before 2026-11-15 send links to vouch/v#<token>: the form answers there too, until every
// installed one carries vouch/ (kin-mobile app.config.ts).
copyFileSync(join(site, 'vouch', 'index.html'), join(site, 'vouch', 'v.html'));
const page = (title, body) => secureHead(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${title}</title>
</head>
<body>
  <main>
${body}
  </main>
</body>
</html>
`);
writeFileSync(join(site, 'index.html'), page('HUXLEY development sites', `    <h1>HUXLEY development sites</h1>
    <p>Built for ${env.name} (${env.apiOrigin}). Test data only.</p>
    <ul>
      <li><a href="vouch/">The vouch form</a>: open a link as <code>vouch/#&lt;token&gt;</code></li>
    </ul>`));
writeFileSync(join(site, '404.html'), page('Page not found', '    <h1>Page not found</h1>'));
writeFileSync(join(site, '.nojekyll'), '');
console.log(`pages: _pages built for ${env.name}`);
