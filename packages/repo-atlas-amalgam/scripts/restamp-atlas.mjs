#!/usr/bin/env node
/**
 * restamp-atlas.mjs — apply the scanner's provenance stamping pass to an existing atlas.json.
 *
 * Why this exists
 *   `scanner/lib/analyze.mjs` stamps every observed finding with a `source` before returning, and
 *   refuses to return at all when one cannot be classified. An atlas.json generated before that
 *   guard was wired in therefore carries findings with neither `refs` nor `source`, and the
 *   validator's provenance check fails on it. This script runs the very same `stampProvenance`
 *   function over an existing file so that older data is repaired by the scanner's own rules rather
 *   than by hand — no per-repo judgement is added here, so no hand-authored data appears.
 *
 * It is deterministic and idempotent: running it twice produces the same bytes. It does no network
 * I/O. Run it, then `npm run validate`.
 *
 * Usage:  node scripts/restamp-atlas.mjs [path-to-atlas.json]   (default src/data/atlas.json)
 *         --check   only report; never write
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { stampProvenance } from '../scanner/lib/provenance.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const checkOnly = process.argv.includes('--check');
const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const target = resolve(here, '..', arg || 'src/data/atlas.json');

const before = readFileSync(target, 'utf8');
const atlas = JSON.parse(before);
if (!atlas || !Array.isArray(atlas.repos)) {
  console.error(`${target} is not an atlas (no repos array)`);
  process.exit(2);
}
const { stats, unresolved } = stampProvenance(atlas);
const after = JSON.stringify(atlas);

console.log(`stamped sources: ${JSON.stringify(stats)}`);
if (unresolved.length) {
  console.error(`\n${unresolved.length} observed finding(s) could not be classified:`);
  for (const u of unresolved.slice(0, 10)) console.error(`  ${u.path}: “${u.text}”`);
  console.error('Add a rule to scanner/lib/provenance.mjs (with a test) or cite a ref.');
  process.exit(1);
}
if (after === before) {
  console.log('already fully stamped; no change');
  process.exit(0);
}
if (checkOnly) {
  console.error(`would stamp ${Object.values(stats).reduce((a, b) => a + b, 0)} finding(s); re-run without --check`);
  process.exit(1);
}
writeFileSync(target, after);
console.log(`wrote ${target} (${before.length} → ${after.length} bytes)`);
