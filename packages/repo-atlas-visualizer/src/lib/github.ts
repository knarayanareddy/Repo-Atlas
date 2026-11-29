import type { Dim, Finding, FlowEdge, FlowNode, Lane, NodeStatus, RepoData, RepoMeta, Score, WorkflowRun } from '../data/types';
import { deriveStage, stageLabel } from './readiness';

const API = 'https://api.github.com';

async function gh<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(API + path, {
    headers: {
      Accept: 'application/vnd.github+json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    if (res.status === 403 || res.status === 429) {
      const reset = res.headers.get('x-ratelimit-reset');
      const when = reset ? new Date(+reset * 1000).toLocaleTimeString() : 'later';
      throw new Error(`GitHub rate limit reached (60 requests/hour without a token). Try again after ${when}, or add a token.`);
    }
    if (res.status === 404) throw new Error('Repository not found (is it public?).');
    throw new Error(`GitHub API error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface LiveInfo {
  pushed: string;
  issues: number;
  stars: number;
  workflows: WorkflowRun[];
  totalRuns: number;
  fetchedAt: number;
}

interface ApiRun {
  name: string;
  conclusion: string | null;
  status: string;
  updated_at: string;
}

function dedupeRuns(runs: ApiRun[]): WorkflowRun[] {
  const seen = new Set<string>();
  const out: WorkflowRun[] = [];
  for (const r of runs) {
    if (seen.has(r.name)) continue;
    // skip in-progress runs: their conclusion is null
    if (!r.conclusion) continue;
    seen.add(r.name);
    out.push({ name: r.name, conclusion: r.conclusion, date: r.updated_at.slice(0, 10) });
  }
  return out;
}

export async function fetchLive(owner: string, name: string, token?: string): Promise<LiveInfo> {
  const [repo, runs] = await Promise.all([
    gh<{ pushed_at: string; open_issues_count: number; stargazers_count: number }>(`/repos/${owner}/${name}`, token),
    gh<{ total_count: number; workflow_runs: ApiRun[] }>(`/repos/${owner}/${name}/actions/runs?per_page=15`, token),
  ]);
  return {
    pushed: repo.pushed_at,
    issues: repo.open_issues_count,
    stars: repo.stargazers_count,
    workflows: dedupeRuns(runs.workflow_runs ?? []),
    totalRuns: runs.total_count ?? 0,
    fetchedAt: Date.now(),
  };
}

export function parseRepoInput(input: string): { owner: string; name: string } | null {
  const s = input.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/$/, '');
  const m = s.match(/^([A-Za-z0-9-_.]+)\/([A-Za-z0-9-_.]+)/);
  return m ? { owner: m[1], name: m[2] } : null;
}

// ─────────────────────────────────────────────────────────────
// Quick scan: build a generic floorplan + readiness from the tree
// ─────────────────────────────────────────────────────────────

interface TreeItem {
  path: string;
  type: string;
  size?: number;
}

const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|swift|rb|php|cs|cpp|c|h|scala|vue|svelte|dart|sh)$/i;
const TEST_RE = /(^|\/)(tests?|__tests__|e2e|spec|cypress|playwright)\/|\.(test|spec)\.|(^|\/)test_[^/]+\.py$|_test\.(go|py)$/i;

const LANE_RULES: [RegExp, Lane][] = [
  [/^(docs?|specs?|design|adr|rfcs?|documentation)$/i, 'spec'],
  [/^(tests?|__tests__|e2e|cypress|playwright|spec)$/i, 'quality'],
  [/^(\.github|\.circleci|\.gitlab|deploy|infra|terraform|k8s|helm|docker|ops|ci|charts)$/i, 'ship'],
  [/^(data|content|db|migrations|seeds?|datasets?|drizzle|prisma|assets|public|static|models)$/i, 'data'],
  [/^(web|apps?|frontend|client|ui|pages|components|mobile|android|ios|site|www|dashboard)$/i, 'app'],
  [/^(src|lib|server|backend|api|services?|packages?|pipeline|scripts?|tools?|core|engine|workers?|cmd|internal|pkg|bin)$/i, 'core'],
];

function titleCase(s: string) {
  return s.replace(/^\./, '').replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function quickScan(owner: string, name: string, token?: string): Promise<{ data: RepoData; meta: RepoMeta }> {
  const repo = await gh<{
    name: string;
    description: string | null;
    stargazers_count: number;
    forks_count: number;
    open_issues_count: number;
    size: number;
    created_at: string;
    pushed_at: string;
    license: { spdx_id: string } | null;
    homepage: string | null;
    has_pages: boolean;
    language: string | null;
    topics?: string[];
    default_branch: string;
  }>(`/repos/${owner}/${name}`, token);

  const [tree, runs, commits] = await Promise.all([
    gh<{ tree: TreeItem[]; truncated?: boolean }>(`/repos/${owner}/${name}/git/trees/${repo.default_branch}?recursive=1`, token),
    gh<{ total_count: number; workflow_runs: ApiRun[] }>(`/repos/${owner}/${name}/actions/runs?per_page=15`, token).catch(() => ({ total_count: 0, workflow_runs: [] as ApiRun[] })),
    gh<{ sha: string; commit: { message: string; author: { date: string } } }[]>(`/repos/${owner}/${name}/commits?per_page=6`, token).catch(() => []),
  ]);

  const files = tree.tree.filter((t) => t.type === 'blob');
  const has = (re: RegExp) => files.some((f) => re.test(f.path));
  const wfFiles = files.filter((f) => /^\.github\/workflows\//.test(f.path));
  const workflows = dedupeRuns(runs.workflow_runs ?? []);
  const failed = workflows.filter((w) => w.conclusion === 'failure').length;
  const passed = workflows.filter((w) => w.conclusion === 'success').length;
  const testFiles = files.filter((f) => TEST_RE.test(f.path)).length;
  const codeFiles = files.filter((f) => CODE_EXT.test(f.path) && !TEST_RE.test(f.path));
  const docsMd = files.filter((f) => /\.md$/i.test(f.path)).length;

  const dirsCount: Record<string, number> = {};
  const extCount: Record<string, number> = {};
  files.forEach((f) => {
    const top = f.path.includes('/') ? f.path.split('/')[0] : '(root)';
    dirsCount[top] = (dirsCount[top] || 0) + 1;
    const m = f.path.match(/\.([a-z0-9]+)$/i);
    if (m) extCount[m[1].toLowerCase()] = (extCount[m[1].toLowerCase()] || 0) + 1;
  });

  const signals = {
    testFiles,
    workflows: wfFiles.length,
    docker: has(/(^|\/)(Dockerfile|docker-compose|compose\.ya?ml)/i),
    license: has(/^LICENSE/i) || !!repo.license,
    security: has(/^SECURITY\.md$/i),
    envExample: has(/\.env\.example$|\.env\.sample$/),
    lockfile: has(/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|poetry\.lock|Pipfile\.lock|go\.sum|Gemfile\.lock)$/),
    changelog: has(/^CHANGELOG/i),
    contributing: has(/^CONTRIBUTING/i),
    dependabot: has(/^\.github\/dependabot\.ya?ml$/),
    docsMd,
  };

  const meta: RepoMeta = {
    name,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    issues: repo.open_issues_count,
    sizeKb: repo.size,
    created: repo.created_at.slice(0, 10),
    pushed: repo.pushed_at,
    license: repo.license?.spdx_id ?? null,
    homepage: repo.homepage || null,
    pages: repo.has_pages,
    language: repo.language,
    topics: repo.topics ?? [],
    branch: repo.default_branch,
    commits: null,
    ci: { total: runs.total_count ?? 0, workflows },
    anatomy: {
      files: files.length,
      dirs: Object.entries(dirsCount).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, count]) => ({ name: n, count })),
      ext: Object.entries(extCount).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([ext, count]) => ({ ext, count })),
      signals,
    },
  };

  // ── scores (capped at 3 on core/tests: only a human can award "excellent") ──
  const daysSincePush = (Date.now() - new Date(repo.pushed_at).getTime()) / 86400000;
  const scoreCore = codeFiles.length === 0 ? 0 : codeFiles.length < 8 ? 1 : codeFiles.length < 30 ? 2 : 3;
  const scoreTests = testFiles === 0 ? 0 : testFiles < 3 ? 1 : testFiles < 12 ? 2 : 3;
  const scoreCi = wfFiles.length === 0 ? 0 : failed > 0 && passed === 0 ? 1 : failed > 0 ? 2 : passed > 0 ? (wfFiles.length >= 3 ? 4 : 3) : 1;
  const secPoints = [signals.license, signals.security, signals.dependabot, signals.lockfile, signals.envExample].filter(Boolean).length;
  const scoreSec = codeFiles.length === 0 ? null : Math.min(4, Math.max(0, secPoints - (has(/(^|\/)\.env$/) ? 2 : 0)));
  const opsPoints = [signals.docker, has(/(vercel|fly|render|netlify|railway)\.(json|toml|ya?ml)$/i) || repo.has_pages, has(/^\.github\/workflows\/.*(deploy|release|publish|pages)/i), !!repo.homepage].filter(Boolean).length;
  const scoreOps = codeFiles.length === 0 ? null : Math.min(4, opsPoints);
  const docsPts = [has(/^README/i), docsMd >= 3, has(/^docs?\//i), has(/(^|\/)(SPEC|ARCHITECTURE|DESIGN)[^/]*\.md$/i), signals.changelog || signals.contributing].filter(Boolean).length;
  const scoreDocs = Math.min(4, docsPts);
  const scoreUp = daysSincePush < 14 ? 4 : daysSincePush < 45 ? 3 : daysSincePush < 120 ? 2 : daysSincePush < 365 ? 1 : 0;

  const scores: Record<Dim, Score> = {
    docs: { score: scoreDocs, evidence: [`${docsMd} markdown file(s)`, has(/^README/i) ? 'README present' : 'No README'] },
    core: { score: scoreCore, evidence: [`${codeFiles.length} source file(s) detected`, 'Heuristic: file count only. Running the code is the only real proof.'] },
    tests: { score: scoreTests, evidence: [`${testFiles} test file(s) detected`] },
    ci: { score: scoreCi, evidence: [`${wfFiles.length} workflow file(s)`, workflows.length ? `Latest: ${workflows.map((w) => `${w.name}: ${w.conclusion}`).join('; ')}` : 'No recent runs seen'] },
    security: { score: scoreSec, evidence: [`Licence: ${signals.license ? 'yes' : 'no'}`, `SECURITY.md: ${signals.security ? 'yes' : 'no'}`, `Dependabot: ${signals.dependabot ? 'yes' : 'no'}`, `Lockfile: ${signals.lockfile ? 'yes' : 'no'}`] },
    ops: { score: scoreOps, evidence: [`Docker: ${signals.docker ? 'yes' : 'no'}`, `Pages/homepage: ${repo.has_pages || repo.homepage ? 'yes' : 'no'}`] },
    upkeep: { score: scoreUp, evidence: [`Last push ${Math.round(daysSincePush)} day(s) ago`] },
  };

  // ── floorplan from top-level folders ──
  const laneOf = (dir: string, count: number, hasCode: boolean): Lane => {
    for (const [re, lane] of LANE_RULES) if (re.test(dir)) return lane;
    if (dir === '(root)') return 'spec';
    return hasCode || count > 0 ? (hasCode ? 'core' : 'data') : 'data';
  };
  const dirInfo: Record<string, { count: number; code: number; tests: number; exts: Record<string, number> }> = {};
  files.forEach((f) => {
    const top = f.path.includes('/') ? f.path.split('/')[0] : '(root)';
    const d = (dirInfo[top] ||= { count: 0, code: 0, tests: 0, exts: {} });
    d.count++;
    if (CODE_EXT.test(f.path)) d.code++;
    if (TEST_RE.test(f.path)) d.tests++;
    const m = f.path.match(/\.([a-z0-9]+)$/i);
    if (m) d.exts[m[1].toLowerCase()] = (d.exts[m[1].toLowerCase()] || 0) + 1;
  });

  const byLane: Record<Lane, { dir: string; info: (typeof dirInfo)[string] }[]> = { spec: [], external: [], data: [], core: [], app: [], quality: [], ship: [] };
  Object.entries(dirInfo).forEach(([dir, info]) => {
    if (dir === '(root)') return;
    if (dir.startsWith('.') && dir !== '.github') return;
    byLane[laneOf(dir, info.count, info.code > 0)].push({ dir, info });
  });
  (Object.keys(byLane) as Lane[]).forEach((l) => byLane[l].sort((a, b) => b.info.count - a.info.count));

  const nodes: FlowNode[] = [];
  const ciBroken = failed > 0 && passed === 0;
  const healthyBuild = testFiles > 0 && !ciBroken;
  const statusFor = (lane: Lane): NodeStatus => {
    if (lane === 'ship') return ciBroken ? 'broken' : workflows.length || repo.has_pages ? 'built' : 'partial';
    if (lane === 'spec' || lane === 'data') return 'built';
    if (lane === 'quality') return 'built';
    return healthyBuild ? 'built' : 'partial';
  };
  const coreCount = Math.min(3, byLane.core.length);
  const colBase: Record<Lane, number> = { spec: 0, external: 1, data: 1, core: 1, app: 1 + Math.max(1, coreCount), quality: 1 + Math.max(1, coreCount), ship: 2 + Math.max(1, coreCount) };

  const pushLane = (lane: Lane, list: { dir: string; info: (typeof dirInfo)[string] }[]) => {
    list.slice(0, 3).forEach((it, i) => {
      const topExt = Object.entries(it.info.exts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, c]) => `.${e}×${c}`).join(' ');
      nodes.push({
        id: `d-${it.dir}`,
        label: titleCase(it.dir),
        lane,
        col: colBase[lane] + i,
        status: statusFor(lane),
        plain: `${it.info.count} file${it.info.count === 1 ? '' : 's'} in "${it.dir}/". Purpose guessed from the folder name. Use "Ask your AI" to get the real story.`,
        tech: `${it.dir}/ — ${it.info.count} files (${it.info.code} source, ${it.info.tests} test). ${topExt}`,
        files: [`${it.dir}/`],
        gaps: lane === 'core' && it.info.tests === 0 && testFiles === 0 ? ['No tests found anywhere in the repo.'] : [],
      });
    });
    if (list.length > 3) {
      const rest = list.slice(3);
      nodes.push({
        id: `d-more-${lane}`,
        label: `+${rest.length} more folders`,
        lane,
        col: colBase[lane] + 3,
        status: 'partial',
        plain: `Other folders in this layer: ${rest.map((r) => r.dir).join(', ')}.`,
        tech: rest.map((r) => `${r.dir} (${r.info.count})`).join(', '),
        files: rest.map((r) => `${r.dir}/`),
      });
    }
  };

  // root docs
  const rootDocs = files.filter((f) => !f.path.includes('/') && /\.(md|txt)$/i.test(f.path)).map((f) => f.path);
  if (rootDocs.length) {
    nodes.push({
      id: 'root-docs',
      label: 'README & root docs',
      lane: 'spec',
      col: 0,
      status: 'built',
      plain: `Top-level documents: ${rootDocs.slice(0, 6).join(', ')}.`,
      tech: `${rootDocs.length} root document(s).`,
      files: rootDocs.slice(0, 8),
    });
  }
  (['spec', 'data', 'core', 'app', 'quality', 'ship'] as Lane[]).forEach((l) => {
    const list = byLane[l].filter((it) => !(l === 'ship' && it.dir === '.github' && wfFiles.length > 0));
    if (l === 'spec' && rootDocs.length) {
      // docs folders go in col 1 of spec lane
      list.slice(0, 2).forEach((it, i) => {
        nodes.push({ id: `d-${it.dir}`, label: titleCase(it.dir), lane: 'spec', col: 1 + i, status: 'built', plain: `${it.info.count} document(s) in "${it.dir}/".`, tech: `${it.dir}/ — ${it.info.count} files`, files: [`${it.dir}/`] });
      });
    } else pushLane(l, list);
  });
  if (wfFiles.length) {
    nodes.push({
      id: 'ci',
      label: 'GitHub Actions',
      lane: 'ship',
      col: colBase.ship + byLane.ship.filter((x) => x.dir !== '.github').slice(0, 3).length,
      status: ciBroken ? 'broken' : workflows.length ? (failed > 0 ? 'partial' : 'built') : 'partial',
      plain: workflows.length ? `Automation that runs on each change. Latest: ${workflows.map((w) => `${w.name} ${w.conclusion}`).join(', ')}.` : 'Workflow files exist but no recent runs were visible.',
      tech: `${wfFiles.length} workflow file(s): ${wfFiles.slice(0, 5).map((f) => f.path.split('/').pop()).join(', ')}`,
      files: wfFiles.slice(0, 6).map((f) => f.path),
      gaps: failed > 0 ? [`${failed} workflow(s) failing on latest run.`] : [],
    });
  }
  if (!nodes.length) {
    nodes.push({ id: 'root', label: 'Repository root', lane: 'spec', col: 0, status: 'partial', plain: 'All files are at the top level; no folder structure to map.', tech: `${files.length} files`, files: [] });
  }

  // edges: spec → core → app → quality/ship; data ↔ core
  const edges: FlowEdge[] = [];
  const ids = new Set(nodes.map((n) => n.id));
  const first = (lane: Lane) => nodes.filter((n) => n.lane === lane).sort((a, b) => a.col - b.col);
  const link = (a: FlowNode | undefined, b: FlowNode | undefined, label?: string) => {
    if (!a || !b || a.id === b.id || a.col > b.col) return;
    if (!edges.some((e) => e.from === a.id && e.to === b.id)) edges.push({ from: a.id, to: b.id, label });
  };
  const spec = first('spec');
  const core = first('core');
  const app = first('app');
  const data = first('data');
  const qual = first('quality');
  const ship = first('ship');
  for (let i = 0; i < core.length - 1; i++) link(core[i], core[i + 1]);
  for (let i = 0; i < spec.length - 1; i++) link(spec[i], spec[i + 1]);
  for (let i = 0; i < ship.length - 1; i++) link(ship[i], ship[i + 1]);
  link(spec[spec.length - 1], core[0] ?? app[0] ?? data[0], 'guides');
  link(data[0], core[0] ?? app[0], 'feeds');
  link(core[core.length - 1], app[0], 'serves');
  link(core[core.length - 1] ?? app[0], qual[0], 'checked by');
  link(qual[qual.length - 1] ?? app[app.length - 1] ?? core[core.length - 1], ship[0], 'gates');
  if (!edges.length && nodes.length > 1) for (let i = 0; i < nodes.length - 1; i++) link(nodes[i], nodes[i + 1]);
  void ids;

  // ── findings ──
  const findings: Finding[] = [];
  const add = (f: Omit<Finding, 'id'>) => findings.push({ ...f, id: `s${findings.length + 1}` });
  if (testFiles === 0 && codeFiles.length > 0) add({ severity: 'high', basis: 'observed', title: 'No tests detected', detail: `${codeFiles.length} source files and no files matching common test patterns.`, fix: `Add a test runner to ${owner}/${name} and write tests for the 3 most important user flows. Wire them into CI.` });
  if (wfFiles.length === 0 && codeFiles.length > 0) add({ severity: 'medium', basis: 'observed', title: 'No CI workflows', detail: 'Nothing builds or tests changes automatically.', fix: 'Add .github/workflows/ci.yml that installs dependencies, lints, tests and builds on every push and pull request.' });
  if (failed > 0) add({ severity: 'high', basis: 'observed', title: `${failed} workflow(s) failing on their latest run`, detail: workflows.filter((w) => w.conclusion === 'failure').map((w) => w.name).join(', '), node: 'ci', fix: 'Open the failing GitHub Actions run, identify the first failing step, reproduce it locally and fix the root cause.' });
  if (!signals.license) add({ severity: 'medium', basis: 'observed', title: 'No licence', detail: 'Others have no legal right to reuse the code.', fix: 'Add a LICENSE file (MIT or Apache-2.0 are common choices).' });
  if (has(/(^|\/)\.env$/)) add({ severity: 'high', basis: 'observed', title: '.env file is committed', detail: 'A real environment file is tracked in git. It may contain secrets.', fix: 'Remove .env from git history (git filter-repo), rotate any secrets inside, add .env to .gitignore and commit a .env.example instead.' });
  if (files.some((f) => /^node_modules\//.test(f.path))) add({ severity: 'medium', basis: 'observed', title: 'node_modules is committed', detail: 'Dependencies are tracked in git.', fix: 'Remove node_modules from git and add it to .gitignore.' });
  if (files.some((f) => /(^|\/)(id_rsa|.*\.pem|.*\.p12|.*\.keystore)$/i.test(f.path))) add({ severity: 'high', basis: 'observed', title: 'Key or certificate file committed', detail: 'File names suggest private keys or keystores are tracked.', fix: 'Confirm what these files are. If real, rotate them and purge from history.' });
  if (!signals.security && codeFiles.length > 20) add({ severity: 'low', basis: 'observed', title: 'No SECURITY.md', detail: 'No documented way to report vulnerabilities.', fix: 'Add SECURITY.md with a contact and disclosure expectations.' });
  if (signals.testFiles > 0 && passed > 0 && failed === 0) add({ severity: 'good', basis: 'observed', title: 'Tests exist and CI is green', detail: `${testFiles} test files; latest workflow runs succeeded.` });
  if (repo.has_pages) add({ severity: 'good', basis: 'observed', title: 'Published with GitHub Pages', detail: repo.homepage ?? 'Pages enabled.' });
  if (daysSincePush > 180) add({ severity: 'low', basis: 'observed', title: 'Not touched in 6+ months', detail: `Last push ${Math.round(daysSincePush)} days ago.`, fix: 'Decide whether to archive the repo or revive it; update dependencies if reviving.' });

  const stage = deriveStage(scores);
  const next: string[] = [];
  if (scoreTests < 2) next.push('Add tests for the main flows.');
  if (scoreCi < 2) next.push('Add CI that builds and tests every change.');
  if ((scoreOps ?? 0) < 2) next.push('Define how it ships: Docker, Pages, or a hosting config.');
  if (!signals.license) next.push('Add a LICENSE.');
  if (!next.length) next.push('Run a real end-to-end check, then raise the scores manually in a curated entry.');

  const data2: RepoData = {
    id: `scan-${owner}-${name}`.toLowerCase(),
    name,
    owner,
    kind: `Auto-scanned · ${repo.language ?? 'mixed'}`,
    tagline: repo.description || 'Auto-scanned repository.',
    summary: `Quick scan of ${owner}/${name}: ${files.length} files, ${codeFiles.length} source, ${testFiles} test, ${wfFiles.length} workflow. The map is built from folder names and the scores from simple signals, so treat it as a first pass. It is Stage "${stageLabel(stage)}" under the same gates as the curated repos.`,
    nodes,
    edges,
    flows: [],
    scores,
    findings,
    commits: commits.map((c) => ({ date: c.commit.author.date.slice(0, 10), sha: c.sha.slice(0, 7), msg: c.commit.message.split('\n')[0], touches: [] })),
    next,
    verdict: 'Auto-generated from repository signals. Cheap and fast, but it cannot tell whether the code works. Core and test scores are capped at 3 for that reason.',
  };
  return { data: data2, meta };
}
