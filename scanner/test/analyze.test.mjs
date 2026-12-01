// Run with: node --test scanner/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRepo } from '../lib/analyze.mjs';
import * as P from '../lib/parse.mjs';
import { deriveComponents } from '../lib/graph.mjs';
import { countRepoRefs, mergeAtlas } from '../lib/append.mjs';

/** Build an in-memory fake "source" so no network or git is needed. */
function fake(files, extra = {}) {
  const tree = Object.entries(files).map(([path, text]) => ({ path, type: 'blob', mode: '100644', size: Buffer.byteLength(text), sha: 'x' }));
  return {
    sha: 'abc1234567890', commitDate: '2026-01-02T00:00:00Z', subject: 'test', tree, tags: [], empty: tree.length === 0,
    history: { count: 3, first: '2026-01-01T00:00:00Z', last: '2026-01-02T00:00:00Z', authors: 1, truncated: false },
    read: (paths) => new Map(paths.filter((p) => p in files).map((p) => [p, files[p]])),
    ...extra,
  };
}
const meta = (o = {}) => ({ name: 't', full_name: 'me/t', html_url: 'https://github.com/me/t', description: null, language: null, ...o });
const NOW = new Date('2026-02-01T00:00:00Z');

test('docs-only repo is "spec only" with a document map and no invented flows', () => {
  const a = analyzeRepo(meta(), fake({ 'README.md': '# Thing\n\nA design for a thing.\n\nSee [spec](SPEC.md).\n', 'SPEC.md': '# Spec\n\n## Requirements\n\ntext\n' }), { now: NOW });
  assert.equal(a.stage.value, 'spec only');
  assert.equal(a.architecture.kind, 'documents');
  assert.equal(a.architecture.flows.length, 0);
  assert.ok(a.architecture.edges.some((e) => e.from === 'doc:README.md' && e.to === 'doc:SPEC.md' && e.status === 'observed'));
  assert.ok(a.unknowns.length > 0);
});

test('empty repo gives stage "unknown", never a guess', () => {
  const a = analyzeRepo(meta(), fake({}), { now: NOW });
  assert.equal(a.stage.value, 'unknown');
});

test('archived flag wins', () => {
  const a = analyzeRepo(meta({ archived: true }), fake({ 'a.py': 'print(1)\n' }), { now: NOW });
  assert.equal(a.stage.value, 'archived');
});

test('import edges are observed and carry file:line references; flows follow them', () => {
  const files = {
    'package.json': JSON.stringify({ name: 'demo-app', version: '1.0.0', scripts: { start: 'node server/index.js' }, dependencies: { express: '4', pg: '8' } }, null, 2),
    'server/index.js': "import { handle } from '../lib/handler.js';\nimport pg from 'pg';\nconst app = express();\napp.get('/api/items', handle);\n",
    'lib/handler.js': 'export const handle = () => 1;\n',
    'web/app.js': "fetch('/api/items');\n",
  };
  const a = analyzeRepo(meta(), fake(files), { now: NOW });
  const edge = a.architecture.edges.find((e) => e.status === 'observed' && e.label.startsWith('imports'));
  assert.ok(edge, 'expected an observed import edge');
  assert.equal(edge.refs[0].path, 'server/index.js');
  assert.equal(edge.refs[0].start, 1);
  // pg is imported: PostgreSQL data store reachable
  assert.ok(a.architecture.nodes.some((n) => n.label === 'PostgreSQL'));
  // client -> route match is only ever "inferred"
  const inferred = a.architecture.edges.filter((e) => e.status === 'inferred' && /GET \/api\/items/.test(e.label));
  assert.ok(inferred.length >= 1);
  assert.ok(a.architecture.flows.length >= 1);
});

test('nothing is claimed when evidence is missing: readiness uses not-found/unknown, not present', () => {
  const a = analyzeRepo(meta(), fake({ 'main.py': 'def main():\n    pass\n\nif __name__ == "__main__":\n    main()\n' }), { now: NOW });
  const get = (dim, id) => a.readiness[dim].checks.find((c) => c.id === id);
  assert.equal(get('testsCI', 'tests').state, 'not-found');
  assert.equal(get('testsCI', 'ci').state, 'not-found');
  assert.equal(get('testsCI', 'results').state, 'unknown');
  assert.equal(get('functionality', 'runs').state, 'unknown');
  assert.equal(get('buildDeploy', 'live').state, 'unknown');
  assert.equal(get('security', 'gh-settings').state, 'unknown');
  assert.equal(a.stage.value, 'scaffold'); // tiny script -> scaffold, not "production"
  assert.ok(!JSON.stringify(a).toLowerCase().includes('production-ready'));
});

