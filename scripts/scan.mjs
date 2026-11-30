#!/usr/bin/env node
// Repo Atlas scanner CLI.  Usage:
//   node scripts/scan.mjs [--user knarayanareddy] [--count 10] [--only a,b,c] [--auto] [--offline] [--out src/data/atlas.json]
//
// 1. Discover accessible repositories (GitHub REST API; uses GITHUB_TOKEN / GH_TOKEN / `gh auth token` if present).
// 2. Select repositories (config/selection.json, topped up automatically if some aren't accessible).
// 3. Inspect each read-only via a partial git clone + static file reads (scanner/lib/*).
// 4. Write the result as JSON that the React app bundles. Nothing in analysed repos is executed or modified.
//
// The token is used only server-side here, passed to git via environment variables, never printed or written.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openRepo } from '../scanner/lib/source.mjs';
import { analyzeRepo, SCHEMA_VERSION } from '../scanner/lib/analyze.mjs';
import { criteriaCatalog } from '../scanner/lib/criteria.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const USER = opt('user', 'knarayanareddy');
const COUNT = Number(opt('count', '10'));
const OUT = path.resolve(ROOT, opt('out', 'src/data/atlas.json'));
const CACHE = path.join(ROOT, 'scanner/cache/repos.json');
const log = (...a) => console.error('[atlas]', ...a);

function findToken() {
  const t = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (t) return { token: t, from: 'environment variable' };
  const r = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', timeout: 5000 });
  if (r.status === 0 && r.stdout.trim()) return { token: r.stdout.trim(), from: 'gh CLI' };
  return { token: null, from: null };
}

const trim = (r) => ({ name: r.name, full_name: r.full_name, owner: { login: r.owner?.login }, private: r.private, fork: r.fork, archived: r.archived, description: r.description, language: r.language, size: r.size, pushed_at: r.pushed_at, created_at: r.created_at, stargazers_count: r.stargazers_count, html_url: r.html_url, homepage: r.homepage || null, topics: r.topics || [], license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : null, default_branch: r.default_branch });

async function discover(token) {
  const limitations = [];
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'repo-atlas', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  try {
    if (flag('offline')) throw new Error('--offline requested');
    let url;
    let login = USER;
    if (token) {
      const me = await fetch('https://api.github.com/user', { headers });
      if (me.ok) login = (await me.json()).login;
    }
    if (token && login.toLowerCase() === USER.toLowerCase()) url = 'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member&sort=pushed';
    else url = `https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed`;
    const all = [];
    let remaining = null;
    for (let page = 1; page <= 10; page++) {
      const res = await fetch(`${url}&page=${page}`, { headers });
      remaining = res.headers.get('x-ratelimit-remaining');
      if (!res.ok) throw new Error(`GitHub API ${res.status}${res.status === 403 ? ' (rate limited?)' : ''}`);
      const batch = await res.json();
      all.push(...batch);
      if (batch.length < 100) break;
    }
    const repos = all.map(trim);
    const out = { fetchedAt: new Date().toISOString(), user: USER, authenticated: !!token, apiRemaining: remaining ? Number(remaining) : null, repos };
    fs.mkdirSync(path.dirname(CACHE), { recursive: true });
    fs.writeFileSync(CACHE, JSON.stringify(out));
    if (!token) limitations.push('No GitHub token was available, so only public repositories were discoverable. Private repositories (if any) were not listed or inspected.');
    return { ...out, mode: 'api', limitations };
  } catch (e) {
    log('discovery via API failed:', e.message);
    if (fs.existsSync(CACHE)) {
      const c = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
      limitations.push(`Live discovery failed (${e.message}); using the repository list cached at ${c.fetchedAt}.`);
      if (!c.authenticated) limitations.push('The cached list was fetched without a token: public repositories only.');
      return { ...c, mode: 'cache', limitations };
    }
    limitations.push(`Repository discovery failed (${e.message}) and no cache exists, so nothing could be inspected.`);
    return { fetchedAt: null, user: USER, authenticated: false, apiRemaining: null, repos: [], mode: 'none', limitations };
  }
}

