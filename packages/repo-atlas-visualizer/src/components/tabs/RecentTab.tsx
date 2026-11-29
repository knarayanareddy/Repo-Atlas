import { ExternalLink, Sparkles } from 'lucide-react';
import type { RepoData } from '../../data/types';
import { ghBase, shortDate } from '../../lib/util';
import { Card, Chip } from '../ui';

export default function RecentTab({ repo, onLight, onNode }: { repo: RepoData; onLight: () => void; onNode: (id: string) => void }) {
  const byId = Object.fromEntries(repo.nodes.map((n) => [n.id, n]));
  const hasTouches = repo.commits.some((c) => c.touches.length > 0);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <div className="font-semibold">Recent work</div>
          <p className="text-sm text-ink-2">The latest commits, mapped to the parts of the floorplan they most plausibly touched.</p>
        </div>
        {hasTouches && (
          <button onClick={onLight} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            <Sparkles className="h-4 w-4" />
            Light up on the map
          </button>
        )}
      </Card>

      {repo.commits.length === 0 && <Card className="p-6 text-sm text-ink-2">No commits were captured for this repo.</Card>}

      <ol className="relative space-y-3 border-l-2 border-rule pl-5">
        {repo.commits.map((c, i) => (
          <li key={i} className="relative">
            <span className="absolute -left-[27px] top-4 h-3 w-3 rounded-full border-2 border-paper bg-emerald-500" />
            <Card className="p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
                <span className="font-semibold text-ink">{shortDate(c.date)}</span>
                {c.sha && (
                  <a href={`${ghBase(repo.owner, repo.name)}/commit/${c.sha}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] text-accent hover:underline">
                    {c.sha}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <div className="mt-1.5 font-medium leading-snug">{c.msg}</div>
              {c.why && <p className="mt-1 text-sm text-ink-2">{c.why}</p>}
              {c.touches.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.touches.map((t) => (
                    <Chip key={t} onClick={() => onNode(t)} className="border-emerald-200 bg-emerald-50 text-emerald-800">
                      {byId[t]?.label ?? t}
                    </Chip>
                  ))}
                </div>
              )}
            </Card>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink-2/70">Mapping commits to parts is my judgement from commit messages, not a code diff analysis.</p>
    </div>
  );
}