test('README claims are reported as claims and do not raise the stage', () => {
  const readme = '# X\n\nX is a production-grade, battle-tested platform.\n\n## Install\n\nrun it\n';
  const src = {};
  for (let i = 0; i < 10; i++) src[`src/m${i}.py`] = `def f${i}():\n    return ${i}\n` + '# pad\n'.repeat(80);
  const a = analyzeRepo(meta(), fake({ 'README.md': readme, ...src }), { now: NOW });
  assert.ok(a.summary.claims.length >= 1);
  assert.ok(['prototype', 'scaffold'].includes(a.stage.value), `stage was ${a.stage.value}`);
});

test('tests + CI + source => pilot/beta (medium), still not deployed without live URL', () => {
  const src = {};
  for (let i = 0; i < 10; i++) src[`pkg/m${i}.py`] = `def f${i}():\n    return ${i}\n` + '# pad\n'.repeat(80);
  const files = { 'README.md': '# X\n\nA tool.\n', 'pyproject.toml': '[project]\nname = "x"\nversion = "0.1.0"\ndependencies = ["pytest"]\n', 'tests/test_a.py': 'def test_a():\n    assert True\n', '.github/workflows/ci.yml': 'name: CI\non: [push]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: pytest\n', ...src };
  const a = analyzeRepo(meta(), fake(files), { now: NOW });
  assert.equal(a.stage.value, 'pilot/beta');
  const ci = a.readiness.testsCI.checks.find((c) => c.id === 'ci-tests');
  assert.equal(ci.state, 'present');
  assert.equal(ci.refs[0].path, '.github/workflows/ci.yml');
  assert.equal(ci.refs[0].start, 7);
  assert.ok(a.delivery.nodes.some((n) => n.kind === 'workflow'));
});

test('secret-looking strings are reported by location only, never stored', () => {
  const secret = 'AKIA' + 'ABCDEFGHIJKLMNOP';
  const a = analyzeRepo(meta(), fake({ 'a.js': `const k = "${secret}";\n` }), { now: NOW });
  const c = a.readiness.security.checks.find((x) => x.id === 'secret-strings');
  assert.equal(c.state, 'not-found');
  assert.ok(!JSON.stringify(a).includes(secret));
});

test('evidence references with line numbers stay within the file', () => {
  const a = analyzeRepo(meta(), fake({ 'README.md': '# T\n\nHello world, this is the intro paragraph.\n' }), { now: NOW });
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === 'object') {
      if (o.path === 'README.md' && o.start) assert.ok(o.start <= 3);
      Object.values(o).forEach(walk);
    }
  })(a);
});

test('parsers: js imports, python imports, routes, client calls', () => {
  assert.deepEqual(P.jsImports("import a from './a';\nconst b = require('b');\n// import c from 'c'\n").map((x) => x.spec), ['./a', 'b']);
  assert.deepEqual(P.pyImports('from .x import y\nimport os, sys\nfrom pkg.mod import z\n').map((x) => [x.mod, x.level]), [['x', 1], ['os', 0], ['sys', 0], ['pkg.mod', 0]]);
  assert.equal(P.findRoutes('x.js', "app.get('/api/a/:id', h)\n")[0].path, '/api/a/:id');
  assert.equal(P.findClientCalls("fetch(`/api/a/${id}`)\n")[0].path, '/api/a/${id}');
  assert.ok(P.routeMatches('/api/a/${id}', '/api/a/:id'));
  assert.ok(!P.routeMatches('/', '/'));
});

test('deriveComponents splits flat packages into per-file parts', () => {
  const paths = ['pkg/a.py', 'pkg/b.py', 'pkg/c.py', 'pkg/d.py', 'pkg/e.py', 'pkg/f.py'];
  const m = deriveComponents(paths);
  assert.equal(new Set(m.values()).size, 6);
});

// ---------------------------------------------------------------------------------------------
// v2: NodeStatus, C4, DORA, pathway / gate
// ---------------------------------------------------------------------------------------------
import { relativeImportResolves, buildDora } from '../lib/enrich.mjs';

