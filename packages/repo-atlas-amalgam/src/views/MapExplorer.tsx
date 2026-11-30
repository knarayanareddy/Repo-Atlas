import { useMemo, useState } from 'react';
import type { C4, GraphData, Repo } from '../types';
import { cn } from '../utils/cn';
import { Card, KindBadge, Legend, RefLinks, SectionTitle } from '../components/ui';
import { FlowList } from '../components/MapView';
import FlowMap, { type Lens, StateChip } from '../components/FlowMap';
import { NodePanel } from '../components/NodePanel';

// The map tab. C4 levels (context -> containers -> components -> code) let the reader descend; the Components level
// is the swim-lane FlowMap over the scanner's own graph. Every level is derived from the tree, never from the README.
const LEVELS = [['context', '1 · Context'], ['container', '2 · Containers'], ['component', '3 · Components'], ['code', '4 · Code']] as const;
type Level = (typeof LEVELS)[number][0];

export function MapExplorer({ repo }: { repo: Repo }) {
  const [level, setLevel] = useState<Level>('component');
  const [which, setWhich] = useState<'architecture' | 'delivery'>('architecture');
  const [sel, setSel] = useState<string | null>(null);
  const [selEdge, setSelEdge] = useState<string | null>(null);
  const [flowId, setFlowId] = useState<string | null>(null);
  const [lens, setLens] = useState<Lens>('build');
  const [container, setContainer] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null);

  const full: GraphData = which === 'architecture' ? repo.architecture : repo.delivery;
  const c4 = repo.c4;
  const graph: GraphData = useMemo(() => {
    if (which !== 'architecture' || !container) return full;
    const ct = c4.containers.find((c) => c.id === container);
    if (!ct) return full;
    const keep = new Set(ct.nodeIds);
    // keep the services the chosen container's parts connect to, so the boundary stays honest
    for (const e of full.edges) { if (keep.has(e.from) && !c4.components.includes(e.to)) keep.add(e.to); }
    return { ...full, nodes: full.nodes.filter((n) => keep.has(n.id)), edges: full.edges.filter((e) => keep.has(e.from) && keep.has(e.to)) };
  }, [full, container, c4, which]);
  const laneNames = useMemo(() => (which === 'delivery' ? ['Triggers', 'Workflows', 'Steps', 'Delivery targets'] : repo.architecture.kind === 'documents' ? ['Documents', 'Described, not built'] : repo.architecture.layers || []), [which, repo]);
  const flow = which === 'architecture' ? graph.flows.find((f) => f.id === flowId) || null : null;
  const visited = flow ? flow.steps.map((s) => s.node) : [];
  const recent = useMemo(() => new Set(repo.recent?.touchedNodes ?? []), [repo]);
  const cnt = { o: graph.edges.filter((e) => e.status === 'observed').length, i: graph.edges.filter((e) => e.status === 'inferred').length, u: graph.edges.filter((e) => e.status === 'unknown').length };
  const nodeLabel = (id: string) => repo.architecture.nodes.find((n) => n.id === id)?.label ?? id;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="C4 zoom level" className="flex overflow-x-auto rounded-lg border border-slate-300 text-sm">
        {LEVELS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={level === k} onClick={() => setLevel(k)} className={cn('flex-1 whitespace-nowrap px-3 py-2 font-semibold', level === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>{l}</button>
        ))}
      </div>

      {level === 'context' && <ContextLevel repo={repo} c4={c4} />}
      {level === 'container' && <ContainerLevel repo={repo} c4={c4} onOpen={(id) => { setContainer(id); setLevel('component'); setSel(null); }} />}
      {level === 'code' && <CodeLevel repo={repo} c4={c4} nodeLabel={nodeLabel} onOpen={(id) => { setLevel('component'); setSel(id); setFocus({ id, nonce: Date.now() }); }} />}

      {level === 'component' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
              {([['architecture', repo.architecture.kind === 'documents' ? 'Document map' : 'Architecture map'], ['delivery', 'Delivery pipeline']] as const).map(([k, l]) => (
                <button key={k} onClick={() => { setWhich(k); setSel(null); setSelEdge(null); setFlowId(null); setContainer(null); }} className={cn('px-3 py-1.5', which === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50')}>{l}</button>
              ))}
            </div>
            {which === 'architecture' && (
              <label className="flex items-center gap-2 text-xs text-slate-700">Colour by
                <select value={lens} onChange={(e) => setLens(e.target.value as Lens)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs">
                  <option value="build">Build status (built / partial / mock / planned / broken)</option>
                  <option value="evidence">Evidence (observed / inferred / unknown)</option>
                  <option value="recent">Recently changed</option>
                </select>
              </label>
            )}
            <p className="text-xs text-slate-600">{graph.nodes.length} boxes · {cnt.o} observed · {cnt.i} inferred · {cnt.u} unknown connections</p>
          </div>
          {container && (
            <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900">Showing only the parts inside container <b>{c4.containers.find((c) => c.id === container)?.label}</b>. <button className="font-semibold underline" onClick={() => setContainer(null)}>Show all</button></p>
          )}
          <Legend />
          {which === 'delivery' && full.nodes.length === 0 ? (
            <Card className="p-6 text-sm text-slate-700">No CI workflow, Dockerfile or hosting configuration was found, so no delivery pipeline can be drawn. Whether delivery happens elsewhere is <b>unknown</b>.</Card>
          ) : (
            <>
              {which === 'architecture' && (
                <div>
                  <SectionTitle hint="Pick a flow to highlight it. Numbers show step order.">End-to-end flows</SectionTitle>
                  <FlowList flows={graph.flows} graph={graph} active={flowId} onPick={(id) => { setFlowId(id); setSel(null); }} />
                </div>
              )}
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
                <FlowMap
                  nodes={graph.nodes} edges={graph.edges} laneNames={laneNames} selected={sel} selectedEdge={selEdge}
                  onSelect={(id) => { setSel(id); setSelEdge(null); }} onSelectEdge={(id) => { setSelEdge(id); setSel(null); }}
                  lens={which === 'architecture' ? lens : 'evidence'} recent={recent} flowVisited={visited} focus={focus} label={`Map of ${repo.name}`}
                />
                <div className="xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:self-start xl:overflow-y-auto">
                  <NodePanel repo={repo} graph={graph} nodeId={sel} edgeId={selEdge} onSelect={(id) => { setSel(id); setSelEdge(null); if (id) setFocus({ id, nonce: Date.now() }); }} onSelectEdge={(id) => { setSelEdge(id); setSel(null); }} recent={recent} />
                </div>
              </div>
            </>
          )}
        </>
      )}
      <Card className="p-4 text-xs text-slate-600">
        <b className="text-slate-800">How to read this map.</b> It shows what the code reads out loud: imports, routes, manifests. It cannot show dynamic loading, runtime configuration or anything in files we did not sample ({repo.scan.sourceFilesRead} of {repo.scan.sourceFiles} source files were read). Connections are never added to make it look complete.
      </Card>
    </div>
  );
}

