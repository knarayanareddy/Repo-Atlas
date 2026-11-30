import { useState } from 'react';
import { atlas } from '../lib/atlas';
import { Card, SectionTitle } from '../components/ui';

// Ported idea from the workflow-visualizer's QuickScan (map any public repo in the browser), narrowed to what the
// evidence rules allow: a TREE-ONLY snapshot. It reads the file list and the latest commit from GitHub's public API
// (two requests, no token is ever requested or stored) and reports only what is visible there. It does not draw a
// workflow map (that needs file contents) and it says how to get the full atlas.
interface Tree { path: string; type: string; size?: number }
interface Snap { owner: string; name: string; sha: string; truncated: boolean; branch: string; files: Tree[]; desc: string | null; lang: string | null; license: string | null; pushed: string }

const parse = (s: string) => {
  const t = s.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/$/, '');
  const m = t.match(/^([A-Za-z0-9-_.]+)\/([A-Za-z0-9-_.]+)/);
  return m ? { owner: m[1], name: m[2] } : null;
};
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|swift|rb|php|cs|cpp|c|h|vue|svelte|dart|sh)$/i;
const TEST = /(^|\/)(tests?|__tests__|e2e|cypress|playwright)\/|\.(test|spec)\.|(^|\/)test_[^/]+\.py$|_test\.(go|py|rs)$/i;

async function snapshot(owner: string, name: string): Promise<Snap> {
  const r = await fetch(`https://api.github.com/repos/${owner}/${name}`, { headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 404) throw new Error('Not found, or the repository is private (this page only reads public repositories).');
  if (r.status === 403) throw new Error('GitHub’s unauthenticated rate limit (60 requests per hour) is exhausted. Try again later, or run the scanner locally.');
  if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
  const m = await r.json();
  const t = await fetch(`https://api.github.com/repos/${owner}/${name}/git/trees/${m.default_branch}?recursive=1`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!t.ok) throw new Error(`Could not read the file tree (${t.status}).`);
  const tj = await t.json();
  return { owner, name, sha: tj.sha, truncated: !!tj.truncated, branch: m.default_branch, files: (tj.tree as Tree[]).filter((x) => x.type === 'blob'), desc: m.description, lang: m.language, license: m.license?.spdx_id && m.license.spdx_id !== 'NOASSERTION' ? m.license.spdx_id : null, pushed: m.pushed_at };
}

export function QuickScan() {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const run = async (raw: string) => {
    const p = parse(raw);
    if (!p) { setErr('Enter owner/name or paste a GitHub URL.'); return; }
    setErr(null); setBusy(true);
    try { setSnap(await snapshot(p.owner, p.name)); } catch (e) { setSnap(null); setErr((e as Error).message); } finally { setBusy(false); }
  };
  const others = atlas.catalog.filter((c) => !c.selected && !c.fork).slice(0, 5);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Quick scan: any public repository, tree only</h1>
        <p className="mt-1 text-sm text-slate-700">Reads the file list and latest commit from GitHub’s public API and reports only what is visible there. It does <b>not</b> read file contents, draw a workflow map, or assign a stage; for that, run the scanner. No token is asked for or stored.</p>
      </div>
      <Card className="p-4">
        <form onSubmit={(e) => { e.preventDefault(); void run(input); }} className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="qs">Repository</label>
          <input id="qs" value={input} onChange={(e) => setInput(e.target.value)} placeholder="owner/name or https://github.com/owner/name" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-400" />
          <button disabled={busy || !input.trim()} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Reading…' : 'Scan tree'}</button>
        </form>
        {others.length > 0 && <p className="mt-2 text-xs text-slate-600">Try one that is not in the atlas: {others.map((o) => <button key={o.name} type="button" className="mr-2 font-semibold text-indigo-800 underline" onClick={() => { const v = `${atlas.profile.user}/${o.name}`; setInput(v); void run(v); }}>{o.name}</button>)}</p>}
        {err && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{err}</p>}
      </Card>
      {snap && <Result s={snap} />}
    </div>
  );
}

