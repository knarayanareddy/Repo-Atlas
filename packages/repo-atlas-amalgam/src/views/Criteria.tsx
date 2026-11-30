import { atlas } from '../lib/atlas';
import { Card, SectionTitle } from '../components/ui';
import { cn } from '../utils/cn';

const DECISIONS = [
  { n: 1, q: 'The score', a: 'No rollup. Per-dimension status with named blocking gaps.', why: 'Build A averaged the dimensions into overallPct. Prompt B says not to rely on “one opaque score”, and an unweighted mean hides which dimension is failing: a repository with excellent docs and a committed credential would score “70%”. Each readiness dimension now lists the pathway items that block it (the gate half of Google’s production-readiness review) and the verdict is tripwire’s pass / fail / error, which names criteria. overallPct was not ported.' },
  { n: 2, q: 'Stage vocabulary', a: 'Prompt B’s seven values, with entry criteria in code.', why: 'spec only, scaffold, prototype, pilot/beta, deployed/in use, archived, unknown. Build A’s five rungs cannot say “archived” or “we do not know”, and “unknown” is an honest answer a static scan often has to give. The five-rung NASA-TRL-style simplification was rejected for that reason; the TRL source itself could not be fetched, so it is labelled owner-supplied.' },
  { n: 3, q: '“production” as a label', a: 'Renamed to deployed/in use.', why: 'Prompt B forbids treating “production-ready” as a certification, and a rung named production invites exactly that reading. deployed/in use describes what is observable (a live URL plus hosting configuration) and the app says real use is never verified statically.' },
];

export function Criteria() {
  const c = atlas.criteria;
  const ported = c.tripwire.rules.filter((r) => r.port === 'pattern-port').length;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Criteria layer &amp; decisions</h1>
        <p className="mt-1 text-sm text-slate-700">The instruments used to judge each repository, and the three conflicts between the original prompts, resolved in writing.</p>
      </div>

      <Card className="p-4">
        <SectionTitle>Decisions recorded</SectionTitle>
        <ol className="space-y-3">{DECISIONS.map((d) => (
          <li key={d.n} className="rounded-lg border border-slate-200 p-3">
            <div className="text-sm font-bold text-slate-900">{d.n}. {d.q}: <span className="text-indigo-800">{d.a}</span></div>
            <p className="mt-1 text-sm text-slate-700">{d.why}</p>
          </li>
        ))}</ol>
      </Card>

      <Card className="p-4">
        <SectionTitle hint="Rule checks only read the tree. test/command checks execute code and are never run here.">Instruments</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs uppercase text-slate-500"><tr><th className="py-1 pr-3">Facet</th><th className="pr-3">Instrument</th><th className="pr-3">Mode</th><th>How it is used</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{c.instruments.map((i) => (
              <tr key={i.instrument} className="align-top"><td className="py-2 pr-3 text-slate-700">{i.facet}</td><td className="pr-3 font-semibold text-slate-900">{i.instrument}</td><td className="pr-3"><span className={cn('rounded px-1.5 py-0.5 text-[11px] font-semibold', i.mode === 'runtime' ? 'bg-rose-50 text-rose-800' : i.mode.startsWith('static') ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700')}>{i.mode}</span></td><td className="text-slate-700">{i.use}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-slate-600">{c.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </Card>

      <Card className="p-4">
        <SectionTitle hint={`${c.tripwire.source} @ ${c.tripwire.commit.slice(0, 7)} · v${c.tripwire.version} · ${ported} of ${c.tripwire.rules.length} rules ported by pattern`}>saaf-tripwire rules</SectionTitle>
        <ul className="divide-y divide-slate-100">
          {c.tripwire.rules.map((r) => (
            <li key={r.id} className="py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-white">{r.id}</code>
                <span className="font-semibold text-slate-900">{r.title}</span>
                <span className="rounded bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-700">{r.severity}</span>
                <span className="text-[11px] text-slate-500">{r.class}</span>
                <span className={cn('rounded-full px-2 text-[11px] font-semibold', r.port === 'pattern-port' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900')}>{r.port === 'pattern-port' ? 'ported by pattern' : 'not ported'}</span>
              </div>
              <p className="text-xs text-slate-600">{r.why}{r.seenIn.length ? ` Seen in: ${r.seenIn.join(', ')}.` : ''}</p>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">The ported detectors re-implement tripwire’s rules as patterns over the files the scanner read. They are approximations. For an authoritative result run saaf-tripwire’s own read-only <code>rule</code> checks.</p>
      </Card>

      <Card className="p-4">
        <SectionTitle>OpenSSF Baseline</SectionTitle>
        <p className="text-sm text-slate-700">{c.osps.total} controls ({c.osps.byLevel['1']} / {c.osps.byLevel['2']} / {c.osps.byLevel['3']} across levels 1 / 2 / 3). Six are file-observable and drive pathway items: <span className="font-mono text-xs">{c.osps.used.join(', ')}</span>. The rest need repository settings, release data or human judgement, so they appear as “cannot determine”, never as a result.</p>
        <p className="mt-1 text-xs text-slate-500">Source: {c.osps.source}</p>
      </Card>
    </div>
  );
}
