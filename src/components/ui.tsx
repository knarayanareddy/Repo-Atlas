import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import type { CheckState, Confidence, Evidence, Finding, Ref, Repo, Source } from '../types';
import { STAGES, STAGE_HELP, refLabel, refUrl, stageIndex } from '../lib/atlas';

export const EVIDENCE_STYLE: Record<Evidence, { chip: string; dot: string; label: string; help: string }> = {
  observed: { chip: 'bg-emerald-50 text-emerald-800 ring-emerald-600/30', dot: 'bg-emerald-600', label: 'Observed', help: 'Read directly from a file in the repository.' },
  inferred: { chip: 'bg-amber-50 text-amber-900 ring-amber-600/30', dot: 'bg-amber-500', label: 'Inferred', help: 'Derived by a stated rule or heuristic; may be wrong.' },
  unknown: { chip: 'bg-slate-100 text-slate-700 ring-slate-500/30', dot: 'bg-slate-400', label: 'Unknown', help: 'Could not be determined from static inspection.' },
};

export function KindBadge({ kind, className }: { kind: Evidence; className?: string }) {
  const s = EVIDENCE_STYLE[kind];
  return (
    <span title={s.help} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', s.chip, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot, kind === 'unknown' && 'bg-transparent ring-1 ring-slate-500')} />
      {s.label}
    </span>
  );
}

export const SOURCE_STYLE: Record<Source, { label: string; help: string; cls: string }> = {
  'file': { label: 'file', help: 'Read from a specific file and line in the repository.', cls: 'bg-slate-100 text-slate-700 ring-slate-400/30' },
  'sampled-files': { label: 'sampled files', help: 'An aggregate counted across the source files the scanner actually read. There is no single line to cite.', cls: 'bg-sky-50 text-sky-900 ring-sky-600/30' },
  'git-history': { label: 'git history', help: 'Derived from the commit log, not from a file.', cls: 'bg-violet-50 text-violet-900 ring-violet-600/30' },
  'github-metadata': { label: 'GitHub metadata', help: 'Derived from the GitHub API record (description, stars, archived flag).', cls: 'bg-indigo-50 text-indigo-900 ring-indigo-600/30' },
  'tree-absence': { label: 'not in tree', help: 'The scanner looked for this across the file tree and did not find it. Not proof it does not exist elsewhere.', cls: 'bg-rose-50 text-rose-800 ring-rose-500/30' },
};

export function SourceBadge({ source, className }: { source?: Source; className?: string }) {
  if (!source || source === 'file') return null;
  const s = SOURCE_STYLE[source];
  return (
    <span title={s.help} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', s.cls, className)}>
      <span aria-hidden>↳</span>{s.label}
    </span>
  );
}

export function ConfBadge({ c, className }: { c: Confidence; className?: string }) {
  const n = c === 'high' ? 3 : c === 'medium' ? 2 : 1;
  return (
    <span title={`${c} confidence`} className={cn('inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600', className)}>
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={cn('w-1 rounded-sm', i <= n ? 'bg-indigo-600' : 'bg-slate-300')} style={{ height: 4 + i * 3 }} />
        ))}
      </span>
      {c} confidence
    </span>
  );
}

export function StageLadder({ stage, compact }: { stage: string; compact?: boolean }) {
  const idx = stageIndex(stage);
  return (
    <div className="flex items-center gap-2" title={STAGE_HELP[stage]}>
      <div className="flex items-center gap-1" aria-hidden>
        {STAGES.map((s, i) => (
          <span key={s} className={cn('h-2 rounded-full transition-all', compact ? 'w-3' : 'w-5', idx >= 0 && i <= idx ? 'bg-indigo-600' : 'bg-slate-200', idx < 0 && 'bg-slate-200')} />
        ))}
      </div>
      <span className={cn('text-xs font-semibold capitalize', idx < 0 ? 'text-slate-500' : 'text-indigo-900')}>{stage}</span>
    </div>
  );
}

