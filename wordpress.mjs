// What thehuxley.app serves beside WordPress, in _wordpress/: friend-vouch/, the vouch form, and .well-known/, the
// app-association files. The wordpress workflow uploads these two folders. Never add a delete-account/ folder: the host
// would serve it in place of the WordPress page at that address. KIN_ENV defaults to prod.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname;
const site = join(here, '_wordpress');
const env = { ...process.env, KIN_ENV: process.env.KIN_ENV ?? 'prod' };

for (const part of ['vouch', 'app']) execFileSync(process.execPath, [join(here, part, 'build.mjs')], { env, stdio: 'inherit' });
rmSync(site, { recursive: true, force: true });
mkdirSync(site);
cpSync(join(here, 'vouch', 'dist'), join(site, 'friend-vouch'), { recursive: true });
cpSync(join(here, 'app', 'dist', '.well-known'), join(site, '.well-known'), { recursive: true });
console.log(`wordpress: _wordpress built for ${env.KIN_ENV}`);
