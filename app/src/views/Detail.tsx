import { useMemo, useState } from 'react';
import { cn } from '../utils/cn';
import type { Evidence, Finding, GraphData, Repo } from '../types';
import { DIMS, STAGES, STAGE_HELP, fmtDate, fmtDateTime, refUrl, shortSha, tallyTotals } from '../lib/atlas';
import { Card, ConfBadge, FindingRow, KindBadge, Legend, RefLinks, SectionTitle, SourceBadge, StageLadder, StateMark, TallyBar, STATE_STYLE } from '../components/ui';
import { FlowList, MapDetails, MapView, type Selection } from '../components/MapView';
import { HealthTab } from './tabs/HealthTab';
import { RecentTab } from './tabs/RecentTab';
import { AnatomyTab } from './tabs/AnatomyTab';
import { UpdateChip, type UpdateStatus } from './Overview';

// Four sections, not seven tabs: what it is, how it fits together, how well evidenced,
// and what changed. Health lives with evidence; recent work lives with anatomy.
const TABS = [
  ['story', 'Story'],
  ['map', 'Map'],
  ['evidence', 'Evidence'],
  ['activity', 'Activity'],
] as const;
type Tab = (typeof TABS)[number][0];

export function Detail({ repo, onBack, updates, compare, toggleCompare }: { repo: Repo; onBack: () => void; updates: Record<string, UpdateStatus>; compare: string[]; toggleCompare: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('story');
  return (
    <div className="space-y-4 pb-20 md:pb-0">
      <button onClick={onBack} className="text-sm font-medium text-indigo-700 hover:underline">← All repositories</button>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{repo.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <a className="text-indigo-700 hover:underline" href={repo.url} target="_blank" rel="noreferrer">{repo.fullName} ↗</a>
              <span>· {repo.kind.primary}</span>
              {repo.fork && <span className="rounded bg-slate-100 px-1.5 text-xs">fork</span>}
              {repo.private && <span className="rounded bg-rose-100 px-1.5 text-xs text-rose-800">private</span>}
              <span className="rounded bg-slate-100 px-1.5 text-xs">{repo.license ? `license: ${repo.license}` : 'no license detected'}</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StageLadder stage={repo.stage.value} />
            <ConfBadge c={repo.stage.confidence} />
            <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={compare.includes(repo.id)} onChange={() => toggleCompare(repo.id)} /> add to comparison</label>
          </div>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="inline font-semibold text-slate-700">Scan date: </dt><dd className="inline">{fmtDateTime(repo.scan.date)}</dd></div>
          <div>
            <dt className="inline font-semibold text-slate-700">Commit inspected: </dt>
            <dd className="inline">{repo.scan.commit ? <a className="font-mono text-indigo-700 hover:underline" href={`${repo.url}/commit/${repo.scan.commit.sha}`} target="_blank" rel="noreferrer">{shortSha(repo.scan.commit.sha)}</a> : 'none (empty repo)'}{repo.scan.commit && <span> ({fmtDate(repo.scan.commit.date)})</span>}</dd>
          </div>
          <div><dt className="inline font-semibold text-slate-700">Files read: </dt><dd className="inline">{repo.scan.filesRead} of {repo.scan.treeFiles} ({repo.scan.sourceFilesRead}/{repo.scan.sourceFiles} source)</dd></div>
          <div><dt className="inline font-semibold text-slate-700">History seen: </dt><dd className="inline">{repo.scan.history.count} commit{repo.scan.history.count === 1 ? '' : 's'}, {repo.scan.history.authors} author{repo.scan.history.authors === 1 ? '' : 's'}{repo.scan.history.truncated ? ' (capped)' : ''}</dd></div>
        </dl>
        {repo.scan.commit && <p className="mt-1 text-xs text-slate-500">Latest commit message: “{repo.scan.commit.subject}”</p>}
        <div className="mt-2"><UpdateChip u={updates[repo.id]} /></div>
      </Card>

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold transition', tab === k ? 'border-indigo-600 text-indigo-800' : 'border-transparent text-slate-500 hover:text-slate-800')}>
            {label}
            {k === 'evidence' && (repo.health?.checks.length ?? 0) > 0 && (
              <span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold', (repo.health?.important?.length ?? 0) > 0 ? 'bg-rose-600 text-white' : 'bg-amber-400 text-amber-950')}>
                {repo.health?.checks.length ?? 0}
              </span>
            )}
            {k === 'activity' && (repo.recent?.touchedNodes.length ?? 0) > 0 && (
              <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" title={`${repo.recent!.touchedNodes.length} parts touched`} />
            )}
          </button>
        ))}
      </div>

      {tab === 'story' && <div className="space-y-4"><SummaryTab repo={repo} /><TopHealth repo={repo} onOpen={() => setTab('evidence')} /></div>}
      {tab === 'map' && <MapTab repo={repo} />}
      {tab === 'evidence' && (
        <div className="space-y-6">
          <HealthTab repo={repo} />
          <ReadinessTab repo={repo} />
          <EvidenceTab repo={repo} />
        </div>
      )}
      {tab === 'activity' && (
        <div className="space-y-6">
          <RecentTab repo={repo} onOpenMap={() => setTab('map')} />
          <AnatomyTab repo={repo} />
        </div>
      )}

      {/* thumb-reachable navigation on a phone */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 backdrop-blur md:hidden" aria-label="Repository sections">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => { setTab(k); window.scrollTo({ top: 0 }); }}
            className={cn('flex-1 py-3 text-xs font-semibold', tab === k ? 'border-t-2 border-indigo-600 text-indigo-800' : 'text-slate-500')}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function TopHealth({ repo, onOpen }: { repo: Repo; onOpen: () => void }) {
  const h = repo.health?.checks || [];
  if (!h.length) return null;
  const rank = { high: 0, medium: 1, low: 2 } as const;
  const top = [...h].sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 3);
  return (
    <Card className="border-slate-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">Needs attention</h3>
        <button onClick={onOpen} className="text-xs font-semibold text-indigo-700 hover:underline">all {h.length} →</button>
      </div>
      <ul className="mt-2 space-y-1.5">
        {top.map((f) => (
          <li key={f.id} className="flex items-start gap-2 text-sm">
            <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', f.severity === 'high' ? 'bg-rose-500' : f.severity === 'medium' ? 'bg-amber-400' : 'bg-slate-300')} aria-hidden />
            <span className="text-slate-700"><b className="font-semibold text-slate-900">{f.title}.</b> {f.detail}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function SummaryTab({ repo }: { repo: Repo }) {
  const s = repo.summary;
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-3">
        <Card className="p-5">
          <SectionTitle hint="Facts are quoted or read from files; the inference is a deterministic rule-based reading.">What this project appears to do</SectionTitle>
          {s.headline && (
            <blockquote className="mb-3 border-l-4 border-emerald-500 bg-emerald-50/50 py-1 pl-3 text-sm text-slate-800">
              “{s.headline}”
              <footer className="mt-0.5 text-xs text-slate-500">— {s.headlineSource} <KindBadge kind="observed" className="ml-1" /></footer>
            </blockquote>
          )}
          <ul className="divide-y divide-slate-100">
            <FindingRow repo={repo} f={s.inference} />
          </ul>
          {s.inference.basis && <ul className="mb-2 ml-[88px] list-disc space-y-0.5 pl-4 text-xs text-slate-600">{s.inference.basis.map((b, i) => <li key={i}>{b}</li>)}</ul>}
          <h4 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Supporting facts</h4>
          <ul className="divide-y divide-slate-100">{s.facts.map((f, i) => <FindingRow key={i} repo={repo} f={f} />)}</ul>
        </Card>
        {s.claims.length > 0 && (
          <Card className="p-5">
            <SectionTitle hint="The README says this. That is not evidence that it is true.">README claims (unverified)</SectionTitle>
            <ul className="divide-y divide-slate-100">{s.claims.map((f, i) => <FindingRow key={i} repo={repo} f={f} />)}</ul>
          </Card>
        )}
        <Card className="p-5">
          <SectionTitle>Why this repository was selected</SectionTitle>
          <p className="text-sm text-slate-800">{repo.selection.reason}</p>
          {repo.selection.bucket && <p className="mt-1 text-xs text-slate-500">Bucket: {repo.selection.bucket}</p>}
          <p className="mt-2 text-xs text-slate-500">What the scan then found: {repo.kind.primary.toLowerCase()}, stage “{repo.stage.value}”. Selection used GitHub metadata only, before any analysis.</p>
        </Card>
      </div>

      <div className="space-y-4 lg:col-span-2">
        <Card className="p-5">
          <SectionTitle hint="Where the project is in its life: separate from engineering readiness.">Project stage</SectionTitle>
          <div className="flex flex-wrap items-center justify-between gap-2"><StageLadder stage={repo.stage.value} /><ConfBadge c={repo.stage.confidence} /></div>
          <p className="mt-2 text-sm text-slate-800">{repo.stage.why}</p>
          <p className="mt-1 text-xs text-slate-500">{STAGE_HELP[repo.stage.value]}</p>
          <h4 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Signals used</h4>
          <ul className="divide-y divide-slate-100">{repo.stage.signals.map((f, i) => <FindingRow key={i} repo={repo} f={f} />)}</ul>
          {repo.stage.wouldChange.length > 0 && (
            <>
              <h4 className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">Evidence that would change this</h4>
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">{repo.stage.wouldChange.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </>
          )}
          <p className="mt-3 rounded bg-amber-50 p-2 text-xs text-amber-900">{repo.stage.caveat}</p>
          <details className="mt-3 text-xs text-slate-600">
            <summary className="cursor-pointer font-semibold">The stage scale</summary>
            <ul className="mt-1 space-y-1">{[...STAGES, 'archived', 'unknown'].map((st) => <li key={st}><b className="capitalize">{st}</b>: {STAGE_HELP[st]}</li>)}</ul>
          </details>
        </Card>
        <Card className="p-5">
          <SectionTitle>Building blocks</SectionTitle>
          <div className="flex flex-wrap gap-1.5">
            {repo.languages.map((l) => <span key={l.name} className="rounded bg-slate-100 px-2 py-0.5 text-xs">{l.name} {l.percent}%</span>)}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {repo.stack.length ? repo.stack.map((s) => <span key={s.name} className="rounded bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">{s.name}</span>) : <span className="text-xs text-slate-500">No known frameworks detected from manifests/imports (unknown, not necessarily none).</span>}
          </div>
          {repo.entries.length > 0 && (
            <>
              <h4 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Ways it starts</h4>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-700">{repo.entries.slice(0, 8).map((e) => <li key={e.id}>{e.label}</li>)}</ul>
            </>
          )}
          {repo.endpoints.length > 0 && (
            <>
              <h4 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">HTTP routes found ({repo.endpoints.length})</h4>
              <ul className="space-y-0.5 text-xs">{repo.endpoints.slice(0, 8).map((e, i) => <li key={i} className="font-mono"><b className="text-indigo-700">{e.method}</b> {e.path}<RefLinks repo={repo} refs={[e.ref]} /></li>)}</ul>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export function MapTab({ repo }: { repo: Repo }) {
  const [which, setWhich] = useState<'architecture' | 'delivery'>('architecture');
  const [sel, setSel] = useState<Selection>(null);
  const [flowId, setFlowId] = useState<string | null>(null);
  const graph: GraphData = which === 'architecture' ? repo.architecture : repo.delivery;
  const layerNames = useMemo(() => (which === 'delivery' ? ['Triggers', 'Workflows', 'Steps', 'Delivery targets'] : repo.architecture.kind === 'documents' ? ['Documents', 'Described, not built'] : repo.architecture.layers || []), [which, repo]);
  const flow = which === 'architecture' ? graph.flows.find((f) => f.id === flowId) || null : null;
  const counts = (g: GraphData) => ({ o: g.edges.filter((e) => e.status === 'observed').length, i: g.edges.filter((e) => e.status === 'inferred').length, u: g.edges.filter((e) => e.status === 'unknown').length });
  const c = counts(graph);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
          {([['architecture', repo.architecture.kind === 'documents' ? 'Document map' : 'Architecture map'], ['delivery', 'Delivery pipeline (CI → deploy)']] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setWhich(k); setSel(null); setFlowId(null); }} className={cn('px-3 py-1.5', which === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>{l}</button>
          ))}
        </div>
        <p className="text-xs text-slate-600">{graph.nodes.length} boxes · {c.o} observed · {c.i} inferred · {c.u} unknown-target connections</p>
      </div>
      <Legend />
      {which === 'delivery' && graph.nodes.length === 0 ? (
        <Card className="p-6 text-sm text-slate-700">No CI workflow, Dockerfile or hosting configuration was found, so no delivery pipeline can be drawn. Whether delivery happens somewhere else is <b>unknown</b>.</Card>
      ) : (
        <>
          {which === 'architecture' && (
            <div>
              <SectionTitle hint="Pick a flow to highlight it on the map. Numbers show the order of steps.">End-to-end flows</SectionTitle>
              <FlowList flows={graph.flows} graph={graph} active={flowId} onPick={setFlowId} />
            </div>
          )}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <MapView graph={graph} layerNames={layerNames} selection={sel} onSelect={setSel} activeFlow={flow} />
            <div className="xl:sticky xl:top-20 xl:self-start"><MapDetails repo={repo} graph={graph} selection={sel} onSelect={setSel} /></div>
          </div>
        </>
      )}
      <Card className="p-4 text-xs text-slate-600">
        <b className="text-slate-800">How to read this map.</b> A map built from imports can only show what the code reads out loud. It won’t show dynamic loading, runtime configuration, or anything in files we didn’t sample ({repo.scan.sourceFilesRead} of {repo.scan.sourceFiles} source files were read). Missing lines mean “no evidence found”, not “no connection”.
      </Card>
    </div>
  );
}

export function ReadinessTab({ repo }: { repo: Repo }) {
  const t = tallyTotals(repo);
  return (
    <div className="space-y-4">
      <Card className="border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <b>This is an evidence checklist, not a certification.</b> There is deliberately no overall score and no “production-ready” verdict. Each row says what was found (or not found) in the files inspected, how sure we are, and where to look. “Not found” means absent from the files we read, not proven absent. “Unknown” means static inspection can’t tell.
      </Card>
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
          {(['present', 'partial', 'not-found', 'unknown'] as const).map((s) => <span key={s} className="inline-flex items-center gap-1.5"><StateMark state={s} />{STATE_STYLE[s].label}</span>)}
          <span className="ml-auto font-medium text-slate-700">{t.present} found · {t.partial} partial · {t.notFound} not found · {t.unknown} unknown (of {t.present + t.partial + t.notFound + t.unknown} checks)</span>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        {DIMS.map((d) => {
          const dim = repo.readiness[d.key];
          return (
            <Card key={d.key} className="p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">{d.label}</h3>
                <span className="text-xs text-slate-500">{dim.tally.present}/{dim.checks.length} with evidence</span>
              </div>
              <p className="mb-2 text-xs text-slate-500">{d.blurb}</p>
              <TallyBar t={dim.tally} className="mb-2" />
              <ul className="divide-y divide-slate-100">
                {dim.checks.map((c) => (
                  <li key={c.id} className="flex gap-2.5 py-2">
                    <StateMark state={c.state} className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="text-sm font-semibold text-slate-800">{c.label}</span>
                        <KindBadge kind={c.kind} />
                      </div>
                      <p className="text-xs leading-snug text-slate-700">{c.detail}</p>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <ConfBadge c={c.confidence} />
                        <SourceBadge source={c.source} />
                      </span>
                      <RefLinks repo={repo} refs={c.refs} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

interface Row { area: string; f: Finding }

export function EvidenceTab({ repo }: { repo: Repo }) {
  const [kind, setKind] = useState<'all' | Evidence>('all');
  const [q, setQ] = useState('');
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    out.push({ area: 'Summary', f: repo.summary.inference });
    repo.summary.facts.forEach((f) => out.push({ area: 'Summary', f }));
    repo.stage.signals.forEach((f) => out.push({ area: 'Stage', f }));
    for (const d of DIMS) for (const c of repo.readiness[d.key].checks) out.push({ area: d.label, f: { kind: c.kind, text: `${c.label}: ${c.detail}`, confidence: c.confidence, refs: c.refs, source: c.source } });
    for (const g of [repo.architecture, repo.delivery]) for (const n of g.nodes) n.basis.forEach((f) => out.push({ area: `Map · ${n.label}`, f }));
    return out;
  }, [repo]);
  const shown = rows.filter((r) => (kind === 'all' || r.f.kind === kind) && (!q || (r.f.text + r.area).toLowerCase().includes(q.toLowerCase())));
  const counts = { observed: rows.filter((r) => r.f.kind === 'observed').length, inferred: rows.filter((r) => r.f.kind === 'inferred').length, unknown: rows.filter((r) => r.f.kind === 'unknown').length };
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="p-5 lg:col-span-2 lg:self-start">
        <SectionTitle hint="Things this analysis could not establish.">Unknowns</SectionTitle>
        <ul className="space-y-2">{repo.unknowns.map((u, i) => <li key={i} className="flex gap-2 text-sm text-slate-800"><KindBadge kind="unknown" className="mt-0.5 h-fit shrink-0" /><span>{u}</span></li>)}</ul>
        <div className="mt-4 rounded bg-slate-50 p-3 text-xs text-slate-600">
          <b>Method.</b> {repo.scan.method}. Repository read at commit <span className="font-mono">{shortSha(repo.scan.commit?.sha)}</span> on {fmtDate(repo.scan.date)}. Links below open the exact lines at that commit.{' '}
          {repo.scan.commit && <a className="text-indigo-700 hover:underline" href={refUrl(repo, { path: 'README.md' })} target="_blank" rel="noreferrer">Open README at that commit ↗</a>}
        </div>
      </Card>
      <Card className="p-5 lg:col-span-3">
        <SectionTitle hint={`${rows.length} findings across summary, stage, readiness and the maps`}>Evidence ledger</SectionTitle>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {(['all', 'observed', 'inferred', 'unknown'] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={cn('rounded-full border px-3 py-1 text-xs font-semibold capitalize', kind === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>{k}{k !== 'all' ? ` (${counts[k]})` : ''}</button>
          ))}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" className="ml-auto rounded-lg border border-slate-300 px-2.5 py-1 text-sm" aria-label="Filter evidence" />
        </div>
        <ul className="divide-y divide-slate-100">
          {shown.slice(0, 120).map((r, i) => (
            <li key={i}>
              <p className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{r.area}</p>
              <ul><FindingRow repo={repo} f={r.f} /></ul>
            </li>
          ))}
        </ul>
        {shown.length > 120 && <p className="pt-2 text-xs text-slate-500">Showing 120 of {shown.length}. Narrow with the filters.</p>}
        {!shown.length && <p className="text-sm text-slate-500">Nothing matches.</p>}
      </Card>
    </div>
  );
}
