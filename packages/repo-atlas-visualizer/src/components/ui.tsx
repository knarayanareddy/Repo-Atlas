import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, Hammer, ShieldAlert, XCircle } from 'lucide-react';
import type { NodeStatus, Severity, Stage } from '../data/types';
import { STAGES, STAGE_STYLE, STATUS_META, stageIndex } from '../lib/readiness';
import { CI_META, type CiState } from '../lib/util';
import { cn } from '../utils/cn';

export function StageBadge({ stage, className }: { stage: Stage; className?: string }) {
  const s = STAGE_STYLE[stage];
  const label = STAGES.find((x) => x.id === stage)!.label;
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1', s.bg, s.text, s.ring, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} />
      {label}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: NodeStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold', className)}
      style={{ background: m.soft, color: m.text, boxShadow: `inset 0 0 0 1px ${m.hex}33` }}
    >
      <StatusIcon status={status} className="h-3 w-3" />
      {m.label}
    </span>
  );
}

export function StatusIcon({ status, className }: { status: NodeStatus; className?: string }) {
  const color = STATUS_META[status].hex;
  switch (status) {
    case 'built':
      return <CheckCircle2 className={className} style={{ color }} />;
    case 'partial':
      return <Hammer className={className} style={{ color }} />;
    case 'mock':
      return <CircleDashed className={className} style={{ color }} />;
    case 'planned':
      return <CircleDashed className={className} style={{ color }} />;
    case 'broken':
      return <XCircle className={className} style={{ color }} />;
  }
}

export function CiBadge({ state, className }: { state: CiState; className?: string }) {
  const m = CI_META[state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1', m.cls, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} />
      {m.label}
    </span>
  );
}

export const SEV_META: Record<Severity, { label: string; cls: string; icon: ReactNode }> = {
  high: { label: 'High', cls: 'bg-rose-50 text-rose-800 ring-rose-200', icon: <ShieldAlert className="h-4 w-4 text-rose-600" /> },
  medium: { label: 'Medium', cls: 'bg-amber-50 text-amber-800 ring-amber-200', icon: <AlertTriangle className="h-4 w-4 text-amber-600" /> },
  low: { label: 'Low', cls: 'bg-slate-100 text-slate-700 ring-slate-200', icon: <AlertTriangle className="h-4 w-4 text-slate-500" /> },
  good: { label: 'Good sign', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" /> },
};

export function ScoreRing({ pct, stage, size = 56 }: { pct: number; stage: Stage; size?: number }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`${pct}% ready`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e7e1d2" strokeWidth={6} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={STAGE_STYLE[stage].hex}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-[13px] font-bold tabular-nums">{pct}</div>
    </div>
  );
}

export function StageLadder({ stage, compact = false }: { stage: Stage; compact?: boolean }) {
  const idx = stageIndex(stage);
  return (
    <div className="w-full">
      <div className="flex gap-1">
        {STAGES.map((s, i) => (
          <div key={s.id} className="flex-1">
            <div
              className={cn('h-1.5 rounded-full transition-colors', compact ? '' : 'h-2')}
              style={{ background: i <= idx ? STAGE_STYLE[stage].hex : '#e7e1d2', opacity: i === idx ? 1 : i < idx ? 0.55 : 1 }}
            />
            {!compact && (
              <div className={cn('mt-1.5 text-center text-[10px] font-medium uppercase tracking-wide', i === idx ? 'text-ink' : 'text-ink-2/60')}>{s.short}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-2/70', className)}>{children}</div>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-rule bg-white/80 shadow-[0_1px_0_rgba(22,34,59,0.04)]', className)}>{children}</div>;
}

export function Chip({ children, className, onClick, title }: { children: ReactNode; className?: string; onClick?: () => void; title?: string }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-rule bg-paper px-2 py-0.5 text-xs font-medium text-ink-2',
        onClick && 'cursor-pointer transition hover:border-accent hover:text-accent',
        className,
      )}
    >
      {children}
    </Tag>
  );
}
