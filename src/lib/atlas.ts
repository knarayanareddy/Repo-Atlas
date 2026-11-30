import raw from '../data/atlas.json';
import type { Atlas, DimKey, Ref, Repo } from '../types';

export const atlas = raw as unknown as Atlas;

export const STAGES = ['spec only', 'scaffold', 'prototype', 'pilot/beta', 'deployed/in use'] as const;
export const STAGE_HELP: Record<string, string> = {
  'spec only': 'Documents describe it; no source code was found.',
  scaffold: 'Starter/template-level code with little real functionality.',
  prototype: 'Runnable-looking code, but little evidence of tests, CI or release practice.',
  'pilot/beta': 'Tests/CI or release markers exist; no deployment evidence.',
  'deployed/in use': 'Live URL + hosting configuration found. Real use is never verified statically.',
  archived: 'GitHub marks the repository as archived.',
  unknown: 'Not enough evidence to place it.',
};

export const DIMS: { key: DimKey; label: string; blurb: string }[] = [
  { key: 'functionality', label: 'Functionality', blurb: 'Is there code, an entry point, and signs of unfinished work?' },
  { key: 'testsCI', label: 'Tests & CI', blurb: 'Automated checks that would catch regressions.' },
  { key: 'buildDeploy', label: 'Build, release & deploy', blurb: 'How it is built, versioned, packaged and shipped.' },
  { key: 'security', label: 'Security & privacy', blurb: 'Baseline hygiene signals. A file scan, not an audit.' },
  { key: 'operations', label: 'Operations', blurb: 'Running it: health, logging, configuration, runbooks.' },
  { key: 'documentation', label: 'Documentation', blurb: 'Can someone else understand, run and contribute?' },
];

export const stageIndex = (s: string) => STAGES.indexOf(s as (typeof STAGES)[number]);
export const shortSha = (s?: string | null) => (s ? s.slice(0, 7) : '—');

export function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(+d) ? '—' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
export function fmtDateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(+d) ? '—' : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function refUrl(repo: Pick<Repo, 'url' | 'scan' | 'defaultBranch'>, r: Ref) {
  const ref = repo.scan.commit?.sha || repo.defaultBranch || 'HEAD';
  const hash = r.start ? `#L${r.start}${r.end ? `-L${r.end}` : ''}` : '';
  return `${repo.url}/blob/${ref}/${r.path.split('/').map(encodeURIComponent).join('/')}${hash}`;
}
export const refLabel = (r: Ref) => `${r.path}${r.start ? `:${r.start}${r.end ? `–${r.end}` : ''}` : ''}`;

export function getRepo(id: string) {
  return atlas.repos.find((r) => r.id === id);
}

export function tallyTotals(r: Repo) {
  const t = { present: 0, partial: 0, notFound: 0, unknown: 0 };
  for (const d of Object.values(r.readiness)) {
    t.present += d.tally.present;
    t.partial += d.tally.partial;
    t.notFound += d.tally.notFound;
    t.unknown += d.tally.unknown;
  }
  return t;
}
