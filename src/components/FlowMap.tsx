import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Evidence, MapEdge, MapNode, NodeState } from '../types';
import { cn } from '../utils/cn';

// Ported from the workflow-visualizer's FlowMap (swim-lanes, pan/zoom, focus) and re-pointed at the scanner's
// own graph: lanes come from node.layer, node colour from node.build (NodeStatus), line style from edge.status.
// Nothing here creates data; it only lays out and styles what the scanner emitted.

export type Lens = 'build' | 'evidence' | 'recent';

export const STATE_META: Record<NodeState, { label: string; help: string; fill: string; ring: string; chip: string }> = {
  built: { label: 'Built', help: 'Source is present with no unresolved imports or placeholder markers. Not proof it runs.', fill: '#ecfdf5', ring: '#059669', chip: 'bg-emerald-50 text-emerald-800 ring-emerald-600/30' },
  partial: { label: 'Partial', help: 'Placeholder markers (TODO / not-implemented) were found in its files.', fill: '#fffbeb', ring: '#d97706', chip: 'bg-amber-50 text-amber-900 ring-amber-600/30' },
  mock: { label: 'Mock', help: 'Files are named or written as mocks / canned data.', fill: '#f5f3ff', ring: '#7c3aed', chip: 'bg-violet-50 text-violet-900 ring-violet-600/30' },
  planned: { label: 'Planned', help: 'Described in documentation; no source exists in the tree.', fill: '#f8fafc', ring: '#94a3b8', chip: 'bg-slate-50 text-slate-700 ring-slate-400/40' },
  broken: { label: 'Broken', help: 'Relative imports point at files that are not in the tree.', fill: '#fff1f2', ring: '#e11d48', chip: 'bg-rose-50 text-rose-800 ring-rose-500/30' },
  unknown: { label: 'Unknown', help: 'Not enough was read to say.', fill: '#f1f5f9', ring: '#94a3b8', chip: 'bg-slate-100 text-slate-700 ring-slate-400/30' },
};

export function StateChip({ state, className }: { state?: NodeState; className?: string }) {
  if (!state) return <span className={cn('inline-flex rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-inset ring-slate-300', className)} title="A service or data store the repository talks to; its build state is not the repository’s to claim.">Outside the repo</span>;
  const m = STATE_META[state];
  return <span title={m.help} className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', m.chip, className)}>{m.label}</span>;
}

const EV: Record<Evidence, { ring: string; dash?: string; label: string }> = {
  observed: { ring: '#047857', label: 'Observed' },
  inferred: { ring: '#d97706', dash: '6 4', label: 'Inferred' },
  unknown: { ring: '#64748b', dash: '2 4', label: 'Unknown' },
};

const NW = 172;
const NH = 92;
const GX = 40;
const LABEL_W = 120;
const PAD = 20;
const LANE_GAP = 52;
const PER_ROW = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Props {
  nodes: MapNode[];
  edges: MapEdge[];
  laneNames: string[];
  selected: string | null;
  selectedEdge: string | null;
  onSelect: (id: string | null) => void;
  onSelectEdge: (id: string) => void;
  lens: Lens;
  recent: Set<string>;
  flowVisited: string[];
  focus: { id: string; nonce: number } | null;
  label: string;
}

