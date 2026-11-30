import { useMemo, useState } from 'react';
import { atlas } from '../lib/atlas';
import type { Repo } from '../types';
import { cn } from '../utils/cn';
import { Card, SectionTitle } from '../components/ui';

// Ported from the workflow-visualizer's Ecosystem, with its hand-written RELATIONS table removed.
// A relationship exists only if the scanner observed it: (1) the same external service or data store appears on
// both repos' maps, or (2) one repo's own README/summary text names another analysed repo.
interface Rel { a: string; b: string; kind: 'shared' | 'mention'; label: string; basis: string }

const GENERIC = /^(data:browser|svc:host:(github\.com|api\.github\.com|localhost|example\.com|www\.w3\.org|fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|registry\.npmjs\.org).*)$/;

export function deriveRelations(repos: Repo[]): Rel[] {
  const rels: Rel[] = [];
  const svc = new Map<string, { label: string; owners: string[] }>();
  for (const r of repos) {
    for (const n of r.architecture.nodes) {
      if ((n.kind !== 'external' && n.kind !== 'datastore') || GENERIC.test(n.id) || n.status === 'unknown') continue;
      if (!svc.has(n.id)) svc.set(n.id, { label: n.label, owners: [] });
      svc.get(n.id)!.owners.push(r.id);
    }
  }
  for (const [, s] of svc) {
    for (let i = 0; i < s.owners.length; i++) for (let j = i + 1; j < s.owners.length; j++) {
      rels.push({ a: s.owners[i], b: s.owners[j], kind: 'shared', label: s.label, basis: `Both repositories’ maps contain “${s.label}” as an observed dependency.` });
    }
  }
  for (const r of repos) {
    const texts = [r.summary.headline ?? '', ...r.summary.facts.map((f) => f.text), ...r.summary.claims.map((f) => f.text), r.description ?? ''].join('\n');
    for (const o of repos) {
      if (o.id === r.id || o.name.length < 5) continue;
      const rx = new RegExp(`(^|[^\\w-])${o.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w-])`);
      if (rx.test(texts)) rels.push({ a: r.id, b: o.id, kind: 'mention', label: 'names', basis: `${r.name}’s own description or README text mentions “${o.name}”.` });
    }
  }
  return rels;
}

export function Ecosystem({ onOpen }: { onOpen: (id: string) => void }) {
  const repos = atlas.repos;
  const rels = useMemo(() => deriveRelations(repos), [repos]);
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 460, R = 170, CX = W / 2, CY = H / 2;
  const pos = Object.fromEntries(repos.map((r, i) => { const t = (i / repos.length) * Math.PI * 2 - Math.PI / 2; return [r.id, { x: CX + Math.cos(t) * R * 1.35, y: CY + Math.sin(t) * R }]; }));
  const linked = new Set(rels.flatMap((r) => [r.a, r.b]));
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">How the repositories relate</h1>
        <p className="mt-1 text-sm text-slate-700">Only observed relationships are drawn: a service or data store both repos use, or one repo’s own text naming another. Similar topics, shared authors or “feels related” are not enough, so isolated repositories stay isolated.</p>
      </div>
      <Card className="overflow-hidden p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Relationship map between analysed repositories">
          {rels.map((r, i) => {
            const a = pos[r.a], b = pos[r.b];
            if (!a || !b) return null;
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={r.kind === 'mention' ? '#047857' : '#6366f1'} strokeWidth={hover === i ? 4 : 2} strokeDasharray={r.kind === 'shared' ? '6 5' : undefined} opacity={hover == null || hover === i ? 0.9 : 0.15} />;
          })}
          {repos.map((r) => {
            const p = pos[r.id];
            return (
              <g key={r.id} transform={`translate(${p.x - 62},${p.y - 20})`} className="cursor-pointer" onClick={() => onOpen(r.id)} tabIndex={0} role="link" aria-label={`Open ${r.name}`} onKeyDown={(e) => e.key === 'Enter' && onOpen(r.id)}>
                <rect width={124} height={40} rx={10} fill="white" stroke={linked.has(r.id) ? '#4338ca' : '#94a3b8'} strokeWidth={linked.has(r.id) ? 2 : 1.2} strokeDasharray={linked.has(r.id) ? undefined : '3 3'} />
                <text x={62} y={17} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f172a">{r.name.length > 17 ? r.name.slice(0, 16) + '…' : r.name}</text>
                <text x={62} y={31} textAnchor="middle" fontSize={9.5} fill="#475569">{r.stage.value}</text>
              </g>
            );
          })}
        </svg>
      </Card>
      <Card className="p-4">
        <SectionTitle hint="Hover a row to highlight its line">Relationships found ({rels.length})</SectionTitle>
        {rels.length === 0 ? <p className="text-sm text-slate-700">No shared service or cross-reference was observed between these repositories. That is a finding, not a gap to fill.</p> : (
          <ul className="divide-y divide-slate-100">
            {rels.map((r, i) => (
              <li key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className={cn('py-2 text-sm', hover === i && 'bg-indigo-50')}>
                <b>{repos.find((x) => x.id === r.a)?.name}</b> <span className="text-slate-500">{r.kind === 'shared' ? '↔' : '→'}</span> <b>{repos.find((x) => x.id === r.b)?.name}</b>
                <span className={cn('ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold', r.kind === 'mention' ? 'bg-emerald-50 text-emerald-800' : 'bg-indigo-50 text-indigo-800')}>{r.kind === 'shared' ? `shared: ${r.label}` : 'text mention'}</span>
                <p className="text-xs text-slate-600">{r.basis}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
