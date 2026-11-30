// Criteria layer: static detectors + instruments -> per-repository pathway to production.
//
// Shape follows saaf-tripwire: a manifest of {id, title, check} where check is exactly one of
//   {rule: ID} | {test: node} | {command: "..."}   and a verdict
//   {tool, version, agent, commit, criteria[], summary{total,pass,fail,error}, verdict}  with NO timestamp.
//
// TRUST MODEL (same as tripwire's): `rule` checks only read the tree. This scanner never executes `test` or
// `command` checks – it refuses them exactly as tripwire does without --allow-exec, so they report `error`
// ("execution disabled") in the verdict. A pathway item may RECOMMEND such a check for the repository's own CI.
//
// The TW-* detectors below are re-implementations by pattern of saaf-tripwire rules, NOT its code. They are
// approximations and say so in the output; for the authoritative answer run saaf-tripwire's own `rule` checks (read-only).
import { posix as pp } from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from './parse.mjs';
import { ref, findLines, clip, plural, uniq } from './util.mjs';
import { AUTH_LIBS, SECURITY_CI } from './catalog.mjs';
import { buildScorecard } from './enrich.mjs';

const here = pp.dirname(fileURLToPath(import.meta.url).replace(/\\/g, '/'));
export const TRIPWIRE = JSON.parse(fs.readFileSync(`${here}/tripwire-rules.json`, 'utf8'));
export const OSPS = JSON.parse(fs.readFileSync(`${here}/osps-controls.json`, 'utf8'));
export const PATHWAY_SCHEMA = 1;
export const TOOL = { name: 'repo-atlas', version: '0.2.0' };

export const STAGE_ORDER = ['spec only', 'scaffold', 'prototype', 'pilot/beta', 'deployed/in use'];
const EFFORT_RANK = { trivial: 0, small: 1, medium: 2, large: 3 };
const blockRank = (b) => (b == null ? 99 : STAGE_ORDER.indexOf(b));
const ruleMeta = (id) => TRIPWIRE.rules.find((r) => r.id === id);
const osps = (id) => OSPS.controls.find((c) => c.id === id);

// Which readiness dimension a facet feeds, so each dimension can name what blocks it.
export const FACET_DIM = { security: 'security', 'supply-chain': 'security', 'client-side': 'security', 'web-protocol': 'security', 'data-isolation': 'security', 'resource-exhaustion': 'operations', 'ai-and-llm': 'security', ui: 'functionality', ux: 'functionality', accessibility: 'functionality', performance: 'operations', 'api-design': 'functionality', 'language-idiom': 'functionality', 'project-hygiene': 'documentation', documentation: 'documentation', delivery: 'buildDeploy' };

const TITLES = {
  'no-committed-credentials': 'Remove committed credentials and rotate them', 'pin-actions-to-sha': 'Pin third-party GitHub Actions to a commit SHA', 'harden-workflow-permissions': 'Tighten GitHub workflow permissions',
  'pin-dependencies': 'Lock and pin dependencies', 'keep-secrets-server-side': 'Keep API keys out of browser code', 'escape-html-output': 'Stop writing unescaped data into HTML', 'neutralise-csv-formulas': 'Neutralise formulas in CSV export',
  'confine-file-paths': 'Confine file access to a base directory', 'authenticate-or-bind-loopback': 'Authenticate the server or bind to loopback', 'restrict-cors-origins': 'Replace wildcard CORS with an allow-list',
  'protect-destructive-routes': 'Require auth on destructive and LLM-spending routes', 'block-ssrf': 'Stop fetching caller-controlled URLs',
  'add-license': 'Add a LICENSE file', 'add-security-contact': 'Publish a private security contact', 'remove-binary-artifacts': 'Remove committed binary artifacts', 'add-tests': 'Add tests for the main flow',
  'run-tests-in-ci': 'Run the tests in CI', 'add-ci-workflow': 'Add a CI workflow that runs checks', 'enable-dependency-updates': 'Enable automated dependency updates', 'add-readme-run-instructions': 'Document how to install, run and test',
  'a11y-html-lang': 'Declare the page language', 'ux-viewport-meta': 'Add a viewport meta tag', 'a11y-zoom-disabled': 'Allow pinch zoom', 'ux-page-title': 'Give the page a real title', 'a11y-img-alt': 'Add alt text to images',
  'a11y-lint-plugin': 'Turn on the jsx-a11y lint rules', 'run-axe': 'Run axe-core on the built app', 'run-lighthouse': 'Run Lighthouse on the built app', 'kotlin-detekt': 'Add detekt to the Gradle build', 'python-ruff': 'Add Ruff configuration', 'api-spectral': 'Lint the OpenAPI document with Spectral',
};
const SEV_BLOCK = { critical: 'pilot/beta', high: 'pilot/beta', medium: 'deployed/in use', low: null };

