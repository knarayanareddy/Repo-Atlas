import { useMemo, useState } from 'react';
import { cn } from '../utils/cn';
import type { Evidence, Flow, GraphData, MapEdge, MapNode, Repo } from '../types';
import { ConfBadge, FindingRow, KindBadge, Legend, RefLinks } from './ui';

const W = 212;
const H = 64;
const COL_GAP = 96;
const ROW_GAP = 18;
const PAD = 24;
const HEAD = 34;

const COLOR: Record<Evidence, string> = { observed: '#047857', inferred: '#d97706', unknown: '#64748b' };
const DASH: Record<Evidence, string | undefined> = { observed: undefined, inferred: '7 5', unknown: '1.5 5' };

const GLYPH: Record<string, string> = { entry: '▶', component: '▣', datastore: '🗄', external: '☁', unknown: '?', document: '📄', planned: '◌', workflow: '⚙', trigger: '⚡', step: '✔', target: '🎯' };
const FILL: Record<string, string> = { entry: '#eef2ff', component: '#ffffff', datastore: '#f0f9ff', external: '#faf5ff', unknown: '#f8fafc', document: '#ffffff', planned: '#f8fafc', workflow: '#ffffff', trigger: '#eef2ff', step: '#ffffff', target: '#f0f9ff' };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

interface Pos {
  x: number;
  y: number;
  col: number;
}

function layout(g: GraphData, layerNames: string[]) {
  const layers = [...new Set(g.nodes.map((n) => n.layer))].sort((a, b) => a - b);
  const colOf = new Map(layers.map((l, i) => [l, i]));
  const cols: MapNode[][] = layers.map(() => []);
  for (const n of g.nodes) cols[colOf.get(n.layer)!].push(n);
  const nbrs = new Map<string, string[]>();
  for (const e of g.edges) {
    nbrs.set(e.from, [...(nbrs.get(e.from) || []), e.to]);
    nbrs.set(e.to, [...(nbrs.get(e.to) || []), e.from]);
  }
  const rowOf = new Map<string, number>();
  const reindex = () => cols.forEach((c) => c.forEach((n, i) => rowOf.set(n.id, i)));
  reindex();
  const sweep = (order: number[]) => {
    for (const ci of order) {
      const bary = (n: MapNode) => {
        const ns = (nbrs.get(n.id) || []).filter((id) => g.nodes.find((m) => m.id === id) && colOf.get(g.nodes.find((m) => m.id === id)!.layer) !== ci);
        if (!ns.length) return Infinity;
        return ns.reduce((s, id) => s + (rowOf.get(id) ?? 0), 0) / ns.length;
      };
      const keyed = cols[ci].map((n, i) => ({ n, b: bary(n), i }));
      keyed.sort((a, b) => (a.b === b.b ? a.i - b.i : a.b - b.b));
      cols[ci] = keyed.map((k) => k.n);
      cols[ci].forEach((n, i) => rowOf.set(n.id, i));
    }
  };
  for (let k = 0; k < 3; k++) {
    sweep(cols.map((_, i) => i).slice(1));
    sweep(cols.map((_, i) => i).reverse().slice(1));
  }
  const maxRows = Math.max(1, ...cols.map((c) => c.length));
  const colH = maxRows * (H + ROW_GAP) - ROW_GAP;
  const pos = new Map<string, Pos>();
  cols.forEach((c, ci) => {
    const h = c.length * (H + ROW_GAP) - ROW_GAP;
    const off = (colH - h) / 2;
    c.forEach((n, i) => pos.set(n.id, { x: PAD + ci * (W + COL_GAP), y: PAD + HEAD + off + i * (H + ROW_GAP), col: ci }));
  });
  const width = PAD * 2 + cols.length * W + (cols.length - 1) * COL_GAP;
  const height = PAD * 2 + HEAD + colH;
  const heads = layers.map((l, i) => ({ x: PAD + i * (W + COL_GAP), text: layerNames[l] || `Layer ${l}` }));
  return { pos, width, height, heads };
}

function edgePath(a: Pos, b: Pos) {
  const y1 = a.y + H / 2;
  const y2 = b.y + H / 2;
  if (a.col < b.col) {
    const x1 = a.x + W;
    const dx = (b.x - x1) / 2;
    return { d: `M${x1},${y1} C${x1 + dx},${y1} ${b.x - dx},${y2} ${b.x - 1},${y2}`, mx: (x1 + b.x) / 2, my: (y1 + y2) / 2 };
  }
  if (a.col === b.col) {
    const x = a.x + W;
    return { d: `M${x},${y1} C${x + 60},${y1} ${x + 60},${y2} ${x + 1},${y2}`, mx: x + 46, my: (y1 + y2) / 2 };
  }
  const x1 = a.x;
  const x2 = b.x + W;
  return { d: `M${x1},${y1} C${x1 - 70},${y1 - 40} ${x2 + 70},${y2 - 40} ${x2 + 1},${y2}`, mx: (x1 + x2) / 2, my: Math.min(y1, y2) - 26 };
}