const web = (extra = {}) => ({
  'package.json': JSON.stringify({ name: 'w', private: true, dependencies: { react: '^19.0.0' }, scripts: { dev: 'vite' } }, null, 2),
  'index.html': '<!doctype html>\n<html>\n<head><title>Vite + React + TS</title></head>\n<body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>\n',
  'src/main.tsx': "import App from './App';\nconsole.log(App);\n",
  'src/App.tsx': "import { helper } from './lib/helper';\nexport default function App() { return helper(); }\n",
  'src/lib/helper.ts': 'export const helper = () => 1;\n',
  ...extra,
});
const stateOf = (a, re) => a.architecture.nodes.find((n) => re.test(n.id) && n.build)?.build.state;

test('NodeStatus: docs-only parts are planned, never built', () => {
  const a = analyzeRepo(meta(), fake({ 'README.md': '# T\n\nA design.\n\nSee [spec](SPEC.md).\n', 'SPEC.md': '# Spec\n\ntext\n' }), { now: NOW });
  const states = a.architecture.nodes.filter((n) => n.build).map((n) => n.build.state);
  assert.ok(states.length > 0);
  assert.ok(states.every((s) => s === 'planned'));
});

test('NodeStatus: an unresolved relative import makes a part broken, with the line cited', () => {
  const a = analyzeRepo(meta(), fake(web({ 'src/App.tsx': "import { gone } from './lib/missing';\nexport default function App() { return gone(); }\n" })), { now: NOW });
  const broken = a.architecture.nodes.filter((n) => n.build?.state === 'broken');
  assert.ok(broken.length >= 1);
  assert.ok(broken[0].build.refs.some((r) => r.path === 'src/App.tsx' && r.start === 1));
  assert.equal(broken[0].build.kind, 'observed');
});

test('NodeStatus: explicit not-implemented stubs make a part partial; clean code is built', () => {
  const clean = analyzeRepo(meta(), fake(web()), { now: NOW });
  assert.ok(clean.architecture.nodes.some((n) => n.build?.state === 'built'));
  assert.ok(!clean.architecture.nodes.some((n) => n.build?.state === 'broken'));
  const stub = analyzeRepo(meta(), fake(web({ 'src/lib/helper.ts': "export const helper = () => { throw new Error('not implemented'); };\n" })), { now: NOW });
  assert.ok(stub.architecture.nodes.some((n) => n.build?.state === 'partial'));
});

test('NodeStatus: services and data stores carry no build state (not the repo’s to claim)', () => {
  const a = analyzeRepo(meta(), fake(web({ 'package.json': JSON.stringify({ name: 'w', dependencies: { react: '1', stripe: '1' } }), 'src/pay.ts': "import Stripe from 'stripe';\nexport const s = new Stripe('x');\n" })), { now: NOW });
  const svc = a.architecture.nodes.filter((n) => n.kind === 'external' || n.kind === 'datastore');
  assert.ok(svc.length > 0);
  assert.ok(svc.every((n) => !n.build));
});

test('relativeImportResolves: extensions, index files, .js→.ts mapping', () => {
  const set = new Set(['src/a.ts', 'src/b/index.tsx', 'src/c.ts']);
  assert.ok(relativeImportResolves('src/x.ts', './a', set));
  assert.ok(relativeImportResolves('src/x.ts', './b', set));
  assert.ok(relativeImportResolves('src/x.ts', './c.js', set));
  assert.ok(!relativeImportResolves('src/x.ts', './nope', set));
});

test('C4: containers are found from files, components attach to a container, nothing is read from the README', () => {
  const a = analyzeRepo(meta(), fake(web({ '.github/workflows/ci.yml': 'name: ci\non: [push]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test\n' })), { now: NOW });
  assert.deepEqual(a.c4.levels, ['context', 'container', 'component', 'code']);
  const kinds = a.c4.containers.map((c) => c.kind);
  assert.ok(kinds.includes('web-app') && kinds.includes('ci-pipeline'));
  const webC = a.c4.containers.find((c) => c.kind === 'web-app');
  assert.ok(webC.nodeIds.length > 0);
  const docsOnly = analyzeRepo(meta(), fake({ 'README.md': '# a container-image web-app\n' }), { now: NOW });
  assert.deepEqual(docsOnly.c4.containers.map((c) => c.kind), ['docs-spec']);
});

