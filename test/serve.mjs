// Serves a built site the way its host does, closely enough for the browser tests:
//
//   node test/serve.mjs <dist directory> <port> <base> [--pages]
//
// Under its base path, with no security headers: neither host sends any. On the WordPress host, nginx, a directory is its
// index.html (without its slash, a redirect to it) and WordPress answers anything missing, here an empty 404. With
// --pages it serves the way GitHub Pages serves _pages: /x is x.html, and a missing file gets the site's 404.html.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const [dir, port, base, mode] = process.argv.slice(2);
const pages = mode === '--pages';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const isFile = (full) => existsSync(full) && statSync(full).isFile();
const isDirectory = (full) => existsSync(full) && statSync(full).isDirectory();

function send(response, status, full) {
  response.writeHead(status, { 'Content-Type': types[extname(full)] ?? 'application/octet-stream' });
  response.end(readFileSync(full));
}

function redirect(response, to) {
  response.writeHead(301, { Location: to });
  response.end();
}

createServer((request, response) => {
  const full = new URL(request.url, 'http://x').pathname;
  if (`${full}/` === base) return redirect(response, base);
  const clean = full.startsWith(base) ? normalize(full.slice(base.length - 1)) : null;
  if (clean && !pages && !full.endsWith('/') && isDirectory(join(dir, clean))) return redirect(response, `${full}/`);
  const candidates = clean ? [clean, join(clean, 'index.html'), ...(pages ? [`${clean}.html`] : [])] : [];
  const found = candidates.map((c) => join(dir, c)).find(isFile);
  if (found) return send(response, 200, found);
  if (pages && clean) return send(response, 404, join(dir, '404.html'));
  response.writeHead(404);
  response.end();
}).listen(Number(port), '127.0.0.1');
