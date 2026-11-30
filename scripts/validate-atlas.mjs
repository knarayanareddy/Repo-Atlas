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
 *   6. (v2) pathway: verify + instrument on every item, no inferred findings, ordering, runtime
 *      instruments never report results, criterion ids unique.
 *   7. verdict shape: no timestamp, summary matches criteria, pass<fail<error precedence, exit code
 *      agrees, ids match the manifest, every rule item present, commit matches the scan.
 *      (merged in from the template build's validator)
 *   8. secrets: no token-shaped string anywhere in the output. (merged in from the same source)
 *   9. (v2) src/data contains only the generated atlas.json.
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

const raw = readFileSync(dataPath, 'utf8');
const atlas = JSON.parse(raw);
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


// 6. pathway contract (v2) ----------------------------------------------------------------------
const STAGE_ORDER = ['spec only', 'scaffold', 'prototype', 'pilot/beta', 'deployed/in use'];
const EFFORT = { trivial: 0, small: 1, medium: 2, large: 3 };
const brank = (b) => (b == null ? 99 : STAGE_ORDER.indexOf(b));
let pw = { noVerify: 0, noInstrument: 0, inferred: 0, unsorted: 0, runtimeResult: 0, verdictMismatch: 0, manifestMismatch: 0, ids: 0, inferredNoBasis: 0 };
let itemCount = 0;
for (const r of atlas.repos) {
  const p = r.pathway;
  if (!p) { fail(`pathway: ${r.name} has none`); continue; }
  const items = p.items;
  itemCount += items.length;
  for (const it of items) {
    if (!String(it.verify || '').trim()) pw.noVerify++;
    if (!String(it.instrument || '').trim()) pw.noInstrument++;
    if (it.finding.kind !== 'observed' && it.finding.kind !== 'tree-absence') pw.inferred++;
    if (!it.id.startsWith(r.name + '/')) pw.ids++;
    // runtime instruments never produce a result: they are commands, status unknown
    if (/axe-core|lighthouse/i.test(it.instrument) && (it.status !== 'unknown' || !('command' in it.check))) pw.runtimeResult++;
    if (/\b(score|scored|passed|violations? found)\b/i.test(it.finding.text) && /axe-core|lighthouse/i.test(it.instrument)) pw.runtimeResult++;
  }
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1], b = items[i];
    if (brank(a.blocking) > brank(b.blocking) || (brank(a.blocking) === brank(b.blocking) && EFFORT[a.effort] > EFFORT[b.effort])) pw.unsorted++;
  }
  const v = p.verdict;
  const count = (s) => v.criteria.filter((c) => c.status === s).length;
  if (v.summary.total !== v.criteria.length || v.summary.pass !== count('pass') || v.summary.fail !== count('fail') || v.summary.error !== count('error')) pw.verdictMismatch++;
  const expect = v.summary.error ? 'error' : v.summary.fail ? 'fail' : 'pass';
  if (v.verdict !== expect || p.exitCode !== { pass: 0, fail: 1, error: 2 }[expect]) pw.verdictMismatch++;
  if (JSON.stringify(p.manifest.criteria.map((c) => c.id)) !== JSON.stringify(v.criteria.map((c) => c.id))) pw.manifestMismatch++;
  // every non-rule check must be reported as not-run (we never execute test/command checks)
  for (const c of v.criteria) if (!('rule' in c.check) && c.status !== 'error') pw.verdictMismatch++;
  // every item's criterion exists in the manifest
  for (const it of items) if (it.criterion && !p.manifest.criteria.some((c) => c.id === it.criterion)) pw.manifestMismatch++;
  // node status: broken must cite an unresolved import
  for (const n of r.architecture.nodes) if (n.build && n.build.state === 'broken' && !n.build.refs.length) pw.verdictMismatch++;
  // an inferred edge must state its rule (already checked) and observed build states must cite something
  for (const n of r.architecture.nodes) if (n.build && n.build.kind === 'observed' && !n.build.refs.length && !n.build.source) pw.noInstrument++;
}
const pwTotal = Object.values(pw).reduce((a, b) => a + b, 0);
if (pwTotal === 0) ok(`pathway: ${itemCount} items across ${atlas.repos.length} repos; all have verify + instrument, none inferred, ordered by blocking then effort, verdicts consistent, runtime instruments are commands with status unknown`);
else fail(`pathway: ${JSON.stringify(pw)}`);

