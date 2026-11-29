import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Maximize2, Minus, Plus, Sparkles, Stethoscope, Layers } from 'lucide-react';
import type { FlowNode, RepoData, Severity } from '../data/types';
import { LANES, STATUS_META } from '../lib/readiness';
import { StatusIcon } from './ui';
import { cn } from '../utils/cn';

export type Lens = 'status' | 'recent' | 'health';

const NW = 176;
const NH = 104;
const GX = 76;
const LABEL_W = 138;
const PAD = 28;
const LANE_H = 156;

interface Props {
  repo: RepoData;
  selected: string | null;
  onSelect: (id: string | null) => void;
  lens: Lens;
  onLens: (l: Lens) => void;
  recent: Set<string>;
  severityByNode: Record<string, Severity | undefined>;
  flowVisited: string[];
  flowActive: string | null;
  focus: { id: string; nonce: number } | null;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const SEV_RING: Record<Severity, string> = { high: '#e11d48', medium: '#d97706', low: '#64748b', good: '#059669' };

export default function FlowMap({ repo, selected, onSelect, lens, onLens, recent, severityByNode, flowVisited, flowActive, focus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 16, y: 16, k: 1 });
  const [animate, setAnimate] = useState(false);
  const interacted = useRef(false);
  const drag = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);

  const layout = useMemo(() => {
    const lanes = LANES.filter((l) => repo.nodes.some((n) => n.lane === l.id));
    const maxCol = Math.max(0, ...repo.nodes.map((n) => n.col));
    const pos: Record<string, { x: number; y: number }> = {};
    repo.nodes.forEach((n) => {
      const li = lanes.findIndex((l) => l.id === n.lane);
      pos[n.id] = { x: LABEL_W + PAD + n.col * (NW + GX), y: PAD + li * LANE_H + (LANE_H - NH) / 2 };
    });
    return {
      lanes,
      pos,
      width: LABEL_W + PAD * 2 + (maxCol + 1) * (NW + GX) - GX,
      height: PAD * 2 + lanes.length * LANE_H,
    };
  }, [repo]);

  const byId = useMemo(() => Object.fromEntries(repo.nodes.map((n) => [n.id, n])) as Record<string, FlowNode>, [repo]);

  const fit = useCallback(
    (anim = false) => {
      const el = ref.current;
      if (!el) return;
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      const k = clamp(Math.min(cw / layout.width, ch / layout.height), 0.3, 1);
      setAnimate(anim);
      setView({ k, x: (cw - layout.width * k) / 2, y: Math.max(6, (ch - layout.height * k) / 2) });
    },
    [layout],
  );

  useLayoutEffect(() => {
    interacted.current = false;
    fit(false);
  }, [repo.id, fit]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!interacted.current) fit(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  // wheel zoom (non-passive so the page does not scroll)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      interacted.current = true;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setAnimate(false);
      setView((v) => {
        const nk = clamp(v.k * Math.exp(-e.deltaY * 0.0016), 0.25, 2);
        const r = nk / v.k;
        return { k: nk, x: mx - (mx - v.x) * r, y: my - (my - v.y) * r };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // camera focus on a node
  useEffect(() => {
    if (!focus) return;
    const el = ref.current;
    const p = layout.pos[focus.id];
    if (!el || !p) return;
    interacted.current = true;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    setAnimate(true);
    setView((v) => {
      const k = clamp(Math.max(v.k, 0.85), 0.3, 1.15);
      return { k, x: cw / 2 - (p.x + NW / 2) * k, y: ch / 2 - (p.y + NH / 2) * k };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  const zoomBy = (f: number) => {
    const el = ref.current;
    if (!el) return;
    interacted.current = true;
    const mx = el.clientWidth / 2;
    const my = el.clientHeight / 2;
    setAnimate(true);
    setView((v) => {
      const nk = clamp(v.k * f, 0.25, 2);
      const r = nk / v.k;
      return { k: nk, x: mx - (mx - v.x) * r, y: my - (my - v.y) * r };
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-node],[data-ui]')) return;
    drag.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setAnimate(false);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      d.moved = true;
      interacted.current = true;
    }
    setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) onSelect(null);
  };

  // neighbours of the selected node
  const neighbours = useMemo(() => {
    const s = new Set<string>();
    if (!selected) return s;
    repo.edges.forEach((e) => {
      if (e.from === selected) s.add(e.to);
      if (e.to === selected) s.add(e.from);
    });
    return s;
  }, [selected, repo.edges]);

  const flowEdgeKeys = useMemo(() => {
    const s = new Set<string>();
    for (let i = 0; i < flowVisited.length - 1; i++) s.add(`${flowVisited[i]}>${flowVisited[i + 1]}`);
    return s;
  }, [flowVisited]);
  const inFlow = flowVisited.length > 0;

  const edgeGeo = useMemo(
    () =>
      repo.edges
        .map((e) => {
          const a = byId[e.from];
          const b = byId[e.to];
          const pa = layout.pos[e.from];
          const pb = layout.pos[e.to];
          if (!a || !b || !pa || !pb) return null;
          let d: string;
          let mx: number;
          let my: number;
          if (b.col > a.col) {
            const ax = pa.x + NW;
            const ay = pa.y + NH / 2;
            const bx = pb.x;
            const by = pb.y + NH / 2;
            const dx = Math.max(30, (bx - ax) / 2);
            d = `M${ax},${ay} C${ax + dx},${ay} ${bx - dx},${by} ${bx},${by}`;
            mx = (ax + bx) / 2;
            my = (ay + by) / 2;
          } else {
            const down = pb.y > pa.y;
            const sx = pa.x + NW / 2;
            const sy = down ? pa.y + NH : pa.y;
            const ex = pb.x + NW / 2;
            const ey = down ? pb.y : pb.y + NH;
            const dy = Math.max(24, Math.abs(ey - sy) / 2) * (down ? 1 : -1);
            d = `M${sx},${sy} C${sx},${sy + dy} ${ex},${ey - dy} ${ex},${ey}`;
            mx = (sx + ex) / 2;
            my = (sy + ey) / 2;
          }
          return { e, d, mx, my, key: `${e.from}>${e.to}` };
        })
        .filter(Boolean) as { e: { from: string; to: string; label?: string }; d: string; mx: number; my: number; key: string }[],
    [repo.edges, byId, layout],
  );

  const showLabels = view.k > 0.5;
  const compact = view.k < 0.62;

  return (
    <div
      ref={ref}
      className="blueprint relative h-full min-h-[420px] w-full touch-none select-none overflow-hidden rounded-2xl border border-rule"
      style={{ cursor: drag.current ? 'grabbing' : 'grab', backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${120 * view.k}px ${120 * view.k}px, ${120 * view.k}px ${120 * view.k}px, ${24 * view.k}px ${24 * view.k}px, ${24 * view.k}px ${24 * view.k}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="application"
      aria-label={`Floorplan map of ${repo.name}. Drag to pan, scroll to zoom, click a box for details.`}
    >
      <div
        className={cn('absolute left-0 top-0 origin-top-left', animate && 'transition-transform duration-500 ease-out')}
        style={{ width: layout.width, height: layout.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
      >
        {/* lanes + edges */}
        <svg width={layout.width} height={layout.height} className="absolute left-0 top-0 overflow-visible">
          <defs>
            <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,1 L9,5 L0,9 z" fill="#8a96ab" />
            </marker>
            <marker id="arr-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0,1 L9,5 L0,9 z" fill="#0f766e" />
            </marker>
          </defs>
          {layout.lanes.map((l, i) => (
            <g key={l.id}>
              <rect x={PAD / 2} y={PAD + i * LANE_H + 4} width={layout.width - PAD} height={LANE_H - 8} rx={16} fill={i % 2 ? 'rgba(22,34,59,0.025)' : 'rgba(255,255,255,0.55)'} stroke="rgba(22,34,59,0.09)" strokeDasharray="3 5" />
              <text x={PAD + 8} y={PAD + i * LANE_H + LANE_H / 2 - 5} fontSize={17} fontWeight={700} fill="#16223b" opacity={0.8}>
                {l.label}
              </text>
              <text x={PAD + 8} y={PAD + i * LANE_H + LANE_H / 2 + 15} fontSize={12} fill="#3b4a66" opacity={0.6}>
                {l.hint}
              </text>
            </g>
          ))}
          {edgeGeo.map(({ e, d, mx, my, key }) => {
            const flowOn = flowEdgeKeys.has(key);
            const selOn = !inFlow && !!selected && (e.from === selected || e.to === selected);
            const on = flowOn || selOn;
            const faded = inFlow ? !flowOn : !!selected && !selOn;
            return (
              <g key={key} opacity={faded ? 0.18 : 1} style={{ transition: 'opacity .2s' }}>
                <path d={d} fill="none" stroke={on ? '#0f766e' : '#8a96ab'} strokeWidth={on ? 2.4 : 1.5} markerEnd={on ? 'url(#arr-on)' : 'url(#arr)'} className={flowOn ? 'edge-flow' : undefined} />
                {e.label && showLabels && (!faded || on) && (
                  <g transform={`translate(${mx},${my})`}>
                    {(() => {
                      const t = e.label.length > 14 ? e.label.slice(0, 13) + '…' : e.label;
                      return (
                        <>
                          <title>{e.label}</title>
                          <rect x={-(t.length * 2.55 + 6)} y={-9} width={t.length * 5.1 + 12} height={18} rx={9} fill="#fbf9f3" stroke={on ? '#0f766e' : 'rgba(22,34,59,0.15)'} />
                          <text textAnchor="middle" y={3.3} fontSize={9.5} fontWeight={500} fill={on ? '#0f766e' : '#3b4a66'}>
                            {t}
                          </text>
                        </>
                      );
                    })()}
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* nodes */}
        {repo.nodes.map((n) => {
          const p = layout.pos[n.id];
          const m = STATUS_META[n.status];
          const isSel = selected === n.id;
          const isActive = flowActive === n.id;
          const visited = flowVisited.includes(n.id);
          const sev = severityByNode[n.id];
          const isRecent = recent.has(n.id);
          let dim = false;
          if (inFlow) dim = !visited;
          else if (lens === 'recent') dim = !isRecent;
          else if (lens === 'health') dim = !sev;
          else if (selected) dim = !(isSel || neighbours.has(n.id));
          const hasGap = (n.gaps?.length ?? 0) > 0;
          return (
            <button
              key={n.id}
              data-node
              onClick={(ev) => {
                ev.stopPropagation();
                onSelect(isSel ? null : n.id);
              }}
              aria-pressed={isSel}
              aria-label={`${n.label}. ${m.label}. ${n.plain}`}
              className={cn(
                'absolute overflow-hidden rounded-xl border-[1.5px] bg-white px-3 pb-2 pt-2.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md',
                n.status === 'planned' && 'border-dashed hatch-planned bg-slate-50/90',
                n.status === 'mock' && 'hatch-mock',
                isSel && 'z-20 shadow-lg',
                isActive && 'pulse-active z-20',
                !isSel && !isActive && 'z-10',
              )}
              style={{
                left: p.x,
                top: p.y,
                width: NW,
                height: NH,
                borderColor: isActive || isSel ? '#0f766e' : lens === 'health' && sev ? SEV_RING[sev] : lens === 'recent' && isRecent ? '#16a34a' : n.status === 'broken' ? '#fb7185' : `${m.hex}66`,
                boxShadow: isSel ? '0 0 0 3px rgba(15,118,110,0.25), 0 10px 24px -8px rgba(22,34,59,.35)' : lens === 'recent' && isRecent ? '0 0 0 4px rgba(22,163,74,0.2)' : undefined,
                opacity: dim ? 0.3 : 1,
              }}
            >
              <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: m.hex, opacity: n.status === 'planned' ? 0.45 : 1 }} />
              {compact ? (
                <div className="flex h-full items-center gap-2 pl-2">
                  <div className="line-clamp-3 flex-1 text-[19px] font-bold leading-[1.15] text-ink">{n.label}</div>
                  <StatusIcon status={n.status} className="h-6 w-6 shrink-0" />
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2 pl-1.5">
                    <div className="line-clamp-2 text-[13px] font-semibold leading-tight text-ink">{n.label}</div>
                    <StatusIcon status={n.status} className="mt-0.5 h-4 w-4 shrink-0" />
                  </div>
                  <p className="mt-1 line-clamp-2 pl-1.5 text-[11px] leading-snug text-ink-2">{n.plain}</p>
                  <div className="absolute inset-x-0 bottom-1.5 flex items-center gap-2 pl-4 pr-3 text-[10px] font-semibold uppercase tracking-wide">
                    <span style={{ color: m.text }}>{m.label}</span>
                    {n.files.length > 0 && <span className="font-medium normal-case tracking-normal text-ink-2/60">{n.files.length} file{n.files.length > 1 ? 's' : ''}</span>}
                    {hasGap && (
                      <span className="ml-auto inline-flex items-center gap-0.5 text-amber-600" title={n.gaps!.join(' · ')}>
                        <AlertTriangle className="h-3 w-3" />
                        {n.gaps!.length}
                      </span>
                    )}
                    {lens === 'recent' && isRecent && <span className="ml-auto rounded bg-emerald-100 px-1 text-emerald-700">changed</span>}
                  </div>
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* overlays */}
      <div data-ui className="absolute left-3 top-3 z-30 flex overflow-hidden rounded-xl border border-rule bg-white/95 text-xs font-semibold shadow-sm backdrop-blur">
        {(
          [
            { id: 'status', label: 'Status', icon: <Layers className="h-3.5 w-3.5" /> },
            { id: 'recent', label: 'Recent work', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'health', label: 'Health', icon: <Stethoscope className="h-3.5 w-3.5" /> },
          ] as const
        ).map((l) => (
          <button key={l.id} onClick={() => onLens(l.id)} className={cn('flex items-center gap-1.5 px-3 py-2 transition', lens === l.id ? 'bg-ink text-white' : 'text-ink-2 hover:bg-paper')} aria-pressed={lens === l.id}>
            {l.icon}
            <span className="hidden sm:inline">{l.label}</span>
          </button>
        ))}
      </div>

      <div data-ui className="absolute right-3 top-3 z-30 flex flex-col overflow-hidden rounded-xl border border-rule bg-white/95 shadow-sm backdrop-blur">
        <button aria-label="Zoom in" onClick={() => zoomBy(1.25)} className="p-2 text-ink-2 hover:bg-paper"><Plus className="h-4 w-4" /></button>
        <button aria-label="Zoom out" onClick={() => zoomBy(0.8)} className="border-t border-rule p-2 text-ink-2 hover:bg-paper"><Minus className="h-4 w-4" /></button>
        <button aria-label="Fit to view" onClick={() => { interacted.current = false; fit(true); }} className="border-t border-rule p-2 text-ink-2 hover:bg-paper"><Maximize2 className="h-4 w-4" /></button>
      </div>

      <div data-ui className="absolute bottom-3 left-3 z-30 hidden max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-rule bg-white/95 px-3 py-2 text-[11px] shadow-sm backdrop-blur sm:flex">
        {(Object.keys(STATUS_META) as (keyof typeof STATUS_META)[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5 text-ink-2" title={STATUS_META[s].blurb}>
            <span className={cn('h-2.5 w-2.5 rounded-sm', s === 'planned' && 'border border-dashed bg-transparent')} style={{ background: s === 'planned' ? undefined : STATUS_META[s].hex, borderColor: STATUS_META[s].hex }} />
            {STATUS_META[s].label}
          </span>
        ))}
      </div>
    </div>
  );
}
