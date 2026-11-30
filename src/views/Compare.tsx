import { useMemo, useState } from 'react';
import { cn } from '../utils/cn';
import { DIMS, atlas, fmtDate, shortSha } from '../lib/atlas';
import { Card, ConfBadge, SectionTitle, StageLadder, StateMark, TallyBar } from '../components/ui';

export function Compare({ ids, setIds, onOpen }: { ids: string[]; setIds: (ids: string[]) => void; onOpen: (id: string) => void }) {
  const [diffOnly, setDiffOnly] = useState(false);
  const repos = ids.map((id) => atlas.repos.find((r) => r.id === id)!).filter(Boolean);
  const addable = atlas.repos.filter((r) => !ids.includes(r.id));

  const stackUnion = useMemo(() => [...new Set(repos.flatMap((r) => r.stack.map((s) => s.name)))].sort(), [repos]);

  if (repos.length === 0) {
    return (
      <Card className="p-8 text-center">
        <h2 className="text-lg font-bold text-slate-900">Compare repositories</h2>
        <p className="mt-1 text-sm text-slate-600">Tick “compare” on two to four repositories in the overview, or pick some here.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {atlas.repos.slice(0, 10).map((r) => <button key={r.id} onClick={() => setIds([...ids, r.id].slice(0, 4))} className="rounded-full border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">+ {r.name}</button>)}
        </div>
      </Card>
    );
  }

  const cell = 'min-w-[170px] p-3 align-top text-sm';
  const head = 'sticky left-0 z-10 w-44 min-w-[176px] bg-slate-50 p-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-900">Compare ({repos.length})</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5 text-slate-700"><input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} /> Show differences only</label>
          {repos.length < 4 && addable.length > 0 && (
            <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5" value="" onChange={(e) => e.target.value && setIds([...ids, e.target.value])} aria-label="Add repository to comparison">
              <option value="">+ Add repository…</option>
              {addable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          <button className="text-indigo-700 hover:underline" onClick={() => setIds([])}>Clear</button>
        </div>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-slate-200">
              <th className={head}>Repository</th>
              {repos.map((r) => (
                <th key={r.id} className={cn(cell, 'text-left')}>
                  <button className="text-base font-bold text-indigo-700 hover:underline" onClick={() => onOpen(r.id)}>{r.name}</button>
                  <button className="ml-2 text-xs font-normal text-slate-400 hover:text-rose-600" onClick={() => setIds(ids.filter((i) => i !== r.id))} aria-label={`Remove ${r.name}`}>remove</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr><th className={head}>Project stage</th>{repos.map((r) => <td key={r.id} className={cell}><StageLadder stage={r.stage.value} /><ConfBadge c={r.stage.confidence} className="mt-1" /><p className="mt-1 text-xs text-slate-500">{r.stage.why}</p></td>)}</tr>
            <tr><th className={head}>Type</th>{repos.map((r) => <td key={r.id} className={cell}>{r.kind.primary}</td>)}</tr>
            <tr><th className={head}>Languages</th>{repos.map((r) => <td key={r.id} className={cell}>{r.languages.slice(0, 3).map((l) => `${l.name} ${l.percent}%`).join(', ') || '—'}</td>)}</tr>
            <tr><th className={head}>Source files</th>{repos.map((r) => <td key={r.id} className={cell}>{r.scan.sourceFiles} <span className="text-xs text-slate-500">({r.scan.sourceFilesRead} read)</span></td>)}</tr>
            <tr><th className={head}>Map size</th>{repos.map((r) => <td key={r.id} className={cell}>{r.architecture.nodes.length} boxes · {r.architecture.edges.length} links · {r.architecture.flows.length} flows</td>)}</tr>
            <tr><th className={head}>Commit inspected</th>{repos.map((r) => <td key={r.id} className={cell}><span className="font-mono text-xs">{shortSha(r.scan.commit?.sha)}</span> <span className="text-xs text-slate-500">{fmtDate(r.scan.commit?.date)}</span></td>)}</tr>
            <tr><th className={head}>Scan date</th>{repos.map((r) => <td key={r.id} className={cell}>{fmtDate(r.scan.date)}</td>)}</tr>
            <tr><th className={head}>History seen</th>{repos.map((r) => <td key={r.id} className={cell}>{r.scan.history.count} commits · {r.scan.history.authors} author(s)<br /><span className="text-xs text-slate-500">{fmtDate(r.scan.history.first)} → {fmtDate(r.scan.history.last)}</span></td>)}</tr>
            <tr>
              <th className={head}>Building blocks</th>
              {repos.map((r) => <td key={r.id} className={cell}><div className="flex flex-wrap gap-1">{r.stack.slice(0, 8).map((s) => <span key={s.name} className={cn('rounded px-1.5 py-0.5 text-[11px]', repos.every((o) => o.stack.some((x) => x.name === s.name)) ? 'bg-indigo-100 text-indigo-900' : 'bg-slate-100 text-slate-700')}>{s.name}</span>)}{!r.stack.length && <span className="text-xs text-slate-400">none detected</span>}</div></td>)}
            </tr>
            <tr><th className={head}>Distinct blocks</th><td colSpan={repos.length} className="p-3 text-xs text-slate-500">{stackUnion.length} different building blocks across these repos; shared ones are highlighted in blue.</td></tr>
          </tbody>
        </table>
      </Card>

      <SectionTitle hint="Evidence per check. Same checks, side by side. No overall score.">Readiness evidence</SectionTitle>
      <Card className="overflow-x-auto">
        <table className="w-full border-collapse">
          <tbody>
            {DIMS.map((d) => {
              const labels = repos[0].readiness[d.key].checks.map((c) => ({ id: c.id, label: c.label }));
              const rows = labels.filter((l) => !diffOnly || new Set(repos.map((r) => r.readiness[d.key].checks.find((c) => c.id === l.id)?.state)).size > 1);
              return [
                <tr key={d.key} className="bg-slate-50">
                  <th className={cn(head, 'bg-slate-100 text-slate-700')}>{d.label}</th>
                  {repos.map((r) => <td key={r.id} className="min-w-[170px] p-2"><TallyBar t={r.readiness[d.key].tally} /></td>)}
                </tr>,
                ...rows.map((l) => (
                  <tr key={d.key + l.id} className="border-t border-slate-100">
                    <th className="sticky left-0 z-10 w-44 min-w-[176px] bg-white p-2 pl-3 text-left text-xs font-medium text-slate-700">{l.label}</th>
                    {repos.map((r) => {
                      const c = r.readiness[d.key].checks.find((x) => x.id === l.id);
                      return (
                        <td key={r.id} className="p-2 align-top">
                          {c ? <div className="flex items-start gap-2"><StateMark state={c.state} /><span className="line-clamp-3 text-[11px] leading-snug text-slate-600" title={c.detail}>{c.detail}</span></div> : <span className="text-xs text-slate-400">n/a</span>}
                        </td>
                      );
                    })}
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