test('DORA: cadence from history, revert/hotfix proxy is labelled, MTTR is never estimated', () => {
  const log = [
    { sha: 'a', date: '2026-01-10T00:00:00Z', subject: 'feat: x' }, { sha: 'b', date: '2026-01-09T00:00:00Z', subject: 'Revert "feat: y"' },
    { sha: 'c', date: '2026-01-01T00:00:00Z', subject: 'hotfix: crash' }, { sha: 'd', date: '2025-06-01T00:00:00Z', subject: 'init' },
  ];
  const d = buildDora({ log, tags: ['v1'], truncated: false });
  assert.equal(d.cadence.commitsInWindow, 3);
  assert.equal(d.changeFailureProxy.reverts, 1);
  assert.equal(d.changeFailureProxy.hotfixes, 1);
  assert.match(d.changeFailureProxy.label, /PROXY ONLY/);
  assert.equal(d.mttr.state, 'unavailable');
  assert.equal(d.leadTime.state, 'unknown');
});

test('pathway: every item has verify + instrument; findings are observed or tree-absence; sorted by blocking then effort', () => {
  const a = analyzeRepo(meta(), fake(web({ 'src/Img.tsx': 'export const I = () => <img src="a.png" />;\n' })), { now: NOW });
  const p = a.pathway;
  assert.ok(p.items.length > 0);
  const RUNG = ['spec only', 'scaffold', 'prototype', 'pilot/beta', 'deployed/in use'];
  const rank = (b) => (b == null ? 99 : RUNG.indexOf(b));
  const EF = { trivial: 0, small: 1, medium: 2, large: 3 };
  for (const it of p.items) {
    assert.ok(it.verify.trim() && it.instrument.trim() && it.change.trim() && it.why.trim());
    assert.ok(['observed', 'tree-absence'].includes(it.finding.kind));
    assert.ok(it.evidence.refs.length > 0 || it.evidence.absent);
    assert.equal(Object.keys(it.check).length, 1);
  }
  for (let i = 1; i < p.items.length; i++) {
    const [x, y] = [p.items[i - 1], p.items[i]];
    assert.ok(rank(x.blocking) < rank(y.blocking) || (rank(x.blocking) === rank(y.blocking) && EF[x.effort] <= EF[y.effort]));
  }
  const ids = p.items.map((i) => i.id.split('/')[1]);
  assert.ok(ids.includes('a11y-img-alt') && ids.includes('ux-page-title') && ids.includes('a11y-html-lang') && ids.includes('ux-viewport-meta'));
});

test('pathway: runtime instruments (axe, Lighthouse) are commands with status unknown, never results', () => {
  const a = analyzeRepo(meta(), fake(web()), { now: NOW });
  const rt = a.pathway.items.filter((i) => /axe-core|lighthouse/i.test(i.instrument));
  assert.equal(rt.length, 2);
  for (const i of rt) { assert.equal(i.status, 'unknown'); assert.ok('command' in i.check); assert.equal(i.finding.kind, 'tree-absence'); }
});

test('pathway: verdict has the tripwire shape, no timestamp, and test/command checks are reported as not run', () => {
  const a = analyzeRepo(meta(), fake(web()), { now: NOW });
  const v = a.pathway.verdict;
  assert.deepEqual(Object.keys(v), ['tool', 'version', 'agent', 'commit', 'criteria', 'summary', 'verdict']);
  assert.deepEqual(Object.keys(v.summary), ['total', 'pass', 'fail', 'error']);
  assert.ok(!JSON.stringify(v).match(/\d{4}-\d{2}-\d{2}T\d{2}:/));
  for (const c of v.criteria) if (!('rule' in c.check)) { assert.equal(c.status, 'error'); assert.match(c.detail, /execution disabled/); }
  assert.equal(a.pathway.exitCode, { pass: 0, fail: 1, error: 2 }[v.verdict]);
  assert.equal(v.commit, 'abc1234567890');
  assert.match(a.pathway.manifestYaml, /^version: 1$/m);
});

test('pathway: same commit gives identical output regardless of scan time', () => {
  const f = web({ '.github/workflows/ci.yml': 'name: ci\non: [push]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: some/action@v2\n      - run: npm test\n' });
  const one = analyzeRepo(meta(), fake(f), { now: new Date('2026-02-01T00:00:00Z') });
  const two = analyzeRepo(meta(), fake(f), { now: new Date('2027-09-09T09:09:09Z') });
  assert.equal(JSON.stringify(one.pathway), JSON.stringify(two.pathway));
  assert.equal(JSON.stringify(one.c4), JSON.stringify(two.c4));
});

