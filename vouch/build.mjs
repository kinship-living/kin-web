// Builds the vouch form into dist/ for one environment: KIN_ENV=local|devel|prod (default local). dist/ is the
// folder https://thehuxley.app/friend-vouch/ serves on the WordPress host, as plain files beside WordPress rather
// than a WordPress page, whose analytics could read a link's token and the friend's answers:
//
//   index.html            the form, at /friend-vouch/#<token>; with no token, what the page is for
//   withdraw/index.html   the withdrawal page, at /friend-vouch/withdraw/#<key>
//
// The host's CDN caches every file for a month, so scripts and the stylesheet are named by their content: a new
// build never reuses an old name, and a page still cached somewhere keeps finding the files it names.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { environment, secureHead } from '../site.mjs';

const env = environment(process.env.KIN_ENV ?? 'local');
const here = import.meta.dirname;
const dist = join(here, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(join(here, '..', 'brand'), join(dist, 'brand'), { recursive: true });

const css = readFileSync(join(here, '..', 'style.css'));
const named = { 'style.css': `style.${createHash('sha256').update(css).digest('hex').slice(0, 8)}.css` };
writeFileSync(join(dist, named['style.css']), css);

const { metafile } = await build({
  entryPoints: { form: join(here, 'src', 'form.ts'), withdraw: join(here, 'src', 'withdraw.ts') },
  outdir: dist,
  entryNames: '[name].[hash]',
  bundle: true,
  format: 'esm',
  target: ['es2022', 'safari15'],
  minify: true,
  legalComments: 'none',
  metafile: true,
  define: { KIN_API_URL: JSON.stringify(env.apiUrl), KIN_PUBLISHABLE_KEY: JSON.stringify(env.publishableKey) },
  logLevel: 'warning',
});
for (const [output, { entryPoint }] of Object.entries(metafile.outputs)) {
  if (entryPoint) named[`${basename(entryPoint, '.ts')}.js`] = basename(output);
}

// Each page with its addresses relative to where it lands.
const pages = [['index.html', 'index.html', ''], ['withdraw.html', 'withdraw/index.html', '../']];
for (const [source, output, prefix] of pages) {
  const html = readFileSync(join(here, 'src', source), 'utf8').replace(/(href|src)="(style\.css|[a-z]+\.js|brand\/[^"]+)"/g,
    (_, attribute, file) => {
      const target = file.startsWith('brand/') ? file : named[file];
      if (!target) throw new Error(`${source}: ${file} is not built`);
      return `${attribute}="${prefix}${target}"`;
    });
  mkdirSync(join(dist, dirname(output)), { recursive: true });
  writeFileSync(join(dist, output), secureHead(html, { connect: [env.apiOrigin] }));
}
console.log(`vouch: built for ${env.name} (${env.apiOrigin})`);
