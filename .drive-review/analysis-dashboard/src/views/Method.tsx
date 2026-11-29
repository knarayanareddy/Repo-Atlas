import { useMemo, useState } from 'react';
import { atlas, fmtDate, fmtDateTime } from '../lib/atlas';
import { Card, Legend, SectionTitle } from '../components/ui';

export function Method({ onOpen }: { onOpen: (id: string) => void }) {
  const d = atlas.discovery;
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<'all' | 'analysed' | 'not'>('all');
  const fp = atlas.floorplan;
  const cat = useMemo(() => atlas.catalog.filter((c) => (only === 'all' || (only === 'analysed') === c.selected) && (!q || `${c.name} ${c.description || ''} ${c.language || ''}`.toLowerCase().includes(q.toLowerCase()))), [q, only]);
  const code = 'rounded bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100';
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-slate-900">Discovery & method</h2>

      <Card className="p-5">
        <SectionTitle>What could and could not be inspected</SectionTitle>
        <ul className="grid gap-2 text-sm text-slate-800 sm:grid-cols-2">
          <li>Profile: <a className="text-indigo-700 hover:underline" href={atlas.profile.url} target="_blank" rel="noreferrer">{atlas.profile.url}</a></li>
          <li>Accessible repositories: <b>{d.total}</b> ({d.owned} owned, {d.forks} forks, {d.private} private, {d.archived} archived)</li>
          <li>Repository list source: <b>{d.mode === 'api' ? 'GitHub REST API (live at scan time)' : d.mode === 'cache' ? 'cached API response' : 'none: discovery failed'}</b>{d.fetchedAt && ` (${fmtDateTime(d.fetchedAt)})`}</li>
          <li>Authentication: <b>{d.authenticated ? 'token used server-side only' : 'none: public repositories only'}</b></li>
          <li>Analysed: <b>{atlas.selection.count}</b> of target {atlas.selection.target} · selection: {atlas.selection.method}</li>
          <li>Analysis generated: {fmtDateTime(atlas.generatedAt)}</li>
          <li>Evidence links checked: {atlas.evidenceCheck.refs - atlas.evidenceCheck.invalid} of {atlas.evidenceCheck.refs} point at files that exist in the inspected tree</li>
        </ul>
        {d.limitations.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <b>Limitations</b>
            <ul className="mt-1 list-disc pl-5">{d.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>
        )}
        {atlas.selection.failures.length > 0 && (
          <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">
            <b>Failed to inspect</b>
            <ul className="mt-1 list-disc pl-5">{atlas.selection.failures.map((f) => <li key={f.name}>{f.name}: {f.error}</li>)}</ul>
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle>How the analysis works</SectionTitle>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-800">
            <li><b>Read-only, static.</b> Each repository is fetched with a depth-limited <code>git</code> partial clone into a temporary folder, then selected files are read as text. Nothing from an analysed repo is installed, built or executed, and nothing is modified, committed or pushed.</li>
            <li><b>Deterministic.</b> Rules over the file tree, manifests, README, CI workflows, imports and route definitions. No LLM, no API key. Re-running on the same commit gives the same result.</li>
            <li><b>Private.</b> Repository contents are never sent to any external service. A GitHub token, if one exists, is used only by the local scanner (through git environment variables) and is never written to the output or the browser.</li>
            <li><b>Sampling.</b> Up to ~150 source files (≤120 KB each) are read per repo, entry points first, then spread across directories. The detail page states how many were read.</li>
            <li><b>Stage ≠ readiness.</b> Stage is one inferred label; readiness is a per-area evidence checklist with no total score.</li>
          </ul>
          <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Evidence vocabulary</h4>
          <Legend className="mt-1" />
          <p className="mt-2 text-xs text-slate-600">Every finding carries a confidence (high/medium/low) and, where possible, links to exact lines at the inspected commit.</p>
          <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Known caveats</h4>
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
            <li>Import-based maps miss dynamic imports, plugin systems, runtime config and anything in unsampled files.</li>
            <li>Component roles (UI, handlers, logic…) are guessed from directory/file names and are labelled as inferences.</li>
            <li>URL-to-route matches are string matches; methods and hosts are not verified.</li>
            <li>CI status, test results, deployments, GitHub settings and real-world usage are never queried: they are always “unknown”.</li>
            <li>“Not found” means not found among inspected files, not proof of absence.</li>
          </ul>
        </Card>

        <Card className="p-5">
          <SectionTitle>Refreshing the analysis</SectionTitle>
          <p className="text-sm text-slate-800">The browser can’t clone repositories, so a full refresh runs locally. The header’s <b>Check for updates</b> button only asks GitHub’s public API whether each repository’s latest commit differs from the one inspected (one small request per repo, rate-limited to 60/hour without a token).</p>
          <div className="mt-3 space-y-2 text-sm">
            <p>Rescan the current selection:</p>
            <pre className={code}>node scripts/scan.mjs</pre>
            <p>Scan specific repositories (any name from the catalogue below):</p>
            <pre className={code}>node scripts/scan.mjs --only repo-a,repo-b,repo-c</pre>
            <p>Private repositories: export a token the scanner can use (it never reaches the browser), then rescan:</p>
            <pre className={code}>GITHUB_TOKEN=… node scripts/scan.mjs</pre>
            <p>Then rebuild: <code className="rounded bg-slate-100 px-1">npm run build</code>. Offline run from the cached list: <code className="rounded bg-slate-100 px-1">--offline</code>.</p>
          </div>
        </Card>
      </div>

      {fp && (
        <Card className="p-5">
          <SectionTitle hint={`Inspected ${fp.inspectedAt}`}>Floorplan evaluation</SectionTitle>
          <p className="text-sm text-slate-800"><a className="text-indigo-700 hover:underline" href={fp.repo} target="_blank" rel="noreferrer">{fp.repo} ↗</a> · License: {fp.license}</p>
          <p className="mt-2 text-sm text-slate-700">{fp.whatItIs}</p>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <div><h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">What it offers</h4><ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">{fp.capabilities.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
            <div><h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Decision: {fp.decision}</h4><ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">{fp.reasons.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
            <div><h4 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Ideas borrowed</h4><ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">{fp.adopted.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
          </div>
          <p className="mt-3 rounded bg-slate-50 p-2 text-xs text-slate-600">{fp.notLearnedFromFloorplan}</p>
        </Card>
      )}

      <Card className="p-5">
        <SectionTitle hint={`${atlas.catalog.length} repositories discovered; the ${atlas.selection.count} analysed ones are marked`}>Repository catalogue</SectionTitle>
        <div className="mb-3 flex flex-wrap gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter catalogue…" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" aria-label="Filter catalogue" />
          {(['all', 'analysed', 'not'] as const).map((k) => <button key={k} onClick={() => setOnly(k)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${only === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{k === 'not' ? 'not analysed' : k}</button>)}
        </div>
        <div className="max-h-[480px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-2">Repository</th><th className="p-2">Language</th><th className="p-2">Size</th><th className="p-2">Last push</th><th className="p-2">Description</th><th className="p-2">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {cat.map((c) => (
                <tr key={c.name} className="hover:bg-slate-50">
                  <td className="p-2 font-medium">{c.selected ? <button className="text-indigo-700 hover:underline" onClick={() => onOpen(c.name)}>{c.name}</button> : <a className="text-slate-800 hover:underline" href={c.url} target="_blank" rel="noreferrer">{c.name}</a>}{c.fork && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">fork</span>}</td>
                  <td className="p-2 text-slate-600">{c.language || '—'}</td>
                  <td className="p-2 text-slate-600">{c.sizeKB > 1024 ? `${(c.sizeKB / 1024).toFixed(1)} MB` : `${c.sizeKB} KB`}</td>
                  <td className="p-2 text-slate-600">{fmtDate(c.pushedAt)}</td>
                  <td className="max-w-md truncate p-2 text-slate-600" title={c.description || ''}>{c.description || ''}</td>
                  <td className="p-2 text-xs">{c.selected ? <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">analysed</span> : <span className="text-slate-400">not analysed</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">Forks and repositories not chosen were listed from metadata only. Nothing about their contents is claimed.</p>
      </Card>
    </div>
  );
}
