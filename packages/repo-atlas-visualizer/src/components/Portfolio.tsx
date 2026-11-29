import { useMemo, useState } from 'react';
import { AlertOctagon, ArrowUpRight, GitCommit, Map as MapIcon, Gauge, Wrench } from 'lucide-react';
import type { Dim, RepoData } from '../data/types';
import { DIMS, STAGES, STAGE_STYLE, blockerSentence, overallPct, repoStage, stageIndex } from '../lib/readiness';
import { useLive } from '../lib/live';
import { repoLink } from '../lib/route';
import { ago, ciState } from '../lib/util';
import { Card, CiBadge, Eyebrow, ScoreRing, StageBadge, StageLadder } from './ui';
import { cn } from '../utils/cn';
import type { Stage } from '../data/types';

type Sort = 'ready' | 'stage' | 'pushed' | 'name';

const HEAT = ['#fecdd3', '#fed7aa', '#fde68a', '#bbf7d0', '#6ee7b7'];

export default function Portfolio() {
  const { allRepos, getMeta } = useLive();
  const [filter, setFilter] = useState<Stage | 'all'>('all');
  const [sort, setSort] = useState<Sort>('ready');

  const rows = useMemo(
    () =>
      allRepos.map((r) => ({
        r,
        stage: repoStage(r),
        pct: overallPct(r.scores),
        meta: getMeta(r.id),
      })),
    [allRepos, getMeta],
  );

  const shown = rows
    .filter((x) => filter === 'all' || x.stage === filter)
    .sort((a, b) => {
      if (sort === 'ready') return b.pct - a.pct;
      if (sort === 'stage') return stageIndex(b.stage) - stageIndex(a.stage) || b.pct - a.pct;
      if (sort === 'pushed') return (b.meta?.pushed ?? '').localeCompare(a.meta?.pushed ?? '');
      return a.r.name.localeCompare(b.r.name);
    });

  const counts = Object.fromEntries(STAGES.map((s) => [s.id, rows.filter((x) => x.stage === s.id).length])) as Record<Stage, number>;
  const redCi = rows.filter((x) => ['red', 'mixed'].includes(ciState(x.meta?.ci.workflows))).length;
  const highs = rows.flatMap((x) => x.r.findings.filter((f) => f.severity === 'high').map((f) => ({ r: x.r, f })));
  const noLicense = rows.filter((x) => x.meta && !x.meta.license).length;
  const noTests = rows.filter((x) => x.meta && x.meta.anatomy.signals.testFiles === 0).length;
  const noSecurity = rows.filter((x) => x.meta && !x.meta.anatomy.signals.security).length;

  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-20 sm:px-6">
      {/* hero */}
      <section className="grid gap-8 pb-10 pt-10 lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <div>
          <Eyebrow>Repo Floorplan Atlas · {allRepos.length} repos mapped</Eyebrow>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            See how every repo <span className="text-accent">actually</span> fits together, and how close it is to shipping.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">
            Each repo is drawn as a floorplan you can click through: the parts, the flow between them, what is real and what is only a plan. Every one is graded on the same production scorecard, so “spec”, “prototype” and “nearly there” stop being a feeling.
          </p>
          <div className="mt-6 grid max-w-2xl gap-3 sm:grid-cols-3">
            {[
              { i: <MapIcon className="h-5 w-5" />, t: 'Map it', d: 'Plain-English parts, files and flows, from Floorplan’s method.' },
              { i: <Gauge className="h-5 w-5" />, t: 'Grade it', d: 'Seven readiness dimensions with evidence and gates per stage.' },
              { i: <Wrench className="h-5 w-5" />, t: 'Fix it', d: 'Health findings with copy-paste prompts for Claude Code or Codex.' },
            ].map((s) => (
              <div key={s.t} className="rounded-2xl border border-rule bg-white/70 p-4">
                <div className="flex items-center gap-2 font-semibold text-accent">{s.i}{s.t}</div>
                <p className="mt-1 text-[13px] leading-snug text-ink-2">{s.d}</p>
              </div>
            ))}
          </div>
        </div>

        <Card className="p-5">
          <Eyebrow>Portfolio at a glance</Eyebrow>
          <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-[#e7e1d2]">
            {STAGES.map((s) => (
              <div key={s.id} title={`${s.label}: ${counts[s.id]}`} style={{ width: `${(counts[s.id] / Math.max(1, rows.length)) * 100}%`, background: STAGE_STYLE[s.id].hex }} />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
            {STAGES.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STAGE_STYLE[s.id].hex }} />
                <span className="text-ink-2">{s.short}</span>
                <span className="ml-auto font-bold tabular-nums">{counts[s.id]}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-rule pt-4">
            <Stat label="Red / mixed CI" value={redCi} tone={redCi ? 'bad' : 'ok'} />
            <Stat label="High findings" value={highs.length} tone={highs.length ? 'bad' : 'ok'} />
            <Stat label="Production-ready" value={counts.production} tone="neutral" />
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-2/80">
            <b className="text-ink">Honest headline:</b> none of these ten clears every production gate yet. {counts.beta} are Beta, and for each one a short list of concrete blockers stands in the way.
          </p>
        </Card>
      </section>

      {/* controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-6">
        <div className="flex flex-wrap gap-2">
          <FilterChip active={filter === 'all'} onClick={() => setFilter('all')}>All {rows.length}</FilterChip>
          {STAGES.map((s) => (
            <FilterChip key={s.id} active={filter === s.id} disabled={!counts[s.id]} onClick={() => setFilter(s.id)}>
              <span className="h-2 w-2 rounded-full" style={{ background: STAGE_STYLE[s.id].hex }} />
              {s.short} {counts[s.id]}
            </FilterChip>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-lg border border-rule bg-white px-2.5 py-1.5 text-sm font-medium text-ink">
            <option value="ready">Most ready</option>
            <option value="stage">Stage</option>
            <option value="pushed">Recently pushed</option>
            <option value="name">Name</option>
          </select>
        </label>
      </div>

      {/* cards */}
      <section className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-live="polite">
        {shown.map(({ r, stage, pct, meta }) => (
          <RepoCard key={r.id} r={r} stage={stage} pct={pct} pushed={meta?.pushed} commits={meta?.commits ?? null} ci={ciState(meta?.ci.workflows)} />
        ))}
      </section>

      {/* heatmap + attention */}
      <section className="mt-12 grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <Card className="overflow-hidden">
          <div className="border-b border-rule px-5 py-4">
            <h2 className="font-display text-xl font-semibold">Readiness heatmap</h2>
            <p className="text-sm text-ink-2">Seven dimensions, 0 to 4. Weakest cells decide the stage. Click a row to open its scorecard.</p>
          </div>
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-ink-2/70">
                  <th className="px-5 py-2.5">Repo</th>
                  {DIMS.map((d) => (
                    <th key={d.id} className="px-1 py-2.5 text-center" title={d.question}>{d.short}</th>
                  ))}
                  <th className="px-3 py-2.5 text-right">Stage</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].sort((a, b) => b.pct - a.pct).map(({ r, stage }) => (
                  <tr key={r.id} className="border-t border-rule/70 hover:bg-paper/70">
                    <td className="px-5 py-2">
                      <a href={repoLink(r.id, { tab: 'readiness' })} className="font-semibold hover:text-accent">{r.name}</a>
                    </td>
                    {DIMS.map((d) => (
                      <td key={d.id} className="px-1 py-1.5 text-center">
                        <Cell v={r.scores[d.id as Dim].score} />
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right"><StageBadge stage={stage} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-5 w-5 text-rose-600" />
              <h2 className="font-display text-xl font-semibold">Attention queue</h2>
            </div>
            <p className="mt-1 text-sm text-ink-2">High-severity findings across the portfolio.</p>
            <ul className="mt-3 space-y-2">
              {highs.slice(0, 8).map(({ r, f }) => (
                <li key={r.id + f.id}>
                  <a href={repoLink(r.id, { tab: 'health' })} className="group block rounded-xl border border-rule p-3 transition hover:border-rose-300 hover:bg-rose-50/40">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-2/70">{r.name}</div>
                    <div className="mt-0.5 flex items-start justify-between gap-2 text-[13px] font-semibold leading-snug">
                      {f.title}
                      <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-ink-2/40 group-hover:text-rose-600" />
                    </div>
                  </a>
                </li>
              ))}
              {highs.length === 0 && <li className="text-sm text-ink-2">Nothing flagged high. Nice.</li>}
            </ul>
          </Card>

          <Card className="p-5">
            <h2 className="font-display text-xl font-semibold">Patterns across repos</h2>
            <ul className="mt-3 space-y-2.5 text-sm">
              <Pattern n={noLicense} total={rows.length} text="have no LICENSE file" />
              <Pattern n={noTests} total={rows.length} text="have zero test files" />
              <Pattern n={noSecurity} total={rows.length} text="have no SECURITY.md" />
              <Pattern n={redCi} total={rows.length} text="have red or mixed CI right now" />
            </ul>
            <p className="mt-3 text-xs text-ink-2/70">These are cheap, portfolio-wide wins: one template repo with LICENSE, SECURITY.md and a CI starter fixes most of them.</p>
          </Card>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: 'ok' | 'bad' | 'neutral' }) {
  return (
    <div>
      <div className={cn('text-3xl font-bold tabular-nums', tone === 'bad' && 'text-rose-600', tone === 'ok' && 'text-emerald-600')}>{value}</div>
      <div className="text-[11px] font-medium uppercase leading-tight tracking-wide text-ink-2/70">{label}</div>
    </div>
  );
}

function FilterChip({ children, active, disabled, onClick }: { children: React.ReactNode; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-pressed={active} className={cn('inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition disabled:opacity-35', active ? 'border-ink bg-ink text-white' : 'border-rule bg-white text-ink-2 hover:border-ink-2')}>
      {children}
    </button>
  );
}

function Cell({ v }: { v: number | null }) {
  if (v === null) return <span className="mx-auto flex h-7 w-9 items-center justify-center rounded-md text-[10px] font-medium text-ink-2/50 hatch-planned ring-1 ring-rule">n/a</span>;
  return (
    <span className="mx-auto flex h-7 w-9 items-center justify-center rounded-md text-xs font-bold tabular-nums text-ink/80" style={{ background: HEAT[v] }}>
      {v}
    </span>
  );
}

function Pattern({ n, total, text }: { n: number; total: number; text: string }) {
  return (
    <li className="flex items-center gap-3">
      <div className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-[#e7e1d2]">
        <div className="h-full rounded-full bg-amber-500" style={{ width: `${(n / Math.max(1, total)) * 100}%` }} />
      </div>
      <span><b className="tabular-nums">{n}</b> of {total} {text}</span>
    </li>
  );
}

function RepoCard({ r, stage, pct, pushed, commits, ci }: { r: RepoData; stage: Stage; pct: number; pushed?: string; commits: number | null; ci: ReturnType<typeof ciState> }) {
  const issues = r.findings.filter((f) => f.severity === 'high').length;
  return (
    <a href={repoLink(r.id)} className="group relative flex flex-col rounded-2xl border border-rule bg-white/85 p-5 shadow-[0_1px_0_rgba(22,34,59,0.04)] transition hover:-translate-y-0.5 hover:border-ink/40 hover:shadow-lg">
      <div className="flex items-start gap-4">
        <ScoreRing pct={pct} stage={stage} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate font-display text-xl font-semibold leading-tight group-hover:text-accent">{r.name}</h3>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-2/40 transition group-hover:text-accent" />
          </div>
          <div className="mt-0.5 text-xs font-medium text-ink-2">{r.kind}</div>
        </div>
      </div>
      <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-ink-2">{r.tagline}</p>
      <div className="mt-4">
        <StageLadder stage={stage} compact />
        <div className="mt-2 flex items-center justify-between gap-2">
          <StageBadge stage={stage} />
          <span className="text-right text-[11px] leading-tight text-ink-2/80">{blockerSentence(r)}</span>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-rule/70 pt-3 text-xs text-ink-2">
        <CiBadge state={ci} />
        {issues > 0 && <span className="inline-flex items-center gap-1 font-semibold text-rose-700">{issues} high</span>}
        <span className="ml-auto inline-flex items-center gap-1.5">
          <GitCommit className="h-3.5 w-3.5" />
          {commits ?? '?'} · {ago(pushed)}
        </span>
      </div>
      {r.id.startsWith('scan-') && <span className="absolute right-4 top-4 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-700 ring-1 ring-sky-200">scan</span>}
    </a>
  );
}
