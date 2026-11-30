import { useState } from 'react';
import type { PathwayItem, Repo } from '../../types';
import { cn } from '../../utils/cn';
import { Card, ConfBadge, KindBadge, RefLinks, SectionTitle, STATE_STYLE, StateMark } from '../../components/ui';

const EFFORT: Record<string, string> = { trivial: 'bg-emerald-50 text-emerald-800 ring-emerald-600/30', small: 'bg-sky-50 text-sky-800 ring-sky-600/30', medium: 'bg-amber-50 text-amber-900 ring-amber-600/30', large: 'bg-rose-50 text-rose-800 ring-rose-600/30' };
const SEV: Record<string, string> = { critical: 'bg-rose-700 text-white', high: 'bg-rose-100 text-rose-800', medium: 'bg-amber-100 text-amber-900', low: 'bg-slate-100 text-slate-700' };
const checkKind = (c: PathwayItem['check']) => Object.keys(c)[0] as 'rule' | 'test' | 'command';
const checkText = (c: PathwayItem['check']) => Object.values(c)[0] as string;

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined); }} className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">{done ? 'Copied' : label}</button>;
}

export function PathwayTab({ repo }: { repo: Repo }) {
  const p = repo.pathway;
  const [facet, setFacet] = useState<string>('all');
  const facets = ['all', ...Array.from(new Set(p.items.map((i) => i.facet)))];
  const items = p.items.filter((i) => facet === 'all' || i.facet === facet);
  const v = p.verdict;
  return (
    <div className="space-y-5">
      <Card className="p-4">
        <SectionTitle hint="Ordered by the stage it blocks, then effort. Work top-down; stop when the list is empty.">Pathway to production for {repo.name}</SectionTitle>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
            <div className="text-xs font-bold uppercase text-slate-500">Where it is</div>
            <div className="mt-1 text-lg font-bold capitalize text-slate-900">{repo.stage.value}</div>
            <div className="text-xs text-slate-600">{p.nextRung ? <>Next rung: <b>{p.nextRung}</b></> : 'Top of the ladder, or off it (archived/unknown).'}</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
            <div className="text-xs font-bold uppercase text-slate-500">Open items</div>
            <div className="mt-1 text-lg font-bold text-slate-900">{p.items.length}</div>
            <div className="text-xs text-slate-600">{p.items.filter((i) => i.status === 'open').length} observed gaps · {p.items.filter((i) => i.status === 'unknown').length} need a tool run (status unknown)</div>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
            <div className="text-xs font-bold uppercase text-slate-500">Gate verdict (tripwire shape)</div>
            <div className="mt-1 text-lg font-bold uppercase text-slate-900">{v.verdict} <span className="text-xs font-semibold normal-case text-slate-500">exit {p.exitCode}</span></div>
            <div className="text-xs text-slate-600">{v.summary.pass} pass · {v.summary.fail} fail · {v.summary.error} not run (read-only)</div>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-600">This is a gate you can act on, not a score. “Not run” means a <code>test</code>/<code>command</code> check was recommended but never executed here, exactly as saaf-tripwire refuses them without <code>--allow-exec</code>. No result from Lighthouse or axe-core appears anywhere: those need a running page.</p>
      </Card>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by facet">
        {facets.map((f) => <button key={f} onClick={() => setFacet(f)} aria-selected={facet === f} role="tab" className={cn('rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset', facet === f ? 'bg-indigo-700 text-white ring-indigo-700' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}>{f}</button>)}
      </div>

      {items.length === 0 ? (
        <Card className="p-5 text-sm text-slate-700">{p.items.length === 0 ? <>No gap was found by the detectors that apply to this repository. That is not a certificate: see “Cannot be determined” below.</> : 'No items in this facet.'}</Card>
      ) : (
        <ol className="space-y-3">
          {items.map((it, idx) => <Item key={it.id} it={it} n={idx + 1} repo={repo} />)}
        </ol>
      )}

      <Card className="p-4">
        <SectionTitle hint="Each dimension names what blocks it, instead of a number">Gates by readiness dimension</SectionTitle>
        <ul className="grid gap-2 md:grid-cols-2">
          {(Object.keys(p.gates) as (keyof typeof p.gates)[]).map((d) => {
            const g = p.gates[d];
            return (
              <li key={d} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-center justify-between"><b className="capitalize">{d.replace(/([A-Z])/g, ' $1')}</b><span className={cn('rounded-full px-2 text-[11px] font-semibold', g.blockedBy.length ? 'bg-rose-100 text-rose-800' : g.open.length ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800')}>{g.blockedBy.length ? `${g.blockedBy.length} blocking` : g.open.length ? `${g.open.length} open, none blocking` : 'nothing found'}</span></div>
                {g.open.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-slate-700">{g.open.map((id) => <li key={id}>{p.items.find((i) => i.id === id)?.title}{g.blockedBy.includes(id) ? ` (blocks ${p.items.find((i) => i.id === id)?.blocking})` : ''}</li>)}</ul>}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="p-4">
        <SectionTitle hint="Cannot be determined from files: never guessed">Cannot determine</SectionTitle>
        <ul className="space-y-2">{p.cannotDetermine.map((c) => <li key={c.topic} className="text-sm"><b className="text-slate-900">{c.topic}.</b> <span className="text-slate-600">{c.reason}</span></li>)}</ul>
        {p.coverage.notApplicable.length > 0 && <p className="mt-3 text-xs text-slate-500"><b>Not applicable here:</b> {p.coverage.notApplicable.map((n) => `${n.id} (${n.reason})`).join('; ')}.</p>}
        {p.coverage.notImplemented.length > 0 && <p className="mt-1 text-xs text-slate-500"><b>Not evaluated by this scanner:</b> {p.coverage.notImplemented.map((n) => n.id).join(', ')}. Run saaf-tripwire for these.</p>}
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle hint="Drop into the repository as .tripwire/criteria.yml">Gate manifest</SectionTitle>
          <div className="flex gap-2"><Copy text={p.manifestYaml} label="Copy YAML" /><Copy text={JSON.stringify(v, null, 2)} label="Copy verdict JSON" /></div>
        </div>
        <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100"><code>{p.manifestYaml}</code></pre>
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold text-slate-700">Verdict object (no timestamp; same commit and manifest give identical output)</summary>
          <ul className="mt-2 space-y-1">{v.criteria.map((c) => <li key={c.id} className="flex items-start gap-2 text-xs"><span className={cn('mt-0.5 w-12 shrink-0 rounded px-1 text-center font-bold uppercase', c.status === 'pass' ? 'bg-emerald-100 text-emerald-800' : c.status === 'fail' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600')}>{c.status}</span><span><b className="font-mono">{c.id}</b> <span className="text-slate-500">{Object.keys(c.check)[0]}</span> · {c.detail}</span></li>)}</ul>
          <p className="mt-2 font-mono text-[11px] text-slate-600">tool={v.tool} version={v.version} agent={v.agent} commit={v.commit?.slice(0, 12) ?? 'null'}</p>
        </details>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <SectionTitle hint="OpenSSF Scorecard: 20 checks, classified by what a scan can know">Scorecard coverage</SectionTitle>
          <ul className="space-y-1.5">
            {repo.scorecard.map((s) => (
              <li key={s.check} className="flex items-start gap-2 text-xs">
                <StateMark state={s.state} />
                <span className="min-w-0"><b className="text-slate-900">{s.check}</b> <span className={cn('rounded px-1 text-[10px] font-semibold', s.class === 'file' ? 'bg-emerald-50 text-emerald-800' : s.class === 'api' ? 'bg-sky-50 text-sky-800' : 'bg-rose-50 text-rose-800')}>{s.class === 'file' ? 'file-observable' : s.class === 'api' ? 'needs API' : 'unknowable with this token'}</span><span className="block text-slate-600">{s.detail}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-slate-500">Legend: {Object.entries(STATE_STYLE).map(([k, v]) => `${v.icon} ${k}`).join(' · ')}</p>
        </Card>
        <Card className="p-4">
          <SectionTitle hint="Only what a repository can honestly show">Delivery metrics (DORA)</SectionTitle>
          <Dora repo={repo} />
        </Card>
      </div>
    </div>
  );
}

function Dora({ repo }: { repo: Repo }) {
  const d = repo.dora;
  const row = (k: string, v: React.ReactNode, tag: string, tone: string) => <li className="py-2"><div className="flex items-center justify-between gap-2"><b className="text-sm text-slate-900">{k}</b><span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase', tone)}>{tag}</span></div><p className="text-xs text-slate-700">{v}</p></li>;
  return (
    <ul className="divide-y divide-slate-100">
      {row('Commit cadence', d.cadence.state === 'observed' ? <>{d.cadence.commitsInWindow} commits in the 90 days up to the latest commit, across {d.cadence.activeWeeksOf13} of 13 weeks; median gap {d.cadence.medianGapDays} days ({d.cadence.commitsRead} commits read{d.cadence.truncated ? ', history truncated' : ''}). A commit is not a deployment.</> : d.cadence.reason, d.cadence.state === 'observed' ? 'git history' : 'unknown', 'bg-violet-50 text-violet-800')}
      {row('Lead time (PR created → merged)', d.leadTime.state === 'observed' ? <>Median {d.leadTime.medianHours} h, p90 {d.leadTime.p90Hours} h over {d.leadTime.prs} merged PRs. {d.leadTime.note}</> : d.leadTime.reason, d.leadTime.state === 'observed' ? 'GitHub API' : 'unknown', 'bg-indigo-50 text-indigo-800')}
      {row('Change failure', <>{d.changeFailureProxy.reverts} reverts and {d.changeFailureProxy.hotfixes} hotfix-worded commits in {d.changeFailureProxy.commitsRead}. {d.changeFailureProxy.label}</>, 'proxy only', 'bg-amber-100 text-amber-900')}
      {row('Time to restore (MTTR)', d.mttr.reason, 'unavailable', 'bg-slate-100 text-slate-600')}
      {d.releases.state === 'observed' && row('Tags', <>{d.releases.tags} tags. {d.releases.note}</>, 'git', 'bg-violet-50 text-violet-800')}
    </ul>
  );
}

function Item({ it, n, repo }: { it: PathwayItem; n: number; repo: Repo }) {
  const kind = checkKind(it.check);
  return (
    <li>
      <Card className="p-4">
        <div className="flex flex-wrap items-start gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">{n}</span>
          <h4 className="min-w-0 flex-1 text-base font-bold leading-snug text-slate-900">{it.title}</h4>
          <span className={cn('rounded px-2 py-0.5 text-[11px] font-bold uppercase', SEV[it.severity])}>{it.severity}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">{it.facet}</span>
          <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-800" title="The rule or checklist item that produced this">{it.instrument}</span>
          <span className={cn('rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset', EFFORT[it.effort])}>effort: {it.effort}</span>
          <span className={cn('rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset', it.blocking ? 'bg-rose-50 text-rose-800 ring-rose-300' : 'bg-slate-50 text-slate-600 ring-slate-300')}>{it.blocking ? `blocks ${it.blocking}` : 'blocks no rung'}</span>
          {it.status === 'unknown' && <span className="rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-white" title="A tool must be run to know whether anything is wrong">status unknown · run the tool</span>}
          <KindBadge kind="observed" className={it.finding.kind === 'tree-absence' ? 'hidden' : ''} />
          {it.finding.kind === 'tree-absence' && <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-800 ring-1 ring-inset ring-rose-300" title="We looked for it and did not find it">tree-absence</span>}
          <ConfBadge c={it.finding.confidence} />
        </div>
        <dl className="mt-3 space-y-2 text-sm">
          <div><dt className="text-xs font-bold uppercase text-slate-500">Finding</dt><dd className="text-slate-800">{it.finding.text}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-500">Evidence</dt><dd>
            <RefLinks repo={repo} refs={it.evidence.refs} max={8} />
            {it.evidence.absent && <p className="text-xs text-slate-700">Looked for <span className="font-mono">{it.evidence.absent.lookedFor.join(', ')}</span>. {it.evidence.absent.statement}</p>}
          </dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-500">Why it matters</dt><dd className="text-slate-800">{it.why}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-500">Change</dt><dd className="text-slate-800">{it.change}</dd></div>
          <div><dt className="text-xs font-bold uppercase text-slate-500">Verify it closed</dt><dd className="mt-0.5 flex flex-wrap items-start gap-2"><code className="block max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded bg-slate-900 px-2 py-1 text-[11px] text-slate-100">{it.verify}</code><Copy text={it.verify} label="Copy" /></dd></div>
          <div className="text-xs text-slate-500"><b>Gate check:</b> <span className="font-mono">{kind}: {checkText(it.check)}</span>{kind !== 'rule' && ' · recommended for the repository’s own CI; never run by this scanner'}</div>
          {it.note && <p className="text-xs italic text-slate-500">{it.note}</p>}
        </dl>
      </Card>
    </li>
  );
}