function autoSelect(cands, n, exclude) {
  const pool = cands.filter((r) => !exclude.has(r.name) && r.size > 0).sort((a, b) => (a.fork - b.fork) || (b.pushed_at || '').localeCompare(a.pushed_at || ''));
  const by = new Map();
  for (const r of pool) { const k = r.language || 'no-language'; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const picks = [];
  while (picks.length < n && [...by.values()].some((a) => a.length)) {
    for (const arr of by.values()) {
      const r = arr.shift();
      if (r && picks.length < n) picks.push({ name: r.name, reason: `Auto-selected to diversify languages/sizes: ${r.language || 'no detected language'}, ${Math.round(r.size)} KB, last pushed ${r.pushed_at?.slice(0, 10)}.`, bucket: r.language || 'docs/no code' });
    }
  }
  return picks;
}


/** PR lead time = merged_at - created_at over the most recent closed+merged PRs (GitHub API; verified derivable). */
async function prLeadTime(owner, name, token) {
  try {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'repo-atlas', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const res = await fetch(`https://api.github.com/repos/${owner}/${name}/pulls?state=closed&per_page=100&sort=updated&direction=desc`, { headers });
    if (!res.ok) return { state: 'unknown', reason: `GitHub API answered ${res.status}${res.status === 403 ? ' (rate limited?)' : ''}; lead time not computed.` };
    const prs = (await res.json()).filter((p) => p.merged_at && p.created_at);
    if (!prs.length) return { state: 'unknown', reason: 'No merged pull requests: this repository merges without PRs, so lead time cannot be measured.' };
    const hrs = prs.map((p) => (new Date(p.merged_at) - new Date(p.created_at)) / 3600000).sort((a, b) => a - b);
    const q = (f) => Math.round(hrs[Math.min(hrs.length - 1, Math.floor(hrs.length * f))] * 10) / 10;
    return { state: 'observed', source: 'github-metadata', prs: prs.length, medianHours: q(0.5), p90Hours: q(0.9), note: 'created_at to merged_at of the most recent merged PRs. This is PR lead time, not commit-to-production lead time.' };
  } catch (e) {
    return { state: 'unknown', reason: `GitHub API unreachable (${e.message}); lead time not computed.` };
  }
}

async function main() {
  const { token, from } = findToken();
  log(token ? `GitHub token found (${from}); it stays server-side.` : 'No GitHub token found: public repositories only.');
  const disc = await discover(token);
  const repos = disc.repos;
  log(`discovered ${repos.length} repositories (${disc.mode})`);
  const byName = new Map(repos.map((r) => [r.name, r]));

  let picks = [];
  let method = 'curated';
  const cfgPath = path.join(ROOT, 'config/selection.json');
  const only = opt('only', null);
  if (only) {
    // --only restricts WHICH repos are scanned; reasons/buckets still come from config/selection.json
    // (written before scanning) so selection cannot be reverse-engineered from results.
    const pre = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : [];
    const preBy = new Map(pre.map((p) => [p.name, p]));
    picks = only.split(',').map((n) => n.trim()).map((n) => preBy.get(n) || { name: n, reason: 'Selected via --only (no pre-written reason in config/selection.json).', bucket: byName.get(n)?.language || '' });
  }
  else if (!flag('auto') && fs.existsSync(cfgPath)) picks = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  else method = 'auto';
  const missing = picks.filter((p) => !byName.has(p.name));
  picks = picks.filter((p) => byName.has(p.name));
  if (missing.length) disc.limitations.push(`Configured repositories not accessible/discovered and skipped: ${missing.map((m) => m.name).join(', ')}.`);
  if (picks.length < COUNT && !only) {
    const extra = autoSelect(repos, COUNT - picks.length, new Set(picks.map((p) => p.name)));
    if (extra.length) method = picks.length ? 'curated + auto top-up' : 'auto';
    picks.push(...extra);
  }
  picks = picks.slice(0, Math.max(COUNT, only ? picks.length : 0));
  if (repos.length && repos.length < COUNT) disc.limitations.push(`Only ${repos.length} repositories are accessible (fewer than ${COUNT}).`);

  const results = [];
  const failures = [];
  let invalidRefs = 0, totalRefs = 0;
  for (const p of picks) {
    const meta = byName.get(p.name);
    const owner = meta.owner?.login || USER;
    log(`scanning ${owner}/${meta.name} …`);
    const t0 = Date.now();
    const src = openRepo({ owner, name: meta.name, token, depth: Number(opt('depth', '200')) });
    if (!src.ok) { failures.push({ name: meta.name, error: src.error }); log('  failed:', src.error); continue; }
    try {
      const a = analyzeRepo(meta, src);
      const tree = new Set(a._validation.tree);
      (function walk(o) {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === 'object') {
          if (typeof o.path === 'string' && !('method' in o) && !('mod' in o) && !('lines' in o)) { totalRefs++; if (!tree.has(o.path)) invalidRefs++; }
          Object.values(o).forEach(walk);
        }
      })({ s: a.summary, st: a.stage, r: a.readiness, a: a.architecture, d: a.delivery, e: a.endpoints, c4: a.c4, p: a.pathway, sc: a.scorecard });
      delete a._validation;
      a.dora.leadTime = await prLeadTime(owner, meta.name, token);
      a.selection = { reason: p.reason, bucket: p.bucket || null };
      results.push(a);
      log(`  ${a.stage.value} (${a.stage.confidence}) · ${a.kind.primary} · ${a.architecture.nodes.length} nodes/${a.architecture.edges.length} edges · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (e) {
      failures.push({ name: meta.name, error: `analysis error: ${e.message}` });
      log('  analysis error:', e.stack);
    } finally { src.close(); }
  }

  const floorplan = fs.existsSync(path.join(ROOT, 'config/floorplan.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'config/floorplan.json'), 'utf8')) : null;
  const selectedNames = new Set(results.map((r) => r.name));
  const atlas = {
    schema: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    tool: { name: 'repo-atlas', version: '0.2.0' },
    profile: { user: USER, url: `https://github.com/${USER}?tab=repositories` },
    discovery: {
      mode: disc.mode, authenticated: !!disc.authenticated, fetchedAt: disc.fetchedAt, apiRemaining: disc.apiRemaining,
      total: repos.length, owned: repos.filter((r) => !r.fork).length, forks: repos.filter((r) => r.fork).length, private: repos.filter((r) => r.private).length, archived: repos.filter((r) => r.archived).length,
      limitations: disc.limitations,
    },
    selection: { target: COUNT, method, count: results.length, failures },
    evidenceCheck: { refs: totalRefs, invalid: invalidRefs },
    floorplan,
    criteria: criteriaCatalog(),
    catalog: repos.map((r) => ({ name: r.name, description: r.description, language: r.language, sizeKB: r.size, pushedAt: r.pushed_at, fork: r.fork, private: r.private, archived: r.archived, stars: r.stargazers_count, url: r.html_url, selected: selectedNames.has(r.name) })),
    repos: results,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(atlas));
  log(`wrote ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB): ${results.length} analysed, ${failures.length} failed, ${invalidRefs}/${totalRefs} invalid refs`);
  if (disc.limitations.length) log('limitations:\n  - ' + disc.limitations.join('\n  - '));
  if (results.some((r) => r.private)) log('NOTE: output contains private-repository analysis. Do not publish it.');
}
main().catch((e) => { console.error(e); process.exit(1); });