export type Selection = { type: 'node'; id: string } | { type: 'edge'; id: string } | null;

export function MapView({ graph, layerNames, selection, onSelect, activeFlow }: { graph: GraphData; layerNames: string[]; selection: Selection; onSelect: (s: Selection) => void; activeFlow: Flow | null }) {
  const [zoom, setZoom] = useState(1);
  const [hover, setHover] = useState<string | null>(null);
  const L = useMemo(() => layout(graph, layerNames), [graph, layerNames]);
  const flowNodes = useMemo(() => new Map(activeFlow ? activeFlow.steps.map((s, i) => [s.node, i + 1]) : []), [activeFlow]);
  const flowEdges = useMemo(() => new Set(activeFlow ? activeFlow.steps.map((s) => s.via).filter(Boolean) as string[] : []), [activeFlow]);
  const selNode = selection?.type === 'node' ? selection.id : null;
  const selEdge = selection?.type === 'edge' ? selection.id : null;
  const connected = useMemo(() => {
    const s = new Set<string>();
    if (selNode) for (const e of graph.edges) if (e.from === selNode || e.to === selNode) s.add(e.id);
    return s;
  }, [graph, selNode]);

  if (!graph.nodes.length) return <p className="p-6 text-sm text-slate-500">Nothing to draw: no nodes could be supported by evidence.</p>;

  return (
    <div className="relative rounded-lg border border-slate-200 bg-[radial-gradient(circle,_#e2e8f0_1px,_transparent_1px)] [background-size:18px_18px]">
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-sm">
        <button className="h-7 w-7 rounded text-slate-700 hover:bg-slate-100" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))} aria-label="Zoom out">−</button>
        <span className="w-10 text-center text-xs tabular-nums text-slate-600">{Math.round(zoom * 100)}%</span>
        <button className="h-7 w-7 rounded text-slate-700 hover:bg-slate-100" onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))} aria-label="Zoom in">+</button>
        <button className="rounded px-2 text-xs text-slate-700 hover:bg-slate-100" onClick={() => setZoom(1)}>Reset</button>
      </div>
      <div className="max-h-[620px] overflow-auto rounded-lg">
        <svg width={L.width * zoom} height={L.height * zoom} viewBox={`0 0 ${L.width} ${L.height}`} role="img" aria-label="Interactive map. Select a box or line for details.">
          <defs>
            {(['observed', 'inferred', 'unknown'] as Evidence[]).map((k) => (
              <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill={COLOR[k]} />
              </marker>
            ))}
          </defs>
          {L.heads.map((h) => (
            <text key={h.text + h.x} x={h.x} y={PAD + 8} className="fill-slate-500" fontSize="11" fontWeight="700" letterSpacing="0.06em">
              {h.text.toUpperCase()}
            </text>
          ))}
          {/* edges */}
          {graph.edges.map((e) => {
            const a = L.pos.get(e.from);
            const b = L.pos.get(e.to);
            if (!a || !b) return null;
            const p = edgePath(a, b);
            const inFlow = flowEdges.has(e.id);
            const dim = (activeFlow && !inFlow) || (selNode && !connected.has(e.id));
            const emph = inFlow || selEdge === e.id || connected.has(e.id) || hover === e.id;
            return (
              <g key={e.id} opacity={dim ? 0.13 : 1}>
                <path d={p.d} fill="none" stroke={COLOR[e.status]} strokeWidth={emph ? 3.2 : 1.8} strokeDasharray={DASH[e.status]} strokeLinecap={e.status === 'unknown' ? 'round' : 'butt'} markerEnd={`url(#arrow-${e.status})`} />
                <path d={p.d} fill="none" stroke="transparent" strokeWidth="14" className="cursor-pointer" onClick={() => onSelect({ type: 'edge', id: e.id })} onMouseEnter={() => setHover(e.id)} onMouseLeave={() => setHover(null)}>
                  <title>{`${e.status}: ${e.label}`}</title>
                </path>
                {(emph || selEdge === e.id) && (
                  <g>
                    <rect x={p.mx - Math.min(70, e.label.length * 3.1 + 8)} y={p.my - 9} width={Math.min(140, e.label.length * 6.2 + 16)} height="18" rx="9" fill="white" stroke={COLOR[e.status]} />
                    <text x={p.mx} y={p.my + 4} textAnchor="middle" fontSize="10.5" fill={COLOR[e.status]} fontWeight="600">{clip(e.label, 22)}</text>
                  </g>
                )}
              </g>
            );
          })}
          {/* nodes */}
          {graph.nodes.map((n) => {
            const p = L.pos.get(n.id)!;
            const step = flowNodes.get(n.id);
            const dim = activeFlow && !step;
            const sel = selNode === n.id;
            return (
              <g key={n.id} transform={`translate(${p.x},${p.y})`} opacity={dim ? 0.3 : 1} className="cursor-pointer outline-none" role="button" tabIndex={0} aria-label={`${n.label}, ${n.status}`} onClick={() => onSelect({ type: 'node', id: n.id })} onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onSelect({ type: 'node', id: n.id }))}>
                <rect width={W} height={H} rx="10" fill={FILL[n.kind] || '#fff'} stroke={sel ? '#4338ca' : COLOR[n.status]} strokeWidth={sel ? 3.5 : 2} strokeDasharray={DASH[n.status]} strokeLinecap="round" />
                {sel && <rect x="-4" y="-4" width={W + 8} height={H + 8} rx="13" fill="none" stroke="#818cf8" strokeWidth="1.5" />}
                <text x="12" y="25" fontSize="14">{GLYPH[n.kind] || '▣'}</text>
                <text x="34" y="26" fontSize="12.5" fontWeight="700" className="fill-slate-900">{clip(n.label, 25)}</text>
                <text x="34" y="43" fontSize="10.5" className="fill-slate-500">{clip(n.subtitle || n.kind, 30)}</text>
                <text x="34" y="56" fontSize="9.5" className="fill-slate-400">{n.status === 'unknown' ? 'unknown / unresolved' : n.fileCount ? `${n.fileCount} file${n.fileCount === 1 ? '' : 's'}` : n.status}</text>
                {step && (
                  <g transform={`translate(${W - 10},-8)`}>
                    <circle r="11" fill="#4338ca" />
                    <text textAnchor="middle" y="4" fontSize="11" fontWeight="700" fill="white">{step}</text>
                  </g>
                )}
                <title>{`${n.label} (${n.status}). Click for details.`}</title>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="border-t border-slate-200 bg-white/80 px-3 py-2">
        <Legend />
        <p className="mt-1 text-[11px] text-slate-500">Box border = does it exist in the files? (solid observed · dashed inferred · dotted unknown). Lines = how parts connect. ▶ entry · ▣ part · 🗄 data · ☁ outside service.</p>
      </div>
    </div>
  );
}

