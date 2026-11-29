import { ExternalLink } from 'lucide-react';
import { DIMS, GATES, SCORE_LABELS, STAGES, STAGE_STYLE, STATUS_META } from '../lib/readiness';
import { SNAPSHOT_DATE } from '../data';
import { Card, Eyebrow, StatusBadge } from './ui';
import type { NodeStatus } from '../data/types';

const SOURCES = [
  { name: 'Floorplan (haydenschmitty)', url: 'https://github.com/haydenschmitty/floorplan', use: 'The map itself: plain-English parts, zoomable layers, guided flows, a health check with ready-to-paste fixes, “recent work” lighting up what changed, and dashed “blueprint” cards for what is only planned. This app borrows all of those ideas. Floorplan generates its maps with Claude Code or Codex. Here they are curated once and extendable by Quick scan.' },
  { name: 'C4 model (Simon Brown)', url: 'https://c4model.com', use: 'Zoom levels: portfolio → repo map → a part → its files. Same idea as Floorplan’s double-click zoom.' },
  { name: 'Technology Readiness Levels (NASA)', url: 'https://www.nasa.gov/directorates/somd/space-communications-navigation-program/technology-readiness-levels/', use: 'A staged ladder with explicit entry criteria, instead of a vibe. Simplified to five stages.' },
  { name: 'Production Readiness Review (Google SRE)', url: 'https://sre.google/sre-book/evolving-sre-engagement-model/', use: 'The dimensions: tests, automation, deploy and operate, security, ownership. Scored per area, then gated.' },
  { name: 'OpenSSF Scorecard & DORA', url: 'https://securityscorecards.dev', use: 'Observable signals instead of opinions: CI present, dependency updates, SECURITY.md, licence, delivery cadence.' },
];

export default function Method() {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-10 sm:px-6">
      <Eyebrow>Methodology</Eyebrow>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">How a repo gets its stage</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-ink-2">
        Stages are not picked by hand. Each repo is scored 0–4 on seven dimensions with written evidence, and the stage is the highest ladder rung whose gates <i>all</i> pass. The weakest link decides, which is why a repo with an excellent security story can still be Alpha.
      </p>

      <h2 className="mt-10 font-display text-2xl font-semibold">The ladder and its gates</h2>
      <Card className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-rule text-left text-[11px] font-semibold uppercase tracking-wide text-ink-2/70">
              <th className="px-4 py-3">Stage</th>
              {DIMS.map((d) => (
                <th key={d.id} className="px-2 py-3 text-center" title={d.question}>{d.short}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {STAGES.map((s) => (
              <tr key={s.id} className="border-b border-rule/60 last:border-0">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="h-3 w-3 rounded-sm" style={{ background: STAGE_STYLE[s.id].hex }} />
                    {s.label}
                  </div>
                  <div className="mt-0.5 max-w-[240px] text-xs text-ink-2">{s.blurb}</div>
                </td>
                {DIMS.map((d) => {
                  const need = GATES[s.id][d.id];
                  return (
                    <td key={d.id} className="px-2 py-3 text-center">
                      {need === undefined ? <span className="text-ink-2/30">·</span> : <span className="inline-flex h-7 w-9 items-center justify-center rounded-md bg-paper font-bold tabular-nums ring-1 ring-rule">≥{need}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-2 text-xs text-ink-2/80">“n/a” dimensions (for example, Deploy for a methodology repo) count as met. A stage also requires all lower stages.</p>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="font-display text-2xl font-semibold">The seven dimensions</h2>
          <ul className="mt-3 space-y-2">
            {DIMS.map((d) => (
              <li key={d.id} className="rounded-xl border border-rule bg-white/70 px-4 py-3">
                <div className="font-semibold">{d.label}</div>
                <div className="text-sm text-ink-2">{d.question}</div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {SCORE_LABELS.map((l, i) => (
              <span key={l} className="rounded-md bg-paper px-2 py-1 font-medium ring-1 ring-rule">{i} = {l}</span>
            ))}
          </div>
        </div>
        <div>
          <h2 className="font-display text-2xl font-semibold">Box status on the map</h2>
          <p className="mt-2 text-sm text-ink-2">Floorplan’s “blueprint vs built” idea, extended: each box says how real it is.</p>
          <ul className="mt-3 space-y-2">
            {(Object.keys(STATUS_META) as NodeStatus[]).map((s) => (
              <li key={s} className="flex items-center gap-3 rounded-xl border border-rule bg-white/70 px-4 py-3">
                <StatusBadge status={s} />
                <span className="text-sm text-ink-2">{STATUS_META[s].blurb}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-6 font-semibold">Where each claim comes from</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-2">
            <li><b className="text-ink">Observed:</b> seen in the file tree, CI runs or commit history.</li>
            <li><b className="text-ink">Declared:</b> the repo’s own README/TODO says so.</li>
            <li><b className="text-ink">Inferred:</b> my judgement. Verify before acting.</li>
          </ul>
        </div>
      </div>

      <h2 className="mt-12 font-display text-2xl font-semibold">Methods borrowed</h2>
      <div className="mt-4 space-y-3">
        {SOURCES.map((s) => (
          <Card key={s.name} className="p-4">
            <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline">
              {s.name} <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{s.use}</p>
          </Card>
        ))}
      </div>

      <h2 className="mt-12 font-display text-2xl font-semibold">How the data was gathered, and its limits</h2>
      <Card className="mt-4 space-y-3 p-5 text-sm leading-relaxed text-ink-2">
        <p>Snapshot taken <b className="text-ink">{SNAPSHOT_DATE}</b> from the GitHub REST API (repo metadata, recursive file trees, workflow runs, commit counts) plus each repo’s README and key docs. The ten repos were chosen to cover the whole spectrum, from a five-document spec (<code className="rounded bg-paper px-1">cryogenic-systems</code>) to repos with eleven CI workflows.</p>
        <p>The maps, plain-English descriptions and scores were written by reading READMEs, file trees and CI results, <b className="text-ink">not by running the code or reading every file</b>. Treat “Built” as “implemented and evidenced by tests or CI”, not “proven correct”. Use “Sync live” in the header to refresh push dates, issue counts and CI status straight from GitHub.</p>
        <p>To correct a score or description, edit the matching file in <code className="rounded bg-paper px-1">src/data/repos/</code>. The stage and blockers recompute automatically.</p>
      </Card>
    </div>
  );
}
