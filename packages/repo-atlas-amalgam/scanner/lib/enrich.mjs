// Enrichment passes that run over the scanner's own graph and tree. Deterministic, read-only, no network.
//   nodeStatuses  – Floorplan-derived NodeStatus (built | partial | mock | planned | broken | unknown)
//   buildC4       – C4 model levels (context, containers, components, code) derived from the tree + graph
//   buildDora     – delivery cadence + change-failure *proxy* from git history (lead time is added by scan.mjs from the API)
//   buildScorecard– OpenSSF Scorecard's 20 checks, each classified by what a static scan can know
import { posix as pp } from 'node:path';
import * as P from './parse.mjs';
import { ref, findLines, clip, plural, uniq } from './util.mjs';

export const NODE_STATES = ['built', 'partial', 'mock', 'planned', 'broken', 'unknown'];

// ---------------------------------------------------------------------------------------------
// NodeStatus
// ---------------------------------------------------------------------------------------------
const REL_EXTS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.json', '.css', '.scss', '.svg', '.png', '.jpg', '.vue', '.svelte', '.md', '.html'];
const ASSET = /\.(css|scss|sass|less|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|mp3|mp4|wav|json|md|html|txt|wasm|glb|gltf|csv|ya?ml)(\?.*)?$/i;

/** Resolve a relative JS/TS import against the tree. Returns true when something plausible exists. */
export function relativeImportResolves(fromFile, spec, pathSet) {
  const base = pp.normalize(pp.join(pp.dirname(fromFile), spec.replace(/[?#].*$/, '')));
  if (base.startsWith('..')) return true; // leaves the repo; cannot judge
  const stems = [base, base.replace(/\.(m|c)?jsx?$/, '')];
  for (const s of stems) {
    for (const e of REL_EXTS) if (pathSet.has(s + e)) return true;
    for (const e of ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']) if (pathSet.has(`${s}/index${e}`)) return true;
  }
  // a directory import such as './data' whose children exist
  const prefix = base.replace(/\/$/, '') + '/';
  for (const p of pathSet) if (p.startsWith(prefix)) return true;
  return false;
}

const MOCK_PATH = /(^|\/)(mocks?|__mocks__|stubs?|fakes?|fixtures?|dummy|sample[-_]?data|seed(s|ing)?)(\/|\.|-|_|$)/i;
const MOCK_DECL = /\b(?:const|let|var|export const|final|val|def)\s+(?:MOCK|mock|Mock|FAKE|fake|DUMMY|dummy|SAMPLE_DATA|sampleData|STUB|stub)[A-Za-z_]*\b|\bmock data\b|\bfake (?:data|response|api)\b|hard-?coded (?:data|response)s?\b/;
const HARD_PLACEHOLDER = /NotImplementedError|unimplemented!\(|todo!\(|not (?:yet )?implemented|throw new Error\(\s*['"`]not (?:yet )?implemented/i;
const isCodeOrPage = (p) => /\.(m?[jt]sx?|cjs|py|rs|go|kt|java|html|sh|rb|php|cs|swift|vue|svelte)$/.test(p);

export function nodeStatuses(nodes, { contents, pathSet, hasCode }) {
  for (const n of nodes) {
    if (n.kind === 'external' || n.kind === 'datastore' || n.kind === 'unknown') {
      // These are things the repo talks to, not parts it builds; a build state would be a made-up claim.
      continue;
    }
    const files = (n.files || []).map((f) => f.path);
    const read = files.filter((p) => contents.has(p));
    const mk = (state, why, confidence, kind, refs = [], source) => {
      n.build = { state, why, confidence, kind, refs: refs.slice(0, 6) };
      if (source) n.build.source = source;
    };

    if (!hasCode) {
      mk('planned', 'The tree contains no source files, so this part exists only as description in the documentation.', 'high', 'observed', files.map((p) => ref(p)).slice(0, 3), 'tree-absence');
      continue;
    }
    if (n.kind === 'entry') {
      const real = files.filter((p) => pathSet.has(p) && isCodeOrPage(p));
      if (real.length) mk('built', `The entry file ${real[0]} exists in the tree. Whether it starts successfully is not known: nothing is executed.`, 'medium', 'observed', real.map((p) => ref(p)), 'file');
      else mk('unknown', 'The entry is declared (for example as an npm script) but the file it runs was not identified.', 'medium', 'unknown', n.files || [], 'file');
      continue;
    }

    // --- broken: unresolved relative imports (observed) ---
    const brokenRefs = [];
    for (const p of read) {
      if (!/\.(m?[jt]sx?|cjs)$/.test(p)) continue;
      for (const imp of P.jsImports(contents.get(p))) {
        if (!imp.spec.startsWith('.')) continue;
        if (ASSET.test(imp.spec) && pathSet.has(pp.normalize(pp.join(pp.dirname(p), imp.spec)))) continue;
        if (!relativeImportResolves(p, imp.spec, pathSet)) brokenRefs.push(ref(p, imp.line, 0, `imports “${imp.spec}”, which is not in the tree`));
      }
    }
    if (brokenRefs.length) {
      mk('broken', `${plural(brokenRefs.length, 'relative import')} point to files that are not in the tree, so the part cannot load as committed.`, 'high', 'observed', brokenRefs, 'file');
      continue;
    }
    if (!read.length) {
      mk('unknown', 'None of this part’s files were read (sampling cap), so its completeness is not known.', 'high', 'unknown', [], 'sampled-files');
      continue;
    }
    // --- mock ---
    const mockFiles = read.filter((p) => MOCK_PATH.test(p) || MOCK_DECL.test(contents.get(p)));
    if (mockFiles.length * 2 >= read.length) {
      const refs = mockFiles.map((p) => { const l = findLines(contents.get(p), MOCK_DECL, 1)[0]; return ref(p, l?.line); });
      mk('mock', `${mockFiles.length} of ${read.length} files read here are named as mocks/fixtures or declare mock/hard-coded data, so this part probably returns canned data rather than doing the real work.`, 'medium', 'inferred', refs, 'sampled-files');
      continue;
    }
    // --- partial: placeholder markers ---
    let markers = 0, hard = 0;
    const mrefs = [];
    for (const p of read) {
      for (const l of findLines(contents.get(p), P.PLACEHOLDER_RX, 8)) {
        markers++;
        if (HARD_PLACEHOLDER.test(l.text)) hard++;
        if (mrefs.length < 6) mrefs.push(ref(p, l.line, 0, clip(l.text.trim(), 60)));
      }
    }
    if (hard > 0 || markers >= 2) {
      mk('partial', `${plural(markers, 'placeholder marker')} (TODO/FIXME/not-implemented) in the files read, ${hard ? 'including an explicit not-implemented stub' : 'which suggests unfinished work'}.`, hard ? 'high' : 'medium', hard ? 'observed' : 'inferred', mrefs, 'sampled-files');
      continue;
    }
    mk('built', `Source is present (${read.length} of ${n.fileCount ?? files.length} files read), with no unresolved relative imports and no placeholder markers. This does not mean it runs: nothing is executed.`, 'medium', 'observed', read.slice(0, 3).map((p) => ref(p)), 'sampled-files');
  }
  return nodes;
}

// ---------------------------------------------------------------------------------------------
// C4 model
// ---------------------------------------------------------------------------------------------
export function buildC4({ name, meta, pathSet, contents, manifests, architecture, entries, workflows, hasCode, endpoints, deps }) {
  const has = (re) => [...pathSet].filter((p) => re.test(p));
  const containers = [];
  const add = (c) => containers.push({ nodeIds: [], dir: '', status: 'observed', confidence: 'high', ...c });
  const dirOf = (p) => (pp.dirname(p) === '.' ? '' : pp.dirname(p));

  for (const w of has(/(^|\/)index\.html$/).filter((p) => p.split('/').length <= 3 && contents.has(p)).slice(0, 2)) {
    const m = /<script[^>]*\bsrc=["']([^"']+)["']/.exec(contents.get(w));
    add({ id: `ct:web:${w}`, kind: 'web-app', label: 'Browser app', dir: dirOf(w), why: `${w} is a page that ${m ? `loads ${m[1]}` : 'is served as-is'}; a visitor opens it in a browser.`, refs: [ref(w)] });
  }
  if (!containers.some((c) => c.kind === 'web-app')) {
    const fw = ['next', 'nuxt', '@sveltejs/kit', 'astro', '@remix-run/react', 'react-scripts', 'vite'].map((n) => deps.get(n)).find(Boolean);
    if (fw) add({ id: 'ct:web:framework', kind: 'web-app', label: 'Browser app', dir: '', why: `${fw.name} is a declared web framework, so the project builds a browser-facing app (no index.html at the root to point at).`, refs: [ref(fw.path, fw.line)], status: 'inferred', confidence: 'medium' });
  }
  if (endpoints.length) {
    const e = endpoints[0];
    add({ id: 'ct:api', kind: 'api-server', label: 'HTTP API', dir: dirOf(e.file), why: `${plural(endpoints.length, 'HTTP route')} declared, e.g. ${e.method} ${e.path}.`, refs: [ref(e.file, e.line)] });
  }
  for (const b of manifests.bins.filter((b) => !b.isMain && pathSet.has(b.file)).slice(0, 3)) add({ id: `ct:cli:${b.name}`, kind: 'cli', label: `Command “${b.name}”`, dir: dirOf(b.file), why: `package.json maps the command “${b.name}” to ${b.file}.`, refs: [ref(b.path, b.line)] });
  for (const s of manifests.pyScripts.slice(0, 3)) add({ id: `ct:cli:${s.name}`, kind: 'cli', label: `Command “${s.name}”`, dir: s.dir || '', why: `A Python script entry maps “${s.name}” to ${s.mod}:${s.fn}.`, refs: [ref(s.path, s.line)] });
  for (const a of has(/(^|\/)action\.ya?ml$/).slice(0, 2)) add({ id: `ct:action:${a}`, kind: 'github-action', label: 'GitHub Action', dir: dirOf(a), why: `${a} defines a reusable GitHub Action.`, refs: [ref(a)] });
  for (const s of has(/(^|\/)SKILL\.md$/).slice(0, 2)) add({ id: `ct:skill:${s}`, kind: 'agent-skill', label: 'Agent skill', dir: dirOf(s), why: `${s} is the manifest file of an agent skill.`, refs: [ref(s)] });
  for (const a of has(/(^|\/)AndroidManifest\.xml$/).filter((p) => !/\/(build|test|androidTest)\//.test(p)).slice(0, 2)) add({ id: `ct:android:${a}`, kind: 'android-app', label: 'Android app', dir: dirOf(a).replace(/\/src\/main$/, ''), why: `${a} declares an installable Android application.`, refs: [ref(a)] });
  for (const d of has(/(^|\/)Dockerfile[^/]*$/).slice(0, 2)) add({ id: `ct:docker:${d}`, kind: 'container-image', label: 'Container image', dir: dirOf(d), why: `${d} builds a container image.`, refs: [ref(d)] });
  const lib = manifests.bins.find((b) => b.isMain);
  if (lib) add({ id: 'ct:pkg', kind: 'package', label: 'Importable package', dir: dirOf(lib.path), why: `package.json names ${lib.file} as the package main file.`, refs: [ref(lib.path, lib.line)] });
  if (workflows.length) add({ id: 'ct:ci', kind: 'ci-pipeline', label: 'CI/CD pipeline', dir: '.github/workflows', why: `${plural(workflows.length, 'workflow file')} under .github/workflows.`, refs: workflows.slice(0, 3).map((w) => ref(w.path)) });
  const dataFiles = has(/\.(json|ya?ml|csv|jsonl|ndjson)$/).filter((p) => !/(package(-lock)?|tsconfig[^/]*|composer|\.eslintrc[^/]*)\.json$|(^|\/)\.github\//.test(p) && !/node_modules/.test(p));
  if (dataFiles.length >= 20) add({ id: 'ct:data', kind: 'data-corpus', label: 'Data files', dir: '', why: `${plural(dataFiles.length, 'structured data file')} (JSON/YAML/CSV) are part of the tree, so the repo is also a dataset.`, refs: dataFiles.slice(0, 3).map((p) => ref(p)), status: 'inferred', confidence: 'medium' });
  if (!hasCode && !containers.length) add({ id: 'ct:docs', kind: 'docs-spec', label: 'Documentation / specification', dir: '', why: 'The tree holds documentation and no source code.', refs: has(/\.(md|mdx|rst)$/i).slice(0, 3).map((p) => ref(p)) });
  if (hasCode && !containers.some((c) => c.kind !== 'ci-pipeline' && c.kind !== 'data-corpus')) add({ id: 'ct:unknown', kind: 'unknown', label: 'Runnable surface not identified', dir: '', why: 'Source exists but no web page, route, command, action, skill or manifest entry was recognised.', refs: [], status: 'unknown', confidence: 'low' });

  // Components: architecture nodes of kind component/entry, assigned to the container with the longest matching dir.
  const comps = architecture.nodes.filter((n) => n.kind === 'component' || n.kind === 'entry');
  const owner = (n) => {
    const fp = (n.files || [])[0]?.path || '';
    let best = null;
    for (const c of containers) {
      if (c.kind === 'ci-pipeline' || c.kind === 'data-corpus') continue;
      if ((c.dir === '' || fp.startsWith(c.dir + '/')) && (!best || c.dir.length > best.dir.length)) best = c;
    }
    return best;
  };
  const unassigned = [];
  for (const n of comps) { const o = owner(n); if (o) o.nodeIds.push(n.id); else unassigned.push(n.id); }

  const svc = architecture.nodes.filter((n) => n.kind === 'external' || n.kind === 'datastore');
  const people = uniq(entries.map((e) => e.kind)).map((k) => ({ web: 'A visitor with a browser', cli: 'A developer at a terminal', script: 'A developer running a project script', api: 'A client calling the API', server: 'A client calling the server' }[k] || `A user of the “${k}” entry`)).slice(0, 4);
  const context = {
    system: { name, description: meta.description || null },
    people: people.map((label) => ({ label, status: 'inferred', basis: 'derived from the kinds of entry point found' })),
    systems: svc.map((n) => ({ id: n.id, label: n.label, kind: n.kind, status: n.status, refs: (n.basis || []).flatMap((b) => b.refs || []).slice(0, 2) })),
  };
  const code = comps.map((n) => ({
    node: n.id,
    files: (n.files || []).slice(0, 8).map((f) => ({ path: f.path, lines: contents.has(f.path) ? contents.get(f.path).split('\n').length : null, read: contents.has(f.path) })),
    total: n.fileCount ?? (n.files || []).length,
  }));
  return {
    levels: ['context', 'container', 'component', 'code'],
    context, containers, components: comps.map((n) => n.id), unassigned, code,
    note: 'C4 levels are derived from the tree: containers are runnable surfaces found by file patterns; components are the map’s own nodes. A container is never inferred from the README.',
  };
}

// ---------------------------------------------------------------------------------------------
// DORA (what a repository can honestly show)
// ---------------------------------------------------------------------------------------------
const REVERT = /^revert\b|^Revert "/i;
const HOTFIX = /\b(hot-?fix|rollback|roll back|rolled back|emergency fix|fix(?:es|ed)? (?:prod|production|outage))\b/i;

export function buildDora({ log, tags, truncated }) {
  const total = log.length;
  const sorted = [...log].sort((a, b) => b.date.localeCompare(a.date));
  const anchor = sorted[0]?.date || null;
  let cadence = { state: 'unknown', reason: 'No commits were read.' };
  if (anchor) {
    const t0 = new Date(anchor).getTime();
    const win = sorted.filter((c) => t0 - new Date(c.date).getTime() <= 90 * 86400000);
    const weeks = new Set(win.map((c) => Math.floor((t0 - new Date(c.date).getTime()) / (7 * 86400000))));
    const gaps = [];
    for (let i = 0; i + 1 < sorted.length; i++) gaps.push((new Date(sorted[i].date) - new Date(sorted[i + 1].date)) / 86400000);
    gaps.sort((a, b) => a - b);
    cadence = {
      state: 'observed', source: 'git-history', anchor, windowDays: 90, commitsInWindow: win.length, activeWeeksOf13: weeks.size,
      medianGapDays: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)] * 100) / 100 : null, commitsRead: total, truncated: !!truncated,
      note: 'Commit cadence, not deployment frequency: a commit is not a deploy. The window ends at the latest commit so the figure does not drift with the scan date.',
    };
  }
  const reverts = log.filter((c) => REVERT.test(c.subject));
  const hotfix = log.filter((c) => !REVERT.test(c.subject) && HOTFIX.test(c.subject));
  return {
    cadence,
    releases: tags == null ? { state: 'unknown', reason: 'Tags could not be listed.' } : { state: 'observed', source: 'git-history', tags: tags.length, note: 'Tag count only; a tag is not proof of a release or a deployment.' },
    leadTime: { state: 'unknown', reason: 'Pull-request timestamps come from the GitHub API and were not fetched in this scan.' },
    changeFailureProxy: {
      state: total ? 'proxy' : 'unknown', source: 'git-history', commitsRead: total, reverts: reverts.length, hotfixes: hotfix.length,
      examples: [...reverts, ...hotfix].slice(0, 3).map((c) => ({ sha: c.sha, subject: clip(c.subject, 80) })),
      label: 'PROXY ONLY: revert and hotfix-worded commits as a share of commits read. It is not the DORA change-failure rate, which needs deployment records.',
    },
    mttr: { state: 'unavailable', reason: 'Nothing in a repository records incidents or restoration times, so time-to-restore cannot be observed. It is not estimated.' },
  };
}

// ---------------------------------------------------------------------------------------------
// OpenSSF Scorecard: 20 checks, classified honestly. Source: ossf/scorecard docs/checks.md
// ---------------------------------------------------------------------------------------------
export const SCORECARD_CLASS = {
  'Binary-Artifacts': 'file', 'Dangerous-Workflow': 'file', SBOM: 'file', License: 'file', 'Security-Policy': 'file', 'Pinned-Dependencies': 'file', 'Token-Permissions': 'file', 'Dependency-Update-Tool': 'file',
  'CI-Tests': 'api', Maintained: 'api', Contributors: 'api', 'Code-Review': 'api', SAST: 'api', Fuzzing: 'api', Vulnerabilities: 'api', Packaging: 'api', 'Signed-Releases': 'api', Webhooks: 'api', 'CII-Best-Practices': 'api',
  'Branch-Protection': 'unknowable',
};
const SC_NEEDS = {
  'CI-Tests': 'GitHub API: check runs on merged pull requests', Maintained: 'commit history (partly git-observable) plus issue activity from the API', Contributors: 'commit authors (partly git-observable) plus their organisations from the API',
  'Code-Review': 'GitHub API: review data on merged pull requests', SAST: 'GitHub API: code-scanning results on pull requests', Fuzzing: 'OSS-Fuzz / fuzzing-tool detection via the API', Vulnerabilities: 'OSV database lookup',
  Packaging: 'GitHub API: workflow runs that publish packages', 'Signed-Releases': 'GitHub API: release assets and signatures', Webhooks: 'repository admin API (needs admin rights)', 'CII-Best-Practices': 'the bestpractices.dev badge API',
  'Branch-Protection': 'repository admin API: returns 403 without administration scope (verified)',
};

/** @param facts { binaries, dangerous, sbom, license, secPolicy, pinned, tokenPerm, depUpdate } each {state, detail, refs} */
export function buildScorecard(facts, history) {
  const out = [];
  const map = { 'Binary-Artifacts': facts.binaries, 'Dangerous-Workflow': facts.dangerous, SBOM: facts.sbom, License: facts.license, 'Security-Policy': facts.secPolicy, 'Pinned-Dependencies': facts.pinned, 'Token-Permissions': facts.tokenPerm, 'Dependency-Update-Tool': facts.depUpdate };
  for (const [check, cls] of Object.entries(SCORECARD_CLASS)) {
    const f = map[check];
    if (f) { out.push({ check, class: cls, ...f }); continue; }
    if (check === 'Maintained' && history?.last) out.push({ check, class: cls, state: 'partial', detail: `Last commit ${history.last.slice(0, 10)}; ${plural(history.count, 'commit')} read. Issue and PR responsiveness (the rest of the check) needs the API.`, refs: [], source: 'git-history', needs: SC_NEEDS[check] });
    else if (check === 'Contributors' && history) out.push({ check, class: cls, state: 'partial', detail: `${plural(history.authors, 'distinct commit author')} in the history read. Organisation affiliation (what the check scores) needs the API.`, refs: [], source: 'git-history', needs: SC_NEEDS[check] });
    else out.push({ check, class: cls, state: 'unknown', detail: `Not evaluated: needs ${SC_NEEDS[check] || 'data outside the repository files'}.`, refs: [], needs: SC_NEEDS[check] });
  }
  return out;
}
