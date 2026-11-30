#!/usr/bin/env node
/**
 * render-check.mjs — server-renders the real React views for every repository in src/data/atlas.json
 * and fails if a map node is missing from the markup, or a pathway item does not appear, or the
 * criteria layer drops a tripwire rule.
 *
 * Ported from the template build (Next.js + drizzle-kit), which used the esbuild binary that
 * drizzle-kit pulled in. That dependency is gone here; esbuild comes from Vite instead, so this
 * script resolves it out of the local node_modules and never reaches for the network.
 *
 * Why it exists: unit tests exercise the scanner, not the UI. This is what proves FlowMap/NodePanel
 * draw the scanner's own `nodes`/`edges` arrays and nothing else, and that the pathway and criteria
 * surfaces actually render the generated data.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = resolve(root, '.render-check');
const entry = resolve(root, '_render_entry.tsx');
const out = resolve(tmp, 'out.cjs');

const esbuild = resolve(root, 'node_modules/.bin/esbuild');
if (!existsSync(esbuild)) { console.error('FAIL  esbuild not installed — run `npm install` first'); process.exit(1); }

mkdirSync(tmp, { recursive: true });
copyFileSync(resolve(root, 'scripts/render-check.entry.txt'), entry);
try {
  let r = spawnSync(esbuild, [
    entry, '--bundle', '--platform=node', '--format=cjs', '--jsx=automatic',
    '--alias:@=./src', `--outfile=${out}`, '--log-level=error',
  ], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) { console.error('FAIL  ' + (r.stderr || r.stdout)); process.exit(1); }
  r = spawnSync('node', [out], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) { console.error('FAIL  ' + (r.stderr || r.stdout)); process.exit(1); }
  console.log(r.stdout.trim());
  console.log('ok    render-check: maps + node panel + pathway + criteria render for every repository');
} finally {
  rmSync(entry, { force: true });
  rmSync(tmp, { recursive: true, force: true });
}