test('TW-CI1 and TW-CI2: unpinned third-party action and injectable run: are caught, first-party actions are not', () => {
  const wf = 'name: x\non: [pull_request]\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: tj/thing@v2\n      - run: echo "${{ github.event.pull_request.title }}"\n';
  const a = analyzeRepo(meta(), fake(web({ '.github/workflows/x.yml': wf })), { now: NOW });
  const ids = a.pathway.items.map((i) => i.id.split('/')[1]);
  assert.ok(ids.includes('pin-actions-to-sha'));
  const pin = a.pathway.items.find((i) => i.id.endsWith('pin-actions-to-sha'));
  assert.ok(pin.finding.text.includes('tj/thing@v2') && !pin.finding.text.includes('actions/checkout'));
  assert.ok(ids.includes('harden-workflow-permissions'));
  assert.equal(a.pathway.verdict.criteria.find((c) => c.id === 'actions-pinned').status, 'fail');
});

test('TW-SEC1: a committed credential fails the gate and its value is never stored', () => {
  const secret = 'sk-' + 'a1B2c3D4'.repeat(5);
  const a = analyzeRepo(meta(), fake(web({ 'src/key.ts': `export const k = '${secret}';\n` })), { now: NOW });
  const it = a.pathway.items.find((i) => i.id.endsWith('no-committed-credentials'));
  assert.ok(it);
  assert.equal(it.severity, 'critical');
  assert.equal(it.blocking, 'pilot/beta');
  assert.ok(!JSON.stringify(a).includes(secret));
});

test('pathway: a spec-only repo is not padded; it gets only what applies', () => {
  const a = analyzeRepo(meta(), fake({ 'README.md': '# Design\n\nA design for a thing.\n', 'SPEC.md': '# Spec\n' }), { now: NOW });
  assert.equal(a.stage.value, 'spec only');
  assert.deepEqual(a.pathway.items.map((i) => i.id.split('/')[1]), ['add-license']);
  assert.ok(a.pathway.cannotDetermine.some((c) => /implementation exists elsewhere/.test(c.topic)));
});

test('pathway: gates name what blocks each dimension instead of a score', () => {
  const a = analyzeRepo(meta(), fake(web({ 'src/key.ts': `export const k = 'sk-${'Zz9Yy8Xx'.repeat(5)}';\n` })), { now: NOW });
  assert.ok(a.readiness.security.gate.blockedBy.length > 0);
  assert.ok(!('score' in a) && !('overallPct' in a));
});

import { stampProvenance, classify } from '../lib/provenance.mjs';
test('provenance: uncited observed findings get a declared source; unclassifiable ones are reported, never guessed', () => {
  const tree = { a: { kind: 'observed', text: 'No deployment configuration found.', refs: [] }, b: { kind: 'observed', text: '41 commits by 4 authors', refs: [] }, c: { kind: 'observed', text: 'cited', refs: [{ path: 'x' }] } };
  const { stats, unresolved } = stampProvenance(tree);
  assert.equal(tree.a.source, 'tree-absence');
  assert.equal(tree.b.source, 'git-history');
  assert.equal(tree.c.source, 'file');
  assert.equal(unresolved.length, 0);
  assert.equal(stats['tree-absence'], 1);
  const bad = { kind: 'observed', text: 'The moon is made of cheese', refs: [] };
  assert.equal(classify(bad, false), null);
  assert.equal(stampProvenance({ x: bad }).unresolved.length, 1);
});
test('provenance: a full analysis never leaves an observed finding without a ref or source', () => {
  const a = analyzeRepo(meta(), fake(web()), { now: NOW });
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === 'object') {
      if (o.kind === 'observed' && (Array.isArray(o.refs) || 'state' in o)) assert.ok((o.refs && o.refs.length) || o.source, JSON.stringify(o).slice(0, 120));
      Object.values(o).forEach(walk);
    }
  })(a);
});

// ---------------------------------------------------------------------------
// --append: incremental merging (scanner/lib/append.mjs)
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** A minimal analysed repository carrying exactly `n` citations, all pointing at README.md. */
function miniRepo(name, n = 2, extra = {}) {
  return {
    name,
    scan: { date: '2026-03-01T00:00:00Z', commit: null, method: 'test', treeFiles: 1, sourceFiles: 0, history: {} },
    summary: { headline: name, cites: Array.from({ length: n }, (_, i) => ({ path: 'README.md', start: i + 1 })) },
    stage: { value: 'prototype', confidence: 'medium', why: 'test', signals: [], wouldChange: [], caveat: 'test' },
    readiness: {}, architecture: {}, delivery: {}, endpoints: {}, c4: {}, pathway: [], scorecard: [],
    ...extra,
  };
}

