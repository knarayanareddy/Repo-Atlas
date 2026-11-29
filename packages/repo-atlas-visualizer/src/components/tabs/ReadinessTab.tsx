import { useEffect, useState } from 'react';
import { ArrowRight, Check, Lock, Quote } from 'lucide-react';
import type { Dim, RepoData } from '../../data/types';
import { DIMS, GATES, SCORE_LABELS, STAGES, STAGE_STYLE, blockersFor, deriveStage, nextStage, overallPct, stageIndex, stageLabel } from '../../lib/readiness';
import { Card, Eyebrow, StageBadge } from '../ui';
import { cn } from '../../utils/cn';

function Radar({ repo }: { repo: RepoData }) {
  const stage = deriveStage(repo.scores);
  const target = nextStage(stage) ?? 'production';
  const gate = GATES[target];
  const S = 360;
  const c = S / 2;
  const R = 112;
  const n = DIMS.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [c + Math.cos(a) * (R * v) / 4, c + Math.sin(a) * (R * v) / 4] as const;
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(',')).join(' ');
  const cur = DIMS.map((d) => repo.scores[d.id].score ?? 0);
  const need = DIMS.map((d) => Math.max(gate[d.id] ?? 0, 0));
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[380px]" role="img" aria-label="Readiness radar chart">
      {[1, 2, 3, 4].map((r) => (
        <polygon key={r} points={poly(DIMS.map(() => r))} fill={r === 4 ? 'rgba(255,255,255,0.7)' : 'none'} stroke="#d9d2c0" strokeWidth={1} />
      ))}
      {DIMS.map((_, i) => {
        const [x, y] = pt(i, 4);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="#e4dece" />;
      })}
      <polygon points={poly(need)} fill="rgba(15,23,42,0.03)" stroke="#16223b" strokeWidth={1.5} strokeDasharray="5 4" />
      <polygon points={poly(cur)} fill={STAGE_STYLE[stage].hex + '33'} stroke={STAGE_STYLE[stage].hex} strokeWidth={2.5} strokeLinejoin="round" />
      {DIMS.map((d, i) => {
        const [x, y] = pt(i, repo.scores[d.id].score ?? 0);
        const [lx, ly] = pt(i, 4.75);
        const na = repo.scores[d.id].score === null;
        return (
          <g key={d.id}>
            <circle cx={x} cy={y} r={4} fill={na ? '#fff' : STAGE_STYLE[stage].hex} stroke={STAGE_STYLE[stage].hex} strokeWidth={2} />
            <text x={lx} y={ly} textAnchor={Math.abs(lx - c) < 8 ? 'middle' : lx > c ? 'start' : 'end'} dominantBaseline="middle" fontSize={11} fontWeight={600} fill="#16223b">
              {d.short}
              {na ? ' · n/a' : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function ReadinessTab({ repo }: { repo: RepoData }) {
  const stage = deriveStage(repo.scores);
  const nx = nextStage(stage);
  const blockers = nx ? blockersFor(repo.scores, nx) : [];
  const pct = overallPct(repo.scores);
  const key = `atlas.check.${repo.id}`;
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => {
    try {
      setDone(JSON.parse(localStorage.getItem(key) ?? '[]'));
    } catch {
      setDone([]);
    }
  }, [key]);
  const toggle = (i: number) => {
    const next = done.includes(i) ? done.filter((x) => x !== i) : [...done, i];
    setDone(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const idx = stageIndex(stage);
  const needFor = (d: Dim) => (nx ? GATES[nx][d] : undefined);

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <Eyebrow>Where it stands</Eyebrow>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <StageBadge stage={stage} className="px-3 py-1 text-sm" />
              <span className="text-sm font-medium text-ink-2">{pct}% of the production scorecard</span>
            </div>
            <p className="mt-3 text-[15px] leading-relaxed">{repo.verdict}</p>
            {repo.selfDeclared && (
              <p className="mt-3 flex gap-2 rounded-xl bg-paper p-3 text-[13px] text-ink-2">
                <Quote className="mt-0.5 h-4 w-4 shrink-0 text-ink-2/50" />
                <span>
                  <span className="font-semibold text-ink">What the repo says about itself: </span>
                  {repo.selfDeclared}
                </span>
              </p>
            )}
          </div>
        </div>

        <ol className="mt-6 grid gap-2 sm:grid-cols-5">
          {STAGES.map((s, i) => {
            const reached = i <= idx;
            const current = i === idx;
            return (
              <li key={s.id} className={cn('relative rounded-xl border p-3 text-xs', current ? 'border-ink bg-white shadow-sm' : 'border-rule bg-paper/60', !reached && 'opacity-70')}>
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide" style={{ color: reached ? STAGE_STYLE[s.id].hex : '#8a96ab' }}>
                  {reached ? <Check className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {s.short}
                </div>
                <div className="mt-1 font-semibold text-ink">{s.label}</div>
                <p className="mt-1 leading-snug text-ink-2/80">{s.blurb}</p>
                {current && <span className="absolute -top-2 right-3 rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">You are here</span>}
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <Card className="p-5">
          <Eyebrow>Production scorecard</Eyebrow>
          <Radar repo={repo} />
          <div className="mt-2 flex items-center justify-center gap-5 text-[11px] text-ink-2">
            <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5" style={{ background: STAGE_STYLE[stage].hex }} />Today</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-0 w-5 border-t-2 border-dashed border-ink" />Needed for {stageLabel(nx ?? 'production')}</span>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <Eyebrow>{nx ? `Path to ${stageLabel(nx)}` : 'Stay production-ready'}</Eyebrow>
            {nx && blockers.length > 0 && (
              <div className="mt-3 space-y-2">
                {blockers.map((b) => {
                  const d = DIMS.find((x) => x.id === b.dim)!;
                  return (
                    <div key={b.dim} className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2 text-sm">
                      <span className="rounded-md bg-white px-1.5 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">{b.have} → {b.need}</span>
                      <span className="font-semibold">{d.label}</span>
                      <span className="hidden text-xs text-ink-2 sm:inline">{d.question}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {nx && blockers.length === 0 && <p className="mt-2 text-sm text-ink-2">All gates for {stageLabel(nx)} are already met.</p>}
            <div className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-2/70">Concrete next steps</div>
            <ul className="mt-2 space-y-1.5">
              {repo.next.map((t, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-paper">
                    <input type="checkbox" checked={done.includes(i)} onChange={() => toggle(i)} className="mt-1 h-4 w-4 accent-teal-700" />
                    <span className={cn(done.includes(i) && 'text-ink-2/50 line-through')}>{t}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-ink-2/60">Check-offs are saved in this browser only.</p>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {DIMS.map((d) => {
          const s = repo.scores[d.id];
          const need = needFor(d.id);
          const short = s.score !== null && need !== undefined && s.score < need;
          return (
            <Card key={d.id} className={cn('p-4', short && 'ring-1 ring-rose-200')}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{d.label}</div>
                  <div className="text-xs text-ink-2/80">{d.question}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold tabular-nums">{s.score === null ? 'n/a' : `${s.score}/4`}</div>
                  <div className="text-[11px] text-ink-2/70">{s.score === null ? 'not applicable' : SCORE_LABELS[s.score]}</div>
                </div>
              </div>
              <div className="mt-3 flex gap-1" aria-hidden>
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="relative h-2 flex-1 rounded-full bg-[#e7e1d2]">
                    {s.score !== null && i <= s.score && <div className="absolute inset-0 rounded-full" style={{ background: STAGE_STYLE[stage].hex }} />}
                    {need === i && <div className="absolute -top-1 bottom-[-4px] right-0 w-0.5 bg-ink" title={`Needed for ${stageLabel(nx!)}`} />}
                  </div>
                ))}
              </div>
              {short && (
                <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                  <ArrowRight className="h-3 w-3" />
                  Needs {need} for {stageLabel(nx!)}
                </div>
              )}
              <ul className="mt-3 space-y-1 text-[13px] text-ink-2">
                {s.evidence.map((e, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-2/50" />
                    {e}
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
