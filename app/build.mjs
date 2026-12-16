// Builds the app-association files https://thehuxley.app/.well-known/ serves beside WordPress into dist/.well-known/: the
// apps that may use this domain's passkeys. No dependencies and no environment: kin-devel and kin-prod
// share them. They grant passkeys alone: app links would claim WordPress's pages, and the vouch form, for the app.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const dist = join(here, 'dist');
const wellKnown = join(dist, '.well-known');
const config = JSON.parse(readFileSync(process.env.KIN_WELL_KNOWN ?? join(here, 'well-known.json'), 'utf8'));

rmSync(dist, { recursive: true, force: true });
mkdirSync(wellKnown, { recursive: true });
writeFileSync(join(wellKnown, 'apple-app-site-association'),
  JSON.stringify({ webcredentials: { apps: config.iosAppIds } }, null, 2) + '\n');
writeFileSync(join(wellKnown, 'assetlinks.json'), JSON.stringify([{
  relation: ['delegate_permission/common.get_login_creds'],
  target: { namespace: 'android_app', package_name: config.androidPackage, sha256_cert_fingerprints: config.androidCertFingerprints },
}], null, 2) + '\n');
console.log('app: built the app-association files');