function miniAtlas(repos, over = {}) {
  return {
    schema: 2,
    generatedAt: '2026-03-01T00:00:00Z',
    tool: { name: 'repo-atlas', version: '0.2.0' },
    profile: { user: 'me', url: 'https://github.com/me' },
    discovery: { mode: 'api', authenticated: false, fetchedAt: '2026-03-01T00:00:00Z', apiRemaining: 1, total: 2, owned: 2, forks: 0, private: 0, archived: 0, limitations: [] },
    selection: { target: 2, method: 'curated', count: repos.length, failures: [] },
    evidenceCheck: { refs: repos.reduce((s, r) => s + countRepoRefs(r, null).refs, 0), invalid: 0 },
    floorplan: null,
    criteria: { tripwire: { rules: [] } },
    catalog: repos.map((r) => ({ name: r.name, language: null, selected: true })),
    repos,
    ...over,
  };
}

/** Options describing "this run" for a merge: one discovery, one catalogue, no failures. */
function mergeOpts(fresh, over = {}) {
  return {
    freshCounts: new Map(fresh.map((r) => [r.name, countRepoRefs(r, new Set(['README.md']))])),
    discovery: { mode: 'api', authenticated: false, fetchedAt: '2026-03-02T00:00:00Z', apiRemaining: 2, total: 3, owned: 3, forks: 0, private: 0, archived: 0, limitations: [] },
    selection: { target: 2, method: 'curated' },
    failures: [],
    catalog: ['one', 'two', 'three'].map((name) => ({ name, language: null, selected: false })),
    generatedAt: '2026-03-02T00:00:00Z',
    floorplan: null,
    criteria: { tripwire: { rules: [] } },
    schema: 2,
    ...over,
  };
}

test('append: a carried-over repository is byte-stable and keeps its position', () => {
  const previous = miniAtlas([miniRepo('one'), miniRepo('two')]);
  const before = previous.repos.map((r) => JSON.stringify(r));
  const { atlas, report } = mergeAtlas(previous, [miniRepo('three')], mergeOpts([miniRepo('three')]));

  assert.equal(atlas.repos.length, 3);
  assert.deepEqual(atlas.repos.map((r) => r.name), ['one', 'two', 'three']);
  assert.equal(JSON.stringify(atlas.repos[0]), before[0], 'carried repo one changed bytes');
  assert.equal(JSON.stringify(atlas.repos[1]), before[1], 'carried repo two changed bytes');
  assert.equal(report.carried, 2);
  assert.equal(report.added, 1);
  assert.equal(report.replaced, 0);
});

test('append: a re-scanned repository replaces its entry in place, without moving the others', () => {
  const previous = miniAtlas([miniRepo('one'), miniRepo('two', 2)]);
  const rescanned = miniRepo('two', 5, { stage: { value: 'pilot/beta', confidence: 'high', why: 're-scanned', signals: [], wouldChange: [], caveat: 'test' } });
  const { atlas, report } = mergeAtlas(previous, [rescanned], mergeOpts([rescanned]));

  assert.deepEqual(atlas.repos.map((r) => r.name), ['one', 'two']);
  assert.equal(atlas.repos[1].summary.cites.length, 5, 'replacement did not take effect');
  assert.equal(atlas.repos[1].stage.value, 'pilot/beta');
  assert.equal(report.replaced, 1);
  assert.equal(report.added, 0);
  assert.equal(report.carried, 1);
});

test('append: evidenceCheck is recomputed over the whole merged atlas, not just this run', () => {
  const previous = miniAtlas([miniRepo('one', 3), miniRepo('two', 4)]);
  assert.equal(previous.evidenceCheck.refs, 7);
  const fresh = [miniRepo('three', 5)];
  const { atlas } = mergeAtlas(previous, fresh, mergeOpts(fresh));

  const expected = atlas.repos.reduce((s, r) => s + countRepoRefs(r, null).refs, 0);
  assert.equal(atlas.evidenceCheck.refs, 12);
  assert.equal(atlas.evidenceCheck.refs, expected, 'total is not the sum over merged repos');
  assert.equal(atlas.evidenceCheck.invalid, 0);
  assert.deepEqual(atlas.evidenceCheck.scanned, { repos: 1, refs: 5, invalid: 0 });
  assert.equal(atlas.evidenceCheck.carried.repos, 2);
  assert.equal(atlas.evidenceCheck.carried.refs, 7);
  assert.equal(atlas.selection.count, 3, 'selection.count must describe the merged atlas');
});