export default function FlowMap({ nodes, edges, laneNames, selected, selectedEdge, onSelect, onSelectEdge, lens, recent, flowVisited, focus, label }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 8, y: 8, k: 1 });
  const [animate, setAnimate] = useState(false);
  const interacted = useRef(false);
  const drag = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);

  const layout = useMemo(() => {
    const byLayer = new Map<number, MapNode[]>();
    for (const n of nodes) { if (!byLayer.has(n.layer)) byLayer.set(n.layer, []); byLayer.get(n.layer)!.push(n); }
    const layers = [...byLayer.keys()].sort((a, b) => a - b);
    const order = new Map<string, number>(); // barycentre of already-placed neighbours -> stable left-to-right flow
    const pos: Record<string, { x: number; y: number }> = {};
    const lanes: { layer: number; y: number; h: number }[] = [];
    let y = PAD;
    let maxCols = 1;
    for (const layer of layers) {
      const list = byLayer.get(layer)!;
      const score = (n: MapNode) => {
        const ins = edges.filter((e) => e.to === n.id && order.has(e.from)).map((e) => order.get(e.from)!);
        return ins.length ? ins.reduce((a, b) => a + b, 0) / ins.length : 1e6;
      };
      const sorted = [...list].sort((a, b) => score(a) - score(b) || a.label.localeCompare(b.label));
      const rows = Math.ceil(sorted.length / PER_ROW);
      const h = rows * (NH + 20) + 20;
      sorted.forEach((n, i) => {
        const r = Math.floor(i / PER_ROW);
        const c = i % PER_ROW;
        order.set(n.id, c + r * 0.01);
        pos[n.id] = { x: LABEL_W + PAD + c * (NW + GX), y: y + 14 + r * (NH + 20) };
      });
      maxCols = Math.max(maxCols, Math.min(PER_ROW, sorted.length));
      lanes.push({ layer, y, h });
      y += h + LANE_GAP;
    }
    return { pos, lanes, width: LABEL_W + PAD * 2 + maxCols * (NW + GX) - GX, height: Math.max(120, y - LANE_GAP + PAD) };
  }, [nodes, edges]);

  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])) as Record<string, MapNode>, [nodes]);

  const fit = useCallback((anim = false) => {
    const el = box.current;
    if (!el) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (!cw || !ch) return;
    const k = clamp(Math.min(cw / layout.width, ch / layout.height), 0.28, 1);
    setAnimate(anim);
    setView({ k, x: (cw - layout.width * k) / 2, y: Math.max(4, Math.min(8, (ch - layout.height * k) / 2)) });
  }, [layout]);

  useLayoutEffect(() => { interacted.current = false; fit(false); }, [fit]);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (!interacted.current) fit(false); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      interacted.current = true;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setAnimate(false);
      setView((v) => { const nk = clamp(v.k * Math.exp(-e.deltaY * 0.0016), 0.2, 2); const r = nk / v.k; return { k: nk, x: mx - (mx - v.x) * r, y: my - (my - v.y) * r }; });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  useEffect(() => {
    if (!focus) return;
    const el = box.current;
    const p = layout.pos[focus.id];
    if (!el || !p) return;
    interacted.current = true;
    setAnimate(true);
    setView((v) => { const k = clamp(Math.max(v.k, 0.8), 0.3, 1.1); return { k, x: el.clientWidth / 2 - (p.x + NW / 2) * k, y: el.clientHeight / 2 - (p.y + NH / 2) * k }; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  const zoomBy = (f: number) => {
    const el = box.current;
    if (!el) return;
    interacted.current = true;
    const mx = el.clientWidth / 2;
    const my = el.clientHeight / 2;
    setAnimate(true);
    setView((v) => { const nk = clamp(v.k * f, 0.2, 2); const r = nk / v.k; return { k: nk, x: mx - (mx - v.x) * r, y: my - (my - v.y) * r }; });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-node],[data-ui],[data-edge]')) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setAnimate(false);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k };
      drag.current = null;
    } else drag.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      interacted.current = true;
      setView((v) => ({ ...v, k: clamp(pinch.current!.k * (d / pinch.current!.d), 0.2, 2) }));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) { d.moved = true; interacted.current = true; }
    setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onSelect(null);
  };

  const neighbours = useMemo(() => {
    const s = new Set<string>();
    if (!selected) return s;
    edges.forEach((e) => { if (e.from === selected) s.add(e.to); if (e.to === selected) s.add(e.from); });
    return s;
  }, [selected, edges]);
  const flowKeys = useMemo(() => { const s = new Set<string>(); for (let i = 0; i < flowVisited.length - 1; i++) s.add(`${flowVisited[i]}>${flowVisited[i + 1]}`); return s; }, [flowVisited]);
  const inFlow = flowVisited.length > 0;

  const geo = useMemo(() => edges.map((e) => {
    const pa = layout.pos[e.from];
    const pb = layout.pos[e.to];
    if (!pa || !pb) return null;
    const sameRow = Math.abs(pa.y - pb.y) < 4;
    let d: string; let mx: number; let my: number;
    if (sameRow) {
      const goRight = pb.x > pa.x;
      const ax = pa.x + (goRight ? NW : 0); const bx = pb.x + (goRight ? 0 : NW); const ay = pa.y + NH / 2;
      const lift = 34;
      d = `M${ax},${ay} C${ax},${ay - lift} ${bx},${ay - lift} ${bx},${ay}`; mx = (ax + bx) / 2; my = ay - lift * 0.75;
    } else {
      const down = pb.y > pa.y;
      const sx = pa.x + NW / 2; const sy = down ? pa.y + NH : pa.y; const ex = pb.x + NW / 2; const ey = down ? pb.y : pb.y + NH;
      const dy = Math.max(24, Math.abs(ey - sy) / 2) * (down ? 1 : -1);
      d = `M${sx},${sy} C${sx},${sy + dy} ${ex},${ey - dy} ${ex},${ey}`; mx = (sx + ex) / 2; my = (sy + ey) / 2;
    }
    return { e, d, mx, my, key: `${e.from}>${e.to}` };
  }).filter(Boolean) as { e: MapEdge; d: string; mx: number; my: number; key: string }[], [edges, layout]);

  const dim = (id: string) => (inFlow ? !flowVisited.includes(id) : !!selected && id !== selected && !neighbours.has(id));

  return (
    <div className="relative">
      <div
        ref={box}
        className="relative h-[460px] w-full touch-none select-none overflow-hidden rounded-xl border border-slate-300 bg-slate-50 sm:h-[540px]"
        style={{ cursor: drag.current ? 'grabbing' : 'grab', backgroundImage: 'radial-gradient(circle, rgba(100,116,139,0.28) 1px, transparent 1px)', backgroundSize: `${22 * view.k}px ${22 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        role="application" aria-label={`${label}. Drag to pan, scroll or pinch to zoom, click a box for details.`}
      >
        <div className={cn('absolute left-0 top-0 origin-top-left', animate && 'transition-transform duration-500 ease-out')} style={{ width: layout.width, height: layout.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <svg width={layout.width} height={layout.height} className="absolute left-0 top-0 overflow-visible">
            <defs>
              {(['observed', 'inferred', 'unknown'] as Evidence[]).map((k) => (
                <marker key={k} id={`arr-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill={EV[k].ring} /></marker>
              ))}
            </defs>
            {layout.lanes.map((l, i) => (
              <g key={l.layer}>
                <rect x={PAD / 2} y={l.y} width={layout.width - PAD} height={l.h} rx={14} fill={i % 2 ? 'rgba(15,23,42,0.025)' : 'rgba(255,255,255,0.7)'} stroke="rgba(15,23,42,0.09)" strokeDasharray="3 5" />
                <text x={PAD + 6} y={l.y + 26} fontSize={13} fontWeight={700} fill="#1e293b">{laneNames[l.layer] ?? `Layer ${l.layer}`}</text>
              </g>
            ))}
            {geo.map(({ e, d, mx, my, key }) => {
              const flowOn = flowKeys.has(key);
              const selOn = !inFlow && ((!!selected && (e.from === selected || e.to === selected)) || selectedEdge === e.id);
              const on = flowOn || selOn;
              const faded = (inFlow && !flowOn) || (!inFlow && !!selected && !selOn);
              const ev = EV[e.status];
              return (
                <g key={e.id} data-edge opacity={faded ? 0.12 : 1} className="cursor-pointer" onClick={(ev2) => { ev2.stopPropagation(); onSelectEdge(e.id); }}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                  <path d={d} fill="none" stroke={ev.ring} strokeWidth={on ? 3 : 1.7} strokeDasharray={ev.dash} strokeLinecap="round" markerEnd={`url(#arr-${e.status})`} />
                  {on && e.label && view.k > 0.45 && (
                    <g transform={`translate(${mx},${my})`}>
                      <rect x={-Math.min(80, e.label.length * 3.4 + 8)} y={-9} width={Math.min(160, e.label.length * 6.8 + 16)} height={18} rx={9} fill="white" stroke={ev.ring} />
                      <text textAnchor="middle" y={4} fontSize={10.5} fill="#1e293b">{e.label.length > 24 ? e.label.slice(0, 23) + '…' : e.label}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {nodes.map((n) => {
            const p = layout.pos[n.id];
            if (!p) return null;
            const sel = selected === n.id;
            const st = n.build?.state;
            const ev = EV[n.status];
            const fill = lens === 'build' ? (st ? STATE_META[st].fill : '#ffffff') : lens === 'evidence' ? (n.status === 'observed' ? '#ecfdf5' : n.status === 'inferred' ? '#fffbeb' : '#f1f5f9') : recent.has(n.id) ? '#eef2ff' : '#ffffff';
            const ring = lens === 'build' && st ? STATE_META[st].ring : ev.ring;
            const stepIdx = flowVisited.indexOf(n.id);
            return (
              <button
                key={n.id} data-node type="button" onClick={(e) => { e.stopPropagation(); onSelect(n.id); }}
                className={cn('absolute rounded-xl p-2 text-left shadow-sm outline-none transition-opacity focus-visible:ring-4 focus-visible:ring-indigo-300', dim(n.id) ? 'opacity-30' : 'opacity-100', sel && 'z-10 shadow-lg')}
                style={{ left: p.x, top: p.y, width: NW, height: NH, background: fill, border: `${sel ? 3 : 2}px ${n.status === 'observed' ? 'solid' : n.status === 'inferred' ? 'dashed' : 'dotted'} ${ring}`, boxShadow: sel ? `0 0 0 4px ${ring}33` : undefined }}
                aria-pressed={sel} aria-label={`${n.label}. ${EV[n.status].label}. ${st ? STATE_META[st].label : 'Outside the repository'}.`}
              >
                {stepIdx >= 0 && <span className="absolute -left-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{stepIdx + 1}</span>}
                {lens === 'recent' && recent.has(n.id) && <span className="absolute -right-1 -top-2 rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">changed</span>}
                <span className="block truncate text-[13px] font-bold leading-tight text-slate-900">{n.label}</span>
                <span className="mt-0.5 block truncate text-[11px] text-slate-600">{n.subtitle}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1">
                  <StateChip state={st} />
                  {n.status !== 'observed' && <span className="rounded-full bg-white/80 px-1.5 text-[10px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-300">{EV[n.status].label}</span>}
                </span>
              </button>
            );
          })}
        </div>

        <div data-ui className="absolute bottom-2 right-2 flex overflow-hidden rounded-lg border border-slate-300 bg-white text-sm shadow">
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)} className="h-9 w-9 hover:bg-slate-100">−</button>
          <button type="button" aria-label="Fit to view" onClick={() => { interacted.current = false; fit(true); }} className="h-9 border-x border-slate-200 px-2 text-xs font-semibold hover:bg-slate-100">Fit</button>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.25)} className="h-9 w-9 hover:bg-slate-100">+</button>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Box border: solid = observed, dashed = inferred, dotted = unknown. Fill follows the lens. {byId && nodes.length} boxes.</p>
    </div>
  );
}