// 7. verdict shape — ported from the template build's validator --------------------------------
//    A verdict is only useful as a gate if it is tripwire-shaped and internally consistent: no
//    timestamp (so the same commit yields identical bytes), a summary that matches its criteria, a
//    verdict that follows pass<fail<error precedence, an exit code that agrees, ids that match the
//    manifest, every rule item present, and the scanned commit.
{
  const TS = /(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})|"(generatedAt|date|timestamp|scannedAt)"/;
  let problems = 0;
  for (const r of atlas.repos) {
    const p = r.pathway;
    if (!p || !p.verdict) continue;
    const v = p.verdict;
    if (TS.test(JSON.stringify(v)) || TS.test(JSON.stringify(p.manifest?.criteria))) {
      problems++; console.error(`        ${r.name}: timestamp-like content in verdict/manifest`);
    }
    const c = v.criteria || [];
    const sum = {
      total: c.length,
      pass: c.filter((x) => x.status === 'pass').length,
      fail: c.filter((x) => x.status === 'fail').length,
      error: c.filter((x) => x.status === 'error').length,
    };
    if (JSON.stringify(sum) !== JSON.stringify(v.summary)) { problems++; console.error(`        ${r.name}: summary does not match criteria`); }
    const overall = sum.error ? 'error' : sum.fail ? 'fail' : 'pass';
    if (overall !== v.verdict || ({ pass: 0, fail: 1, error: 2 })[overall] !== p.exitCode) {
      problems++; console.error(`        ${r.name}: verdict/exit code inconsistent`);
    }
    if (p.manifest && JSON.stringify(c.map((x) => x.id)) !== JSON.stringify(p.manifest.criteria.map((x) => x.id))) {
      problems++; console.error(`        ${r.name}: verdict and manifest criteria differ`);
    }
    for (const it of p.items || []) {
      if (it.check?.rule && !c.some((x) => x.check?.rule === it.check.rule)) {
        problems++; console.error(`        ${it.id}: rule criterion missing from verdict`);
      }
    }
    if (r.scan?.commit && v.commit !== r.scan.commit.sha) { problems++; console.error(`        ${r.name}: verdict commit differs from scanned commit`); }
  }
  if (problems === 0) ok('verdict: tripwire shape, no timestamp, summary/exit code consistent, matches manifest and scanned commit');
  else fail(`verdict: ${problems} problem(s)`);
}

// 8. secrets — no credential-shaped string may reach the published artefact ---------------------
{
  const TOKEN = /(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|sk-ant-[A-Za-z0-9_-]{32,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|Authorization: (Basic|Bearer) [A-Za-z0-9+/=._-]{10,})/;
  if (!TOKEN.test(raw)) ok('secrets: no token-shaped string in the output');
  else fail('secrets: a token-shaped string is present in atlas.json');
}

// 9. no hand-authored per-repo data may survive -------------------------------------------------
import { readdirSync } from 'node:fs';
const dataDir = resolve(here, '../src/data');
const dataFiles = readdirSync(dataDir);
if (dataFiles.length === 1 && dataFiles[0] === 'atlas.json') ok('data: src/data holds only the generated atlas.json (no hand-authored repo files)');
else fail(`data: unexpected files in src/data: ${dataFiles.join(', ')}`);

// summary of what the app will show
const stages = {};
for (const r of atlas.repos) stages[r.stage.value] = (stages[r.stage.value] || 0) + 1;
console.log(`\nscan ${atlas.generatedAt} · profile ${atlas.profile.user}`);
console.log(`discovery: ${atlas.discovery.mode}, authenticated=${atlas.discovery.authenticated}, ${atlas.discovery.total} repos found`);
console.log('stages:', JSON.stringify(stages));

if (failed) { console.error('\natlas.json does not meet the contract'); process.exit(1); }
console.log('\natlas.json meets the contract');
