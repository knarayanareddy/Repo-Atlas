#!/usr/bin/env node
/**
 * migrate-provenance.mjs — brings a v0.1 atlas.json up to the v0.2 contract.
 *
 * v0.2 requires every `observed` finding/check to either cite at least one ref
 * or declare where the observation came from (`source`). v0.1 emitted empty
 * `refs: []` for three legitimate cases that have no line to cite:
 *
 *   tree-absence      "No deployment configuration found."
 *   git-history       "41 commits by 4 authors between ... and ..."
 *   github-metadata   "GitHub description: ..."
 *
 * This backfills `source` mechanically. It never invents a ref and never
 * changes a finding's kind, text or confidence.
 *
 * Usage:  node migrate-provenance.mjs src/data/atlas.json [--write]
 * Exit 1 if any finding cannot be classified (prints them), so a human decides.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const ABSENCE = /^(no|none)\b|not found|no proof of|is not visible|cannot be (assessed|determined)|no source (read|files)/i;
const HISTORY = /\bcommit|author|history window|between \d{4}-\d{2}-\d{2}/i;
const METADATA = /^GitHub (description|metadata|topic)|^Stars?\b|^License\b|^Language\b|archived \(GitHub/i;
// Aggregate counts computed across the files the scanner actually read. There is no
// single line to cite, but the observation IS file-derived.
const SAMPLED = /sampled file|sampled code|\d+ of \d+ |environment-variable read|Declared\/imported building blocks/i;

// Explicit decisions for findings a pattern cannot classify honestly. Each entry is a
// human judgement recorded here so it is auditable; the preferred long-term fix is for
// the scanner to emit a real ref instead.
const OVERRIDES = [
  // The quoted wording is taken from the repo description / README front matter.
  [/^Docs\/description use design-stage wording/, 'github-metadata'],
  // Computed from the source-file byte inventory, not from one line.
  [/^Languages \(by source bytes\)/, 'sampled-files'],
  // Derived from a CI workflow step; scanner should emit that workflow ref (see note).
  [/^Deployment\/packaging files:/, 'sampled-files'],
];

function classify(f, inReadiness) {
  if (Array.isArray(f.refs) && f.refs.length > 0) return 'file';
  const t = String(f.text || f.detail || '');
  for (const [rx, src] of OVERRIDES) if (rx.test(t)) return src;
  if (METADATA.test(t)) return 'github-metadata';
  if (HISTORY.test(t)) return 'git-history';
  if (SAMPLED.test(t)) return 'sampled-files';
  if (ABSENCE.test(t)) return 'tree-absence';
  // Structural rule, not a text guess: every readiness check is computed from the
  // read sample, so an uncited one is an aggregate over that sample.
  if (inReadiness) return 'sampled-files';
  return null; // undecidable -> caller reports it
}

function fix(obj, path, stats, unresolved) {
  if (Array.isArray(obj)) {
    obj.forEach((x, i) => fix(x, `${path}[${i}]`, stats, unresolved));
    return;
  }
  if (!obj || typeof obj !== 'object') return;
  if (obj.kind === 'observed' && (Array.isArray(obj.refs) || 'state' in obj)) {
    const hasRefs = Array.isArray(obj.refs) && obj.refs.length > 0;
    if (!hasRefs && !obj.source) {
      const src = classify(obj, path.includes('.readiness.'));
      if (!src) unresolved.push({ path, text: String(obj.text || obj.detail || '').slice(0, 120) });
      else { obj.source = src; stats[src] = (stats[src] || 0) + 1; }
    } else if (hasRefs && !obj.source) {
      obj.source = 'file'; stats.file = (stats.file || 0) + 1;
    }
  }
  for (const [k, v] of Object.entries(obj)) fix(v, `${path}.${k}`, stats, unresolved);
}

const file = process.argv[2];
const write = process.argv.includes('--write');
if (!file) {
  console.error('usage: node migrate-provenance.mjs <atlas.json> [--write]');
  process.exit(2);
}
const atlas = JSON.parse(readFileSync(file, 'utf8'));
const stats = {};
const unresolved = [];
fix(atlas.repos, 'repos', stats, unresolved);

console.log('provenance backfilled:', JSON.stringify(stats));
const total = Object.values(stats).reduce((a, b) => a + b, 0);
console.log(`total annotated: ${total}`);
if (unresolved.length) {
  console.error(`\nUNRESOLVED (${unresolved.length}) — a human must classify these:`);
  for (const u of unresolved.slice(0, 20)) console.error(`  ${u.path} :: ${u.text}`);
  process.exit(1);
}
if (write) {
  writeFileSync(file, JSON.stringify(atlas, null, 2) + '\n');
  console.log(`\nwrote ${file}`);
} else {
  console.log('\ndry run — pass --write to apply');
}
