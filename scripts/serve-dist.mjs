#!/usr/bin/env node
/**
 * serve-dist.mjs — serve the built single-file atlas for local viewing.
 *
 * Zero dependencies on purpose: the artefact is one static file, so this is a 40-line static handler.
 * Binds 0.0.0.0 (so it is reachable from outside the container) and answers any Host header, which is
 * what a preview proxy or a phone on the same network needs. Run `npm run build` first.
 *
 * Usage: node scripts/serve-dist.mjs [port]   (default 4173)
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { resolve, dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const port = Number(process.argv[2] || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

if (!existsSync(join(root, 'index.html'))) {
  console.error('dist/index.html is missing — run `npm run build` first.');
  process.exit(1);
}

createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) { res.writeHead(403).end('forbidden'); return; }
  if (url.pathname === '/' || !extname(file)) file = join(root, 'index.html');
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
}).listen(port, '0.0.0.0', () => console.log(`Repo Atlas (merged build) → http://0.0.0.0:${port}`));
