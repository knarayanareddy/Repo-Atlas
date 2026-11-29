import { useMemo, useState } from 'react';
import { cn } from '../utils/cn';
import type { Confidence, Repo } from '../types';
import { DIMS, STAGES, atlas, fmtDate, shortSha, stageIndex, tallyTotals } from '../lib/atlas';
import { Card, ConfBadge, StageLadder, TallyBar } from '../components/ui';

export interface UpdateStatus {
  state: 'checking' | 'current' | 'behind' | 'error';
  latest?: string;
  msg?: string;
}

const CONF_ORDER: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

export function UpdateChip({ u }: { u?: UpdateStatus }) {
  if (!u) return null;
  const map = {
    checking: ['bg-slate-100 text-slate-600', 'Checking…'],
    current: ['bg-emerald-50 text-emerald-800', 'Up to date with GitHub'],
    behind: ['bg-amber-100 text-amber-900', `Newer commit on GitHub (${shortSha(u.latest)}): rescan to refresh`],
    error: ['bg-rose-50 text-rose-800', u.msg || 'Check failed'],
  } as const;
  const [cls, text] = map[u.state];
  return <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', cls)}>{text}</span>;
}

export function Overview({ onOpen, compare, toggleCompare, updates, goCompare }: { onOpen: (id: string) => void; compare: string[]; toggleCompare: (id: string) => void; updates: Record<string, UpdateStatus>; goCompare: () => void }) {
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('all');
  const [kind, setKind] = useState('all');
  const [lang, setLang] = useState('all');
  const [conf, setConf] = useState('all');
  const [sort, setSort] = useState('stage');
  const [view, setView] = useState<'cards' | 'table'>('cards');

  const repos = atlas.repos;
  const kinds = useMemo(() => [...new Set(repos.map((r) => r.kind.primary))].sort(), [repos]);
  const langs = useMemo(() => [...new Set(repos.flatMap((r) => r.languages.map((l) => l.name)))].sort(), [repos]);
  const stages = useMemo(() => [...new Set(repos.map((r) => r.stage.value))], [repos]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = repos.filter((r) => {
      if (stage !== 'all' && r.stage.value !== stage) return false;
      if (kind !== 'all' && r.kind.primary !== kind) return false;
      if (lang !== 'all' && !r.languages.some((l) => l.name === lang)) return false;
      if (conf !== 'all' && r.stage.confidence !== conf) return false;
      if (!needle) return true;
      const hay = [r.name, r.description, r.summary.headline, r.kind.primary, r.selection.reason, r.selection.bucket, ...r.stack.map((s) => s.name), ...r.languages.map((l) => l.name)].join(' ').toLowerCase();
      return needle.split(/\s+/).every((w) => hay.includes(w));
    });
    out.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'activity') return (b.scan.commit?.date || '').localeCompare(a.scan.commit?.date || '');
      if (sort === 'confidence') return CONF_ORDER[b.stage.confidence] - CONF_ORDER[a.stage.confidence];
      return stageIndex(b.stage.value) - stageIndex(a.stage.value) || a.name.localeCompare(b.name);
    });
    return out;
  }, [repos, q, stage, kind, lang, conf, sort]);

  const dist = STAGES.map((s) => ({ s, n: repos.filter((r) => r.stage.value === s).length })).concat(['archived', 'unknown'].map((s) => ({ s: s as (typeof STAGES)[number], n: repos.filter((r) => r.stage.value === s).length })));
  const selectCls = 'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200';

  return (
    <div className="space-y-5">
      <section className="grid gap-3 md:grid-cols-4">
        <Card className="p-4 md:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Portfolio</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{repos.length} repositories analysed <span className="text-base font-medium text-slate-500">of {atlas.discovery.total} accessible</span></p>
          <p className="mt-1 text-sm text-slate-600">
            Scanned {fmtDate(atlas.generatedAt)} · repository list from {atlas.discovery.mode === 'api' ? 'the GitHub API (live)' : atlas.discovery.mode === 'cache' ? `a cached API response (${fmtDate(atlas.discovery.fetchedAt)})` : 'nowhere (discovery failed)'} · {atlas.discovery.authenticated ? 'authenticated' : 'public repositories only'}
          </p>
        </Card>
        <Card className="p-4 md:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stage distribution <span className="font-normal normal-case">(an inference per repo, not a ranking)</span></p>
          <div className="mt-2 flex flex-wrap gap-2">
            {dist.filter((d) => d.n).map((d) => (
              <button key={d.s} onClick={() => setStage(stage === d.s ? 'all' : d.s)} className={cn('rounded-lg border px-2.5 py-1 text-xs font-medium capitalize transition', stage === d.s ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400')}>
                {d.s} <span className="ml-1 font-bold">{d.n}</span>
              </button>
            ))}
          </div>
        </Card>
      </section>

      <Card className="sticky top-14 z-20 p-3 shadow-md">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, description, stack, why selected…" className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-3 pr-8 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200" aria-label="Search repositories" />
            {q && <button onClick={() => setQ('')} className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-700" aria-label="Clear search">✕</button>}
          </div>
          <select className={selectCls} value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Filter by stage">
            <option value="all">Any stage</option>
            {stages.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filter by project type">
            <option value="all">Any type</option>
            {kinds.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className={selectCls} value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Filter by language">
            <option value="all">Any language</option>
            {langs.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className={selectCls} value={conf} onChange={(e) => setConf(e.target.value)} aria-label="Filter by stage confidence">
            <option value="all">Any confidence</option>
            <option value="high">High confidence</option>
            <option value="medium">Medium confidence</option>
            <option value="low">Low confidence</option>
          </select>
          <select className={selectCls} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="stage">Sort: stage (furthest first)</option>
            <option value="name">Sort: name</option>
            <option value="activity">Sort: latest commit</option>
            <option value="confidence">Sort: confidence</option>
          </select>
          <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
            {(['cards', 'table'] as const).map((v) => <button key={v} onClick={() => setView(v)} className={cn('px-3 py-1.5 capitalize', view === v ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>{v}</button>)}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
          <span>{list.length} of {repos.length} shown</span>
          {compare.length > 0 && <button onClick={goCompare} className="rounded-md bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700">Compare {compare.length} selected →</button>}
        </div>
      </Card>

      {list.length === 0 && <Card className="p-8 text-center text-slate-600">No repositories match these filters.</Card>}

      {view === 'cards' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((r) => <RepoCard key={r.id} r={r} onOpen={onOpen} picked={compare.includes(r.id)} toggle={toggleCompare} u={updates[r.id]} />)}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="p-3">Compare</th><th className="p-3">Repository</th><th className="p-3">Stage</th><th className="p-3">Confidence</th><th className="p-3">Type</th><th className="p-3">Languages</th><th className="p-3">Commit inspected</th><th className="p-3">Scan date</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="p-3"><input type="checkbox" checked={compare.includes(r.id)} onChange={() => toggleCompare(r.id)} aria-label={`Select ${r.name} for comparison`} /></td>
                  <td className="p-3"><button className="font-semibold text-indigo-700 hover:underline" onClick={() => onOpen(r.id)}>{r.name}</button></td>
                  <td className="p-3"><StageLadder stage={r.stage.value} compact /></td>
                  <td className="p-3"><ConfBadge c={r.stage.confidence} /></td>
                  <td className="p-3 text-slate-700">{r.kind.primary}</td>
                  <td className="p-3 text-slate-700">{r.languages.slice(0, 2).map((l) => l.name).join(', ') || '—'}</td>
                  <td className="p-3 font-mono text-xs text-slate-600">{shortSha(r.scan.commit?.sha)}</td>
                  <td className="p-3 text-slate-600">{fmtDate(r.scan.date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function RepoCard({ r, onOpen, picked, toggle, u }: { r: Repo; onOpen: (id: string) => void; picked: boolean; toggle: (id: string) => void; u?: UpdateStatus }) {
  const t = tallyTotals(r);
  return (
    <Card className={cn('flex flex-col p-4 transition hover:shadow-md', picked && 'ring-2 ring-indigo-500')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button onClick={() => onOpen(r.id)} className="block max-w-full truncate text-left text-lg font-bold text-slate-900 hover:text-indigo-700 hover:underline">{r.name}</button>
          <p className="text-xs text-slate-500">{r.kind.primary}{r.fork ? ' · fork' : ''}{r.private ? ' · private' : ''}</p>
        </div>
        <label className="flex shrink-0 items-center gap-1 text-xs text-slate-600">
          <input type="checkbox" checked={picked} onChange={() => toggle(r.id)} /> compare
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <StageLadder stage={r.stage.value} />
        <ConfBadge c={r.stage.confidence} />
      </div>
      <p className="mt-3 line-clamp-3 text-sm text-slate-700">{r.summary.headline || r.summary.inference.text}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {r.languages.slice(0, 3).map((l) => <span key={l.name} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{l.name} {l.percent}%</span>)}
        {r.stack.filter((s) => ['ui', 'server', 'cli', 'game'].includes(s.cat)).slice(0, 3).map((s) => <span key={s.name} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-800">{s.name}</span>)}
      </div>
      <div className="mt-4">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Readiness evidence <span className="font-normal normal-case">({t.present} found · {t.notFound} not found · {t.unknown} unknown)</span></p>
        <div className="grid grid-cols-6 gap-1" title={DIMS.map((d) => `${d.label}: ${r.readiness[d.key].tally.present}/${r.readiness[d.key].checks.length}`).join('\n')}>
          {DIMS.map((d) => <TallyBar key={d.key} t={r.readiness[d.key].tally} />)}
        </div>
        <div className="mt-1 grid grid-cols-6 gap-1 text-center text-[9px] leading-tight text-slate-500">{DIMS.map((d) => <span key={d.key}>{d.label.split(' ')[0]}</span>)}</div>
      </div>
      <div className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
        <span className="font-semibold text-slate-700">Why selected: </span>
        <span className="line-clamp-2">{r.selection.reason}</span>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 text-[11px] text-slate-500">
        <span>Scanned {fmtDate(r.scan.date)} · commit <span className="font-mono">{shortSha(r.scan.commit?.sha)}</span></span>
        <UpdateChip u={u} />
      </div>
    </Card>
  );
}
