#!/usr/bin/env node
/**
 * validate-atlas.mjs — enforces the output contract in blueprint/atlas.schema.json.
 *
 * Checks, in order:
 *   1. src/data/atlas.json validates against the JSON Schema (structure).
 *   2. evidenceCheck.invalid === 0 (every citation resolves in the inspected tree).
 *   3. every `observed` finding/check has a ref or a declared `source` (provenance).
 *   4. every `inferred` edge states the rule that produced it (`basis`).
 *   5. no node exists without evidence: unknown nodes are allowed, invented ones are not.
 *
 * Exits non-zero on the first failing group, printing counts. Run in CI.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import Ajv from 'ajv/dist/2020.js';

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(here, '../src/data/atlas.json');
// The schema ships inside this package (blueprint/) when it stands alone, and
// sits beside the app (../blueprint/) in the monorepo layout. Accept both.
const schemaPath =
  process.env.ATLAS_SCHEMA ||
  [resolve(here, '../blueprint/atlas.schema.json'), resolve(here, '../../blueprint/atlas.schema.json')].find((p) =>
    existsSync(p),
  );
if (!schemaPath) {
  console.error('FAIL  could not locate blueprint/atlas.schema.json next to this package or one level above it');
  process.exit(1);
}

const atlas = JSON.parse(readFileSync(dataPath, 'utf8'));
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

let failed = false;
const fail = (msg) => { console.error(`FAIL  ${msg}`); failed = true; };
const ok = (msg) => console.log(`ok    ${msg}`);

// 1. structure
if (validate(atlas)) ok(`schema: valid (${atlas.repos.length} repos, schema v${atlas.schema})`);
else {
  fail(`schema: ${validate.errors.length} violation(s)`);
  for (const e of validate.errors.slice(0, 15)) {
    console.error(`        ${e.instancePath || '(root)'} ${e.message}`);
  }
}

// 2. citation integrity
const ec = atlas.evidenceCheck || {};
if (ec.invalid === 0) ok(`evidenceCheck: ${ec.refs} refs, 0 invalid`);
else fail(`evidenceCheck: ${ec.invalid} of ${ec.refs} refs do not resolve`);

// 3. provenance on every observed finding/check
let noProvenance = 0;
const seen = new Set();
function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk);
  if (!o || typeof o !== 'object') return;
  if (o.kind === 'observed' && (Array.isArray(o.refs) || 'state' in o)) {
    const hasRefs = Array.isArray(o.refs) && o.refs.length > 0;
    if (!hasRefs && !o.source) noProvenance++;
  }
  for (const v of Object.values(o)) walk(v);
}
walk(atlas.repos);
if (noProvenance === 0) ok('provenance: every observed finding has a ref or a source');
else fail(`provenance: ${noProvenance} observed finding(s) have neither refs nor source`);

// 4. inferred edges must state their rule
let silentEdges = 0;
for (const r of atlas.repos) {
  for (const g of [r.architecture, r.delivery]) {
    for (const e of g.edges || []) {
      if (e.status === 'inferred' && !String(e.basis || '').trim()) silentEdges++;
    }
  }
}
if (silentEdges === 0) ok('edges: every inferred edge states its basis');
else fail(`edges: ${silentEdges} inferred edge(s) have no stated basis`);

// 5. no unevidenced nodes (a node with no basis and no files is an invention)
let bareNodes = 0;
for (const r of atlas.repos) {
  for (const g of [r.architecture, r.delivery]) {
    for (const n of g.nodes || []) {
      const noBasis = !(n.basis && n.basis.length);
      const noFiles = !(n.files && n.files.length);
      if (noBasis && noFiles && n.status !== 'unknown') bareNodes++;
    }
  }
}
if (bareNodes === 0) ok('nodes: none lack both basis and files');
else fail(`nodes: ${bareNodes} node(s) have neither basis nor files`);

// summary of what the app will show
const stages = {};
for (const r of atlas.repos) stages[r.stage.value] = (stages[r.stage.value] || 0) + 1;
console.log(`\nscan ${atlas.generatedAt} · profile ${atlas.profile.user}`);
console.log(`discovery: ${atlas.discovery.mode}, authenticated=${atlas.discovery.authenticated}, ${atlas.discovery.total} repos found`);
console.log('stages:', JSON.stringify(stages));

if (failed) { console.error('\natlas.json does not meet the contract'); process.exit(1); }
console.log('\natlas.json meets the contract');
