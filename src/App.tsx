import { useCallback, useEffect, useState } from 'react';
import { atlas, fmtDate, getRepo } from './lib/atlas';
import { cn } from './utils/cn';
import { Overview, type UpdateStatus } from './views/Overview';
import { Detail } from './views/Detail';
import { Compare } from './views/Compare';
import { Method } from './views/Method';
import { CommandPalette } from './components/CommandPalette';
import { Ecosystem } from './views/Ecosystem';
import { QuickScan } from './views/QuickScan';
import { Criteria } from './views/Criteria';

type Route = { name: 'home' } | { name: 'repo'; id: string } | { name: 'compare' } | { name: 'method' } | { name: 'ecosystem' } | { name: 'scan' } | { name: 'criteria' };

function parse(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  if (h.startsWith('repo/')) return { name: 'repo', id: decodeURIComponent(h.slice(5)) };
  if (h === 'compare') return { name: 'compare' };
  if (h === 'method') return { name: 'method' };
  if (h === 'ecosystem') return { name: 'ecosystem' };
  if (h === 'scan') return { name: 'scan' };
  if (h === 'criteria') return { name: 'criteria' };
  return { name: 'home' };
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  const [compare, setCompare] = useState<string[]>(() => {
    try { return JSON.parse(sessionStorage.getItem('atlas-compare') || '[]'); } catch { return []; }
  });
  const [updates, setUpdates] = useState<Record<string, UpdateStatus>>({});
  const [checking, setChecking] = useState(false);
  const [palette, setPalette] = useState(false);

  // Cmd/Ctrl+K opens the palette, as in the workflow-visualizer build.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  useEffect(() => {
    const on = () => { setRoute(parse(window.location.hash)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { try { sessionStorage.setItem('atlas-compare', JSON.stringify(compare)); } catch { /* ignore */ } }, [compare]);

  const go = (h: string) => { window.location.hash = h; };
  const toggleCompare = useCallback((id: string) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id].slice(-4))), []);

  // Only asks GitHub's public API for the newest commit SHA. No repository contents leave the browser, and no token is involved.
  const checkUpdates = async () => {
    setChecking(true);
    setUpdates(Object.fromEntries(atlas.repos.map((r) => [r.id, { state: 'checking' } as UpdateStatus])));
    let limited = false;
    for (const r of atlas.repos) {
      if (limited) { setUpdates((u) => ({ ...u, [r.id]: { state: 'error', msg: 'Skipped: API rate limit reached' } })); continue; }
      try {
        const res = await fetch(`https://api.github.com/repos/${r.fullName}/commits/${encodeURIComponent(r.defaultBranch || 'HEAD')}`, { headers: { Accept: 'application/vnd.github.sha' } });
        if (res.status === 403 || res.status === 429) { limited = true; throw new Error('GitHub API rate limit reached'); }
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        const sha = (await res.text()).trim();
        setUpdates((u) => ({ ...u, [r.id]: { state: sha === r.scan.commit?.sha ? 'current' : 'behind', latest: sha } }));
      } catch (e) {
        setUpdates((u) => ({ ...u, [r.id]: { state: 'error', msg: (e as Error).message } }));
      }
    }
    setChecking(false);
  };

  const repo = route.name === 'repo' ? getRepo(route.id) : undefined;
  const behind = Object.values(updates).filter((u) => u.state === 'behind').length;
  const nav = (name: Route['name'], label: string, h: string) => (
    <button onClick={() => go(h)} className={cn('shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold transition', route.name === name || (name === 'home' && route.name === 'repo') ? 'bg-white/15 text-white' : 'text-indigo-100 hover:bg-white/10')}>{label}{name === 'compare' && compare.length ? ` (${compare.length})` : ''}</button>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 bg-indigo-950 shadow">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 md:h-14 md:flex-nowrap md:py-0">
          <button onClick={() => go('/')} className="flex items-center gap-2 text-white">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-indigo-500 text-sm font-black">A</span>
            <span className="text-base font-bold tracking-tight">Repo Atlas</span>
          </button>
          <nav className="order-last -mx-1 flex w-full items-center gap-1 overflow-x-auto md:order-none md:mx-0 md:w-auto" aria-label="Main">
            {nav('home', 'Portfolio', '/')}
            {nav('ecosystem', 'Ecosystem', '/ecosystem')}
            {nav('compare', 'Compare', '/compare')}
            {nav('scan', 'Quick scan', '/scan')}
            {nav('criteria', 'Criteria', '/criteria')}
            {nav('method', 'Method & discovery', '/method')}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-indigo-200 md:inline">{atlas.profile.user} · scanned {fmtDate(atlas.generatedAt)} · read-only</span>
            <button onClick={() => setPalette(true)} className="rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-indigo-50 hover:bg-white/20" title="Search repositories, parts and health findings (Cmd/Ctrl+K)">
              Search <span className="ml-1 hidden rounded bg-white/15 px-1 font-mono text-[10px] sm:inline">⌘K</span>
            </button>
            <button onClick={checkUpdates} disabled={checking} className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60" title="Asks GitHub’s public API for each repo’s latest commit and compares it with the inspected one">
              {checking ? 'Checking…' : behind ? `${behind} changed: re-check` : 'Check for updates'}
            </button>
          </div>
        </div>
      </header>

      <CommandPalette open={palette} onClose={() => setPalette(false)} />

      <main className="mx-auto max-w-[1500px] px-4 py-6">
        {atlas.discovery.limitations.length > 0 && route.name === 'home' && (
          <div className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="note">
            <b>Access limits: </b>{atlas.discovery.limitations.join(' ')} <button className="font-semibold underline" onClick={() => go('/method')}>Details</button>
          </div>
        )}
        {atlas.repos.length === 0 && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-6 text-rose-900">
            <h2 className="text-lg font-bold">No repositories were analysed</h2>
            <p className="mt-1 text-sm">Run <code className="rounded bg-white px-1">node scripts/scan.mjs</code> with network access, then rebuild. See the Method page for what failed.</p>
          </div>
        )}
        {route.name === 'home' && atlas.repos.length > 0 && <Overview onOpen={(id) => go(`/repo/${encodeURIComponent(id)}`)} compare={compare} toggleCompare={toggleCompare} updates={updates} goCompare={() => go('/compare')} />}
        {route.name === 'repo' && (repo ? <Detail key={repo.id} repo={repo} onBack={() => go('/')} updates={updates} compare={compare} toggleCompare={toggleCompare} /> : <p className="text-slate-600">Repository “{route.id}” was not analysed. <button className="text-indigo-700 underline" onClick={() => go('/method')}>See the catalogue</button>.</p>)}
        {route.name === 'compare' && <Compare ids={compare} setIds={setCompare} onOpen={(id) => go(`/repo/${encodeURIComponent(id)}`)} />}
        {route.name === 'ecosystem' && <Ecosystem onOpen={(id) => go(`/repo/${encodeURIComponent(id)}`)} />}
        {route.name === 'scan' && <QuickScan />}
        {route.name === 'criteria' && <Criteria />}
        {route.name === 'method' && <Method onOpen={(id) => go(`/repo/${encodeURIComponent(id)}`)} />}
      </main>

      <footer className="mx-auto max-w-[1500px] px-4 pb-10 text-xs text-slate-500">
        Repo Atlas {atlas.tool.version} · static, deterministic analysis; no code from analysed repositories was executed · stage and readiness are evidence-based inferences, not certifications.
      </footer>
    </div>
  );
}
