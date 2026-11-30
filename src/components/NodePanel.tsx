import type { GraphData, MapEdge, MapNode, Repo } from '../types';
import { Card, ConfBadge, FindingRow, KindBadge, RefLinks, SectionTitle, SourceBadge } from './ui';
import { STATE_META, StateChip } from './FlowMap';
import { cn } from '../utils/cn';

// Ported from the workflow-visualizer's NodePanel. The original showed hand-written `plain` / `tech` / `files`;
// here the same three layers come from the scanner: explanation (plain), basis findings (technical, with their
// evidence kind) and files (linked to the inspected commit).
export function NodePanel({ repo, graph, nodeId, edgeId, onSelect, onSelectEdge, recent }: {
  repo: Repo; graph: GraphData; nodeId: string | null; edgeId: string | null; onSelect: (id: string | null) => void; onSelectEdge: (id: string) => void; recent: Set<string>;
}) {
  const byId = Object.fromEntries(graph.nodes.map((n) => [n.id, n])) as Record<string, MapNode>;
  const node = nodeId ? byId[nodeId] : null;
  const edge = edgeId ? graph.edges.find((e) => e.id === edgeId) : null;

  if (edge && !node) return <EdgeCard repo={repo} edge={edge} byId={byId} onSelect={onSelect} />;
  if (!node) {
    const c = { built: 0, partial: 0, mock: 0, planned: 0, broken: 0, unknown: 0 } as Record<string, number>;
    graph.nodes.forEach((n) => { if (n.build) c[n.build.state]++; });
    return (
      <Card className="p-4">
        <SectionTitle>Click a box</SectionTitle>
        <p className="text-sm leading-relaxed text-slate-700">Each box is a part of <b>{repo.name}</b>. Select one to read what it does in plain English, whether it looks finished, and which files prove it.</p>
        {graph.nodes.some((n) => n.build) && (
          <ul className="mt-3 space-y-1.5">
            {(Object.keys(STATE_META) as (keyof typeof STATE_META)[]).filter((k) => c[k]).map((k) => (
              <li key={k} className="flex items-start gap-2 text-xs text-slate-700"><StateChip state={k} /><span><b>{c[k]}</b> · {STATE_META[k].help}</span></li>
            ))}
          </ul>
        )}
      </Card>
    );
  }

  const ins = graph.edges.filter((e) => e.to === node.id);
  const outs = graph.edges.filter((e) => e.from === node.id);
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-bold leading-tight text-slate-900">{node.label}</h3>
          <p className="text-xs text-slate-500">{node.subtitle}</p>
        </div>
        <button type="button" onClick={() => onSelect(null)} className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100" aria-label="Close details">Close</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <KindBadge kind={node.status} />
        <StateChip state={node.build?.state} />
        {recent.has(node.id) && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">changed recently</span>}
      </div>

      <section className="mt-4">
        <SectionTitle>In plain English</SectionTitle>
        <p className="text-sm leading-relaxed text-slate-800">{node.explanation}</p>
      </section>

      {node.build && (
        <section className="mt-4 rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
          <SectionTitle hint="NodeStatus">Does it look finished?</SectionTitle>
          <p className="text-sm text-slate-800"><b>{STATE_META[node.build.state].label}.</b> {node.build.why}</p>
          <div className="mt-1 flex flex-wrap items-center gap-3"><KindBadge kind={node.build.kind} /><ConfBadge c={node.build.confidence} /><SourceBadge source={node.build.source} /></div>
          <RefLinks repo={repo} refs={node.build.refs} />
        </section>
      )}

      <section className="mt-4">
        <SectionTitle hint="the technical layer">How we know</SectionTitle>
        <ul className="divide-y divide-slate-100">{node.basis.map((b, i) => <FindingRow key={i} repo={repo} f={b} />)}</ul>
      </section>

      {node.files.length > 0 && (
        <section className="mt-4">
          <SectionTitle hint={node.fileCount != null ? `${node.readCount ?? 0} of ${node.fileCount} files read` : undefined}>Files</SectionTitle>
          <RefLinks repo={repo} refs={node.files} max={12} />
        </section>
      )}

      {node.endpoints && node.endpoints.length > 0 && (
        <section className="mt-4">
          <SectionTitle>HTTP routes declared here</SectionTitle>
          <ul className="space-y-1">{node.endpoints.map((e, i) => <li key={i} className="font-mono text-xs text-slate-800"><b>{e.method}</b> {e.path}</li>)}</ul>
        </section>
      )}

      <section className="mt-4">
        <SectionTitle>Connections</SectionTitle>
        {ins.length + outs.length === 0 && <p className="text-xs text-slate-500">No connection to or from this box was found. That does not mean none exists in unread files.</p>}
        <ul className="space-y-2">
          {[...ins.map((e) => ({ e, other: byId[e.from], dir: 'in' as const })), ...outs.map((e) => ({ e, other: byId[e.to], dir: 'out' as const }))].map(({ e, other, dir }) => other && (
            <li key={e.id} className="rounded-lg border border-slate-200 p-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-500">{dir === 'in' ? 'from' : 'to'}</span>
                <button type="button" onClick={() => onSelect(other.id)} className="font-semibold text-indigo-800 underline-offset-2 hover:underline">{other.label}</button>
                <KindBadge kind={e.status} />
              </div>
              <button type="button" onClick={() => onSelectEdge(e.id)} className="mt-1 block text-left text-slate-700 hover:text-slate-900">{e.label}{e.count > 1 ? ` (×${e.count})` : ''}</button>
              {e.status === 'inferred' && e.basis && <p className={cn('mt-1 rounded bg-amber-50 px-2 py-1 text-amber-900')}><b>Rule that produced it:</b> {e.basis}</p>}
            </li>
          ))}
        </ul>
      </section>
    </Card>
  );
}

function EdgeCard({ repo, edge, byId, onSelect }: { repo: Repo; edge: MapEdge; byId: Record<string, MapNode>; onSelect: (id: string | null) => void }) {
  return (
    <Card className="p-4">
      <SectionTitle>Connection</SectionTitle>
      <p className="text-sm text-slate-800"><b>{byId[edge.from]?.label}</b> → <b>{byId[edge.to]?.label}</b></p>
      <div className="mt-2 flex items-center gap-2"><KindBadge kind={edge.status} /></div>
      <p className="mt-2 text-sm text-slate-700">{edge.label}</p>
      {edge.status === 'inferred' && <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900"><b>Rule that produced it:</b> {edge.basis || 'not stated'}</p>}
      <RefLinks repo={repo} refs={edge.refs} />
      <button type="button" onClick={() => onSelect(null)} className="mt-3 text-xs text-slate-500 underline">Clear</button>
    </Card>
  );
}