function Result({ s }: { s: Snap }) {
  const code = s.files.filter((f) => CODE.test(f.path) && !/(^|\/)(node_modules|vendor|dist|build)\//.test(f.path));
  const tests = code.filter((f) => TEST.test(f.path));
  const has = (re: RegExp) => s.files.find((f) => re.test(f.path))?.path;
  const wf = s.files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f.path));
  const rows: { label: string; found: string | null; ok: boolean; verify: string }[] = [
    { label: 'Licence file', found: has(/^(LICENSE|LICENCE|COPYING|UNLICENSE)(\.[\w-]+)?$/i) ?? null, ok: !!has(/^(LICENSE|LICENCE|COPYING|UNLICENSE)(\.[\w-]+)?$/i), verify: 'test -f LICENSE' },
    { label: 'Security policy (SECURITY.md)', found: has(/^(\.github\/|docs\/)?SECURITY(\.md)?$/i) ?? null, ok: !!has(/^(\.github\/|docs\/)?SECURITY(\.md)?$/i), verify: 'grep -Eqi "(@|security/advisories)" SECURITY.md' },
    { label: 'README', found: has(/^readme(\.\w+)?$/i) ?? null, ok: !!has(/^readme(\.\w+)?$/i), verify: 'test -f README.md' },
    { label: `Test files (${tests.length} of ${code.length} source files)`, found: tests[0]?.path ?? null, ok: tests.length > 0 || code.length < 3, verify: 'run the repository’s test command' },
    { label: `CI workflows (${wf.length})`, found: wf[0]?.path ?? null, ok: wf.length > 0 || code.length < 3, verify: 'sh -c "ls .github/workflows/*.yml"' },
    { label: 'Dependency-update config', found: has(/^\.github\/dependabot\.ya?ml$|^renovate\.json5?$/) ?? null, ok: !!has(/^\.github\/dependabot\.ya?ml$|^renovate\.json5?$/), verify: 'test -f .github/dependabot.yml' },
    { label: 'Lockfile', found: has(/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|Cargo\.lock|go\.sum)$/) ?? null, ok: !!has(/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|Cargo\.lock|go\.sum)$/) || !has(/(^|\/)(package\.json|pyproject\.toml|Cargo\.toml|go\.mod)$/), verify: 'git ls-files | grep -E "lock"' },
  ];
  const ext = new Map<string, number>();
  code.forEach((f) => ext.set(f.path.split('.').pop()!.toLowerCase(), (ext.get(f.path.split('.').pop()!.toLowerCase()) || 0) + 1));
  return (
    <Card className="p-4">
      <SectionTitle hint={`commit ${s.sha.slice(0, 7)} on ${s.branch}`}>{s.owner}/{s.name}</SectionTitle>
      <p className="text-sm text-slate-700">{s.desc || 'No description.'}</p>
      <p className="mt-1 text-xs text-slate-500">{s.files.length} files{s.truncated ? ' (GitHub truncated the tree, so absences below may be wrong)' : ''} · {code.length} source files ({[...ext.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${v} .${k}`).join(', ') || 'none'}) · GitHub language: {s.lang || 'none'} · licence (GitHub): {s.license || 'none'}</p>
      <ul className="mt-3 divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start gap-3 py-2 text-sm">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${r.found ? 'bg-emerald-600 text-white' : r.ok ? 'bg-slate-200 text-slate-600' : 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'}`}>{r.found ? '✓' : r.ok ? '–' : '✕'}</span>
            <div className="min-w-0"><b>{r.label}</b>
              {r.found ? <span className="block font-mono text-xs text-slate-600">{r.found}</span> : r.ok ? <span className="block text-xs text-slate-500">Not applicable at this size.</span> : <span className="block text-xs text-rose-800">Not in the tree (looked in the standard locations). Close it, then check: <code className="rounded bg-slate-100 px-1">{r.verify}</code></span>}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 ring-1 ring-inset ring-slate-200">
        <b>For the full atlas</b> (stage, evidence-linked map, pathway, gate manifest) run, from the repo-atlas folder: <code className="rounded bg-white px-1 py-0.5">node scripts/scan.mjs --only {s.name} --out src/data/atlas.json</code>. Cannot be known from a tree: whether it runs, is deployed, or has users.
      </div>
    </Card>
  );
}
