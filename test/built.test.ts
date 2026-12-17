// What the two sites ship: a security policy in every page with the API origin as the only connection, no inline or
// third-party scripts, nothing fetched from anywhere else, only files the WordPress host serves as they are, and the
// app-association files in the shape Apple and Google read.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { environment } from '../site.mjs';

const root = join(import.meta.dirname, '..');
const prod = environment('prod');

function build(site: 'vouch' | 'app', env: Record<string, string> = {}): string {
  execFileSync('node', [join(root, site, 'build.mjs')], { env: { ...process.env, ...env }, stdio: 'pipe' });
  return join(root, site, 'dist');
}

function files(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(dir, join(prefix, entry.name)) : [join(prefix, entry.name)]);
}

// The policy a page carries.
function csp(dist: string, page = 'index.html'): Record<string, string> {
  const value = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(readFileSync(join(dist, page), 'utf8'))?.[1];
  assert.ok(value, `${page}: the policy in the page`);
  return Object.fromEntries(value.split('; ').map((d) => [d.split(' ')[0]!, d.split(' ').slice(1).join(' ')]));
}

const built = (dist: string, name: string) => files(dist).find((f) => new RegExp(`^${name}\\.[A-Z0-9]{8}\\.js$`).test(f))!;

test('the vouch form connects to the project and nowhere else', () => {
  const dist = build('vouch', { KIN_ENV: 'prod' });
  const policy = csp(dist);
  assert.equal(policy['connect-src'], prod.apiOrigin);
  assert.equal(policy['default-src'], "'none'");
  assert.equal(policy['script-src'], "'self'");
  const js = readFileSync(join(dist, built(dist, 'form')), 'utf8');
  assert.ok(js.includes(prod.apiUrl) && js.includes(prod.publishableKey), 'the build carries the environment it was built for');
  assert.ok(!/sb_secret_|service_role/.test(js), 'no secret key');
});

