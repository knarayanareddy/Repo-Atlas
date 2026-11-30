import type { Repo } from '../../types';
import { Card, SectionTitle } from '../../components/ui';

const Bar = ({ label, count, max, suffix = '' }: { label: string; count: number; max: number; suffix?: string }) => (
  <li className="flex items-center gap-2 text-xs">
    <span className="w-40 shrink-0 truncate font-mono text-slate-700" title={label}>{label}</span>
    <span className="h-2.5 flex-1 overflow-hidden rounded bg-slate-100">
      <span className="block h-full rounded bg-indigo-500" style={{ width: `${Math.max(3, (count / max) * 100)}%` }} />
    </span>
    <span className="w-14 shrink-0 text-right tabular-nums text-slate-500">{count}{suffix}</span>
  </li>
);

/** What the repository is physically made of — shape, not quality. */
export function AnatomyTab({ repo }: { repo: Repo }) {
  const a = repo.anatomy;
  if (!a) return <Card className="p-5 text-sm text-slate-600">No anatomy data in this scan. Re-run the scanner.</Card>;
  const maxDir = a.dirs[0]?.count || 1;
  const maxExt = a.ext[0]?.count || 1;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-4">
        <SectionTitle hint={`${a.files} files after ignoring generated and vendored paths`}>Where the files live</SectionTitle>
        <ul className="mt-2 space-y-1.5">{a.dirs.map((d) => <Bar key={d.name} label={d.name} count={d.count} max={maxDir} />)}</ul>
      </Card>
      <Card className="p-4">
        <SectionTitle hint="by file count, not lines">File types</SectionTitle>
        <ul className="mt-2 space-y-1.5">{a.ext.map((e) => <Bar key={e.ext} label={e.ext} count={e.count} max={maxExt} />)}</ul>
      </Card>
      <Card className="p-4">
        <SectionTitle hint="worth a look when something is unexpectedly large">Largest files</SectionTitle>
        <ul className="mt-2 space-y-1">
          {a.largest.map((f) => (
            <li key={f.path} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate font-mono text-slate-700" title={f.path}>{f.path}</span>
              <span className="shrink-0 tabular-nums text-slate-500">{f.kb} KB</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-4">
        <SectionTitle hint="from bytes of source per language">Language mix</SectionTitle>
        <ul className="mt-2 space-y-1.5">
          {repo.languages.length === 0 && <li className="text-xs text-slate-500">No source bytes detected.</li>}
          {repo.languages.map((l) => (
            <li key={l.name} className="flex items-center gap-2 text-xs">
              <span className="w-40 shrink-0 truncate text-slate-700">{l.name}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded bg-slate-100">
                <span className="block h-full rounded bg-emerald-500" style={{ width: `${Math.max(3, l.percent)}%` }} />
              </span>
              <span className="w-14 shrink-0 text-right tabular-nums text-slate-500">{l.percent}%</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Read: {repo.scan.sourceFilesRead} of {repo.scan.sourceFiles} source files. Shape says nothing about whether the code works.
        </p>
      </Card>
    </div>
  );
}