export function RefLinks({ repo, refs, max = 6 }: { repo: Pick<Repo, 'url' | 'scan' | 'defaultBranch'>; refs: Ref[]; max?: number }) {
  if (!refs.length) return null;
  const shown = refs.slice(0, max);
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {shown.map((r, i) => (
        <a key={i} href={refUrl(repo, r)} target="_blank" rel="noreferrer" title={r.note || 'Open this exact line range at the inspected commit on GitHub'} className="max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-indigo-100 hover:text-indigo-900">
          {refLabel(r)}
        </a>
      ))}
      {refs.length > max && <span className="px-1 text-[11px] text-slate-500">+{refs.length - max} more</span>}
    </span>
  );
}

export function FindingRow({ repo, f }: { repo: Pick<Repo, 'url' | 'scan' | 'defaultBranch'>; f: Finding }) {
  return (
    <li className="flex gap-3 py-2">
      <div className="w-[76px] shrink-0 pt-0.5">
        <KindBadge kind={f.kind} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug text-slate-800">{f.text}</p>
        {f.note && <p className="text-xs italic text-slate-500">{f.note}</p>}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <ConfBadge c={f.confidence} />
          <SourceBadge source={f.source} />
        </div>
        <RefLinks repo={repo} refs={f.refs} />
      </div>
    </li>
  );
}

export const STATE_STYLE: Record<CheckState, { icon: string; label: string; cls: string }> = {
  present: { icon: '✓', label: 'Evidence found', cls: 'bg-emerald-600 text-white' },
  partial: { icon: '◐', label: 'Partial / mixed', cls: 'bg-amber-400 text-amber-950' },
  'not-found': { icon: '✕', label: 'Not found in inspected files', cls: 'bg-rose-100 text-rose-800 ring-1 ring-inset ring-rose-300' },
  unknown: { icon: '?', label: 'Unknown (can’t be told statically)', cls: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300' },
};

export function StateMark({ state, className }: { state: CheckState; className?: string }) {
  const s = STATE_STYLE[state];
  return (
    <span title={s.label} aria-label={s.label} className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold', s.cls, className)}>
      {s.icon}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-xl border border-slate-200 bg-white shadow-sm', className)}>{children}</div>;
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">{children}</h3>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function TallyBar({ t, className }: { t: { present: number; partial: number; notFound: number; unknown: number }; className?: string }) {
  const total = t.present + t.partial + t.notFound + t.unknown || 1;
  const seg = [
    ['present', 'bg-emerald-600', 'evidence found'],
    ['partial', 'bg-amber-400', 'partial'],
    ['notFound', 'bg-rose-300', 'not found'],
    ['unknown', 'bg-slate-300', 'unknown'],
  ] as const;
  return (
    <div className={cn('flex h-2 w-full overflow-hidden rounded-full bg-slate-100', className)} role="img" aria-label={seg.map(([k, , l]) => `${t[k]} ${l}`).join(', ')}>
      {seg.map(([k, c, l]) => (t[k] ? <span key={k} title={`${t[k]} ${l}`} className={c} style={{ width: `${(t[k] / total) * 100}%` }} /> : null))}
    </div>
  );
}

export function Legend({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600', className)}>
      <span className="inline-flex items-center gap-1.5"><svg width="30" height="8"><line x1="0" y1="4" x2="30" y2="4" stroke="#047857" strokeWidth="2.5" /></svg><b className="font-semibold text-emerald-800">Observed</b> read from a file</span>
      <span className="inline-flex items-center gap-1.5"><svg width="30" height="8"><line x1="0" y1="4" x2="30" y2="4" stroke="#d97706" strokeWidth="2.5" strokeDasharray="6 4" /></svg><b className="font-semibold text-amber-800">Inferred</b> by a stated rule</span>
      <span className="inline-flex items-center gap-1.5"><svg width="30" height="8"><line x1="0" y1="4" x2="30" y2="4" stroke="#64748b" strokeWidth="2.5" strokeDasharray="1.5 4" strokeLinecap="round" /></svg><b className="font-semibold text-slate-700">Unknown</b> couldn’t be determined</span>
    </div>
  );
}
