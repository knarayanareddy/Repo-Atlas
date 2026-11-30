// Deterministic, read-only analysis of one repository.
// Input: GitHub metadata + a "source" ({sha, commitDate, tree, tags, history, read(paths)}).
// Output: a JSON-serialisable analysis. No network, no LLM, no execution of analysed code.
import { posix as pp } from 'node:path';
import * as P from './parse.mjs';
import { F, ref, findLine, findLines, clip, plural, uniq, humanize, groupBy, redact } from './util.mjs';
import { FRAMEWORKS, AUTH_LIBS, OBS_LIBS, SECURITY_CI, serviceFor } from './catalog.mjs';
import { buildGraph, deriveComponents, langOf } from './graph.mjs';
import { nodeStatuses, buildC4, buildDora } from './enrich.mjs';
import { buildPathway } from './criteria.mjs';
import { stampProvenance } from './provenance.mjs';

export const SCHEMA_VERSION = 2;

const CODE_LANG = { '.ts': 'TypeScript', '.tsx': 'TypeScript', '.mts': 'TypeScript', '.js': 'JavaScript', '.jsx': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.py': 'Python', '.rs': 'Rust', '.go': 'Go', '.kt': 'Kotlin', '.java': 'Java', '.swift': 'Swift', '.rb': 'Ruby', '.php': 'PHP', '.cs': 'C#', '.c': 'C', '.cpp': 'C++', '.h': 'C', '.vue': 'Vue', '.svelte': 'Svelte', '.sol': 'Solidity', '.sh': 'Shell' };
const MARKUP = { '.html': 'HTML', '.css': 'CSS', '.scss': 'SCSS' };
const IGNORE = /(^|\/)(node_modules|vendor|dist|build|target|\.next|\.git|__pycache__|\.venv|venv|coverage|\.turbo|\.cache|out|\.idea|\.vscode|site-packages)\//;
const GENERATED = /(\.min\.(js|css)|\.map|\.d\.ts)$/;
const isTestPath = (p) => /(^|\/)(tests?|__tests__|spec|specs|e2e|cypress|testing)\//i.test(p) || /[._](test|spec)\.[a-z]+$/i.test(p) || /(^|\/)test_[^/]+\.py$/.test(p) || /_test\.(go|py|rs)$/.test(p) || /(^|\/)conftest\.py$/.test(p);
const DOC_EXT = /\.(md|mdx|rst|adoc)$/i;
const LOCKFILES = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|Pipfile\.lock|Cargo\.lock|go\.sum|uv\.lock|composer\.lock|Gemfile\.lock)$/;
const DEPLOY_FILES = /(^|\/)(vercel\.json|netlify\.toml|fly\.toml|render\.yaml|Procfile|app\.yaml|wrangler\.toml|serverless\.ya?ml|railway\.json|Chart\.yaml|firebase\.json|amplify\.yml|\.platform\.app\.yaml)$/;
const LIVE_HOSTS = /https?:\/\/[\w.-]*(vercel\.app|netlify\.app|github\.io|fly\.dev|onrender\.com|herokuapp\.com|pages\.dev|railway\.app|streamlit\.app|hf\.space|web\.app|firebaseapp\.com|workers\.dev)[^\s)'"]*/i;
const CLAIM_RX = /production[- ](ready|grade)|enterprise[- ]grade|battle[- ]tested|fully (tested|working|functional|verified)|100% (coverage|tested)|zero[- ]trust|fail[- ]closed|local[- ]first|privacy[- ](first|preserving)|\bGDPR\b|SOC ?2|HIPAA|tamper[- ]evident|cryptographically|world'?s first/i;
const BETA_RX = /\b(beta|alpha|pilot|MVP|prototype|proof[- ]of[- ]concept|PoC|hackathon|WIP|work[- ]in[- ]progress|experimental|research prototype|early stage|design[- ]stage|not (yet )?(production|implemented))\b/i;
const TEMPLATE_RX = /This template provides a minimal setup|Getting Started with Create React App|Welcome to your Lovable project|create-vite|Created with Bolt|This is a \[Next\.js\].*create-next-app|\[Vite\]\(https:\/\/vitejs\.dev\)/i;
const GENERIC_NAMES = /^(vite[-_]react[-_]shadcn[-_]ts|react[-_]vite[-_]tailwind|vite[-_]react[-_]typescript[-_]starter|my[-_]app|app|project|frontend|client|vite[-_]project)$/i;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------------------------------------
function pickPhase1(files) {
  const want = new Set();
  let nested = 0, wf = 0, docsN = 0;
  const docRank = (p) => (/(arch|design|spec|overview|getting|runbook|deploy|ops|security|privacy|api|plan|readme|index)/i.test(p) ? 0 : 1);
  for (const f of [...files].sort((a, b) => docRank(a.path) - docRank(b.path) || a.path.length - b.path.length)) {
    const p = f.path;
    if (f.size > 400_000 || f.mode === '120000') continue;
    const base = pp.basename(p);
    const depth = p.split('/').length;
    if (depth === 1 && /^(readme|license|licence|copying|security|contributing|changelog|history|architecture|design|spec|specification|roadmap|plan|implementation_plan|verification_plan|evidence|agents|claude|handoff|prd)([._-].*)?$/i.test(base)) want.add(p);
    else if (depth === 1 && /^(package\.json|pyproject\.toml|requirements.*\.txt|setup\.py|setup\.cfg|Pipfile|Cargo\.toml|go\.mod|build\.gradle(\.kts)?|pom\.xml|composer\.json|Gemfile|Dockerfile.*|docker-compose.*\.ya?ml|compose\.ya?ml|Makefile|justfile|vercel\.json|netlify\.toml|fly\.toml|render\.yaml|Procfile|app\.yaml|wrangler\.toml|serverless\.ya?ml|\.env\.(example|sample)|\.gitignore|\.coveragerc|tox\.ini|pytest\.ini|index\.html|AndroidManifest\.xml)$/i.test(base)) want.add(p);
    else if (depth <= 3 && /^(package\.json|pyproject\.toml|Cargo\.toml|go\.mod|requirements\.txt|Dockerfile|index\.html|\.env\.example)$/.test(base) && !IGNORE.test(p) && nested < 14) { want.add(p); nested++; }
    else if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(p) && wf < 12) { want.add(p); wf++; }
    else if (/^\.github\/(dependabot\.ya?ml|CODEOWNERS|SECURITY\.md|renovate\.json)$/.test(p) || p === 'renovate.json') want.add(p);
    else if (/^docs?\/.*\.(md|mdx|rst)$/i.test(p) && depth <= 3 && docsN < 12 && f.size < 120_000) { want.add(p); docsN++; }
    else if (depth === 1 && DOC_EXT.test(base) && f.size < 100_000 && docsN < 12) { want.add(p); docsN++; }
  }
  return [...want];
}

function pickSources(codePaths, sizeOf) {
  const eligible = codePaths.filter((p) => sizeOf(p) <= 120_000 && !isTestPath(p) && !/\.(d\.ts)$/.test(p));
  const entryish = eligible.filter((p) => /(^|\/)(main|index|app|App|cli|server|run|manage|__main__|__init__|lib|mod|cmd|routes?|api)\.[a-z]+$/.test(p)).sort((a, b) => a.length - b.length).slice(0, 40);
  const chosen = new Set(entryish);
  const comps = deriveComponents(eligible);
  const byComp = groupBy(eligible, (p) => comps.get(p));
  const queues = [...byComp.values()].map((arr) => arr.filter((p) => !chosen.has(p)).sort((a, b) => sizeOf(a) - sizeOf(b)));
  let bytes = [...chosen].reduce((s, p) => s + sizeOf(p), 0);
  let progress = true;
  while (chosen.size < 150 && bytes < 3_000_000 && progress) {
    progress = false;
    for (const q of queues) {
      const p = q.shift();
      if (p && chosen.size < 150) { chosen.add(p); bytes += sizeOf(p); progress = true; }
    }
  }
  return [...chosen];
}