export function MapDetails({ repo, graph, selection, onSelect }: { repo: Repo; graph: GraphData; selection: Selection; onSelect: (s: Selection) => void }) {
  const nodeById = (id: string) => graph.nodes.find((n) => n.id === id);
  if (!selection) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-600">
        <p className="font-semibold text-slate-800">Select a box or a line</p>
        <p className="mt-1">You’ll get a plain-English explanation, how we know it, and links to the exact source lines at the inspected commit.</p>
        <ul className="mt-3 space-y-1.5 text-xs">
          <li>• Boxes appear only if a file, dependency or URL proves them.</li>
          <li>• Lines come from real import/reference lines (observed) or a stated rule (inferred).</li>
          <li>• Dotted items are things the code points at but we couldn’t identify.</li>
        </ul>
      </div>
    );
  }
  if (selection.type === 'edge') {
    const e = graph.edges.find((x) => x.id === selection.id);
    if (!e) return null;
    return <EdgeDetails repo={repo} e={e} a={nodeById(e.from)} b={nodeById(e.to)} onSelect={onSelect} />;
  }
  const n = nodeById(selection.id);
  if (!n) return null;
  const out = graph.edges.filter((e) => e.from === n.id);
  const inc = graph.edges.filter((e) => e.to === n.id);
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-base font-bold text-slate-900">{n.label}</h4>
        <KindBadge kind={n.status} />
      </div>
      <p className="text-xs text-slate-500">{n.subtitle || n.kind}{n.role && n.role !== 'entry' && n.roleConfidence ? ' · role is an inference' : ''}</p>
      {n.roleConfidence && n.role !== 'entry' && <ConfBadge c={n.roleConfidence} className="mt-1" />}
      <p className="mt-3 text-sm leading-relaxed text-slate-800">{n.explanation}</p>

      <h5 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">How we know</h5>
      <ul className="divide-y divide-slate-100">{n.basis.map((f, i) => <FindingRow key={i} repo={repo} f={f} />)}</ul>

      {n.endpoints && n.endpoints.length > 0 && (
        <>
          <h5 className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">Routes declared here</h5>
          <ul className="space-y-1 text-xs">
            {n.endpoints.map((e, i) => (
              <li key={i} className="font-mono"><span className="font-bold text-indigo-700">{e.method}</span> {e.path}<RefLinks repo={repo} refs={[e.ref]} /></li>
            ))}
          </ul>
        </>
      )}

      {n.files.length > 0 && (
        <>
          <h5 className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">Relevant source files {n.fileCount && n.fileCount > n.files.length ? `(first ${n.files.length} of ${n.fileCount})` : ''}</h5>
          <RefLinks repo={repo} refs={n.files} max={12} />
        </>
      )}

      {(out.length > 0 || inc.length > 0) && (
        <>
          <h5 className="mb-1 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Connections</h5>
          <ul className="space-y-1 text-sm">
            {out.map((e) => (
              <li key={e.id}>
                <button className="text-left hover:underline" onClick={() => onSelect({ type: 'edge', id: e.id })}>
                  <span className="text-slate-500">uses →</span> <b>{nodeById(e.to)?.label}</b> <KindBadge kind={e.status} className="ml-1" /> <span className="text-xs text-slate-500">{e.label}</span>
                </button>
              </li>
            ))}
            {inc.map((e) => (
              <li key={e.id}>
                <button className="text-left hover:underline" onClick={() => onSelect({ type: 'edge', id: e.id })}>
                  <span className="text-slate-500">used by ←</span> <b>{nodeById(e.from)?.label}</b> <KindBadge kind={e.status} className="ml-1" /> <span className="text-xs text-slate-500">{e.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {out.length + inc.length === 0 && <p className="mt-4 rounded bg-slate-50 p-2 text-xs text-slate-600">No connections are drawn for this box: none were supported by evidence. That is “unknown”, not “unused”.</p>}
    </div>
  );
}

function EdgeDetails({ repo, e, a, b, onSelect }: { repo: Repo; e: MapEdge; a?: MapNode; b?: MapNode; onSelect: (s: Selection) => void }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-base font-bold text-slate-900">Connection</h4>
        <KindBadge kind={e.status} />
      </div>
      <p className="mt-2 text-sm">
        <button className="font-semibold text-indigo-700 hover:underline" onClick={() => a && onSelect({ type: 'node', id: a.id })}>{a?.label}</button>
        <span className="mx-2 text-slate-400">→</span>
        <button className="font-semibold text-indigo-700 hover:underline" onClick={() => b && onSelect({ type: 'node', id: b.id })}>{b?.label}</button>
      </p>
      <p className="mt-1 text-sm text-slate-700">Relationship: <b>{e.label}</b></p>
      <p className="mt-2 rounded bg-slate-50 p-2 text-xs text-slate-700">
        {e.status === 'observed' ? 'Observed: ' : e.status === 'inferred' ? 'Inferred: ' : 'Unknown target: '}
        {e.basis || (e.status === 'observed' ? 'read directly from a source line.' : 'derived by a heuristic.')}
        {e.status === 'inferred' && ' This may be wrong. Check the cited lines.'}
      </p>
      <h5 className="mb-1 mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">Evidence ({e.count} occurrence{e.count === 1 ? '' : 's'}{e.refs.length < e.count ? `, first ${e.refs.length} shown` : ''})</h5>
      <ul className="space-y-1 text-xs">
        {e.refs.map((r, i) => (
          <li key={i} className="text-slate-600">{r.note}<RefLinks repo={repo} refs={[r]} /></li>
        ))}
      </ul>
    </div>
  );
}

export function FlowList({ flows, graph, active, onPick }: { flows: Flow[]; graph: GraphData; active: string | null; onPick: (id: string | null) => void }) {
  if (!flows.length) return <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">No end-to-end flow can be traced: no entry point connects onward through observed or inferred links. Rather than invent one, none is shown.</p>;
  return (
    <ul className="space-y-2">
      {flows.map((f) => {
        const on = active === f.id;
        return (
          <li key={f.id}>
            <button onClick={() => onPick(on ? null : f.id)} className={cn('w-full rounded-lg border p-3 text-left transition', on ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-400' : 'border-slate-200 bg-white hover:border-slate-300')}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{f.title}</span>
                <KindBadge kind={f.evidence === 'observed' ? 'observed' : 'inferred'} />
                <ConfBadge c={f.confidence} />
              </div>
              <ol className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-700">
                {f.steps.map((s, i) => (
                  <li key={s.node} className="flex items-center gap-1">
                    {i > 0 && <span className="text-slate-400">→</span>}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5">{graph.nodes.find((n) => n.id === s.node)?.label}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-1 text-xs text-slate-500">{f.note}</p>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
