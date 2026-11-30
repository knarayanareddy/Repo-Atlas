import type { Repo } from '../../types';
import { Card, SectionTitle } from '../../components/ui';

/** Floorplan's "recent work" — but from a commit diff rather than an agent session. */
export function RecentTab({ repo, onOpenMap }: { repo: Repo; onOpenMap: () => void }) {
  const r = repo.recent;
  if (!r) return <Card className="p-5 text-sm text-slate-600">No recent-work data in this scan. Re-run the scanner.</Card>;
  const touched = new Set(r.touchedNodes);
  const label = (id: string) =>
    repo.architecture.nodes.find((n) => n.id === id)?.label || id;

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        <SectionTitle hint={r.window}>Commits inspected</SectionTitle>
        <Card className="divide-y divide-slate-100">
          {r.commits.length === 0 && <p className="p-4 text-sm text-slate-600">No commits in the inspected window.</p>}
          {r.commits.map((c) => (
            <div key={c.sha} className="flex gap-3 p-3">
              <a href={`${repo.url}/commit/${c.sha}`} target="_blank" rel="noreferrer" className="mt-0.5 shrink-0 font-mono text-[11px] text-indigo-700 hover:underline">
                {c.sha.slice(0, 7)}
              </a>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-800">{c.subject}</p>
                <p className="text-xs text-slate-500">
                  {c.date.slice(0, 10)}{c.author ? ` · ${c.author}` : ''} · {c.files.length ? `${c.files.length} file${c.files.length === 1 ? '' : 's'}` : 'no files listed (merge commit)'}
                </p>
                {c.files.length > 0 && (
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{c.files.slice(0, 3).join('  ')}{c.files.length > 3 ? `  +${c.files.length - 3}` : ''}</p>
                )}
              </div>
            </div>
          ))}
        </Card>
      </div>
      <div className="space-y-3 lg:col-span-2">
        <SectionTitle hint={`${touched.size} lit up`}>Parts touched</SectionTitle>
        <Card className="p-4">
          {touched.size === 0 ? (
            <p className="text-sm text-slate-600">No mapped part was touched by these commits.</p>
          ) : (
            <ul className="space-y-1.5">
              {[...touched].map((id) => (
                <li key={id} className="flex items-center gap-2 text-sm">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
                  <span className="text-slate-800">{label(id)}</span>
                </li>
              ))}
            </ul>
          )}
          <button onClick={onOpenMap} className="mt-3 text-sm font-medium text-indigo-700 hover:underline">Open the map →</button>
        </Card>
        {r.matchBasis && <p className="text-xs italic text-slate-500">{r.matchBasis}</p>}
      </div>
    </div>
  );
}