test('the vouch form is the folder thehuxley.app/friend-vouch/ serves beside WordPress', () => {
  const dist = build('vouch', { KIN_ENV: 'prod' });
  const all = files(dist);
  for (const expected of ['index.html', 'withdraw/index.html']) assert.ok(all.includes(expected), expected);
  assert.ok(!all.some((f) => f.endsWith('.htaccess')), 'the host is nginx, which reads none');

  // The CDN in front of the host keeps files for a month: scripts and the stylesheet are named by their content,
  // the same build gives the same names, and every page names files the build wrote.
  const named = all.filter((f) => /^(form|withdraw)\.[A-Z0-9]{8}\.js$|^style\.[0-9a-f]{8}\.css$/.test(f)).sort();
  assert.equal(named.length, 3, named.join(', '));
  assert.deepEqual(files(build('vouch', { KIN_ENV: 'prod' })).filter((f) => named.includes(f)).sort(), named);
  for (const page of ['index.html', 'withdraw/index.html']) {
    for (const [, address = ''] of readFileSync(join(dist, page), 'utf8').matchAll(/(?:href|src)="([^"#:]+)"/g)) {
      assert.ok(existsSync(join(dist, page, '..', address)), `${page}: ${address}`);
    }
  }
});

test('vouch: no inline or third-party script, and no address outside KIN', () => {
  const dist = build('vouch', { KIN_ENV: 'prod' });
  for (const file of files(dist).filter((f) => f.endsWith('.html') || f.endsWith('.js') || f.endsWith('.css'))) {
    const text = readFileSync(join(dist, file), 'utf8');
    if (file.endsWith('.html')) {
      assert.match(text, /<html lang="en">/, `${file}: language`);
      assert.match(text, /<meta name="viewport"/, `${file}: viewport`);
      assert.match(text, /<title>[^<]+<\/title>/, `${file}: title`);
      for (const script of text.match(/<script[^>]*>/g) ?? []) {
        assert.match(script, /^<script type="module" src="(\.\.\/)?[a-z]+\.[A-Z0-9]{8}\.js">$/, `${file}: ${script}`);
      }
      assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>|\son[a-z]+\s*=/.test(text), `${file}: no inline script or handler`);
      const policy = csp(dist, file);
      assert.equal(policy['default-src'], "'none'", file);
      assert.equal(policy['script-src'], "'self'", file);
      assert.equal(policy['connect-src'], prod.apiOrigin, file);
      assert.match(text, /<meta name="referrer" content="no-referrer">/, `${file}: no referrer`);
      assert.ok(!/(href|src)="\//.test(text), `${file}: relative addresses only`);
    }
    for (const url of text.match(/https?:\/\/[^\s"'`)<]+/g) ?? []) {
      const host = new URL(url).hostname;
      assert.ok(host === 'thehuxley.app' || url.startsWith(prod.apiOrigin)
        || host === 'www.w3.org', `${file}: ${url}`);
    }
  }
});

test('the app build writes the association files alone, so an upload leaves WordPress as it is', () => {
  assert.deepEqual(files(build('app')).sort(), ['.well-known/apple-app-site-association', '.well-known/assetlinks.json']);
});

test('thehuxley.app: the association files name the apps, in the shape Apple and Google read', () => {
  let dist = build('app');
  const configuredApple = JSON.parse(readFileSync(join(dist, '.well-known', 'apple-app-site-association'), 'utf8'));
  assert.deepEqual(configuredApple.webcredentials.apps,
    ['S46LG28R42.app.thehuxley', 'S46LG28R42.living.kinship.kin', 'S46LG28R42.living.kinship.kin.dev']);
  const [configuredGoogle] = JSON.parse(readFileSync(join(dist, '.well-known', 'assetlinks.json'), 'utf8'));
  assert.equal(configuredGoogle.target.package_name, 'app.thehuxley');
  // Sign-in accepts a passkey from an Android app only from the origins kin-baas lists, one per certificate here. kin-baas
  // is private, so this pins those origins: a certificate joins both, kin-baas first (README, "Adding an Android
  // signing certificate").
  assert.deepEqual(configuredGoogle.target.sha256_cert_fingerprints.map((certificate: string) =>
    `android:apk-key-hash:${Buffer.from(certificate.replaceAll(':', ''), 'hex').toString('base64url')}`),
  [
    'android:apk-key-hash:K51WJWdTkSl3Or6LLeOxwlrtJfBmwnwWjy8hYm3-0nc', // EAS
    'android:apk-key-hash:j8_Hegdw7aPZlPPL-afPSburKVtKLiUmmv7APJeUwwA', // Play, classical
    'android:apk-key-hash:dC8VroUUZEhZEyzk52xRB5QlxBWa5YXnipAnR5MFYwM', // Play, post-quantum
    'android:apk-key-hash:JhPsxIiVX_iGwThuKRYN4RG5REMOtBvQfWerulB6SUQ', // Play, previous
  ],
  'kin-baas must list these as passkey origins before this deploys');

  const config = join(mkdtempSync(join(tmpdir(), 'kin-app-')), 'well-known.json');
  const fingerprint = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':');
  writeFileSync(config, JSON.stringify({ iosAppIds: ['ABCDE12345.living.kinship.kin'], androidPackage: 'living.kinship.kin',
    androidCertFingerprints: [fingerprint] }));
  dist = build('app', { KIN_WELL_KNOWN: config });
  const apple = JSON.parse(readFileSync(join(dist, '.well-known', 'apple-app-site-association'), 'utf8'));
  assert.deepEqual(apple, { webcredentials: { apps: ['ABCDE12345.living.kinship.kin'] } });
  const google = JSON.parse(readFileSync(join(dist, '.well-known', 'assetlinks.json'), 'utf8'));
  assert.equal(google[0].target.package_name, 'living.kinship.kin');
  assert.deepEqual(google[0].target.sha256_cert_fingerprints, [fingerprint]);
  assert.deepEqual(google[0].relation, ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds']);
  build('app');
});

test('the WordPress upload holds its two folders and nothing else', () => {
  execFileSync('node', [join(root, 'wordpress.mjs')], { env: { ...process.env, KIN_ENV: 'prod' }, stdio: 'pipe' });
  const site = join(root, '_wordpress');
  assert.deepEqual(readdirSync(site).sort(), ['.well-known', 'friend-vouch'], 'another folder would hide a WordPress page');
  assert.deepEqual(files(site, 'friend-vouch').sort(), files(join(root, 'vouch', 'dist')).map((f) => join('friend-vouch', f)).sort());
  assert.ok(readFileSync(join(site, 'friend-vouch', 'index.html'), 'utf8').includes(`connect-src ${prod.apiOrigin};`));
});

test('the GitHub Pages layout: the vouch form for kin-devel, .nojekyll', () => {
  execFileSync('node', [join(root, 'pages.mjs')], { env: { ...process.env, KIN_ENV: 'devel' }, stdio: 'pipe' });
  const site = join(root, '_pages');
  const all = files(site);
  for (const expected of ['.nojekyll', 'index.html', '404.html', 'vouch/index.html', 'vouch/v.html', 'vouch/withdraw/index.html']) {
    assert.ok(all.includes(expected), expected);
  }
  const devel = environment('devel');
  assert.match(readFileSync(join(site, 'vouch', 'index.html'), 'utf8'), new RegExp(`connect-src ${devel.apiOrigin};`));
  assert.equal(readFileSync(join(site, 'vouch', 'v.html'), 'utf8'), readFileSync(join(site, 'vouch', 'index.html'), 'utf8'),
    'older development builds link to vouch/v');
  assert.ok(readFileSync(join(site, 'vouch', built(join(site, 'vouch'), 'form')), 'utf8').includes(devel.publishableKey));
});
