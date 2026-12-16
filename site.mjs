// What the builds share: each environment's API address, and the security policy each page carries. Plain Node, no
// dependencies.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// environments.json holds public values alone: the API's address and the publishable key every app build ships.
export function environment(name) {
  const env = JSON.parse(readFileSync(join(import.meta.dirname, 'environments.json'), 'utf8'))[name];
  if (!env) throw new Error(`environments.json has no ${name}`);
  if (!env.publishableKey.startsWith('sb_publishable_')) throw new Error(`${name}: not a publishable key`);
  return { name, ...env, apiOrigin: new URL(env.apiUrl).origin };
}

// Every page: nothing loads from anywhere but the site itself, and the vouch form talks to the project's API
// and nothing else. No analytics, no third-party scripts, no referrer (the vouch token is in the fragment,
// which browsers never send, and no-referrer keeps even the path from leaving).
function policy(connect) {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect.length ? connect.join(' ') : "'none'"}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ];
}

// The policy and the referrer rule go inside each page, because neither host lets a site set headers: thehuxley.app's
// WordPress host is nginx, which reads no .htaccess, and GitHub Pages serves the development builds. A <meta> tag cannot
// say frame-ancestors.
export function secureHead(html, { connect = [] } = {}) {
  const tags = `<meta http-equiv="Content-Security-Policy" content="${policy(connect).join('; ')}">\n` +
    '  <meta name="referrer" content="no-referrer">';
  if (!html.includes('<meta charset="utf-8">')) throw new Error('a page without <meta charset="utf-8">');
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  ${tags}`);
}