// ---------------------------------------------------------------------------------------------
function parseManifests(docs, pathSet) {
  const deps = new Map();
  const scripts = [];
  const versions = [];
  const names = [];
  const bins = [];
  const pyScripts = [];
  const cargoBins = [];
  let goModule = null;
  const addDep = (name, path, line, dev, eco) => { const k = name.toLowerCase(); if (!deps.has(k)) deps.set(k, { name, path, line, dev, eco }); };
  for (const [p, text] of docs) {
    const base = pp.basename(p);
    const dir = pp.dirname(p) === '.' ? '' : pp.dirname(p);
    if (base === 'package.json') {
      let j;
      try { j = JSON.parse(text); } catch { continue; }
      const L = (key) => findLine(text, new RegExp(`"${esc(key)}"\\s*:`));
      if (j.name) names.push({ name: j.name, path: p, line: L('name') });
      if (j.version) versions.push({ version: j.version, path: p, line: L('version') });
      for (const [grp, dev] of [['dependencies', false], ['devDependencies', true], ['peerDependencies', false]]) for (const n of Object.keys(j[grp] || {})) addDep(n, p, L(n), dev, 'npm');
      for (const [n, c] of Object.entries(j.scripts || {})) scripts.push({ name: n, cmd: String(c), path: p, line: L(n), dir });
      if (typeof j.bin === 'string') bins.push({ name: j.name || 'bin', file: pp.join(dir, j.bin), path: p, line: L('bin') });
      else if (j.bin) for (const [n, f] of Object.entries(j.bin)) bins.push({ name: n, file: pp.join(dir, f), path: p, line: L(n) });
      if (j.main && /\.(m?[jt]s|cjs)$/.test(j.main)) bins.push({ name: 'main', file: pp.join(dir, j.main), path: p, line: L('main'), isMain: true });
    } else if (/^requirements.*\.txt$/.test(base)) {
      text.split('\n').forEach((l, i) => { const m = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(l); if (m && !/^(-|#)/.test(l.trim())) addDep(m[1], p, i + 1, /dev|test/.test(base), 'pypi'); });
    } else if (base === 'pyproject.toml') {
      let section = '';
      let inArr = false;
      text.split('\n').forEach((l, i) => {
        const sm = /^\s*\[+([^\]]+)\]+/.exec(l);
        if (sm) { section = sm[1].trim(); inArr = false; return; }
        if (section === 'project') {
          let m = /^\s*name\s*=\s*"([^"]+)"/.exec(l); if (m) names.push({ name: m[1], path: p, line: i + 1 });
          m = /^\s*version\s*=\s*"([^"]+)"/.exec(l); if (m) versions.push({ version: m[1], path: p, line: i + 1 });
        }
        if (/^project(\.optional-dependencies)?$|^dependency-groups$/.test(section)) {
          if (/^\s*(dependencies|[\w-]+)\s*=\s*\[/.test(l)) inArr = true;
          if (inArr) for (const m of l.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)[^"']*["']/g)) addDep(m[1], p, i + 1, section !== 'project', 'pypi');
          if (inArr && /\]/.test(l.replace(/\[[^\]]*\]/g, ''))) inArr = false;
        }
        if (/^tool\.poetry(\.group\.\w+)?\.(dependencies|dev-dependencies)$/.test(section)) { const m = /^\s*([A-Za-z0-9._-]+)\s*=/.exec(l); if (m && m[1] !== 'python') addDep(m[1], p, i + 1, /dev/.test(section), 'pypi'); }
        if (section === 'project.scripts' || section === 'tool.poetry.scripts') { const m = /^\s*([\w.-]+)\s*=\s*"([\w.]+):(\w+)"/.exec(l); if (m) pyScripts.push({ name: m[1], mod: m[2], fn: m[3], path: p, line: i + 1, dir }); }
      });
    } else if (base === 'setup.py') {
      text.split('\n').forEach((l, i) => { const m = /['"]([\w-]+)\s*=\s*([\w.]+):(\w+)['"]/.exec(l); if (m) pyScripts.push({ name: m[1], mod: m[2], fn: m[3], path: p, line: i + 1, dir }); });
    } else if (base === 'Cargo.toml') {
      let section = '';
      let curBin = null;
      text.split('\n').forEach((l, i) => {
        const sm = /^\s*\[+([^\]]+)\]+/.exec(l);
        if (sm) { section = sm[1].trim(); curBin = section === 'bin' ? { path: p, line: i + 1, dir } : null; if (curBin) cargoBins.push(curBin); return; }
        let m;
        if (section === 'package') {
          if ((m = /^\s*name\s*=\s*"([^"]+)"/.exec(l))) names.push({ name: m[1], path: p, line: i + 1 });
          if ((m = /^\s*version\s*=\s*"([^"]+)"/.exec(l))) versions.push({ version: m[1], path: p, line: i + 1 });
        }
        if (curBin && (m = /^\s*path\s*=\s*"([^"]+)"/.exec(l))) curBin.file = pp.join(dir, m[1]);
        if (curBin && (m = /^\s*name\s*=\s*"([^"]+)"/.exec(l))) curBin.name = m[1];
        if (/^(workspace\.)?(dev-)?dependencies$/.test(section) && (m = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(l))) addDep(m[1], p, i + 1, /dev/.test(section), 'crates');
      });
    } else if (base === 'go.mod') {
      text.split('\n').forEach((l, i) => {
        let m = /^module\s+(\S+)/.exec(l); if (m) { goModule = goModule || m[1]; names.push({ name: m[1], path: p, line: i + 1 }); }
        m = /^\s*(?:require\s+)?([\w.-]+\.[\w.-]+\/[\w./-]+)\s+v[\d.]/.exec(l);
        if (m) addDep(m[1].split('/').pop(), p, i + 1, false, 'go');
      });
    }
  }
  return { deps, scripts, versions, names, bins, pyScripts, cargoBins, goModule };
}

// ---------------------------------------------------------------------------------------------
const STEP_CATS = [
  ['install', /\b(npm ci|npm install|npm i\b|yarn( install)?\b|pnpm (i|install)|pip install|poetry install|uv sync|cargo fetch|go mod download|bundle install)/i],
  ['lint', /\b(eslint|ruff|flake8|pylint|black\b|prettier|clippy|golangci|tsc\b.*--noEmit|mypy|pyright|cargo fmt|npm run lint|lint)\b/i],
  ['test', /\b(pytest|npm (run )?test|npm t\b|vitest|jest|cargo test|go test|unittest|make test|playwright test|node --test|yarn test|pnpm test)\b/i],
  ['security', SECURITY_CI],
  ['build', /\b(npm run build|vite build|cargo build|go build|docker build|docker\/build-push-action|python -m build|gradlew|make build|tsc\b|yarn build|pnpm build|next build)\b/i],
  ['deploy', /\b(deploy|vercel|netlify|flyctl|gh-pages|upload-pages-artifact|deploy-pages|wrangler|kubectl|helm|docker push|twine|npm publish|cargo publish|pypa\/gh-action-pypi-publish|softprops\/action-gh-release|release)\b/i],
];

function parseWorkflow(path, text) {
  const ls = text.split('\n');
  const name = ((/^name:\s*["']?(.+?)["']?\s*$/m.exec(text)) || [])[1] || pp.basename(path);
  const triggers = new Set();
  const onIdx = ls.findIndex((l) => /^("?on"?|true):/.test(l));
  if (onIdx >= 0) {
    const inline = ls[onIdx].replace(/^[^:]+:/, '');
    for (const m of inline.matchAll(/[\w_]+/g)) triggers.add(m[0]);
    for (let i = onIdx + 1; i < ls.length && (/^\s/.test(ls[i]) || !ls[i].trim()); i++) { const m = /^\s{2}([a-z_]+)\s*:?/.exec(ls[i]); if (m) triggers.add(m[1]); const m2 = /^\s+-\s+([a-z_]+)/.exec(ls[i]); if (m2) triggers.add(m2[1]); }
  }
  const steps = [];
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    let cmdText = null;
    let m = /^\s*(?:-\s*)?run:\s*(.*)$/.exec(l);
    if (m) {
      cmdText = m[1];
      if (/^[|>]/.test(m[1].trim())) {
        const ind = /^(\s*)/.exec(l)[1].length;
        cmdText = '';
        for (let j = i + 1; j < ls.length && (/^\s*$/.test(ls[j]) || /^(\s*)/.exec(ls[j])[1].length > ind); j++) cmdText += ls[j] + '\n';
      }
    } else if ((m = /^\s*(?:-\s*)?uses:\s*(\S+)/.exec(l))) cmdText = m[1];
    if (cmdText == null) continue;
    for (const [cat, rx] of STEP_CATS) if (rx.test(cmdText)) steps.push({ cat, line: i + 1, text: clip(cmdText.trim().split('\n')[0], 80) });
  }
  return { path, name, triggers: [...triggers].filter((t) => /^(push|pull_request|pull_request_target|schedule|workflow_dispatch|release|workflow_call|create|tags)$/.test(t)), steps };
}

function buildDelivery(workflows, ctx) {
  const nodes = [];
  const edges = [];
  const add = (n) => { if (!nodes.some((x) => x.id === n.id)) nodes.push(n); };
  const edge = (from, to, status, label, r) => edges.push({ id: `${from}->${to}`, from, to, status, label, refs: r ? [r] : [], count: 1, basis: status === 'observed' ? 'read directly from the workflow file' : 'string match between workflow step and deployment file' });
  const CATL = { install: 'Install dependencies', lint: 'Lint / type-check', test: 'Run tests', security: 'Security scan', build: 'Build', deploy: 'Release / deploy' };
  const CATX = { install: 'Fetches the libraries the project needs.', lint: 'Checks code style and types without running the app.', test: 'Runs the automated test suite.', security: 'Scans code or dependencies for known vulnerabilities.', build: 'Compiles/bundles the project or builds a container image.', deploy: 'Publishes a release or deploys the project somewhere.' };
  const CATLAYER = { install: 2, lint: 2, test: 2, security: 2, build: 2, deploy: 2 };
  for (const wf of workflows) {
    const wid = 'wf:' + slug(wf.path);
    if (wf.triggers.length) {
      const tid = 'trig:' + slug(wf.path);
      add({ id: tid, label: `On ${wf.triggers.slice(0, 3).join(' / ')}`, subtitle: 'Trigger', kind: 'trigger', status: 'observed', layer: 0, explanation: `GitHub starts this workflow on: ${wf.triggers.join(', ')}.`, basis: [{ kind: 'observed', text: `Trigger list in ${wf.path}`, confidence: 'high', refs: [ref(wf.path, 1)] }], files: [ref(wf.path)] });
      edge(tid, wid, 'observed', 'starts', ref(wf.path, 1));
    }
    add({ id: wid, label: clip(wf.name, 28), subtitle: 'CI workflow', kind: 'workflow', status: 'observed', layer: 1, explanation: `GitHub Actions workflow defined in ${wf.path}.`, basis: [{ kind: 'observed', text: `${plural(wf.steps.length, 'recognised step')} found.`, confidence: 'high', refs: [ref(wf.path, 1)] }], files: [ref(wf.path)] });
    for (const cat of uniq(wf.steps.map((s) => s.cat))) {
      const first = wf.steps.filter((s) => s.cat === cat);
      const sid = `step:${slug(wf.path)}:${cat}`;
      add({ id: sid, label: CATL[cat], subtitle: wf.steps.length ? 'Step' : '', kind: 'step', status: 'observed', layer: CATLAYER[cat], explanation: CATX[cat], basis: [{ kind: 'observed', text: first.slice(0, 3).map((s) => `line ${s.line}: ${s.text}`).join(' · '), confidence: 'high', refs: first.slice(0, 3).map((s) => ref(wf.path, s.line)) }], files: first.slice(0, 3).map((s) => ref(wf.path, s.line)) });
      edge(wid, sid, 'observed', 'contains', ref(wf.path, first[0].line));
    }
  }
  const targets = [];
  const T = (id, label, what, files) => { targets.push({ id, label, what, files }); };
  const df = ctx.files.find((f) => /(^|\/)Dockerfile[^/]*$/.test(f.path));
  if (df) T('target:docker', 'Container image', 'A Dockerfile describes how to package the project as a container image.', [ref(df.path)]);
  const dep = ctx.files.filter((f) => DEPLOY_FILES.test(f.path)).slice(0, 3);
  for (const d of dep) T('target:' + slug(d.path), `Hosting config: ${pp.basename(d.path)}`, `${pp.basename(d.path)} configures a hosting platform.`, [ref(d.path)]);
  if (workflows.some((w) => w.steps.some((s) => /deploy-pages|upload-pages-artifact|gh-pages/i.test(s.text)))) T('target:pages', 'GitHub Pages', 'A workflow step publishes to GitHub Pages.', [ref(workflows.find((w) => w.steps.some((s) => /pages/i.test(s.text))).path)]);
  for (const t of targets) {
    add({ id: t.id, label: t.label, subtitle: 'Delivery target', kind: 'target', status: 'observed', layer: 3, explanation: t.what, basis: [{ kind: 'observed', text: t.what, confidence: 'high', refs: t.files }], files: t.files });
    let linked = false;
    for (const wf of workflows) {
      const hit = wf.steps.find((s) => s.cat === 'deploy' || s.cat === 'build');
      const match = wf.steps.find((s) => (t.id === 'target:docker' && /docker/i.test(s.text)) || (t.id === 'target:pages' && /pages/i.test(s.text)) || (/vercel|netlify|fly|wrangler/i.test(t.label) && new RegExp(t.label.split(': ')[1]?.split('.')[0] || '$^', 'i').test(s.text)));
      if (match) { edge(`step:${slug(wf.path)}:${match.cat}`, t.id, 'inferred', 'likely publishes to', ref(wf.path, match.line)); linked = true; }
      else if (hit && false) edge('', '', '', '');
    }
    if (!linked) nodes.find((n) => n.id === t.id).basis.push({ kind: 'unknown', text: 'No workflow step references this file, so how (or whether) it is used automatically is unknown.', confidence: 'medium', refs: [] });
  }
  return { nodes, edges: edges.filter((e) => e.from && nodes.some((n) => n.id === e.from) && nodes.some((n) => n.id === e.to)), flows: [] };
}

// ---------------------------------------------------------------------------------------------
function docGraph(docs, pathSet) {
  const mdPaths = [...docs.keys()].filter((p) => DOC_EXT.test(p));
  const nodes = [];
  const edgeMap = new Map();
  const edges = { push: (e) => { const x = edgeMap.get(e.id); if (x) { x.count++; if (x.refs.length < 4) x.refs.push(...e.refs); } else edgeMap.set(e.id, e); } };
  const pick = mdPaths.slice(0, 10);
  for (const p of pick) {
    const md = P.parseMarkdown(docs.get(p));
    nodes.push({ id: 'doc:' + p, label: pp.basename(p), subtitle: 'Document', kind: 'document', status: 'observed', layer: 0, explanation: md.intro ? `“${clip(md.intro.text, 200)}”` : `A markdown document with ${md.headings.length} headings.`, basis: [{ kind: 'observed', text: `${md.lineCount} lines, ${md.headings.length} headings${md.title ? `; title “${md.title}”` : ''}.`, confidence: 'high', refs: [ref(p, md.titleLine || 1)] }], files: [ref(p, md.intro?.start, md.intro?.end)], fileCount: 1 });
    for (const l of md.links) {
      if (/^(https?:|#|mailto:)/.test(l.href)) continue;
      const target = pp.normalize(pp.join(pp.dirname(p), l.href.split('#')[0]));
      if (pick.includes(target) && target !== p) edges.push({ id: `doc:${p}->doc:${target}`, from: 'doc:' + p, to: 'doc:' + target, status: 'observed', label: 'links to', refs: [ref(p, l.line)], count: 1, basis: 'markdown link' });
    }
  }
  const SKIP = /^(overview|goals?|non-goals?|introduction|table of contents|references?|license|status|open questions|summary|background|contents|purpose|scope|glossary|appendix|contributing|index)$/i;
  const archDoc = pick.find((p) => /arch/i.test(p)) || pick.find((p) => /design/i.test(p)) || pick.find((p) => /spec/i.test(p));
  if (archDoc) {
    const md = P.parseMarkdown(docs.get(archDoc));
    const hs = md.headings.filter((h) => h.level === 2 && !SKIP.test(h.text.replace(/^\d+[.)]\s*/, '')) && h.text.length < 60).slice(0, 8);
    for (const h of hs) {
      const id = `plan:${slug(h.text)}`;
      nodes.push({ id, label: clip(h.text.replace(/^\d+[.)]\s*/, ''), 30), subtitle: 'Planned / described', kind: 'planned', status: 'unknown', layer: 1, explanation: `Described under “${h.text}” in ${archDoc}. No matching code was found in this repository, so whether it exists anywhere is unknown.`, basis: [{ kind: 'observed', text: `Heading at ${archDoc}:${h.line}`, confidence: 'high', refs: [ref(archDoc, h.line)] }, { kind: 'unknown', text: 'No implementation found in the tree.', confidence: 'high', refs: [] }], files: [ref(archDoc, h.line)] });
      edges.push({ id: `doc:${archDoc}->${id}`, from: 'doc:' + archDoc, to: id, status: 'observed', label: 'describes', refs: [ref(archDoc, h.line)], count: 1, basis: 'heading in document' });
    }
  }
  return { nodes, edges: [...edgeMap.values()], flows: [] };
}

// ---------------------------------------------------------------------------------------------
export function analyzeRepo(meta, src, { now = new Date() } = {}) {
  const tree = src.tree;
  const blobs = tree.filter((t) => t.type === 'blob');
  const pathSet = new Set(blobs.map((t) => t.path));
  const sizeMap = new Map(blobs.map((t) => [t.path, t.size]));
  const sizeOf = (p) => sizeMap.get(p) || 0;
  const files = blobs.filter((t) => !IGNORE.test(t.path));
  const ext = (p) => pp.extname(p).toLowerCase();
  const codeAll = files.filter((f) => CODE_LANG[ext(f.path)] && !GENERATED.test(f.path));
  const testFiles = codeAll.filter((f) => isTestPath(f.path));
  const code = codeAll.filter((f) => !isTestPath(f.path));
  const markup = files.filter((f) => MARKUP[ext(f.path)] && !GENERATED.test(f.path) && !/(^|\/)(docs?|public|static|assets)\//.test(f.path) || (/\.html$/.test(f.path) && !IGNORE.test(f.path)));
  const docFiles = files.filter((f) => DOC_EXT.test(f.path));
  const srcCount = code.length || markup.filter((f) => /\.html$/.test(f.path)).length;
  const srcBytes = (code.length ? code : markup).reduce((s, f) => s + f.size, 0);

  const langBytes = new Map();
  for (const f of code) langBytes.set(CODE_LANG[ext(f.path)], (langBytes.get(CODE_LANG[ext(f.path)]) || 0) + f.size);
  if (!code.length) for (const f of markup) langBytes.set(MARKUP[ext(f.path)], (langBytes.get(MARKUP[ext(f.path)]) || 0) + f.size);
  const totalLang = [...langBytes.values()].reduce((a, b) => a + b, 0) || 1;
  const languages = [...langBytes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, b]) => ({ name, percent: Math.round((b / totalLang) * 100) }));

  // ---- phase 1: read docs/manifests/CI -------------------------------------------------
  const contents = new Map();
  const p1 = src.empty ? [] : pickPhase1(files);
  for (const [p, t] of src.read(p1)) contents.set(p, t);
  const manifests = parseManifests(contents, pathSet);
  const { deps } = manifests;

  const readmePath = [...contents.keys()].find((p) => /^readme(\.|$)/i.test(p));
  const readme = readmePath ? P.parseMarkdown(contents.get(readmePath)) : null;
  const readmeText = readmePath ? contents.get(readmePath) : '';

  // ---- phase 2: source sampling ---------------------------------------------------------
  const codePaths = code.map((f) => f.path);
  const sampled = src.empty ? [] : pickSources(codePaths, sizeOf);
  for (const [p, t] of src.read(sampled)) contents.set(p, t);
  const readSrc = codePaths.filter((p) => contents.has(p));

  // ---- entry points ---------------------------------------------------------------------
  const entries = [];
  const usedFiles = new Set();
  const addEntry = (e) => { if (e.file && (usedFiles.has(e.file) || !pathSet.has(e.file))) return; if (e.file) usedFiles.add(e.file); e.id = slug(e.label) + (entries.some((x) => x.id === slug(e.label)) ? '-' + entries.length : ''); entries.push(e); };
  const fileFromCmd = (cmd, dir) => {
    let m = /python3?\s+(?:-\S+\s+)*-m\s+([\w.]+)/.exec(cmd);
    if (m) { const rel = m[1].replace(/\./g, '/'); const hit = [pp.join(dir, rel + '.py'), pp.join(dir, rel, '__main__.py'), rel + '.py', rel + '/__main__.py', 'src/' + rel + '/__main__.py', 'src/' + rel + '.py'].find((c) => pathSet.has(c)); if (hit) return hit; }
    m = /(?:^|\s)((?:\.\/)?[\w@./-]+\.(?:m?[jt]s|cjs|py|rs|sh))\b/.exec(cmd);
    if (m) { const t = m[1].replace(/^\.\//, ''); return [pp.join(dir, t), t].find((c) => pathSet.has(c)); }
    return null;
  };
  const web = files.filter((f) => /(^|\/)index\.html$/.test(f.path) && f.path.split('/').length <= 3 && contents.has(f.path));
  let webEntryId = null;
  for (const w of web.slice(0, 2)) {
    const text = contents.get(w.path);
    const m = /<script[^>]*\bsrc=["']([^"']+)["']/.exec(text);
    const line = findLine(text, /<script[^>]*\bsrc=/);
    const dir = pp.dirname(w.path) === '.' ? '' : pp.dirname(w.path);
    const target = m ? [pp.join(dir, m[1].replace(/^\//, '')), pp.join(dir, m[1])].find((c) => pathSet.has(c) && langOf(c)) : null;
    addEntry({ label: 'Open the app in a browser', subtitle: w.path, kind: 'web', file: target || null, refs: [ref(w.path, line || 1)], explanation: `A visitor loads ${w.path}, which pulls in ${target || 'the page scripts'}. This is where the in-browser app starts.`, basisText: `${w.path}${line ? ':' + line : ''} is an HTML page${target ? ` that loads ${target}` : ''}.` });
    webEntryId = entries[entries.length - 1]?.id;
    if (!target) usedFiles.delete(null);
  }
  for (const b of manifests.bins.filter((b) => !b.isMain || !entries.length)) if (pathSet.has(b.file)) addEntry({ label: b.isMain ? `Package main: ${pp.basename(b.file)}` : `Command: ${b.name}`, subtitle: 'package.json', kind: 'cli', file: b.file, refs: [ref(b.path, b.line, 0, 'declares ' + (b.isMain ? 'main' : 'bin')), ref(b.file)], explanation: `${b.isMain ? 'The module other programs load when they import this package.' : `Running “${b.name}” in a terminal executes ${b.file}.`}`, basisText: `package.json:${b.line} points to ${b.file}.` });
  for (const s of manifests.scripts) {
    if (entries.filter((e) => e.kind === 'script').length >= 4) break;
    if (/^(pre|post)/.test(s.name)) continue;
    const f = fileFromCmd(s.cmd, s.dir);
    const important = /^(start|dev|serve|cli|main|run|demo|app|server|scan|preview)$/.test(s.name);
    if (!f && !important) continue;
    if (f && usedFiles.has(f)) continue;
    const inferToWeb = !f && /\b(vite|next|astro|webpack|parcel|react-scripts)\b/.test(s.cmd) && webEntryId;
    addEntry({ label: `Run: npm run ${s.name}${s.dir ? ` (${s.dir})` : ''}`, subtitle: clip(s.cmd, 40), kind: 'script', file: f || null, refs: [ref(s.path, s.line, 0, `script “${s.name}”`)], explanation: `Runs “${s.cmd}”${f ? `, which executes ${f}` : ''}.`, basisText: `package.json:${s.line} defines script “${s.name}”: ${clip(s.cmd, 100)}`, inferTo: inferToWeb ? { nodeId: 'entry:' + webEntryId, label: 'serves', basis: 'Vite/Next dev servers conventionally serve index.html / the app (convention, not verified)' } : undefined });
  }
  for (const s of manifests.pyScripts) {
    const rel = s.mod.replace(/\./g, '/');
    const f = [rel + '.py', rel + '/__init__.py', 'src/' + rel + '.py', 'src/' + rel + '/__init__.py', pp.join(s.dir, rel + '.py')].find((c) => pathSet.has(c));
    if (f) addEntry({ label: `Command: ${s.name}`, subtitle: 'Python console script', kind: 'cli', file: f, refs: [ref(s.path, s.line, 0, `console script ${s.name}`)], explanation: `Installing the package creates a “${s.name}” command that calls ${s.fn}() in ${f}.`, basisText: `${s.path}:${s.line} maps “${s.name}” to ${s.mod}:${s.fn}.` });
  }
  for (const p of codePaths.filter((p) => /(^|\/)__main__\.py$/.test(p) && !isTestPath(p)).slice(0, 2)) addEntry({ label: `Run as module: ${pp.dirname(p) === '.' ? 'python .' : 'python -m ' + pp.dirname(p).replace(/^src\//, '').replace(/\//g, '.')}`, subtitle: p, kind: 'cli', file: p, refs: [ref(p, 1)], explanation: `${p} is what runs when the package is started with “python -m”.`, basisText: `${p} exists.` });
  for (const b of manifests.cargoBins) if (b.file) addEntry({ label: `Binary: ${b.name || pp.basename(b.file)}`, subtitle: 'Cargo [[bin]]', kind: 'cli', file: b.file, refs: [ref(b.path, b.line)], explanation: `Cargo builds an executable from ${b.file}.`, basisText: `${b.path}:${b.line} declares a [[bin]].` });
  for (const p of codePaths.filter((p) => /(^|\/)src\/main\.rs$/.test(p)).slice(0, 2)) addEntry({ label: `Rust binary: ${p}`, subtitle: 'src/main.rs', kind: 'cli', file: p, refs: [ref(p, findLine(contents.get(p) || '', /fn main\s*\(/) || 1)], explanation: `The program’s main() function lives in ${p}.`, basisText: `${p} is the conventional Rust binary entry point.` });
  for (const p of codePaths.filter((p) => /(^|\/)(cmd\/[^/]+\/)?main\.go$/.test(p)).slice(0, 3)) addEntry({ label: `Go program: ${p}`, subtitle: 'package main', kind: 'cli', file: p, refs: [ref(p, findLine(contents.get(p) || '', /^func main\(/) || 1)], explanation: `The Go program starts at main() in ${p}.`, basisText: `${p} is a Go main file.` });
  for (const f of files.filter((f) => /(^|\/)Dockerfile[^/]*$/.test(f.path) && contents.has(f.path)).slice(0, 2)) {
    const text = contents.get(f.path);
    const l = findLines(text, /^\s*(CMD|ENTRYPOINT)\b/i)[0];
    if (l) { const file = fileFromCmd(l.text, pp.dirname(f.path) === '.' ? '' : pp.dirname(f.path)); addEntry({ label: 'Container start command', subtitle: f.path, kind: 'docker', file: file || null, refs: [ref(f.path, l.line)], explanation: `When the container starts it runs: ${clip(l.text.trim(), 90)}`, basisText: `${f.path}:${l.line} ${clip(l.text.trim(), 80)}` }); }
  }
  for (const p of readSrc.filter((p) => /\.py$/.test(p) && p.split('/').length <= 2 && !isTestPath(p) && !usedFiles.has(p)).slice(0, 40)) {
    const l = findLine(contents.get(p), /^if\s+__name__\s*==\s*['"]__main__['"]/);
    if (l && entries.length < 8) addEntry({ label: `Run script: ${p}`, subtitle: 'if __name__ == "__main__"', kind: 'cli', file: p, refs: [ref(p, l)], explanation: `${p} can be run directly with Python.`, basisText: `${p}:${l} has a __main__ guard.` });
  }
  for (const p of codePaths.filter((p) => /(^|\/)MainActivity\.(kt|java)$/.test(p)).slice(0, 1)) addEntry({ label: 'Android launcher activity', subtitle: p, kind: 'app', file: p, refs: [ref(p, 1)], explanation: `On Android, ${p} is the conventional first screen shown when the app opens.`, basisText: `${p} exists.` });

  // ---- architecture graph -----------------------------------------------------------------
  const routeFiles = new Set();
  const graph = buildGraph({ srcPaths: code.map((f) => f.path), pathSet, contents, entries, deps, tree: files, goModule: manifests.goModule, routeFiles });
  const hasCode = code.length > 0;

  // ---- workflows / delivery -------------------------------------------------------------
  const wfPaths = [...contents.keys()].filter((p) => /^\.github\/workflows\//.test(p));
  const workflows = wfPaths.map((p) => parseWorkflow(p, contents.get(p)));
  const delivery = buildDelivery(workflows, { files });
  const allSteps = workflows.flatMap((w) => w.steps.map((s) => ({ ...s, path: w.path })));
  const stepsOf = (cat) => allSteps.filter((s) => s.cat === cat);

  // ---- docs-only graph -------------------------------------------------------------------
  let architecture = { nodes: graph.nodes, edges: graph.edges, flows: graph.flows };
  let mapKind = 'code';
  if (!hasCode && !graph.nodes.length) {
    const dg = docGraph(contents, pathSet);
    if (dg.nodes.length) { architecture = dg; mapKind = 'documents'; }
  }

  // ---- facts for readiness ----------------------------------------------------------------
  const depNames = new Set([...deps.keys()]);
  const hasDep = (...n) => n.find((x) => depNames.has(x.toLowerCase()));
  const depRef = (n) => { const d = deps.get(n.toLowerCase()); return d ? ref(d.path, d.line, 0, `dependency ${d.name}`) : null; };
  const stack = [];
  for (const [n, f] of Object.entries(FRAMEWORKS)) if (depNames.has(n.toLowerCase())) stack.push({ name: f.label, cat: f.cat, ref: depRef(n) });
  const importedPy = new Set();
  for (const p of readSrc.filter((p) => p.endsWith('.py'))) for (const im of P.pyImports(contents.get(p))) importedPy.add(im.mod.split('.')[0].toLowerCase());
  for (const [n, f] of Object.entries(FRAMEWORKS)) if (importedPy.has(n.toLowerCase()) && !stack.some((s) => s.name === f.label)) stack.push({ name: f.label, cat: f.cat, ref: null });
  if (['argparse'].some((m) => importedPy.has(m)) && !stack.some((s) => s.cat === 'cli')) stack.push({ name: 'argparse', cat: 'cli', ref: null });
  if (files.some((f) => /(^|\/)Cargo\.toml$/.test(f.path)) && !stack.some((s) => s.name === 'Rust')) stack.push({ name: 'Rust (Cargo)', cat: 'lang', ref: null });
  if (files.some((f) => /AndroidManifest\.xml$/.test(f.path)) || files.some((f) => /build\.gradle/.test(f.path))) stack.push({ name: 'Android/Gradle', cat: 'mobile', ref: null });
  const stackNames = uniq(stack.map((s) => s.name));
  const hasCat = (c) => stack.some((s) => s.cat === c);

  const readCode = readSrc.filter((p) => !isTestPath(p));
  const placeholders = [];
  const secrets = [];
  let readLines = 0;
  let envCount = 0;
  let logCalls = 0;
  let inlineTests = 0;
  let headerDocs = 0;
  for (const p of readCode) {
    const t = contents.get(p);
    const ls = t.split('\n');
    readLines += ls.length;
    ls.forEach((l, i) => { if (P.PLACEHOLDER_RX.test(l)) placeholders.push({ p, line: i + 1 }); });
    for (const h of P.secretHits(t)) secrets.push({ p, ...h });
    envCount += P.envReads(t).length;
    if (/#\[test\]|#\[cfg\(test\)\]|^func Test\w+\(/m.test(t)) inlineTests++;
    if (P.headerDoc(p, t)) headerDocs++;
    if (/\b(logging\.(info|warning|error|getLogger)|logger\.(info|warn|error)|console\.(error|warn)|tracing::|log::(info|warn|error)|log\.(Print|Fatal))/.test(t)) logCalls++;
  }
  const estLoc = Math.round(readLines + (code.reduce((s, f) => s + f.size, 0) - readCode.reduce((s, p) => s + sizeOf(p), 0)) / 38);

  const hasLock = files.some((f) => LOCKFILES.test(f.path));
  const dockerfile = files.find((f) => /(^|\/)Dockerfile[^/]*$/.test(f.path));
  const compose = files.find((f) => /(^|\/)(docker-compose[^/]*|compose)\.ya?ml$/.test(f.path));
  const deployFiles = files.filter((f) => DEPLOY_FILES.test(f.path));
  const iac = files.filter((f) => /\.tf$|(^|\/)(k8s|kubernetes|helm|charts)\//.test(f.path)).slice(0, 3);
  const changelog = files.find((f) => /^changelog|^history/i.test(pp.basename(f.path)) && f.path.split('/').length === 1);
  const licenseFile = files.find((f) => /^(license|licence|copying)(\.|$)/i.test(pp.basename(f.path)) && f.path.split('/').length === 1);
  const securityMd = files.find((f) => /^(\.github\/)?security\.md$/i.test(f.path) || /^security\.md$/i.test(f.path));
  const contributing = files.find((f) => /^(\.github\/)?contributing/i.test(f.path));
  const dependabot = files.find((f) => /dependabot\.ya?ml$|renovate\.json$/.test(f.path));
  const envFiles = files.filter((f) => /(^|\/)\.env(\.(local|production|prod|development))?$/.test(f.path));
  const envExample = files.find((f) => /\.env\.(example|sample)$/.test(f.path));
  const keyFiles = files.filter((f) => /\.(pem|p12|pfx|key)$|(^|\/)id_(rsa|ed25519)$|credentials\.json$|serviceAccount.*\.json$/i.test(f.path)).slice(0, 4);
  const gitignore = contents.get('.gitignore');
  const ignoresEnv = gitignore ? /^\s*\.env/m.test(gitignore) : null;
  const openapi = files.find((f) => /(openapi|swagger)[^/]*\.(ya?ml|json)$/i.test(f.path));
  const archDocs = files.filter((f) => /(arch|design|adr|decision)/i.test(f.path) && DOC_EXT.test(f.path)).slice(0, 4);
  const opsDocs = files.filter((f) => /(runbook|operations|deploy|ops|incident|oncall|monitoring)/i.test(pp.basename(f.path)) && DOC_EXT.test(f.path)).slice(0, 3);
  const tags = src.tags;
  // A docs site (github.io / readthedocs) is not evidence of a deployed app unless the link is labelled demo/live/app.
  const isDocsHost = (u) => /github\.io|readthedocs/i.test(u);
  const liveLine = P.proseLines(readmeText).find((x) => LIVE_HOSTS.test(x.text) && (!isDocsHost(x.text.match(LIVE_HOSTS)[0]) || /\b(demo|live|try|app)\b/i.test(x.text)));
  const homepageLive = meta.homepage && (!isDocsHost(meta.homepage) || false) ? meta.homepage : null;
  const live = homepageLive || (liveLine ? liveLine.text.match(LIVE_HOSTS)[0] : null);
  const liveRef = homepageLive ? null : liveLine ? ref(readmePath, liveLine.line) : null;
  const buildScript = manifests.scripts.find((s) => s.name === 'build');
  const testScript = manifests.scripts.find((s) => s.name === 'test' && !/no test specified/.test(s.cmd));
  const version = manifests.versions[0];
  const readmeHeadings = readme ? readme.headings.map((h) => h.text.toLowerCase()) : [];
  const readmeHas = (rx) => { const h = readme && readme.headings.find((h) => rx.test(h.text)); return h ? ref(readmePath, h.line) : null; };

  const C = (id, label, state, detail, refs = [], confidence = 'high', kind) => ({ id, label, state, detail, refs: refs.filter(Boolean), confidence, kind: kind || (state === 'unknown' ? 'unknown' : 'observed') });
  const noProof = (what) => `No ${what} found in the files we inspected (absence here is not proof it doesn’t exist elsewhere).`;

  // Functionality
  const functionality = [
    C('entry', 'Entry point identified', entries.length ? 'present' : hasCode ? 'not-found' : 'unknown', entries.length ? `${plural(entries.length, 'way')} to start it: ${entries.slice(0, 3).map((e) => e.label).join('; ')}.` : hasCode ? noProof('entry point') : 'There is no source code to start.', entries.slice(0, 3).flatMap((e) => e.refs.slice(0, 1)), 'high'),
    C('size', 'Implemented source code', srcCount >= 5 ? 'present' : srcCount > 0 ? 'partial' : 'not-found', srcCount ? `${plural(srcCount, 'source file')} (~${Math.round(srcBytes / 1024)} KB, ≈${estLoc.toLocaleString()} lines${readCode.length < code.length ? ', estimated from file sizes beyond the sampled files' : ''}).` : 'No source code files.', code.slice(0, 3).map((f) => ref(f.path)), 'high'),
    C('markers', 'No unfinished-work markers (TODO / not implemented)', !readCode.length ? 'unknown' : placeholders.length ? 'partial' : 'present', !readCode.length ? 'No source files were read.' : placeholders.length ? `${plural(placeholders.length, 'marker')} such as TODO/FIXME/NotImplemented in ${plural(uniq(placeholders.map((x) => x.p)).length, 'sampled file')}.` : `None in the ${plural(readCode.length, 'sampled source file')}.`, placeholders.slice(0, 4).map((x) => ref(x.p, x.line)), 'medium'),
    C('runs', 'Runs and behaves as documented', 'unknown', 'Not verified: analysed code is never executed, so we can’t say whether it starts, builds or does what the README says.', [], 'high'),
  ];
  // Tests / CI
  const testCount = testFiles.length + inlineTests;
  const tfw = stack.filter((s) => s.cat === 'test');
  const ciWf = workflows.length ? workflows : [];
  const otherCi = files.find((f) => /(^|\/)(\.gitlab-ci\.yml|\.circleci\/config\.yml|azure-pipelines\.yml|Jenkinsfile|\.travis\.yml)$/.test(f.path));
  const coverage = files.find((f) => /(\.coveragerc|codecov\.ya?ml|\.nycrc|\.c8rc)/.test(f.path)) || (allSteps.find((s) => /cov/i.test(s.text)) ? { path: allSteps.find((s) => /cov/i.test(s.text)).path } : null);
  const testsCI = [
    C('tests', 'Automated test files', testCount ? 'present' : hasCode ? 'not-found' : 'unknown', testCount ? `${plural(testFiles.length, 'test file')}${inlineTests ? ` plus inline tests in ${inlineTests} source files` : ''}${code.length ? ` (≈${Math.round((testFiles.length / Math.max(1, code.length)) * 100)}% as many as source files)` : ''}.` : hasCode ? noProof('test files') : 'No code to test.', testFiles.slice(0, 3).map((f) => ref(f.path)), 'high'),
    C('framework', 'Test framework declared', tfw.length || testScript ? 'present' : testCount ? 'partial' : hasCode ? 'not-found' : 'unknown', tfw.length ? `${tfw.map((t) => t.name).join(', ')}${testScript ? `; npm test → ${clip(testScript.cmd, 50)}` : ''}.` : testScript ? `npm test → ${clip(testScript.cmd, 60)}` : testCount ? 'Tests exist but no framework dependency was seen (could be built in, e.g. cargo/go test, or declared elsewhere).' : noProof('test framework'), [...tfw.map((t) => t.ref), testScript && ref(testScript.path, testScript.line)], 'medium'),
    C('ci', 'CI configuration', workflows.length ? 'present' : otherCi ? 'present' : 'not-found', workflows.length ? `${plural(workflows.length, 'GitHub Actions workflow')}: ${workflows.slice(0, 3).map((w) => w.path.replace('.github/workflows/', '')).join(', ')}.` : otherCi ? `${otherCi.path} present.` : noProof('CI configuration (.github/workflows, GitLab, CircleCI…)'), workflows.slice(0, 3).map((w) => ref(w.path, 1)), 'high'),
    C('ci-tests', 'CI runs the tests', stepsOf('test').length ? 'present' : workflows.length ? 'not-found' : 'unknown', stepsOf('test').length ? `Test command at ${stepsOf('test')[0].path}:${stepsOf('test')[0].line}: ${stepsOf('test')[0].text}` : workflows.length ? 'Workflows exist but no recognisable test command was found in them.' : 'No CI to inspect.', stepsOf('test').slice(0, 2).map((s) => ref(s.path, s.line)), 'medium'),
    C('gates', 'CI quality gates (lint / type-check / build)', stepsOf('lint').length && stepsOf('build').length ? 'present' : stepsOf('lint').length || stepsOf('build').length ? 'partial' : workflows.length ? 'not-found' : 'unknown', workflows.length ? `lint steps: ${stepsOf('lint').length}, build steps: ${stepsOf('build').length}.` : 'No CI to inspect.', [...stepsOf('lint').slice(0, 1), ...stepsOf('build').slice(0, 1)].map((s) => ref(s.path, s.line)), 'medium'),
    C('coverage', 'Coverage measurement', coverage ? 'present' : 'not-found', coverage ? `Coverage configuration/steps found (${coverage.path}).` : noProof('coverage configuration'), coverage ? [ref(coverage.path)] : [], 'medium'),
    C('results', 'Latest CI result / tests passing', 'unknown', 'Not queried. This tool reads files only; check the repository’s Actions tab for current status.', [], 'high'),
  ];
  // Build / release / deploy
  const buildDeploy = [
    C('build', 'Build / start commands defined', buildScript || manifests.scripts.length || manifests.cargoBins.length || files.some((f) => /(^|\/)(Makefile|Cargo\.toml|go\.mod|pyproject\.toml)$/.test(f.path)) ? 'present' : hasCode ? 'not-found' : 'unknown', buildScript ? `npm run build → ${clip(buildScript.cmd, 60)}` : manifests.scripts.length ? `${plural(manifests.scripts.length, 'npm script')} defined.` : files.some((f) => /(^|\/)(Cargo\.toml|go\.mod|pyproject\.toml|Makefile)$/.test(f.path)) ? 'A build manifest (Cargo/Go/pyproject/Makefile) exists.' : noProof('build manifest'), [buildScript && ref(buildScript.path, buildScript.line)], 'high'),
    C('lock', 'Dependencies declared & pinned', deps.size && hasLock ? 'present' : deps.size ? 'partial' : hasCode ? 'not-found' : 'unknown', deps.size ? `${plural(deps.size, 'dependency', 'dependencies')} declared; lockfile ${hasLock ? 'committed' : 'not found'}.` : noProof('dependency manifest'), [hasLock && ref(files.find((f) => LOCKFILES.test(f.path)).path)], 'high'),
    C('version', 'Version declared', version ? 'present' : hasCode ? 'not-found' : 'unknown', version ? `${version.version} in ${version.path}.` : noProof('version number'), version ? [ref(version.path, version.line)] : [], 'high'),
    C('changelog', 'Changelog', changelog ? 'present' : 'not-found', changelog ? `${changelog.path} present.` : noProof('CHANGELOG'), changelog ? [ref(changelog.path)] : [], 'high'),
    C('tags', 'Git tags / releases', tags == null ? 'unknown' : tags.length ? 'present' : 'not-found', tags == null ? 'Tag listing failed.' : tags.length ? `${plural(tags.length, 'tag')} (latest: ${tags.slice(-3).join(', ')}). GitHub “Releases” objects themselves were not queried.` : 'No git tags. GitHub “Releases” objects were not queried.', [], 'medium'),
    C('release-auto', 'Release / publish automation', stepsOf('deploy').length ? 'present' : workflows.length ? 'not-found' : 'unknown', stepsOf('deploy').length ? `${stepsOf('deploy')[0].path}:${stepsOf('deploy')[0].line} ${stepsOf('deploy')[0].text}` : workflows.length ? 'No release/deploy step recognised in workflows.' : 'No CI to inspect.', stepsOf('deploy').slice(0, 2).map((s) => ref(s.path, s.line)), 'medium'),
    C('container', 'Container / packaging', dockerfile || compose ? 'present' : 'not-found', dockerfile ? `${dockerfile.path}${compose ? ' and ' + compose.path : ''}.` : compose ? `${compose.path}.` : noProof('Dockerfile'), [dockerfile && ref(dockerfile.path, 1), compose && ref(compose.path)], 'high'),
    C('deploy-config', 'Deployment configuration', deployFiles.length || iac.length ? 'present' : 'not-found', deployFiles.length || iac.length ? `${[...deployFiles, ...iac].map((f) => f.path).join(', ')}.` : noProof('hosting/IaC configuration'), [...deployFiles, ...iac].slice(0, 3).map((f) => ref(f.path)), 'high'),
    C('live-url', 'Live URL referenced', live ? 'present' : 'not-found', live ? `${meta.homepage ? 'Repository homepage' : 'README link'}: ${clip(live, 80)}. (Not probed, so whether it is reachable is unknown.)` : noProof('deployment URL in homepage field or README'), [liveRef], 'medium', live ? 'inferred' : undefined),
    C('live', 'Actually deployed and used', 'unknown', 'Static inspection can’t tell whether anything is running or has real users.', [], 'high'),
  ];
  // Security / privacy
  const authLibs = AUTH_LIBS.filter((l) => depNames.has(l));
  const claims = [];
  if (readmePath) for (const l of P.proseLines(readmeText).filter((x) => CLAIM_RX.test(x.text)).slice(0, 6)) claims.push({ line: l.line, text: clip(l.text.replace(/[*_`#>|]/g, '').trim(), 140) });
  const security = [
    C('license', 'License', licenseFile || meta.license ? 'present' : 'not-found', licenseFile || meta.license ? `${meta.license || 'License file'}${licenseFile ? ` (${licenseFile.path})` : ''}.` : noProof('license'), licenseFile ? [ref(licenseFile.path, 1)] : [], 'high'),
    C('policy', 'Security policy (SECURITY.md)', securityMd ? 'present' : 'not-found', securityMd ? `${securityMd.path} present.` : noProof('SECURITY.md'), securityMd ? [ref(securityMd.path)] : [], 'high'),
    C('updates', 'Dependency update automation', dependabot ? 'present' : 'not-found', dependabot ? `${dependabot.path} present.` : noProof('Dependabot/Renovate config'), dependabot ? [ref(dependabot.path)] : [], 'high'),
    C('scan', 'Security scanning in CI', stepsOf('security').length ? 'present' : workflows.length ? 'not-found' : 'unknown', stepsOf('security').length ? `${stepsOf('security')[0].path}:${stepsOf('security')[0].line} ${stepsOf('security')[0].text}` : workflows.length ? 'No CodeQL/audit/scanner step recognised.' : 'No CI to inspect.', stepsOf('security').slice(0, 2).map((s) => ref(s.path, s.line)), 'medium'),
    C('secret-files', 'No committed secret files (.env, keys, credentials)', envFiles.length || keyFiles.length ? 'not-found' : 'present', envFiles.length || keyFiles.length ? `⚠ Committed file(s) that often hold secrets: ${[...envFiles, ...keyFiles].map((f) => f.path).join(', ')}. Contents were not read or stored.` : 'No .env, key, or credential files in the tree.', [...envFiles, ...keyFiles].map((f) => ref(f.path)), 'high'),
    C('secret-strings', 'No secret-looking strings in sampled source', !readCode.length ? 'unknown' : secrets.length ? 'not-found' : 'present', !readCode.length ? 'No source read.' : secrets.length ? `⚠ ${plural(secrets.length, 'possible secret')} (${uniq(secrets.map((s) => s.type)).join(', ')}) at the cited lines. Values are never stored. Sampled files only; not a full audit.` : `None matched in ${plural(readCode.length + 0, 'sampled file')} (pattern check, not an audit).`, secrets.slice(0, 4).map((s) => ref(s.p, s.line, 0, s.type)), 'medium'),
    C('env-hygiene', 'Config kept out of code (.env.example, gitignore)', envExample && ignoresEnv !== false ? 'present' : envExample || ignoresEnv ? 'partial' : envCount ? 'not-found' : 'unknown', `${envExample ? `${envExample.path} documents settings` : 'no .env.example'}; .gitignore ${ignoresEnv == null ? 'not read' : ignoresEnv ? 'ignores .env' : 'does not mention .env'}; ${plural(envCount, 'environment read')} in sampled code.`, [envExample && ref(envExample.path), ignoresEnv && ref('.gitignore', findLine(gitignore, /^\s*\.env/))], 'medium'),
    C('auth', 'Auth / crypto / validation libraries', authLibs.length || hasCat('validation') ? 'partial' : 'unknown', authLibs.length || hasCat('validation') ? `Dependencies: ${[...authLibs, ...stack.filter((s) => s.cat === 'validation').map((s) => s.name)].join(', ')}. Presence of a library doesn’t show it is used correctly.` : 'Whether authentication/authorisation is needed or implemented can’t be determined from dependencies alone.', [...authLibs.map(depRef)], 'low', authLibs.length ? 'inferred' : 'unknown'),
    C('privacy', 'Privacy / security claims in README', claims.length ? 'partial' : 'unknown', claims.length ? `README makes claims such as: ${claims.slice(0, 3).map((c) => `“${c.text}”`).join('; ')}. These are claims, not verified properties.` : 'No explicit privacy/security claims found; privacy behaviour is unknown.', claims.slice(0, 3).map((c) => ref(readmePath, c.line)), 'medium', claims.length ? 'inferred' : 'unknown'),
    C('gh-settings', 'Branch protection, secret scanning, access control', 'unknown', 'GitHub repository settings are not visible to a read-only file scan.', [], 'high'),
  ];
  // Operations
  const obs = OBS_LIBS.filter((l) => depNames.has(l));
  const healthRoute = graph.endpoints.find((e) => /health|ready|live|ping|status/.test(e.path));
  const hasHealthcheck = dockerfile && contents.get(dockerfile.path) && /HEALTHCHECK/.test(contents.get(dockerfile.path));
  const operations = [
    C('health', 'Health check', hasHealthcheck || healthRoute ? 'present' : dockerfile || graph.endpoints.length ? 'not-found' : 'unknown', hasHealthcheck ? 'Dockerfile HEALTHCHECK.' : healthRoute ? `Route ${healthRoute.method} ${healthRoute.path}.` : dockerfile || graph.endpoints.length ? 'A service/container exists but no health endpoint or HEALTHCHECK was found.' : 'No long-running service identified, so a health check may not apply.', [healthRoute && ref(healthRoute.file, healthRoute.line), hasHealthcheck && ref(dockerfile.path, findLine(contents.get(dockerfile.path), /HEALTHCHECK/))], 'medium'),
    C('logging', 'Logging / observability', obs.length ? 'present' : logCalls ? 'partial' : readCode.length ? 'not-found' : 'unknown', obs.length ? `Libraries: ${obs.join(', ')}.` : logCalls ? `Logging calls in ${plural(logCalls, 'sampled file')}; no dedicated logging/monitoring library declared.` : readCode.length ? noProof('logging or monitoring libraries') : 'No source read.', obs.map(depRef), 'medium'),
    C('config', 'Runtime configuration via environment', envCount ? 'present' : readCode.length ? 'not-found' : 'unknown', envCount ? `${plural(envCount, 'environment-variable read')} in sampled code.` : readCode.length ? 'No environment reads in sampled code (config may be hard-coded or in files).' : 'No source read.', [], 'medium'),
    C('runbook', 'Runbooks / operations docs', opsDocs.length ? 'present' : 'not-found', opsDocs.length ? opsDocs.map((d) => d.path).join(', ') : noProof('operations/runbook docs'), opsDocs.map((d) => ref(d.path)), 'medium'),
    C('iac', 'Infrastructure as code', iac.length || compose ? 'present' : 'not-found', iac.length ? iac.map((f) => f.path).join(', ') : compose ? compose.path : noProof('Terraform/Kubernetes/Helm'), [...iac.map((f) => ref(f.path)), compose && ref(compose.path)], 'high'),
    C('monitoring', 'Monitoring, alerting, backups, incident process', 'unknown', 'Operational practice lives outside the repository’s files; cannot be assessed statically.', [], 'high'),
  ];
  // Documentation
  const headingRefs = { install: readmeHas(/install|setup|getting started|quick ?start|run/i), usage: readmeHas(/usage|how to|example|commands|cli|api/i), arch: readmeHas(/architecture|how it works|design|structure/i), test: readmeHas(/test|verif/i) };
  const docsDir = files.filter((f) => /^docs?\//i.test(f.path) && DOC_EXT.test(f.path));
  const documentation = [
    C('readme', 'README', readme ? (readme.lineCount > 30 ? 'present' : 'partial') : 'not-found', readme ? `${readmePath}: ${readme.lineCount} lines, ${readme.headings.length} headings.` : noProof('README'), readme ? [ref(readmePath, 1, Math.min(readme.lineCount, 20))] : [], 'high'),
    C('readme-use', 'README explains install / run', headingRefs.install ? 'present' : readme ? 'not-found' : 'unknown', headingRefs.install ? 'A setup/run section exists.' : readme ? 'No install/run heading found in README.' : 'No README.', [headingRefs.install], 'medium'),
    C('readme-usage', 'README shows usage', headingRefs.usage ? 'present' : readme ? 'not-found' : 'unknown', headingRefs.usage ? 'A usage/example section exists.' : readme ? 'No usage heading found.' : 'No README.', [headingRefs.usage], 'medium'),
    C('arch-docs', 'Architecture / design docs', archDocs.length || headingRefs.arch ? 'present' : 'not-found', archDocs.length ? archDocs.map((d) => d.path).join(', ') : headingRefs.arch ? 'README has an architecture/how-it-works section.' : noProof('architecture docs'), [...archDocs.map((d) => ref(d.path)), headingRefs.arch], 'medium'),
    C('docs-dir', 'Further documentation', docsDir.length >= 2 || docFiles.length >= 4 ? 'present' : docFiles.length > 1 ? 'partial' : 'not-found', `${plural(docFiles.length, 'markdown/rst document')}${docsDir.length ? `, ${docsDir.length} under docs/` : ''}.`, docFiles.slice(0, 3).map((f) => ref(f.path)), 'high'),
    C('contrib', 'Contributing guide', contributing ? 'present' : 'not-found', contributing ? contributing.path : noProof('CONTRIBUTING'), contributing ? [ref(contributing.path)] : [], 'high'),
    C('api-docs', 'API specification', openapi ? 'present' : graph.endpoints.length ? 'not-found' : 'unknown', openapi ? openapi.path : graph.endpoints.length ? 'Routes exist but no OpenAPI/Swagger file found.' : 'No HTTP API identified.', openapi ? [ref(openapi.path)] : [], 'medium'),
    C('inline', 'Source files carry header docs', readCode.length ? (headerDocs / readCode.length >= 0.4 ? 'present' : headerDocs ? 'partial' : 'not-found') : 'unknown', readCode.length ? `${headerDocs} of ${readCode.length} sampled files start with a docstring/header comment.` : 'No source read.', [], 'low'),
  ];
  const readiness = { functionality, testsCI, buildDeploy, security, operations, documentation };
  const readinessOut = Object.fromEntries(Object.entries(readiness).map(([k, checks]) => [k, { checks, tally: { present: checks.filter((c) => c.state === 'present').length, partial: checks.filter((c) => c.state === 'partial').length, notFound: checks.filter((c) => c.state === 'not-found').length, unknown: checks.filter((c) => c.state === 'unknown').length } }]));

  // ---- project kind -------------------------------------------------------------------------
  const desc = `${meta.description || ''} ${readme?.intro?.text || ''}`;
  const kinds = [];
  const k = (name, why, refs = []) => kinds.push({ name, why, refs: refs.filter(Boolean) });
  const serverish = hasCat('server') || graph.endpoints.length > 0;
  const uiFw = stack.some((s) => s.cat === 'ui' && !['Tailwind CSS', 'Streamlit', 'Gradio'].includes(s.name));
  const hasWeb = uiFw || (entries.some((e) => e.kind === 'web') && !serverish);
  if (!srcCount && docFiles.length) k('Spec / design docs', `${docFiles.length} documents and no source code files.`, docFiles.slice(0, 2).map((f) => ref(f.path)));
  if (hasCat('mobile') || codePaths.some((p) => /\.kt$/.test(p)) && files.some((f) => /AndroidManifest/.test(f.path))) k('Mobile app', 'Android/React Native/Expo signals.');
  if (hasCat('game') || /\bgame\b/i.test(desc)) k('Game / interactive', hasCat('game') ? `Uses ${stack.filter((s) => s.cat === 'game').map((s) => s.name).join(', ')}.` : 'Description mentions a game.', stack.filter((s) => s.cat === 'game').map((s) => s.ref));
  const threeD = hasCat('3d');
  const dataPipe = /\b(dataset|pipeline|ETL|ingest(ion)?|scrap(e|ing)|benchmark|evaluation|forecast)/i.test(desc) || hasCat('data');
  if (dataPipe && !hasWeb && !serverish) k('Data / evaluation pipeline', 'Description or dependencies mention datasets, ingestion, evaluation or pandas-style data work.', readme?.intro ? [ref(readmePath, readme.intro.start, readme.intro.end)] : []);
  if (hasWeb) k('Web app', hasCat('ui') ? `Uses ${stack.filter((s) => s.cat === 'ui').map((s) => s.name).join(', ')}${entries.some((e) => e.kind === 'web') ? ' and has an index.html entry' : ''}.` : 'index.html entry.', stack.filter((s) => s.cat === 'ui').map((s) => s.ref));
  if (!hasWeb && markup.some((f) => /\.html$/.test(f.path)) && !code.length) k('Static web page', `${markup.filter((f) => /\.html$/.test(f.path)).length} HTML files and no scripts/compiled sources.`, markup.slice(0, 2).map((f) => ref(f.path)));
  if (threeD) k('3D / interactive graphics', `Uses ${stack.filter((s) => s.cat === '3d').map((s) => s.name).join(', ')}.`, stack.filter((s) => s.cat === '3d').map((s) => s.ref));
  if (hasCat('server') || graph.endpoints.length) k('API / backend service', hasCat('server') ? `Uses ${stack.filter((s) => s.cat === 'server').map((s) => s.name).join(', ')}.` : `${plural(graph.endpoints.length, 'HTTP route')} declared.`, graph.endpoints.slice(0, 2).map((e) => ref(e.file, e.line)));
  if (hasCat('cli') || entries.some((e) => e.kind === 'cli')) k('Command-line tool', hasCat('cli') ? `Uses ${stack.filter((s) => s.cat === 'cli').map((s) => s.name).join(', ')}.` : 'Declares command entry points.', entries.filter((e) => e.kind === 'cli').slice(0, 2).flatMap((e) => e.refs.slice(0, 1)));
  if (dataPipe && (hasWeb || serverish)) k('Data / evaluation pipeline', 'Description or dependencies mention datasets, ingestion, evaluation or pandas-style data work.', readme?.intro ? [ref(readmePath, readme.intro.start, readme.intro.end)] : []);
  const aiDeps = [...depNames].filter((d) => serviceFor(d)?.what.includes('AI')).concat(stack.filter((s) => s.cat === 'ai').map((s) => s.name));
  if (aiDeps.length || /\b(agents?|LLM|AI|prompt)\b/i.test(desc)) k('AI / agent system', aiDeps.length ? `AI-related dependencies: ${uniq(aiDeps).join(', ')}.` : 'Description mentions agents/LLMs/AI.', aiDeps.map(depRef));
  if (!kinds.length && hasCode) k(manifests.pyScripts.length || files.some((f) => /pyproject|setup\.py/.test(f.path)) ? 'Library / package' : 'Code project (type unclear)', 'No stronger signal found.');
  if (!kinds.length) k('Unknown', 'Nothing to classify.');
  const primaryKind = kinds[0].name;

  // ---- stage -------------------------------------------------------------------------------
  const scaffoldMarker = readmeText && TEMPLATE_RX.test(readmeText);
  const genericName = manifests.names[0] && GENERIC_NAMES.test(manifests.names[0].name);
  // maturity wording only from the README intro, headings and "status" lines (not code, tables or math)
  const betaWords = readmeText ? P.proseLines(readmeText).filter((x) => BETA_RX.test(x.text) && ((readme?.intro && x.line >= readme.intro.start && x.line <= readme.intro.end) || /^\s*#{1,4}\s/.test(x.text) || /^\W*status\b/i.test(x.text))).slice(0, 3) : [];
  const betaDesc = BETA_RX.test(meta.description || '');
  const hasTests = testCount > 0;
  const hasCI = workflows.length > 0 || !!otherCi;
  const hasDeploy = deployFiles.length > 0 || stepsOf('deploy').length > 0 || !!dockerfile;
  const hasRelease = (tags && tags.length > 0) || !!changelog;
  const signals = [];
  const sig = (text, refs = [], kind = 'observed') => signals.push(F(kind, text, 'high', refs.filter(Boolean)));
  let stage, stageConf, stageWhy, missing;
  if (meta.archived) { stage = 'archived'; stageConf = 'high'; stageWhy = 'GitHub marks the repository archived.'; sig('Repository is archived (GitHub metadata).'); missing = []; }
  else if (src.empty || !files.length || (!srcCount && !docFiles.length && files.length <= 2)) { stage = 'unknown'; stageConf = 'medium'; stageWhy = 'The repository is empty or has almost no content, so there is nothing to base a stage on.'; sig(`${files.length} files in tree.`); missing = ['Any source code or documentation']; }
  else if (!srcCount) { stage = 'spec only'; stageConf = docFiles.length >= 2 ? 'high' : 'medium'; stageWhy = `${plural(docFiles.length, 'document')} and no source code: the project is described but not (visibly) built.`; sig(`${docFiles.length} markdown documents, 0 source files.`, docFiles.slice(0, 3).map((f) => ref(f.path))); if (betaDesc || betaWords.length) sig(`Docs/description use design-stage wording: “${clip((betaWords[0]?.text || meta.description || '').trim(), 100)}”.`, betaWords[0] ? [ref(readmePath, betaWords[0].line)] : []); missing = ['Any implementation code']; }
  else if (scaffoldMarker || genericName || (srcCount <= 4 && srcBytes < 8000)) { stage = 'scaffold'; stageConf = scaffoldMarker || genericName ? 'high' : 'medium'; stageWhy = scaffoldMarker ? 'README still contains starter-template text.' : genericName ? 'Package name is a generic starter name.' : `Very little code (${srcCount} files, ${(srcBytes / 1024).toFixed(1)} KB).`; sig(`${srcCount} source files, ${(srcBytes / 1024).toFixed(1)} KB.`, code.slice(0, 2).map((f) => ref(f.path))); if (scaffoldMarker) sig('README contains starter-template wording.', [ref(readmePath, findLine(readmeText, TEMPLATE_RX))]); if (genericName) sig(`Generic package name “${manifests.names[0].name}”.`, [ref(manifests.names[0].path, manifests.names[0].line)]); missing = ['Meaningful feature code', 'Tests']; }
  else if (live && (deployFiles.length || allSteps.some((s) => s.cat === 'deploy' && /vercel|netlify|flyctl|fly |wrangler|kubectl|helm|deploy-pages|upload-pages|docker push|gh-pages/i.test(s.text))) && (hasTests || hasCI)) { stage = 'deployed/in use'; stageConf = 'medium'; stageWhy = 'A live URL is referenced, deployment configuration exists, and tests/CI exist. Whether it is actually running or used is not verified.'; missing = ['Evidence of real users or uptime (not visible statically)']; }
  else if ((hasTests && hasCI) || (hasRelease && hasTests) || (hasRelease && hasCI)) { stage = 'pilot/beta'; stageConf = hasTests && hasCI ? 'medium' : 'low'; stageWhy = `${hasTests ? 'Tests' : 'Release markers'} and ${hasCI ? 'CI' : 'versioning'} exist alongside working-looking source, but no deployment evidence was found.`; missing = ['Deployment evidence (live URL + hosting config)', 'Evidence of real usage']; }
  else { stage = 'prototype'; stageConf = entries.length && srcCount >= 8 ? 'medium' : 'low'; stageWhy = `Source code with ${entries.length ? 'an identifiable entry point' : 'no clear entry point'}; ${hasTests ? 'tests exist' : 'no tests found'}, ${hasCI ? 'CI exists' : 'no CI found'}, and the pilot/beta bar (tests + CI, or release markers) is not met.`; missing = [!hasTests && 'Automated tests', !hasCI && 'CI', !hasDeploy && 'Deployment configuration', !hasRelease && 'Releases/versions'].filter(Boolean); }
  if (['prototype', 'pilot/beta', 'deployed/in use'].includes(stage)) {
    sig(`${plural(srcCount, 'source file')} (~${Math.round(srcBytes / 1024)} KB), ${plural(entries.length, 'entry point')}.`, code.slice(0, 2).map((f) => ref(f.path)));
    sig(hasTests ? `${plural(testCount, 'test file')} present.` : 'No test files found.', testFiles.slice(0, 2).map((f) => ref(f.path)));
    sig(hasCI ? `${plural(workflows.length, 'CI workflow')} present.` : 'No CI configuration found.', workflows.slice(0, 2).map((w) => ref(w.path, 1)));
    sig(hasDeploy ? `Deployment/packaging files: ${[dockerfile, ...deployFiles].filter(Boolean).map((f) => f.path).join(', ') || 'workflow deploy step'}.` : 'No deployment configuration found.', [dockerfile, ...deployFiles].filter(Boolean).slice(0, 2).map((f) => ref(f.path)));
    if (betaWords.length || betaDesc) sig(`README/description wording: “${clip((betaWords[0]?.text || meta.description || '').trim(), 100)}”.`, betaWords[0] ? [ref(readmePath, betaWords[0].line)] : []);
    if (claims.length) signals.push(F('inferred', `README claims (e.g. “${claims[0].text}”) are claims, not evidence, and were not used to raise the stage.`, 'medium', [ref(readmePath, claims[0].line)]));
  }
  const history = src.history;
  const lastCommitAgeDays = src.commitDate ? Math.round((now - new Date(src.commitDate)) / 86400000) : null;
  if (history.count) signals.push(F('observed', `${history.truncated ? 'At least ' : ''}${plural(history.count, 'commit')} by ${plural(history.authors, 'author')} between ${history.first?.slice(0, 10)} and ${history.last?.slice(0, 10)}${history.truncated ? ' (history window capped)' : ''}.`, 'high', []));
  const stageObj = { value: stage, confidence: stageConf, why: stageWhy, signals, wouldChange: missing.filter(Boolean), caveat: stage === 'deployed/in use' ? 'Based on configuration and links only; real-world use is unverified.' : 'Stage is an inference from static evidence, not a statement from the author.' };

  // ---- summary ------------------------------------------------------------------------------
  const nameLabel = readme?.title || meta.name;
  const claimText = meta.description || readme?.intro?.text || null;
  const summaryFacts = [];
  if (meta.description) summaryFacts.push(F('observed', `GitHub description: “${clip(meta.description, 240)}”`, 'high'));
  if (readme?.intro) summaryFacts.push(F('observed', `README opens with: “${clip(readme.intro.text, 300)}”`, 'high', [ref(readmePath, readme.intro.start, readme.intro.end)]));
  if (!readme) summaryFacts.push(F('observed', 'No README found at the repository root.', 'high'));
  summaryFacts.push(F('observed', `Languages (by source bytes): ${languages.map((l) => `${l.name} ${l.percent}%`).join(', ') || 'none detected'}.`, 'high', code.slice(0, 2).map((f) => ref(f.path))));
  if (stackNames.length) summaryFacts.push(F('observed', `Declared/imported building blocks: ${stackNames.slice(0, 10).join(', ')}.`, 'high', stack.map((s) => s.ref).filter(Boolean).slice(0, 4)));
  const svcNodes = graph.nodes.filter((n) => n.kind === 'external' || n.kind === 'datastore');
  if (svcNodes.length) summaryFacts.push(F('observed', `Outside systems / data stores referenced: ${svcNodes.map((n) => n.label).slice(0, 8).join(', ')}.`, 'high', svcNodes.flatMap((n) => n.files.slice(0, 1)).slice(0, 4)));
  if (entries.length) summaryFacts.push(F('observed', `Starts from: ${entries.slice(0, 4).map((e) => e.label).join('; ')}.`, 'high', entries.slice(0, 3).flatMap((e) => e.refs.slice(0, 1))));
  const alsoTxt = kinds.length > 1 ? ` It also shows signs of: ${kinds.slice(1, 4).map((x) => x.name.toLowerCase()).join(', ')}.` : '';
  const inferTxt = primaryKind === 'Spec / design docs'
    ? `${nameLabel} appears to be a documentation-only repository: specifications/design documents with no source code in the files we inspected.`
    : `${nameLabel} appears to be ${/^[aeiou]/i.test(primaryKind) ? 'an' : 'a'} ${primaryKind.toLowerCase()}${stackNames.length ? ` built with ${stackNames.slice(0, 4).join(', ')}` : ''}${languages[0] ? `, written mostly in ${languages[0].name}` : ''}.${alsoTxt}`;
  const kindAgree = kinds.length > 0 && kinds[0].name !== 'Unknown' && (readme || meta.description);
  const summaryConf = !readme && !meta.description ? 'low' : kinds[0].name.includes('unclear') || kinds[0].name === 'Unknown' ? 'low' : kinds.length && kinds[0].refs.length && (readme || meta.description) ? 'medium' : 'low';
  const summary = {
    headline: claimText ? clip(claimText, 300) : null,
    headlineSource: meta.description ? 'GitHub description' : readme?.intro ? 'README intro' : null,
    inference: F('inferred', inferTxt, summaryConf, kinds[0].refs.slice(0, 3), { basis: kinds.slice(0, 3).map((x) => `${x.name}: ${x.why}`) }),
    facts: summaryFacts,
    claims: claims.map((c) => F('observed', `README says: “${c.text}”`, 'high', [ref(readmePath, c.line)], { note: 'claim only; not verified' })),
  };

  // ---- unknowns ---------------------------------------------------------------------------
  const unknowns = [
    'Whether the code builds, runs or passes its tests: analysed code is never executed.',
    'Whether anything is deployed or has real users.',
    'Current CI status, open issues/PRs, and GitHub settings (branch protection, secret scanning).',
  ];
  const unread = code.length - readSrc.length;
  if (unread > 0) unknowns.push(`${unread} of ${code.length} source files were not read (sampling cap), so some connections on the map may be missing.`);
  if (history.truncated) unknowns.push(`Commit history was inspected only for the latest ${history.count} commits.`);
  if (!entries.length && hasCode) unknowns.push('How the project is started: no entry point recognised.');
  if (svcNodes.some((n) => n.basis.some((b) => b.kind === 'unknown'))) unknowns.push('Some declared services/data files have no visible usage in sampled sources.');
  for (const n of graph.nodes.filter((n) => n.kind === 'unknown' && n.id.startsWith('unk:'))) unknowns.push(`What “${n.label.replace('Something behind ', '')}” connects to.`);
  const submod = tree.filter((t) => t.type === 'commit');
  if (submod.length) unknowns.push(`${plural(submod.length, 'git submodule')} (${submod.slice(0, 3).map((s) => s.path).join(', ')}) were not inspected.`);
  if (stage === 'spec only') unknowns.push('Whether an implementation exists elsewhere (another repo or private code).');

  // ---- assemble + sanitise refs ----------------------------------------------------------
  const lineCount = (p) => (contents.has(p) ? contents.get(p).split('\n').length : null);
  const fixRef = (r) => {
    if (!r || typeof r.path !== 'string') return;
    if (r.start) {
      const lc = lineCount(r.path);
      if (lc == null || r.start > lc) { delete r.start; delete r.end; }
      else if (r.end && r.end > lc) r.end = lc;
    }
  };
  // ---- Recent work (Floorplan idea, from a diff instead of an agent session) ----------------
  const recentCommits = typeof src.recent === 'function' ? src.recent(15) : [];
  const recentFiles = new Set(recentCommits.flatMap((c) => c.files));
  const touchedNodes = architecture.nodes
    .filter((n) => (n.files || []).some((f) => recentFiles.has(f.path)))
    .map((n) => n.id);
  const recent = {
    window: recentCommits.length
      ? `${recentCommits[recentCommits.length - 1].date.slice(0, 10)} → ${recentCommits[0].date.slice(0, 10)} (last ${recentCommits.length} commits)`
      : 'no commits in the inspected history window',
    commits: recentCommits.map((c) => ({ sha: c.sha, date: c.date, author: c.author, subject: c.subject, files: c.files.slice(0, 25) })),
    touchedNodes,
    matchBasis: 'A node lights up only when a changed path exactly equals one of the files already listed on that node. Under-reports rather than guesses.',
  };

  // ---- Health check (Floorplan idea; deterministic rules, "a check, not an audit") ----------
  const healthFindings = [];
  const chk = (dim, id) => (readinessOut[dim]?.checks || []).find((c) => c.id === id);
  const push = (id, severity, basis, title, detail, fix, refs = [], node = null) =>
    healthFindings.push({ id, severity, basis, title, detail, fix, refs: refs.filter(Boolean), node });

  const hSecrets = chk('security', 'secret-strings');
  // NB the check is inverted: state 'not-found' means secret-shaped strings WERE found.
  if (hSecrets && hSecrets.state === 'not-found') {
    push('secret-in-code', 'high', hSecrets.kind, 'Secret-shaped strings in sampled source', hSecrets.detail,
      'Move each value to an environment variable, add the key to .env.example, rotate anything that was committed, and purge it from history with git filter-repo. Then add a pre-commit secret scanner.',
      hSecrets.refs);
  }
  const hEnv = chk('security', 'env-hygiene');
  if (hEnv && hEnv.state === 'not-found') {
    push('env-committed', 'high', hEnv.kind, 'Configuration is not kept out of code', hEnv.detail,
      'Add .env to .gitignore, commit a .env.example with keys and no values, and read settings from process.env at runtime.',
      hEnv.refs);
  }
  const hDepUpd = ['.github/dependabot.yml', '.github/dependabot.yaml', 'renovate.json', 'renovate.json5', '.renovaterc'].find((f) => pathSet.has(f));
  if (!hDepUpd && (pathSet.has('package.json') || pathSet.has('requirements.txt') || pathSet.has('Cargo.toml') || pathSet.has('go.mod'))) {
    push('no-dependency-updates', 'medium', 'observed', 'No automated dependency updates',
      'No Dependabot or Renovate configuration in the tree, so dependency fixes need a human to notice them.',
      'Add .github/dependabot.yml with a weekly schedule for the ecosystems this repo declares.', [], null);
  }
  if (!pathSet.has('SECURITY.md') && !pathSet.has('.github/SECURITY.md') && !pathSet.has('docs/SECURITY.md')) {
    push('no-security-policy', 'medium', 'observed', 'No SECURITY.md',
      'There is no documented way for someone to report a vulnerability privately.',
      'Add SECURITY.md stating a contact address, a response-time expectation, and a supported-versions table.', [], null);
  }
  const hWidePerms = workflows.filter((w) => {
    const t = contents.get(w.path) || '';
    return t && !/^\s*permissions:/m.test(t);
  });
  if (hWidePerms.length) {
    push('token-perms-wide', 'medium', 'observed', 'Workflow does not narrow GITHUB_TOKEN permissions',
      `${hWidePerms.map((w) => w.path).join(', ')} set no top-level permissions: block, so the job token keeps the repository default scope.`,
      'Add `permissions: contents: read` at the workflow level and grant more only on the jobs that need it.',
      hWidePerms.map((w) => ref(w.path, 1)));
  }
  const hHealth = chk('operations', 'health');
  if (hHealth && hHealth.state === 'not-found') {
    push('no-healthcheck', 'low', hHealth.kind, 'No health endpoint or HEALTHCHECK', hHealth.detail,
      'Expose a GET /health that checks the process and its dependencies, or add a HEALTHCHECK instruction to the Dockerfile.',
      hHealth.refs);
  }
  const hAge = history.last ? Math.floor((now - new Date(history.last)) / 86400000) : null;
  if (hAge !== null && hAge > 180) {
    push('stale', 'low', 'observed', `No commits for ${hAge} days`,
      `Last commit ${history.last.slice(0, 10)}. Not a defect on its own; it means the evidence here may no longer describe the project.`,
      'Re-scan after the next change, or archive the repository if it is finished.', [], null);
  }

  // ---- Anatomy (file/extension shape of the tree, for the Anatomy view) ---------------------
  const anDirs = new Map();
  const anExts = new Map();
  for (const f of files) {
    const d = f.path.includes('/') ? f.path.slice(0, f.path.indexOf('/')) : '(root)';
    anDirs.set(d, (anDirs.get(d) || 0) + 1);
    const e = pp.extname(f.path).toLowerCase() || '(none)';
    anExts.set(e, (anExts.get(e) || 0) + 1);
  }
  const anatomy = {
    files: files.length,
    dirs: [...anDirs].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    ext: [...anExts].map(([name, count]) => ({ ext: name, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    largest: [...files].sort((a, b) => b.size - a.size).slice(0, 8).map((f) => ({ path: f.path, kb: Math.round((f.size / 1024) * 10) / 10 })),
  };

  // ---- enrichment: NodeStatus, C4, DORA, criteria + pathway --------------------------------------
  nodeStatuses(architecture.nodes, { contents, pathSet, hasCode: hasCode && mapKind !== 'documents' });
  const c4 = buildC4({ name: meta.name, meta, pathSet, contents, manifests, architecture, entries, workflows, hasCode, endpoints: graph.endpoints, deps });
  const dora = buildDora({ log: typeof src.commitLog === 'function' ? src.commitLog() : [], tags: src.tags, truncated: history.truncated });
  const pathway = buildPathway({ name: meta.name, meta, stage, commit: src.sha || null, pathSet, files, contents, manifests, workflows, endpoints: graph.endpoints, entries, hasCode, code, testFiles, readSrc, deps, history });
  for (const d of Object.keys(readinessOut)) readinessOut[d].gate = pathway.gates[d];
  const scorecard = pathway.scorecard;
  delete pathway.scorecard;

  const result = {
    schema: SCHEMA_VERSION,
    id: meta.name,
    name: meta.name,
    fullName: meta.full_name || `${meta.owner?.login}/${meta.name}`,
    url: meta.html_url,
    private: !!meta.private,
    fork: !!meta.fork,
    archived: !!meta.archived,
    description: meta.description || null,
    homepage: meta.homepage || null,
    license: meta.license || null,
    topics: meta.topics || [],
    githubLanguage: meta.language || null,
    stars: meta.stargazers_count ?? null,
    defaultBranch: meta.default_branch || null,
    createdAt: meta.created_at || null,
    pushedAt: meta.pushed_at || null,
    scan: {
      date: now.toISOString(),
      commit: src.sha ? { sha: src.sha, date: src.commitDate, subject: clip(src.subject || '', 120) } : null,
      method: 'git partial clone (depth-limited) + static file reads; no code executed',
      treeFiles: blobs.length,
      ignoredFiles: blobs.length - files.length,
      sourceFiles: code.length,
      sourceFilesRead: readSrc.length,
      filesRead: contents.size,
      history,
      lastCommitAgeDays,
    },
    kind: { primary: primaryKind, all: kinds },
    languages,
    stack,
    stage: stageObj,
    summary,
    readiness: readinessOut,
    health: { checks: healthFindings, important: healthFindings.filter((f) => f.severity === 'high').map((f) => f.id), caveat: 'A check, not an audit. These are pattern- and file-based observations over the files inspected; passing them is not a security assurance.' },
    recent,
    anatomy,
    c4,
    dora,
    scorecard,
    pathway,
    architecture: { ...architecture, kind: mapKind, layers: ['Entry points', 'Interface', 'Handlers', 'Logic', 'Data stores', 'External services'] },
    delivery,
    entries: entries.map((e) => ({ id: e.id, label: e.label, kind: e.kind, file: e.file || null })),
    endpoints: graph.endpoints.slice(0, 30).map((e) => ({ method: e.method, path: e.path, ref: ref(e.file, e.line) })),
    workflows: workflows.map((w) => ({ path: w.path, name: w.name, triggers: w.triggers, stepCategories: uniq(w.steps.map((s) => s.cat)) })),
    unknowns,
    tree: { topLevel: uniq(files.map((f) => f.path.split('/')[0])).slice(0, 40), docs: docFiles.slice(0, 20).map((f) => f.path) },
  };
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === 'object') { if (typeof o.path === 'string' && ('start' in o || Object.keys(o).length <= 4) && !('method' in o)) fixRef(o); Object.values(o).forEach(walk); }
  })(result);
  const prov = stampProvenance(result);
  if (prov.unresolved.length) throw new Error(`${prov.unresolved.length} observed finding(s) have neither a ref nor a classifiable source, e.g. ${prov.unresolved[0].path}: “${prov.unresolved[0].text}”. Add a rule to scanner/lib/provenance.mjs (with a test) or cite a ref.`);
  result._validation = { readPaths: [...contents.keys()], tree: [...pathSet] };
  return result;
}
