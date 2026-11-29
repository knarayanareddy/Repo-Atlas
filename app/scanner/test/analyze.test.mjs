// Run with: node --test scanner/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRepo } from '../lib/analyze.mjs';
import * as P from '../lib/parse.mjs';
import { deriveComponents } from '../lib/graph.mjs';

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