// ---------------------------------------------------------------------------------------------
const isWebFile = (p) => /\.(html|jsx|tsx|vue|svelte|js|ts)$/.test(p);
const stripComment = (l) => l.replace(/^\s*(\/\/|#|\*|\/\*).*$/, '');
function scan(contents, paths, rx, { max = 12, skip } = {}) {
  const out = [];
  for (const p of paths) {
    const t = contents.get(p);
    if (typeof t !== 'string') continue;
    const ls = t.split(/\r?\n/);
    for (let i = 0; i < ls.length && out.length < max; i++) {
      const l = stripComment(ls[i]);
      const m = l ? rx.exec(l) : null;
      if (m && !(skip && skip.test(l))) { const a = Math.max(0, m.index - 20); out.push({ path: p, line: i + 1, text: (a ? '…' : '') + clip(l.slice(a).trim(), 90) }); }
    }
    if (out.length >= max) break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
export function buildPathway(c) {
  const { name, stage, pathSet, contents, manifests, workflows, endpoints, hasCode, code, testFiles, readSrc, deps, meta, history, files } = c;
  const srcPaths = readSrc; // only source files that were actually read
  const readCode = srcPaths.filter((p) => P_isSrc(p));
  const webPaths = [...contents.keys()].filter((p) => isWebFile(p) && !/(^|\/)(node_modules|dist|build)\//.test(p));
  const hasDep = (...names) => names.some((n) => deps.has(n.toLowerCase()) || (n.endsWith('/') && [...deps.keys()].some((k) => k.startsWith(n))));
  const authDeps = AUTH_LIBS.filter((a) => a !== 'cors' && a !== 'helmet' && hasDep(a));
  const authMarkers = authDeps.length > 0 || scan(contents, readCode, /\bAuthorization\b|\bauthenticate\b|login_required|Depends\([^)]*(auth|token|user)|getServerSession|jwt\.verify|requireAuth|isAuthenticated|\bbearer\b|\bapi[_-]?key\b.*(header|check|verify)/i, { max: 1 }).length > 0;
  const isServer = endpoints.length > 0 || hasDep('express', 'fastify', 'koa', 'hono', 'next', 'flask', 'fastapi', 'django', 'aiohttp', 'github.com/gin-gonic/gin', 'github.com/labstack/echo/', 'actix-web', 'axum', 'rocket', 'spring-boot-starter-web', 'ktor-server-core');
  const htmlPages = [...pathSet].filter((p) => /(^|\/)index\.html$/.test(p) && p.split('/').length <= 3 && contents.has(p));
  const isWebUi = htmlPages.length > 0 || hasDep('react', 'react-dom', 'vue', 'svelte', 'next', 'preact', 'solid-js', '@angular/core');
  const hasReact = hasDep('react', 'preact', 'next');
  // Browser code: view files that are not server-only; in a Next app only files marked 'use client'; in a pure SPA also plain src/*.ts.
  const spaOnly = !hasDep('next', 'nuxt', 'express', 'fastify', 'koa', 'hono', 'flask', 'fastapi', 'django') && endpoints.length === 0;
  const browserPaths = [...contents.keys()].filter((p) => {
    if (/(^|\/)(node_modules|dist|build|api|server|scripts?|workers?|db|lib\/server)\//.test(p) || /(^|\/)(server|route|middleware)\.[jt]s$/.test(p)) return false;
    const t = contents.get(p) || '';
    if (/['"]use server['"]/.test(t)) return false;
    if (/\.html$/.test(p)) return true;
    if (hasDep('next') && /\.(jsx|tsx|js|ts)$/.test(p)) return /^\s*['"]use client['"]/m.test(t);
    if (/\.(jsx|tsx|vue|svelte)$/.test(p)) return true;
    return spaOnly && /(^|\/)src\/.*\.(js|ts)$/.test(p);
  });
  const hasLLM = hasDep('openai', '@anthropic-ai/sdk', 'anthropic', '@google/generative-ai', '@google/genai', 'google-generativeai', 'google-genai', 'ollama', 'groq', 'mistralai', 'cohere', '@huggingface/inference') || scan(contents, readCode, /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|openrouter\.ai/i, { max: 1 }).length > 0;
  const isPython = code.some((f) => f.path.endsWith('.py'));
  const isKotlin = code.some((f) => /\.kts?$/.test(f.path)) || [...pathSet].some((p) => /(^|\/)build\.gradle(\.kts)?$/.test(p));
  const pyCount = code.filter((f) => f.path.endsWith('.py')).length;

  const results = []; // per-criterion: {id, title, check, applicable, status, detail, hits, rule}
  const notApplicable = [];
  const items = [];
  const cannot = [];

  const addRule = (rid, cid, applicable, why, hits, passDetail) => {
    const r = ruleMeta(rid);
    if (!applicable) { notApplicable.push({ id: rid, reason: why }); return null; }
    const status = hits.length ? 'fail' : 'pass';
    results.push({ id: cid, title: r.title, check: { rule: rid }, status, detail: hits.length ? `${plural(hits.length, 'match', 'matches')}: ${hits.slice(0, 2).map((h) => `${h.path}${h.line ? ':' + h.line : ''}`).join(', ')}` : passDetail });
    return r;
  };
  const sampleNote = `${readCode.length} of ${code.length} source files were read`;
  const refsOf = (hits) => hits.slice(0, 8).map((h) => ref(h.path, h.line, 0, h.text ? clip(h.text, 60) : undefined));

  // ---- helper to push a pathway item -----------------------------------------------------------
  const push = (it) => {
    const missing = ['id', 'facet', 'instrument', 'check', 'finding', 'evidence', 'why', 'change', 'verify', 'effort'].filter((k) => !it[k] || (typeof it[k] === 'string' && !it[k].trim()));
    if (missing.length) throw new Error(`pathway item ${it.id} is missing ${missing.join(', ')}`);
    items.push({ blocking: null, status: 'open', dimension: FACET_DIM[it.facet], severity: 'low', criterion: null, title: TITLES[it.id] || it.id, ...it, id: `${name}/${it.id}` });
  };
  const ruleItem = (rid, cid, slug, hits, o) => {
    const r = ruleMeta(rid);
    push({ id: slug, facet: o.facet, instrument: rid, check: { rule: rid }, criterion: cid, severity: r.severity, blocking: SEV_BLOCK[r.severity], confidence: o.confidence || 'medium',
      finding: { kind: 'observed', text: o.finding, confidence: o.confidence || 'medium' }, evidence: { refs: refsOf(hits) }, why: o.why || r.why, change: o.change, verify: o.verify || `python -m tripwire criteria --file .tripwire/criteria.yml  # criterion “${cid}” must report pass`, effort: o.effort, note: `Detected by repo-atlas’s pattern port of ${rid} (${r.title}); the authoritative result is saaf-tripwire’s own read-only \`rule\` check. ${o.note || ''}`.trim() });
  };

  // =============================================================================================
  // saaf-tripwire rule ports
  // =============================================================================================
  // TW-SEC1 -----------------------------------------------------------------------------------
  {
    const hits = [];
    for (const [p, t] of contents) { if (/\.(lock|svg)$|package-lock\.json$|\.example$|\.sample$/.test(p)) continue; for (const h of P.secretHits(t)) if (hits.length < 8) hits.push({ path: p, line: h.line, text: h.type }); }
    for (const f of files) if (/(^|\/)\.env(\.(?!example$|sample$|template$|dist$)[\w.-]+)?$|(^|\/)(id_rsa|id_ed25519)$|\.(pem|p12|pfx|keystore|jks)$|(^|\/)(serviceAccount[\w-]*|credentials)\.json$/i.test(f.path)) hits.push({ path: f.path, line: 0, text: 'credential-named file is tracked' });
    if (addRule('TW-SEC1', 'no-credentials', true, '', hits, `No secret-shaped strings in ${contents.size} files read and no credential-named file in the tree. Git history beyond the inspected window was not scanned.`) && hits.length) {
      ruleItem('TW-SEC1', 'no-credentials', 'no-committed-credentials', hits, { facet: 'security', confidence: 'high',
        finding: `${plural(hits.length, 'credential-shaped string or credential-named file', 'credential-shaped strings or credential-named files')} found (${uniq(hits.map((h) => h.text)).slice(0, 3).join('; ')}). Values are never stored in the atlas.`,
        change: `Revoke and rotate every credential at ${uniq(hits.map((h) => h.path)).slice(0, 3).join(', ')}, remove the file/literal, read it from an environment variable, add the path to .gitignore, and purge it from history (git filter-repo).`, effort: 'small' });
    }
  }
  // TW-CI1 / CI2 --------------------------------------------------------------------------------
  const wfTexts = workflows.map((w) => ({ path: w.path, text: contents.get(w.path) || '' }));
  {
    const hits = [];
    for (const w of wfTexts) w.text.split('\n').forEach((l, i) => {
      const m = /^\s*(?:-\s*)?uses:\s*['"]?([^\s'"#]+)/.exec(l);
      if (!m || m[1].startsWith('./')) return;
      const u = m[1];
      if (u.startsWith('docker://')) { if (!u.includes('@sha256:')) hits.push({ path: w.path, line: i + 1, text: u }); return; }
      if (!u.includes('@')) return;
      const [nm, ver] = [u.slice(0, u.lastIndexOf('@')), u.slice(u.lastIndexOf('@') + 1)];
      if (/^[0-9a-f]{40}$/.test(ver)) return;
      if (['actions', 'github'].includes(nm.split('/')[0].toLowerCase())) return;
      hits.push({ path: w.path, line: i + 1, text: u });
    });
    if (addRule('TW-CI1', 'actions-pinned', wfTexts.length > 0, 'no GitHub workflow files in the tree', hits, `Every third-party action in ${plural(wfTexts.length, 'workflow')} is pinned to a full SHA.`) && hits.length) {
      ruleItem('TW-CI1', 'actions-pinned', 'pin-actions-to-sha', hits, { facet: 'supply-chain', confidence: 'high', finding: `${plural(hits.length, 'third-party action reference')} use a mutable tag or branch: ${uniq(hits.map((h) => h.text)).slice(0, 4).join(', ')}.`,
        change: `In ${uniq(hits.map((h) => h.path)).join(', ')}, replace each mutable ref with the full 40-character commit SHA of the release you trust, keeping the tag in a trailing comment.`, effort: 'trivial' });
    }
  }
  const wfIssues = [];
  {
    for (const w of wfTexts) {
      const ls = w.text.split('\n');
      let runIndent = -1;
      ls.forEach((l, i) => {
        const ind = /^(\s*)/.exec(l)[1].length;
        if (runIndent >= 0 && l.trim() && ind <= runIndent) runIndent = -1;
        const rm = /^(\s*)(?:-\s*)?run:\s*(.*)$/.exec(l);
        if (rm) { runIndent = rm[1].length; if (/\$\{\{\s*(github\.(head_ref)|github\.event\.[\w.\[\]*-]*(title|body|head_ref|head\.ref|message|email|name|label)\b)/.test(rm[2])) wfIssues.push({ path: w.path, line: i + 1, text: 'untrusted event field expanded inside run:', kind: 'injection' }); return; }
        if (runIndent >= 0 && ind > runIndent && /\$\{\{\s*(github\.head_ref|github\.event\.[\w.\[\]*-]*(title|body|head_ref|head\.ref|message|email|label)\b)/.test(l)) wfIssues.push({ path: w.path, line: i + 1, text: 'untrusted event field expanded inside run:', kind: 'injection' });
      });
      if (/pull_request_target/.test(w.text) && /ref:\s*\$\{\{\s*github\.event\.pull_request\.head/.test(w.text)) wfIssues.push({ path: w.path, line: findLines(w.text, /pull_request_target/, 1)[0]?.line || 1, text: 'pull_request_target checks out the PR head', kind: 'pr-target' });
      const wa = findLines(w.text, /^\s*permissions:\s*write-all/, 1)[0];
      if (wa) wfIssues.push({ path: w.path, line: wa.line, text: 'permissions: write-all', kind: 'write-all' });
      else if (!/^\s*permissions:/m.test(w.text)) wfIssues.push({ path: w.path, line: 1, text: 'no permissions: block (token scope falls back to the repository default, which is not visible here)', kind: 'no-perms' });
    }
    const hard = wfIssues.filter((h) => h.kind !== 'no-perms');
    const r = addRule('TW-CI2', 'workflow-safe', wfTexts.length > 0, 'no GitHub workflow files in the tree', wfIssues, `No workflow-injection pattern and every workflow declares a permissions block.`);
    if (r && wfIssues.length) {
      const sev = hard.length ? r.severity : 'low';
      push({ id: 'harden-workflow-permissions', facet: 'supply-chain', instrument: hard.length ? 'TW-CI2' : 'OSPS osps_ac_04_01', check: { rule: 'TW-CI2' }, criterion: 'workflow-safe', severity: sev, blocking: hard.length ? 'pilot/beta' : 'deployed/in use', confidence: 'high',
        finding: { kind: 'observed', text: hard.length ? `${plural(hard.length, 'workflow pattern')} can run attacker-influenced input or use an over-broad token: ${uniq(hard.map((h) => h.text)).join('; ')}.` : `${plural(wfIssues.length, 'workflow')} declare no permissions block (${uniq(wfIssues.map((h) => h.path)).slice(0, 3).join(', ')}).`, confidence: 'high' },
        evidence: { refs: refsOf(wfIssues) }, why: hard.length ? ruleMeta('TW-CI2').why : (osps('osps_ac_04_01')?.text || 'A workflow without explicit permissions inherits the repository default token scope.'),
        change: hard.length ? 'Pass event fields through env: and reference "$VAR" in the script, never ${{ }} inside run:; do not check out the PR head under pull_request_target; replace write-all with the narrowest per-job permissions.' : 'Add a top-level `permissions: contents: read` to each listed workflow and widen per job only where a step needs it.',
        verify: 'python -m tripwire criteria --file .tripwire/criteria.yml  # criterion “workflow-safe” must report pass', effort: 'trivial', dimension: 'security', note: 'Detected by repo-atlas’s pattern port of TW-CI2; the repository’s default token permission is a GitHub setting this scan cannot read.' });
    }
  }
  // TW-DEP1 ------------------------------------------------------------------------------------
  {
    const hits = [];
    const lock = (dir) => ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock'].some((l) => pathSet.has(dir ? `${dir}/${l}` : l));
    for (const [p, t] of contents) {
      if (pp.basename(p) !== 'package.json') continue;
      let j; try { j = JSON.parse(t); } catch { continue; }
      const dir = pp.dirname(p) === '.' ? '' : pp.dirname(p);
      const n = Object.keys({ ...j.dependencies, ...j.devDependencies }).length;
      if (n && !lock(dir) && !lock('')) hits.push({ path: p, line: 0, text: 'dependencies declared, no lockfile committed' });
      for (const [k, v] of Object.entries({ ...j.dependencies })) if (/^(\*|latest|)$/.test(String(v))) hits.push({ path: p, line: findLines(t, new RegExp(`"${k.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&')}"\\s*:`), 1)[0]?.line || 0, text: `${k}: “${v || ''}”` });
    }
    for (const [p, t] of contents) {
      if (!/^requirements[\w.-]*\.txt$/.test(pp.basename(p))) continue;
      const unpinned = t.split('\n').map((l, i) => ({ l: l.trim(), i })).filter((x) => x.l && !/^(#|-)/.test(x.l) && !/==|@|git\+/.test(x.l));
      if (unpinned.length && !pathSet.has('poetry.lock') && !pathSet.has('uv.lock')) hits.push({ path: p, line: unpinned[0].i + 1, text: `${plural(unpinned.length, 'requirement')} without an == pin` });
    }
    const networkFacing = isServer || [...pathSet].some((p) => /(^|\/)Dockerfile/.test(p)) || wfTexts.some((w) => /(npm (ci|install)|pip install|yarn install)/.test(w.text));
    if (addRule('TW-DEP1', 'deps-pinned', networkFacing && [...contents.keys()].some((p) => /package\.json$|requirements/.test(p)), 'not a network-facing app / no CI install, or no JS/Python manifest read', hits, 'Declared dependencies are locked or pinned.') && hits.length) {
      ruleItem('TW-DEP1', 'deps-pinned', 'pin-dependencies', hits, { facet: 'supply-chain', confidence: 'high', finding: `${plural(hits.length, 'unpinned-dependency finding')}: ${uniq(hits.map((h) => h.text)).slice(0, 3).join('; ')}.`,
        change: 'Commit the lockfile (npm install --package-lock-only, or pip-compile/uv lock) and use `npm ci` / `pip install -r` of the pinned file in CI and Docker builds; replace "*"/"latest" ranges with a caret range.', effort: 'trivial' });
    }
  }
  // TW-KEY1 ------------------------------------------------------------------------------------
  {
    const hits = scan(contents, browserPaths.concat([...contents.keys()].filter((p) => /(^|\/)\.env[\w.]*$/.test(p) && /example|sample/.test(p))), /\b(VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC|PUBLIC)_[A-Z0-9_]*(SECRET|PRIVATE|SERVICE_ROLE|API_KEY|APIKEY|ACCESS_TOKEN|_TOKEN|PASSWORD|OPENAI|ANTHROPIC|GEMINI)[A-Z0-9_]*/, { skip: /PUBLISHABLE|ANON|PUBLIC_KEY|CLIENT_ID|MAPBOX/ });
    for (const h of scan(contents, [...contents.keys()].filter((p) => /vite\.config\.[mc]?[jt]s$/.test(p)), /define\s*:|process\.env\.[A-Z_]*(API_KEY|SECRET|TOKEN)/, { max: 6 }).filter((h) => /(API_KEY|SECRET|TOKEN)/.test(h.text))) hits.push(h);
    for (const h of scan(contents, browserPaths, /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com/, { max: 4 })) hits.push({ ...h, text: 'browser code calls an LLM provider directly' });
    if (addRule('TW-KEY1', 'no-secret-in-browser', isWebUi, 'no browser-facing UI recognised', hits, `No browser-exposed secret-named variable or direct LLM call in browser code (${sampleNote}).`) && hits.length) {
      ruleItem('TW-KEY1', 'no-secret-in-browser', 'keep-secrets-server-side', hits, { facet: 'client-side', confidence: 'medium',
        finding: `${plural(hits.length, 'place')} expose a secret-named variable or call an LLM provider from browser code, so the key ships to every visitor: ${uniq(hits.map((h) => h.text)).slice(0, 2).join('; ')}.`,
        change: `Move the call behind a small server/edge function that holds the key, have the browser call that endpoint, and delete the ${'VITE_/NEXT_PUBLIC_'}-prefixed variable and any vite.config define entry for it; rotate the key.`, effort: 'medium' });
    }
  }
  // TW-OUT1 / OUT2 --------------------------------------------------------------------------------
  {
    const hits = scan(contents, browserPaths, /dangerouslySetInnerHTML\s*=\s*\{\{\s*__html\s*:\s*(?!['"`])|\.(inner|outer)HTML\s*\+?=\s*(?!['"`]\s*;?\s*$)[^;]*(\$\{|\+|[A-Za-z_])|insertAdjacentHTML\(|document\.write\(|\bv-html\b/, { skip: /DOMPurify|sanitize|escapeHtml|escapeHTML|\.innerHTML\s*=\s*(''|""|``)/ });
    if (addRule('TW-OUT1', 'html-escaped', isWebUi, 'no browser-facing UI recognised', hits, `No dynamic HTML sink found in ${plural(webPaths.length, 'web file')} read.`) && hits.length) {
      ruleItem('TW-OUT1', 'html-escaped', 'escape-html-output', hits, { facet: 'client-side', confidence: 'medium', finding: `${plural(hits.length, 'dynamic HTML sink')} (${uniq(hits.map((h) => h.text.slice(0, 40))).slice(0, 2).join(' | ')}). Whether the value is attacker-controlled is not visible to a static scan.`,
        change: 'Render values as text (textContent / JSX expressions); where HTML is genuinely required, pass it through DOMPurify.sanitize at the sink.', effort: 'small', note: 'The pattern shows a sink exists, not that untrusted data reaches it.' });
    }
    const csvFiles = [...contents.keys()].filter((p) => isWebFile(p) && /text\/csv|\.csv['"`]/.test(contents.get(p)) && /join\(\s*['"],['"]\s*\)|Papa\.unparse|csv\.writer/.test(contents.get(p)));
    const csvHits = csvFiles.filter((p) => !/\^?\[=\+\\?-@\]|neutrali[sz]e|formula|startsWith\(['"][=+@-]/i.test(contents.get(p))).map((p) => ({ path: p, line: findLines(contents.get(p), /text\/csv|\.csv/, 1)[0]?.line || 0, text: 'CSV built without formula neutralisation' }));
    if (addRule('TW-OUT2', 'csv-neutralised', csvFiles.length > 0, 'no CSV export code found in the files read', csvHits, 'CSV export code neutralises leading = + - @.') && csvHits.length) {
      ruleItem('TW-OUT2', 'csv-neutralised', 'neutralise-csv-formulas', csvHits, { facet: 'client-side', confidence: 'medium', finding: 'CSV export code builds cells without prefixing values that start with = + - or @.', change: 'Prefix any cell beginning with = + - @ (tab or CR too) with a single quote before quoting the field.', effort: 'trivial' });
    }
  }
  // TW-FS1 / NET* ------------------------------------------------------------------------------------
  {
    const hits = scan(contents, readCode, /(readFile(Sync)?|createReadStream|sendFile|unlink(Sync)?|writeFile(Sync)?|open|send_file|FileResponse)\(\s*(path\.(join|resolve)\([^)]*)?(req|request|ctx)\.(params|query|body|args|form|files)|path\.(join|resolve)\([^)]*(req|request)\.(params|query|body)|os\.walk\([^)]*followlinks\s*=\s*True/);
    if (addRule('TW-FS1', 'no-path-traversal', isServer, 'no server code recognised', hits, `No request-controlled path reaches a file API in the source read (${sampleNote}).`) && hits.length) {
      ruleItem('TW-FS1', 'no-path-traversal', 'confine-file-paths', hits, { facet: 'data-isolation', confidence: 'medium', finding: `${plural(hits.length, 'file operation')} take a path from the request: ${hits[0].text}`, change: 'Resolve the path against a fixed base directory, reject results that do not start with that base, and never pass raw request values to file APIs.', effort: 'small' });
    }
  }
  {
    const hits = scan(contents, readCode, /listen\([^)]*['"]0\.0\.0\.0['"]|\bhost\s*[=:]\s*['"]0\.0\.0\.0['"]|HOST\s*\|\|\s*['"]0\.0\.0\.0['"]|uvicorn\.run\([^)]*host\s*=\s*['"]0\.0\.0\.0['"]/);
    const failing = hits.length && !authMarkers ? hits : [];
    if (addRule('TW-NET1', 'bind-loopback-or-auth', isServer, 'no server code recognised', failing, hits.length ? 'The server binds all interfaces, but authentication markers exist in the source read.' : 'No bind-all-interfaces listener found.') && failing.length) {
      ruleItem('TW-NET1', 'bind-loopback-or-auth', 'authenticate-or-bind-loopback', failing, { facet: 'web-protocol', confidence: 'medium', finding: `The server listens on 0.0.0.0 (${failing[0].path}:${failing[0].line}) and no authentication library or check was found in ${sampleNote.toLowerCase()}.`, change: 'Bind 127.0.0.1 by default and add an auth middleware (token or session) before exposing a non-loopback address.', effort: 'small' });
    }
  }
  {
    const hits = scan(contents, readCode, /Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*['"]|\bcors\(\s*\)|origin\s*:\s*(['"]\*['"]|true)\b|allow_origins\s*=\s*\[\s*['"]\*['"]|\bCORS\(\s*app\s*\)/);
    if (addRule('TW-NET2', 'cors-restricted', isServer, 'no server code recognised', hits, 'No wildcard CORS configuration found.') && hits.length) {
      ruleItem('TW-NET2', 'cors-restricted', 'restrict-cors-origins', hits, { facet: 'web-protocol', confidence: 'high', finding: `CORS allows any origin: ${hits[0].text}`, change: 'Replace the wildcard with an explicit allow-list of the origins that need access (read from configuration).', effort: 'trivial' });
    }
  }
  {
    const llmRoute = endpoints.filter((e) => contents.has(e.file) && /\.chat\.completions|messages\.create|generateContent|generate_content|openai\.|anthropic\./i.test(contents.get(e.file)));
    const del = endpoints.filter((e) => /^(DELETE)$/i.test(e.method));
    const risky = [...del, ...llmRoute].map((e) => ({ path: e.file, line: e.line, text: `${e.method} ${e.path}${llmRoute.includes(e) ? ' (handler file calls an LLM)' : ''}` }));
    const failing = !authMarkers ? risky : [];
    if (addRule('TW-NET4', 'no-unauth-destructive-route', isServer, 'no server code recognised', failing, risky.length ? 'Destructive or LLM-spending routes exist, but authentication markers were found in the source read.' : 'No DELETE or LLM-spending route found.') && failing.length) {
      ruleItem('TW-NET4', 'no-unauth-destructive-route', 'protect-destructive-routes', failing, { facet: 'web-protocol', confidence: 'medium', finding: `${plural(failing.length, 'route')} delete data or spend an LLM key and no authentication was found: ${failing.slice(0, 2).map((h) => h.text).join('; ')}.`, change: 'Require authentication on each listed route (middleware or dependency) and rate-limit the LLM-spending ones.', effort: 'small' });
    }
  }
  {
    const hits = scan(contents, readCode, /\b(fetch|axios(\.(get|post|request))?|got|requests\.(get|post|request)|httpx\.(get|post)|urlopen|http\.Get)\(\s*(req|request|ctx)\.(query|body|params|args|form|json)\b/);
    if (addRule('TW-NET5', 'no-caller-controlled-fetch', isServer, 'no server code recognised', hits, `No outbound request built directly from request input in the source read (${sampleNote}).`) && hits.length) {
      ruleItem('TW-NET5', 'no-caller-controlled-fetch', 'block-ssrf', hits, { facet: 'web-protocol', confidence: 'medium', finding: `The server fetches a URL taken from the request: ${hits[0].text}`, change: 'Accept an identifier and map it to a fixed host allow-list; reject private/loopback addresses after DNS resolution.', effort: 'small' });
    }
  }
  const notImplemented = [
    { id: 'TW-LLM1', reason: 'Needs tripwire’s own prompt-fence analysis (taint from untrusted content into prompts); a regex port would guess.' },
    { id: 'TW-LLM2', reason: 'Needs tripwire’s own check that an LLM verdict is validated against quoted evidence.' },
    { id: 'TW-GATE1', reason: 'Fail-open detection needs control-flow reasoning about what a gate does on error.' },
    { id: 'TW-CI3', reason: 'Only meaningful for CI guards that import a same-named module from the scanned tree.' },
  ];
  if (hasLLM) cannot.push({ topic: 'LLM-safety rules TW-LLM1 and TW-LLM2', reason: 'This repository calls an LLM provider (declared dependency or provider URL). Whether untrusted content reaches a prompt unfenced, or a model verdict is accepted unchecked, needs saaf-tripwire’s own analysis, which this scanner does not port.' });

  // =============================================================================================
  // Hygiene (OpenSSF Baseline / Scorecard): file-observable controls only
  // =============================================================================================
  const substantive = hasCode && stage !== 'spec only' && stage !== 'scaffold';
  const hasFile = (re) => [...pathSet].find((p) => re.test(p));
  const licenseFile = hasFile(/^(LICENSE|LICENCE|COPYING|UNLICENSE)(\.[\w-]+)?$/i);
  const secFile = hasFile(/^(\.github\/|docs\/)?SECURITY(\.md)?$/i);
  const binaries = files.filter((f) => /\.(exe|dll|so|dylib|jar|class|apk|aab|o|a|bin|pyc|wasm)$/i.test(f.path) && !/(^|\/)(gradle-wrapper\.jar)$/.test(f.path));
  const depUpdate = hasFile(/^\.github\/dependabot\.ya?ml$|^renovate\.json5?$|^\.renovaterc/);
  const hasManifestDeps = [...contents.keys()].some((p) => /package\.json$|requirements[\w.-]*\.txt$|Cargo\.toml$|go\.mod$|pyproject\.toml$|build\.gradle(\.kts)?$/.test(p)) && deps.size > 0;

  if (!licenseFile && !meta.license) {
    push({ id: 'add-license', facet: 'project-hygiene', instrument: 'OSPS osps_le_03_01', check: { command: 'test -f LICENSE' }, severity: 'medium', blocking: 'deployed/in use', confidence: 'high',
      finding: { kind: 'tree-absence', text: 'No LICENSE, LICENCE, COPYING or UNLICENSE file at the repository root, and GitHub reports no licence.', confidence: 'high' },
      evidence: { refs: [], absent: { lookedFor: ['LICENSE', 'LICENCE', 'COPYING', 'UNLICENSE'], statement: `Looked for these at the root of ${plural(pathSet.size, 'tracked file')}; none present.` } },
      why: osps('osps_le_03_01')?.text.slice(0, 160) || 'Without a licence nobody else may legally use the code.', change: 'Add LICENSE at the repository root containing the full text of an OSI-approved licence you choose (for example MIT or Apache-2.0).', verify: 'test -f LICENSE', effort: 'trivial', dimension: 'documentation' });
  }
  if (substantive && !secFile) {
    push({ id: 'add-security-contact', facet: 'project-hygiene', instrument: 'OSPS osps_vm_02_01', check: { command: 'grep -Eqi "(@|security/advisories)" SECURITY.md' }, severity: 'low', blocking: 'deployed/in use', confidence: 'high',
      finding: { kind: 'tree-absence', text: 'No SECURITY.md (root, .github/ or docs/), so there is nowhere that tells a reporter how to contact the maintainer privately.', confidence: 'high' },
      evidence: { refs: [], absent: { lookedFor: ['SECURITY.md', '.github/SECURITY.md', 'docs/SECURITY.md'], statement: 'Looked in the three standard locations; none present.' } },
      why: osps('osps_vm_02_01')?.text || 'Security reports have no stated destination.', change: 'Add SECURITY.md with a real private contact (an email address or the GitHub “Report a vulnerability” advisory link) and the versions you will fix.', verify: 'grep -Eqi "(@|security/advisories)" SECURITY.md', effort: 'trivial', dimension: 'security' });
  }
  if (binaries.length) {
    push({ id: 'remove-binary-artifacts', facet: 'supply-chain', instrument: 'OSPS osps_qa_05_01', check: { command: "sh -c \"! git ls-files | grep -Eq '\\.(exe|dll|so|dylib|jar|class|apk|aab|o|a|pyc)$'\"" }, severity: 'medium', blocking: 'deployed/in use', confidence: 'high',
      finding: { kind: 'observed', text: `${plural(binaries.length, 'generated executable or binary artifact')} committed (e.g. ${binaries.slice(0, 3).map((b) => b.path).join(', ')}).`, confidence: 'high' },
      evidence: { refs: binaries.slice(0, 8).map((b) => ref(b.path)) }, why: osps('osps_qa_05_01')?.text || 'Committed binaries cannot be reviewed.', change: `git rm the listed files, add their patterns to .gitignore, and publish them as release assets built by CI instead.`, verify: "sh -c \"! git ls-files | grep -Eq '\\.(exe|dll|so|dylib|jar|class|apk|aab|o|a|pyc)$'\"", effort: 'small', dimension: 'security' });
  }
  const testCmd = isPython ? 'python -m pytest -q' : isKotlin ? './gradlew test' : pathSet.has('Cargo.toml') ? 'cargo test' : pathSet.has('go.mod') ? 'go test ./...' : 'npm test';
  const ciRunsTests = wfTexts.some((w) => /\b(npm (run )?test|yarn test|pnpm test|pytest|cargo test|go test|gradlew\w* (test|check|build)|mvn (test|verify)|vitest|jest)\b/.test(w.text));
  if (substantive && testFiles.length === 0 && code.length >= 3) {
    push({ id: 'add-tests', facet: 'delivery', instrument: 'scorecard:CI-Tests', check: { command: testCmd }, severity: 'high', blocking: 'pilot/beta', confidence: 'high',
      finding: { kind: 'tree-absence', text: `No test file among ${plural(code.length, 'source file')} (looked for tests/ and __tests__/ directories, *.test.* / *.spec.*, test_*.py, *_test.go/rs).`, confidence: 'high' },
      evidence: { refs: [], absent: { lookedFor: ['tests/', '__tests__/', '*.test.*', '*.spec.*', 'test_*.py', '*_test.go'], statement: `Searched all ${plural(code.length, 'source file')} paths; none match.` } },
      why: 'Without tests nothing proves the main flow still works after a change.', change: `Add tests that exercise the main entry flow (start with ${(c.entries[0] && c.entries[0].file) || 'the primary entry point'}) and make \`${testCmd}\` run them.`, verify: testCmd, effort: 'medium', dimension: 'testsCI' });
  }
  if (hasCode && code.length >= 3 && stage !== 'spec only' && stage !== 'scaffold' && (!workflows.length || (testFiles.length && !ciRunsTests))) {
    push({ id: workflows.length ? 'run-tests-in-ci' : 'add-ci-workflow', facet: 'delivery', instrument: 'OSPS osps_qa_06_01', check: { command: 'sh -c "grep -rEq \'(npm (run )?test|pytest|cargo test|go test|gradlew|vitest|jest)\' .github/workflows"' }, severity: 'medium', blocking: 'deployed/in use', confidence: 'high',
      finding: { kind: 'tree-absence', text: workflows.length ? `${plural(workflows.length, 'workflow')} found but none runs a test command, although test files exist.` : 'No .github/workflows directory, so no automated check runs on a commit or pull request.', confidence: 'high' },
      evidence: workflows.length ? { refs: workflows.slice(0, 3).map((w) => ref(w.path)) } : { refs: [], absent: { lookedFor: ['.github/workflows/*.yml'], statement: 'No workflow file in the tree.' } },
      why: osps('osps_qa_06_01')?.text || 'Nothing runs the tests before changes are accepted.', change: `Add .github/workflows/ci.yml triggered on push and pull_request that installs dependencies and runs \`${testCmd}\`${workflows.length ? ' (or add that step to an existing workflow)' : ''}.`, verify: 'sh -c "grep -rEq \'(npm (run )?test|pytest|cargo test|go test|gradlew|vitest|jest)\' .github/workflows"', effort: 'small', dimension: 'buildDeploy' });
  }
  if (hasManifestDeps && !depUpdate && substantive) {
    push({ id: 'enable-dependency-updates', facet: 'supply-chain', instrument: 'scorecard:Dependency-Update-Tool', check: { command: 'test -f .github/dependabot.yml' }, severity: 'low', blocking: null, confidence: 'high',
      finding: { kind: 'tree-absence', text: `${plural(deps.size, 'declared dependency', 'declared dependencies')} and no Dependabot or Renovate configuration.`, confidence: 'high' },
      evidence: { refs: [], absent: { lookedFor: ['.github/dependabot.yml', '.github/dependabot.yaml', 'renovate.json', 'renovate.json5', '.renovaterc'], statement: 'None present in the tree.' } },
      why: 'Known-vulnerable versions stay in place until someone notices.', change: 'Add .github/dependabot.yml with an update entry for each ecosystem in use (npm / pip / cargo / gradle / github-actions) on a weekly schedule.', verify: 'test -f .github/dependabot.yml', effort: 'trivial', dimension: 'buildDeploy' });
  }
  // README run instructions
  const readmePath = hasFile(/^readme(\.\w+)?$/i);
  const readmeText = readmePath ? contents.get(readmePath) || '' : '';
  if (hasCode && substantive) {
    if (!readmePath) {
      push({ id: 'add-readme-run-instructions', facet: 'documentation', instrument: 'OSPS osps_do_07_01', check: { command: 'grep -Eqi "(npm|yarn|pnpm|pip|cargo|go (run|build)|gradle|docker|make)" README.md' }, severity: 'medium', blocking: 'pilot/beta', confidence: 'high',
        finding: { kind: 'tree-absence', text: 'No README at the repository root.', confidence: 'high' }, evidence: { refs: [], absent: { lookedFor: ['README', 'README.md'], statement: 'No README file at the root.' } },
        why: 'A newcomer cannot tell what the project is or how to run it.', change: 'Add README.md with what the project does and the exact install, run and test commands.', verify: 'grep -Eqi "(npm|yarn|pnpm|pip|cargo|go (run|build)|gradle|docker|make)" README.md', effort: 'small', dimension: 'documentation' });
    } else if (!/\b(npm|yarn|pnpm|npx|pip|poetry|uv run|cargo|go (run|build|install)|gradle|gradlew|mvn|docker|make|python3?\s)\b/i.test(readmeText)) {
      push({ id: 'add-readme-run-instructions', facet: 'documentation', instrument: 'OSPS osps_do_07_01', check: { command: `grep -Eqi "(npm|yarn|pnpm|pip|cargo|go (run|build)|gradle|docker|make)" ${readmePath}` }, severity: 'medium', blocking: 'pilot/beta', confidence: 'medium',
        finding: { kind: 'observed', text: `${readmePath} (${readmeText.length} characters) contains no install, build or run command (no npm/pip/cargo/go/gradle/docker/make).`, confidence: 'medium' }, evidence: { refs: [ref(readmePath, 1)] },
        why: 'A reader cannot start the project from its README.', change: `Add a section to ${readmePath} with the exact commands to install, run and test the project.`, verify: `grep -Eqi "(npm|yarn|pnpm|pip|cargo|go (run|build)|gradle|docker|make)" ${readmePath}`, effort: 'trivial', dimension: 'documentation' });
    }
  }

  // =============================================================================================
  // UI / UX / accessibility: static observations + runtime instruments recorded as commands only
  // =============================================================================================
  const page = htmlPages[0];
  if (page) {
    const t = contents.get(page);
    if (!/<html[^>]*\blang\s*=/i.test(t)) {
      push({ id: 'a11y-html-lang', facet: 'accessibility', instrument: 'WCAG 3.1.1', check: { command: `grep -Eq "<html[^>]*lang=" ${page}` }, severity: 'low', blocking: null, confidence: 'high',
        finding: { kind: 'observed', text: `${page} has an <html> element without a lang attribute.`, confidence: 'high' }, evidence: { refs: [ref(page, findLines(t, /<html/i, 1)[0]?.line || 1)] },
        why: 'Screen readers cannot choose the right pronunciation (WCAG 3.1.1 Language of Page).', change: `Set <html lang="en"> (or the page language) in ${page}.`, verify: `grep -Eq "<html[^>]*lang=" ${page}`, effort: 'trivial' });
    }
    if (!/<meta[^>]*name=["']viewport["']/i.test(t)) {
      push({ id: 'ux-viewport-meta', facet: 'ux', instrument: 'checklist:Front-End-Checklist#viewport', check: { command: `grep -q 'name="viewport"' ${page}` }, severity: 'low', blocking: null, confidence: 'high',
        finding: { kind: 'observed', text: `${page} has no <meta name="viewport">, so phones render it as a zoomed-out desktop page.`, confidence: 'high' }, evidence: { refs: [ref(page, findLines(t, /<head/i, 1)[0]?.line || 1)] },
        why: 'The layout will not respond to narrow screens.', change: `Add <meta name="viewport" content="width=device-width, initial-scale=1"> inside <head> in ${page}.`, verify: `grep -q 'name="viewport"' ${page}`, effort: 'trivial' });
    } else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(t)) {
      push({ id: 'a11y-zoom-disabled', facet: 'accessibility', instrument: 'WCAG 1.4.4', check: { command: `sh -c "! grep -Eq 'user-scalable=(no|0)|maximum-scale=1' ${page}"` }, severity: 'medium', blocking: null, confidence: 'high',
        finding: { kind: 'observed', text: `The viewport meta in ${page} disables pinch zoom.`, confidence: 'high' }, evidence: { refs: [ref(page, findLines(t, /viewport/i, 1)[0]?.line || 1)] },
        why: 'Low-vision users cannot enlarge text (WCAG 1.4.4 Resize Text).', change: `Remove user-scalable=no and maximum-scale from the viewport meta in ${page}.`, verify: `sh -c "! grep -Eq 'user-scalable=(no|0)|maximum-scale=1' ${page}"`, effort: 'trivial' });
    }
    const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(t) || [])[1];
    if (title == null || /^\s*(Vite( \+ React( \+ TS)?)?|React App|Document|)\s*$/i.test(title)) {
      push({ id: 'ux-page-title', facet: 'ux', instrument: 'checklist:Front-End-Checklist#title', check: { command: `sh -c "! grep -Eq '<title>(Vite( \\+ React( \\+ TS)?)?|React App|Document|)</title>' ${page}"` }, severity: 'low', blocking: null, confidence: 'high',
        finding: { kind: 'observed', text: title == null ? `${page} has no <title>.` : `${page} still has the scaffold default title “${title.trim() || '(empty)'}”.`, confidence: 'high' }, evidence: { refs: [ref(page, findLines(t, /<title|<head/i, 1)[0]?.line || 1)] },
        why: 'Browser tabs, history and search results show a meaningless name.', change: `Set a descriptive <title> in ${page}.`, verify: `sh -c "! grep -Eq '<title>(Vite( \\+ React( \\+ TS)?)?|React App|Document|)</title>' ${page}"`, effort: 'trivial' });
    }
  }
  {
    const imgs = scan(contents, webPaths.filter((p) => /\.(html|jsx|tsx|vue|svelte)$/.test(p)), /<img\b(?![^>]*\balt\s*=)[^>]*>?/i, { max: 8 }).filter((h) => !/\{\.\.\./.test(h.text));
    if (imgs.length) {
      push({ id: 'a11y-img-alt', facet: 'accessibility', instrument: 'jsx-a11y:alt-text', check: { command: 'npx eslint . --ext .html,.jsx,.tsx --rule "jsx-a11y/alt-text: error"' }, severity: 'medium', blocking: null, confidence: 'medium',
        finding: { kind: 'observed', text: `${plural(imgs.length, '<img> element')} on a single line carry no alt attribute (pattern match; multi-line tags are not examined).`, confidence: 'medium' }, evidence: { refs: refsOf(imgs) },
        why: 'Screen-reader users get no description of the image (WCAG 1.1.1 Non-text Content).', change: 'Add a meaningful alt to each listed <img>, or alt="" when it is purely decorative.', verify: 'npx eslint . --ext .html,.jsx,.tsx --rule "jsx-a11y/alt-text: error"  # requires eslint-plugin-jsx-a11y; exits 0 when closed', effort: 'trivial' });
    }
  }
  if (isWebUi) {
    const configured = (re) => wfTexts.some((w) => re.test(w.text)) || [...contents.entries()].some(([p, t]) => /package\.json$/.test(p) && re.test(t));
    const serve = hasDep('vite') ? { cmd: 'npm run preview', url: 'http://localhost:4173/' } : hasDep('next') ? { cmd: 'npm start', url: 'http://localhost:3000/' } : { cmd: 'npx serve -l 4173 .', url: 'http://localhost:4173/' };
    if (hasReact && !hasDep('eslint-plugin-jsx-a11y')) {
      push({ id: 'a11y-lint-plugin', facet: 'accessibility', instrument: 'jsx-a11y (39 rules)', check: { command: 'npx eslint . --ext .jsx,.tsx --max-warnings 0' }, severity: 'low', blocking: null, confidence: 'high', status: 'unknown',
        finding: { kind: 'tree-absence', text: `React is a dependency but eslint-plugin-jsx-a11y is not declared in any of the ${plural([...contents.keys()].filter((p) => /package\.json$/.test(p)).length, 'package.json')} read. Whether the code has violations is unknown until the linter runs.`, confidence: 'high' },
        evidence: { refs: [], absent: { lookedFor: ['eslint-plugin-jsx-a11y in dependencies/devDependencies'], statement: 'Not declared.' } },
        why: 'Static accessibility mistakes in JSX are caught at edit time only if the plugin is on.', change: 'npm i -D eslint-plugin-jsx-a11y and extend plugin:jsx-a11y/recommended in the ESLint config; fix what it reports.', verify: 'npx eslint . --ext .jsx,.tsx --max-warnings 0', effort: 'small', dimension: 'functionality' });
    }
    if (!configured(/axe-core|@axe-core|pa11y|jest-axe|vitest-axe|cypress-axe|playwright[\s\S]{0,40}axe/i)) {
      push({ id: 'run-axe', facet: 'accessibility', instrument: 'axe-core (105 rules)', check: { command: `sh -c "${serve.cmd} & npx wait-on ${serve.url} && npx @axe-core/cli ${serve.url} --exit"` }, severity: 'medium', blocking: 'deployed/in use', confidence: 'high', status: 'unknown',
        finding: { kind: 'tree-absence', text: `No axe-core, pa11y or axe test integration found in package.json or ${plural(wfTexts.length, 'workflow')}. axe needs a rendered page, so its result is unknown.`, confidence: 'high' },
        evidence: { refs: [], absent: { lookedFor: ['axe-core', '@axe-core/*', 'pa11y', 'jest-axe', 'cypress-axe'], statement: 'Not referenced in manifests or workflows.' } },
        why: 'Contrast, labelling and ARIA problems only show in a rendered DOM, and nothing checks for them.', change: `Run axe against the built app (${serve.url}) and fix each violation it reports; then add the command to CI. RUNTIME INSTRUMENT: no result is reported here.`, verify: `sh -c "${serve.cmd} & npx wait-on ${serve.url} && npx @axe-core/cli ${serve.url} --exit"  # exits 0 when axe reports no violations`, effort: 'medium', dimension: 'functionality', note: 'Status stays unknown until someone runs it.' });
    }
    if (!configured(/lighthouse|@lhci/i)) {
      push({ id: 'run-lighthouse', facet: 'performance', instrument: 'lighthouse (performance, best-practices, SEO audits)', check: { command: `npx @lhci/cli autorun --collect.startServerCommand="${serve.cmd}" --collect.url=${serve.url} --assert.preset=lighthouse:no-pwa` }, severity: 'low', blocking: 'deployed/in use', confidence: 'high', status: 'unknown',
        finding: { kind: 'tree-absence', text: `No Lighthouse or Lighthouse CI configuration found in package.json or ${plural(wfTexts.length, 'workflow')}. It needs a browser and a running page, so its scores are unknown.`, confidence: 'high' },
        evidence: { refs: [], absent: { lookedFor: ['lighthouse', '@lhci/cli', 'lighthouserc.*'], statement: 'Not referenced in manifests or workflows.' } },
        why: 'Page weight, unused JavaScript and SEO basics are unmeasured.', change: `Run Lighthouse CI against the built app and fix the audits that fail the lighthouse:no-pwa preset; then run it in CI. RUNTIME INSTRUMENT: no score is reported here.`, verify: `npx @lhci/cli autorun --collect.startServerCommand="${serve.cmd}" --collect.url=${serve.url} --assert.preset=lighthouse:no-pwa  # exits 0 when the assertions pass`, effort: 'small', dimension: 'operations', note: 'Status stays unknown until someone runs it.' });
    }
  } else if (!hasCode) notApplicable.push({ id: 'axe-core / Lighthouse / jsx-a11y', reason: 'no UI source in the tree' });
  else notApplicable.push({ id: 'axe-core / Lighthouse / jsx-a11y', reason: 'no browser-facing UI recognised' });

  // ---- language idiom -----------------------------------------------------------------------------
  if (isKotlin && code.length) {
    const detekt = [...contents.entries()].some(([p, t]) => /build\.gradle(\.kts)?$|libs\.versions\.toml$/.test(p) && /detekt/i.test(t)) || [...pathSet].some((p) => /(^|\/)detekt[\w.-]*\.ya?ml$/.test(p));
    if (!detekt) {
      push({ id: 'kotlin-detekt', facet: 'language-idiom', instrument: 'detekt', check: { command: './gradlew detekt' }, severity: 'low', blocking: null, confidence: 'high', status: 'unknown',
        finding: { kind: 'tree-absence', text: 'Kotlin source is present and no detekt plugin or detekt.yml is configured in the Gradle files read or the tree. Whether the code has findings is unknown until detekt runs.', confidence: 'high' },
        evidence: { refs: [], absent: { lookedFor: ['detekt in build.gradle(.kts) / libs.versions.toml', 'detekt.yml'], statement: 'No match.' } },
        why: 'Idiom, complexity and potential-bug rules for Kotlin are not enforced.', change: 'Apply the io.gitlab.arturbosch.detekt Gradle plugin, add a detekt.yml (buildUponDefaultConfig), and fix what it reports.', verify: './gradlew detekt', effort: 'small', dimension: 'functionality' });
    }
  } else notApplicable.push({ id: 'detekt', reason: 'no Kotlin source' });
  if (isPython && pyCount >= 3) {
    const ruff = [...contents.entries()].some(([p, t]) => /pyproject\.toml$/.test(p) && /\[tool\.ruff/.test(t)) || [...pathSet].some((p) => /(^|\/)\.?ruff\.toml$/.test(p)) || hasDep('ruff');
    if (!ruff) {
      push({ id: 'python-ruff', facet: 'language-idiom', instrument: 'ruff', check: { command: 'ruff check .' }, severity: 'low', blocking: null, confidence: 'high', status: 'unknown',
        finding: { kind: 'tree-absence', text: `${plural(pyCount, 'Python file')} and no Ruff configuration ([tool.ruff], ruff.toml) or dependency. Whether it has findings is unknown until Ruff runs.`, confidence: 'high' },
        evidence: { refs: [], absent: { lookedFor: ['[tool.ruff] in pyproject.toml', 'ruff.toml', '.ruff.toml', 'ruff dependency'], statement: 'No match.' } },
        why: 'Pyflakes/pycodestyle-class errors and idiom problems are not caught automatically.', change: 'Add [tool.ruff] to pyproject.toml (or ruff.toml), run `ruff check . --fix`, and add it to CI.', verify: 'ruff check .', effort: 'trivial', dimension: 'functionality' });
    }
  } else notApplicable.push({ id: 'ruff', reason: 'fewer than three Python files' });
  const openapi = [...pathSet].filter((p) => /(^|\/)(openapi|swagger)[\w.-]*\.(ya?ml|json)$/i.test(p));
  if (openapi.length) {
    if (![...pathSet].some((p) => /(^|\/)\.spectral\.(ya?ml|json|js)$/.test(p))) push({ id: 'api-spectral', facet: 'api-design', instrument: 'spectral', check: { command: `npx @stoplight/spectral-cli lint ${openapi[0]} --fail-severity=error` }, severity: 'low', blocking: null, confidence: 'high', status: 'unknown',
      finding: { kind: 'tree-absence', text: `${openapi[0]} is an OpenAPI document and no .spectral ruleset exists. Lint results are unknown until Spectral runs.`, confidence: 'high' }, evidence: { refs: [ref(openapi[0])], absent: { lookedFor: ['.spectral.yaml', '.spectral.yml', '.spectral.json'], statement: 'No ruleset in the tree.' } },
      why: 'Inconsistent or invalid API descriptions reach consumers.', change: 'Add .spectral.yaml extending spectral:oas and fix what it reports.', verify: `npx @stoplight/spectral-cli lint ${openapi[0]} --fail-severity=error`, effort: 'small', dimension: 'functionality' });
  } else notApplicable.push({ id: 'spectral', reason: 'no OpenAPI document in the tree' });

  // =============================================================================================
  // Scorecard (file-observable subset + honest unknowns)
  // =============================================================================================
  const fileFact = (state, detail, refs = [], source = 'file') => ({ state, detail, refs, source });
  const wfRes = (id) => results.find((r) => r.id === id);
  const scorecard = buildScorecard({
    binaries: binaries.length ? fileFact('not-found', `${plural(binaries.length, 'binary artifact')} committed.`, binaries.slice(0, 3).map((b) => ref(b.path))) : fileFact('present', 'No committed executable or binary artifacts by extension.', [], 'tree-absence'),
    dangerous: !wfTexts.length ? fileFact('unknown', 'No workflows in the tree, so there is nothing to assess.', [], 'tree-absence') : wfIssues.some((h) => h.kind !== 'no-perms') ? fileFact('not-found', 'A dangerous workflow pattern was found.', refsOf(wfIssues.filter((h) => h.kind !== 'no-perms')).slice(0, 3)) : fileFact('present', 'No script-injection or pull_request_target-checkout pattern found.', [], 'file'),
    sbom: [...pathSet].some((p) => /(^|\/)(sbom|bom)[\w.-]*\.(json|xml)$|\.(spdx|cdx)\.json$/i.test(p)) ? fileFact('present', 'An SBOM-named file is in the tree.', [], 'file') : fileFact('not-found', 'No SBOM file in the tree (and no release assets were inspected).', [], 'tree-absence'),
    license: licenseFile ? fileFact('present', `${licenseFile} is in the tree${meta.license ? ` (GitHub: ${meta.license})` : ''}.`, [ref(licenseFile)]) : fileFact('not-found', 'No licence file at the root.', [], 'tree-absence'),
    secPolicy: secFile ? fileFact('present', `${secFile} is in the tree.`, [ref(secFile)]) : fileFact('not-found', 'No SECURITY.md in the standard locations.', [], 'tree-absence'),
    pinned: !wfTexts.length && !hasManifestDeps ? fileFact('unknown', 'No workflows or manifests to assess.', [], 'tree-absence') : (wfRes('actions-pinned')?.status === 'fail' || wfRes('deps-pinned')?.status === 'fail') ? fileFact('not-found', 'Unpinned actions or dependencies found.', []) : fileFact('present', 'No unpinned third-party action or dependency detected by the rules above.', []),
    tokenPerm: !wfTexts.length ? fileFact('unknown', 'No workflows in the tree.', [], 'tree-absence') : wfIssues.some((h) => h.kind === 'write-all' || h.kind === 'no-perms') ? fileFact('not-found', 'A workflow is write-all or declares no permissions block.', refsOf(wfIssues.filter((h) => h.kind === 'write-all' || h.kind === 'no-perms')).slice(0, 3)) : fileFact('present', 'Every workflow declares a permissions block.', []),
    depUpdate: !hasManifestDeps ? fileFact('unknown', 'No dependency manifest read.', [], 'tree-absence') : depUpdate ? fileFact('present', `${depUpdate} is in the tree.`, [ref(depUpdate)]) : fileFact('not-found', 'No Dependabot or Renovate configuration.', [], 'tree-absence'),
  }, history);

  // ---- cannot-determine -------------------------------------------------------------------------------
  cannot.push(
    { topic: 'Branch protection and required reviews (Scorecard Branch-Protection; OSPS osps_ac_03_01)', reason: 'Read only through the repository administration API, which returns 403 with this token (verified). Not guessed.' },
    { topic: 'Whether the code builds, starts, or passes its tests', reason: 'Analysed code is never executed, so no build or test result exists.' },
    { topic: 'Where, and whether, it is deployed; whether anyone uses it', reason: 'A repository holds configuration, not deployment records or usage telemetry.' },
    { topic: 'Incident history and time to restore (DORA MTTR)', reason: 'Nothing in a repository records incidents.' },
    { topic: 'Secrets in git history older than the inspected window (TW-SEC1 history mode)', reason: `Only the latest ${history.count} commits were available and only the tree at HEAD was pattern-scanned.` },
  );
  if (isWebUi) cannot.push({ topic: 'Rendered accessibility, performance and SEO (axe-core, Lighthouse)', reason: 'Both need a running page and a browser; they appear in the pathway as commands to run.' });
  if (wfTexts.length) cannot.push({ topic: 'Whether CI is green and what the repository’s default workflow token permission is', reason: 'Run results and repository settings are not in the tree.' });
  const unread = code.length - readCode.length;
  if (unread > 0) cannot.push({ topic: `Source-pattern rules over ${plural(unread, 'unread source file')}`, reason: `Sampling reads at most 150 source files; ${unread} of ${code.length} were not read, so a rule that passed covers only the files read.` });
  if (isServer) cannot.push({ topic: 'Rate limiting, input validation and auth correctness on the server', reason: 'These need a running service or a human code review (OWASP ASVS is used as a checklist, not a scan).' });
  if (!hasCode) cannot.push({ topic: 'Whether an implementation exists elsewhere', reason: 'The tree contains no source; a private or separate repository cannot be seen from here.' });

  // ---- runtime recommendations that are NOT results ------------------------------------------------------
  // ---- order: blocking rung, then effort, then id (deterministic) ----------------------------------------
  items.sort((a, b) => blockRank(a.blocking) - blockRank(b.blocking) || EFFORT_RANK[a.effort] - EFFORT_RANK[b.effort] || a.id.localeCompare(b.id));

  // ---- manifest + verdict (tripwire shape) --------------------------------------------------------------
  const criteria = [...results];
  for (const it of items) if (!('rule' in it.check) && !criteria.some((r) => r.id === it.id.split('/')[1])) criteria.push({ id: it.id.split('/')[1], title: it.title, check: it.check, status: 'error', detail: 'execution disabled: repo-atlas is read-only and never runs test/command checks (tripwire: pass --allow-exec). Recommended for the repository’s own CI.' });
  for (const r of criteria) if (!r.status) r.status = 'error';
  const manifest = { version: 1, agent: name, criteria: criteria.map(({ id, title, check }) => ({ id, title, check })) };
  const summary = { total: criteria.length, pass: criteria.filter((r) => r.status === 'pass').length, fail: criteria.filter((r) => r.status === 'fail').length, error: criteria.filter((r) => r.status === 'error').length };
  const overall = summary.error ? 'error' : summary.fail ? 'fail' : 'pass';
  const verdict = { tool: TOOL.name, version: TOOL.version, agent: name, commit: c.commit || null, criteria: criteria.map(({ id, title, check, status, detail }) => ({ id, title, check, status, detail })), summary, verdict: overall };

  // gates: what blocks each readiness dimension (the part of PRR that is a gate, not a number)
  const gates = {};
  for (const d of ['functionality', 'testsCI', 'buildDeploy', 'security', 'operations', 'documentation']) {
    const mine = items.filter((i) => i.dimension === d);
    gates[d] = { blockedBy: mine.filter((i) => i.blocking).map((i) => i.id), open: mine.map((i) => i.id) };
  }
  const nextRung = STAGE_ORDER[STAGE_ORDER.indexOf(stage) + 1] || null;
  return {
    schema: PATHWAY_SCHEMA,
    stage: stage, nextRung,
    manifest, manifestYaml: toYaml(manifest), verdict, exitCode: { pass: 0, fail: 1, error: 2 }[overall],
    items, gates, cannotDetermine: cannot,
    coverage: { evaluated: results.map((r) => r.check.rule).filter(Boolean), notApplicable, notImplemented: notImplemented.filter((n) => !(results.some((r) => r.check.rule === n.id))), sourceFiles: code.length, sourceFilesRead: readCode.length },
    scorecard,
  };
}

const P_isSrc = (p) => /\.(m?[jt]sx?|cjs|py|rs|go|kt|kts|java|rb|php|cs|swift|vue|svelte)$/.test(p);

function toYaml(m) {
  const q = (s) => (/[:#{}\[\],&*!|>'"%@`]|^\s|\s$|^$/.test(s) ? JSON.stringify(s) : s);
  const lines = ['# .tripwire/criteria.yml shape (saaf-tripwire). Rule checks only read the tree; test/command checks need --allow-exec.', `version: ${m.version}`, `agent: ${q(m.agent)}`, 'criteria:'];
  for (const c of m.criteria) {
    const [k, v] = Object.entries(c.check)[0];
    lines.push(`  - id: ${q(c.id)}`, `    title: ${q(c.title)}`, `    check: {${k}: ${JSON.stringify(v)}}`);
  }
  return lines.join('\n') + '\n';
}

export function criteriaCatalog() {
  const implemented = new Set(['TW-SEC1', 'TW-CI1', 'TW-CI2', 'TW-DEP1', 'TW-KEY1', 'TW-OUT1', 'TW-OUT2', 'TW-FS1', 'TW-NET1', 'TW-NET2', 'TW-NET4', 'TW-NET5']);
  return {
    tripwire: { source: TRIPWIRE.source, commit: TRIPWIRE.commit, version: TRIPWIRE.version, rules: TRIPWIRE.rules.map((r) => ({ id: r.id, severity: r.severity, class: r.class, title: r.title, why: r.why, seenIn: r.seen_in || [], port: implemented.has(r.id) ? 'pattern-port' : 'not-ported' })) },
    osps: { source: OSPS.source, total: OSPS.total, byLevel: { 1: OSPS.controls.filter((c) => c.level === 1).length, 2: OSPS.controls.filter((c) => c.level === 2).length, 3: OSPS.controls.filter((c) => c.level === 3).length }, used: ['osps_le_03_01', 'osps_vm_02_01', 'osps_qa_05_01', 'osps_qa_06_01', 'osps_ac_04_01', 'osps_do_07_01'] },
    instruments: [
      { facet: 'security / supply chain / web / client / data / LLM', instrument: 'saaf-tripwire', mode: 'static', use: '12 of 16 rules ported by pattern; 4 not ported (reasons per repo)' },
      { facet: 'project hygiene', instrument: 'OpenSSF Baseline (OSPS)', mode: 'static', use: '6 of 64 controls are file-observable and used; the rest need settings or release data' },
      { facet: 'supply chain', instrument: 'OpenSSF Scorecard', mode: 'static + api', use: '8 of 20 checks evaluated from files; 2 partly from git history; 10 unknown (API or admin needed)' },
      { facet: 'accessibility', instrument: 'axe-core', mode: 'runtime', use: 'pathway command only; never reported as a result' },
      { facet: 'accessibility (standard)', instrument: 'WCAG', mode: 'standard', use: 'cited as the criterion an item maps to' },
      { facet: 'UI code quality', instrument: 'eslint-plugin-jsx-a11y', mode: 'static (not run here)', use: 'pathway command; one pattern approximation (alt-text) is observed and labelled as such' },
      { facet: 'performance / SEO / best practices', instrument: 'Lighthouse', mode: 'runtime', use: 'pathway command only; never reported as a result' },
      { facet: 'Python idiom', instrument: 'Ruff', mode: 'static (not run here)', use: 'pathway command when Python source lacks a Ruff config' },
      { facet: 'Kotlin idiom', instrument: 'detekt', mode: 'static (not run here)', use: 'pathway command when Kotlin source lacks detekt' },
      { facet: 'API design', instrument: 'Spectral', mode: 'static (not run here)', use: 'only when an OpenAPI document exists' },
      { facet: 'UI / UX / DX wording', instrument: 'Front-End-Checklist', mode: 'checklist', use: 'cited for viewport and title items' },
      { facet: 'application security', instrument: 'OWASP ASVS 5.0', mode: 'checklist', use: 'not scanned: most of its 345 requirements need a running app or human review' },
    ],
    notes: ['TW-* detectors are pattern re-implementations, not saaf-tripwire code. Prefer tripwire’s own read-only rule checks for an authoritative result.', 'Semgrep rules overlap tripwire and were not used; tripwire’s rules carry provenance.', 'SLSA is not claimed at any level: provenance needs attestation data, not files.'],
  };
}
