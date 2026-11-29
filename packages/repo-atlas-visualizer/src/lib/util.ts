import type { RepoData, RepoMeta, WorkflowRun } from '../data/types';
import { DIMS, SCORE_LABELS, blockerSentence, overallPct, repoStage, stageLabel } from './readiness';

export function ago(iso: string | undefined | null): string {
  if (!iso) return 'unknown';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'unknown';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return 'just now';
  const m = s / 60;
  if (m < 90) return `${Math.round(m)} min ago`;
  const h = m / 60;
  if (h < 36) return `${Math.round(h)} h ago`;
  const d = h / 24;
  if (d < 45) return `${Math.round(d)} d ago`;
  const mo = d / 30;
  if (mo < 18) return `${Math.round(mo)} mo ago`;
  return `${Math.round(d / 365)} y ago`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export type CiState = 'green' | 'red' | 'mixed' | 'none';

export function ciState(workflows: WorkflowRun[] | undefined): CiState {
  if (!workflows || !workflows.length) return 'none';
  let f = 0;
  let s = 0;
  for (const w of workflows) {
    if (w.conclusion === 'failure' || w.conclusion === 'timed_out') f++;
    else if (w.conclusion === 'success') s++;
  }
  if (f === 0 && s === 0) return 'none';
  if (f === 0) return 'green';
  if (s === 0) return 'red';
  return 'mixed';
}

export const CI_META: Record<CiState, { label: string; cls: string; dot: string }> = {
  green: { label: 'CI green', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', dot: 'bg-emerald-500' },
  red: { label: 'CI red', cls: 'bg-rose-50 text-rose-800 ring-rose-200', dot: 'bg-rose-500' },
  mixed: { label: 'CI mixed', cls: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' },
  none: { label: 'No CI', cls: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-400' },
};

export function ghBase(owner: string, name: string) {
  return `https://github.com/${owner}/${name}`;
}

export function fileUrl(owner: string, name: string, path: string) {
  const isDir = path.endsWith('/') || (!path.includes('.') && !/^[A-Z][A-Za-z_-]*$/.test(path.split('/').pop() ?? ''));
  return `${ghBase(owner, name)}/${isDir ? 'tree' : 'blob'}/HEAD/${path.replace(/\/$/, '')}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function repoReport(r: RepoData, meta?: RepoMeta): string {
  const st = repoStage(r);
  const lines: string[] = [];
  lines.push(`# ${r.owner}/${r.name} — ${stageLabel(st)} (${overallPct(r.scores)}% ready)`);
  lines.push('');
  lines.push(`> ${r.tagline}`);
  lines.push('');
  lines.push(r.summary);
  lines.push('');
  lines.push(`**Verdict:** ${r.verdict}`);
  lines.push(`**Next gate:** ${blockerSentence(r)}`);
  if (meta) lines.push(`**Repo:** ${meta.commits ?? '?'} commits · ${meta.issues} open issues · licence ${meta.license ?? 'none'} · last push ${meta.pushed.slice(0, 10)}`);
  lines.push('');
  lines.push('## Readiness');
  DIMS.forEach((d) => {
    const s = r.scores[d.id];
    lines.push(`- **${d.label}:** ${s.score === null ? 'n/a' : `${s.score}/4 (${SCORE_LABELS[s.score]})`} — ${s.evidence.join('; ')}`);
  });
  lines.push('');
  lines.push('## Map status');
  r.nodes.forEach((n) => lines.push(`- [${n.status}] **${n.label}** — ${n.plain}${n.gaps?.length ? ` _(gaps: ${n.gaps.join(' / ')})_` : ''}`));
  lines.push('');
  lines.push('## Health findings');
  r.findings.forEach((f) => lines.push(`- (${f.severity}, ${f.basis}) **${f.title}** — ${f.detail}`));
  lines.push('');
  lines.push('## Next steps');
  r.next.forEach((n, i) => lines.push(`${i + 1}. ${n}`));
  return lines.join('\n');
}