test('append: catalog "selected" is recomputed over the merged set', () => {
  const previous = miniAtlas([miniRepo('one'), miniRepo('two')]);
  const fresh = [miniRepo('three')];
  const { atlas } = mergeAtlas(previous, fresh, mergeOpts(fresh));

  assert.deepEqual(atlas.catalog.map((c) => [c.name, c.selected]), [['one', true], ['two', true], ['three', true]]);
});

test('append: the merged file records that it was merged, and why carried repos cannot be re-verified', () => {
  const previous = miniAtlas([miniRepo('one')]);
  const fresh = [miniRepo('two')];
  const { atlas } = mergeAtlas(previous, fresh, mergeOpts(fresh));

  assert.equal(atlas.evidenceCheck.merged, true);
  assert.equal(atlas.generatedAt, '2026-03-02T00:00:00Z');
  const note = atlas.discovery.limitations.find((l) => l.startsWith('--append:'));
  assert.ok(note, 'no carry-over limitation recorded');
  assert.match(note, /1 of 2 repositories are carried over unchanged/);
});

test('append: refuses to merge over an atlas that already reports invalid citations', () => {
  const previous = miniAtlas([miniRepo('one')], { evidenceCheck: { refs: 3, invalid: 2 } });
  const fresh = [miniRepo('two')];
  assert.throws(() => mergeAtlas(previous, fresh, mergeOpts(fresh)), /cannot be attributed per repository/);
});

test('append: refuses to merge across schema versions', () => {
  const previous = miniAtlas([miniRepo('one')], { schema: 1 });
  const fresh = [miniRepo('two')];
  assert.throws(() => mergeAtlas(previous, fresh, mergeOpts(fresh)), /refusing to merge schema 1 into schema 2/);
});

test('append: a previous failure stays listed only while its repository is still missing', () => {
  const previous = miniAtlas([miniRepo('one')], { selection: { target: 2, method: 'curated', count: 1, failures: [{ name: 'two', error: 'boom' }, { name: 'gone', error: 'nope' }] } });
  const fresh = [miniRepo('two')];
  const { atlas } = mergeAtlas(previous, fresh, mergeOpts(fresh, { failures: [{ name: 'three', error: 'also boom' }] }));

  assert.deepEqual(atlas.selection.failures.map((f) => f.name), ['three', 'gone'], 'two was scanned successfully, so its old failure is stale');
});

test('countRepoRefs: without a tree it counts but does not claim to have verified anything', () => {
  const repo = miniRepo('x', 1);
  repo.summary.cites.push({ path: 'never/inspected.js' });

  const unverified = countRepoRefs(repo, null);
  assert.equal(unverified.refs, 2);
  assert.equal(unverified.invalid, 0);
  assert.equal(unverified.verifiable, false);

  const verified = countRepoRefs(repo, new Set(['README.md']));
  assert.equal(verified.refs, 2);
  assert.equal(verified.invalid, 1, 'a path outside the inspected tree must count as invalid');
  assert.equal(verified.verifiable, true);
});

test('countRepoRefs: file-listing entries are not citations', () => {
  const repo = miniRepo('x', 0);
  repo.summary.files = [
    { path: 'a.js', lines: 10 },
    { path: 'b.js', mod: '100644' },
    { path: 'c.js', method: 'git-history' },
    { path: 'd.js' },
  ];
  assert.equal(countRepoRefs(repo, new Set(['d.js'])).refs, 1);
});

test('countRepoRefs: the refactored walk still reproduces the shipped atlas total', () => {
  const file = path.join(TEST_ROOT, 'src/data/atlas.json');
  if (!fs.existsSync(file)) return; // nothing generated yet
  const atlas = JSON.parse(fs.readFileSync(file, 'utf8'));
  const refs = atlas.repos.reduce((s, r) => s + countRepoRefs(r, null).refs, 0);
  assert.equal(refs, atlas.evidenceCheck.refs, 'the recount disagrees with the number the scan recorded');
});