export function ContextLevel({ repo, c4 }: { repo: Repo; c4: C4 }) {
  const { context } = c4;
  return (
    <Card className="p-4">
      <SectionTitle hint="Who uses it, and what it depends on outside itself">System context</SectionTitle>
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <h4 className="text-xs font-bold uppercase text-slate-500">People</h4>
          {context.people.length === 0 ? <p className="mt-1 text-sm text-slate-600">No entry point was recognised, so who uses it is <b>unknown</b>.</p> : (
            <ul className="mt-1 space-y-1">{context.people.map((p) => <li key={p.label} className="rounded-lg border border-dashed border-amber-400 bg-amber-50 p-2 text-sm text-slate-800">{p.label}<span className="block text-[11px] text-amber-900">Inferred · {p.basis}</span></li>)}</ul>
          )}
        </div>
        <div className="grid place-items-center">
          <div className="w-full rounded-xl border-2 border-indigo-700 bg-indigo-50 p-4 text-center">
            <div className="text-lg font-bold text-indigo-950">{context.system.name}</div>
            <p className="mt-1 text-xs text-slate-700">{context.system.description || 'No GitHub description.'}</p>
            <div className="mt-2 flex justify-center"><span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ring-indigo-300">{repo.stage.value}</span></div>
          </div>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase text-slate-500">External systems &amp; data stores</h4>
          {context.systems.length === 0 ? <p className="mt-1 text-sm text-slate-600">No external service or data store was found in the files read.</p> : (
            <ul className="mt-1 space-y-1">{context.systems.map((s) => <li key={s.id} className="rounded-lg border border-slate-300 bg-white p-2 text-sm"><div className="flex items-center justify-between gap-2"><b>{s.label}</b><KindBadge kind={s.status} /></div><span className="text-[11px] text-slate-500">{s.kind === 'datastore' ? 'Data store' : 'External service'}</span><RefLinks repo={repo} refs={s.refs} max={2} /></li>)}</ul>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">{c4.note}</p>
    </Card>
  );
}

export function ContainerLevel({ repo, c4, onOpen }: { repo: Repo; c4: C4; onOpen: (id: string) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">A <b>container</b> is something that runs or ships on its own. One repository can hold several; a flat map cannot tell them apart.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {c4.containers.map((c) => (
          <Card key={c.id} className="p-4">
            <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-bold text-slate-900">{c.label}</h4><span className="rounded bg-slate-100 px-1.5 text-[11px] font-mono text-slate-700">{c.kind}</span><KindBadge kind={c.status} /></div>
            <p className="mt-1 text-sm text-slate-700">{c.why}</p>
            <RefLinks repo={repo} refs={c.refs} />
            <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
              <span>{c.nodeIds.length ? `${c.nodeIds.length} components` : 'no components mapped inside'}{c.dir ? ` · in ${c.dir}/` : ''}</span>
              {c.nodeIds.length > 0 && <button className="font-semibold text-indigo-800 underline" onClick={() => onOpen(c.id)}>Descend →</button>}
            </div>
          </Card>
        ))}
      </div>
      {c4.unassigned.length > 0 && <p className="text-xs text-slate-500">{c4.unassigned.length} components sit outside every container’s directory and are shown only at the Components level: {c4.unassigned.slice(0, 4).map((id) => repo.architecture.nodes.find((n) => n.id === id)?.label).join(', ')}.</p>}
    </div>
  );
}

export function CodeLevel({ repo, c4, nodeLabel, onOpen }: { repo: Repo; c4: C4; nodeLabel: (id: string) => string; onOpen: (id: string) => void }) {
  if (!c4.code.length) return <Card className="p-4 text-sm text-slate-700">There is no source code in the tree, so there is no code level to show.</Card>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {c4.code.map((c) => {
        const node = repo.architecture.nodes.find((n) => n.id === c.node);
        return (
          <Card key={c.node} className="p-4">
            <div className="flex flex-wrap items-center gap-2"><button className="text-sm font-bold text-indigo-900 underline-offset-2 hover:underline" onClick={() => onOpen(c.node)}>{nodeLabel(c.node)}</button><StateChip state={node?.build?.state} /></div>
            <ul className="mt-2 space-y-1">
              {c.files.map((f) => (
                <li key={f.path} className="flex items-center justify-between gap-2 text-xs">
                  <a className="truncate font-mono text-slate-800 hover:underline" href={`${repo.url}/blob/${repo.scan.commit?.sha ?? repo.defaultBranch}/${f.path}`} target="_blank" rel="noreferrer">{f.path}</a>
                  <span className="shrink-0 text-slate-500">{f.read ? `${f.lines} lines` : 'not read'}</span>
                </li>
              ))}
            </ul>
            {c.total > c.files.length && <p className="mt-1 text-[11px] text-slate-500">+{c.total - c.files.length} more files in this part</p>}
          </Card>
        );
      })}
    </div>
  );
}
