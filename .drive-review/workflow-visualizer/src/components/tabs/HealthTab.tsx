import { useState } from 'react';
import { Check, ClipboardCopy, Crosshair, ExternalLink, Info } from 'lucide-react';
import type { RepoData, RepoMeta, Severity } from '../../data/types';
import { CI_META, ciState, copyText, ghBase } from '../../lib/util';
import { Card, CiBadge, Eyebrow, SEV_META } from '../ui';
import { cn } from '../../utils/cn';

const BASIS: Record<string, { label: string; tip: string }> = {
  observed: { label: 'Observed', tip: 'Seen directly in repo files or CI data' },
  declared: { label: 'Declared', tip: 'The repo’s own docs say so' },
  inferred: { label: 'Inferred', tip: 'My judgement from what I read. Verify before acting' },
};

export default function HealthTab({ repo, meta, isLive, onShow }: { repo: RepoData; meta?: RepoMeta; isLive: boolean; onShow: (nodeId: string) => void }) {
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const [copied, setCopied] = useState<string | null>(null);
  const order: Severity[] = ['high', 'medium', 'low', 'good'];
  const counts = Object.fromEntries(order.map((s) => [s, repo.findings.filter((f) => f.severity === s).length])) as Record<Severity, number>;
  const list = repo.findings.filter((f) => filter === 'all' || f.severity === filter).sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const wf = meta?.ci.workflows ?? [];
  const state = ciState(wf);

  const copy = async (id: string, text: string) => {
    await copyText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1600);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <Card className="flex flex-wrap items-center gap-2 p-3">
          <button onClick={() => setFilter('all')} className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold', filter === 'all' ? 'bg-ink text-white' : 'bg-paper text-ink-2 hover:bg-paper-2')}>
            All {repo.findings.length}
          </button>
          {order.map((s) => (
            <button key={s} onClick={() => setFilter(s)} disabled={!counts[s]} className={cn('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 disabled:opacity-40', filter === s ? 'bg-ink text-white ring-ink' : SEV_META[s].cls)}>
              {SEV_META[s].label} {counts[s]}
            </button>
          ))}
        </Card>

        {list.map((f) => (
          <Card key={f.id} className="p-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5">{SEV_META[f.severity].icon}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-semibold leading-snug">{f.title}</h4>
                  <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1', SEV_META[f.severity].cls)}>{SEV_META[f.severity].label}</span>
                  <span title={BASIS[f.basis].tip} className="inline-flex items-center gap-1 rounded-md bg-paper px-1.5 py-0.5 text-[10px] font-medium text-ink-2">
                    <Info className="h-3 w-3" />
                    {BASIS[f.basis].label}
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{f.detail}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {f.node && (
                    <button onClick={() => onShow(f.node!)} className="inline-flex items-center gap-1.5 rounded-lg border border-rule px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:border-accent hover:text-accent">
                      <Crosshair className="h-3.5 w-3.5" />
                      Show on map
                    </button>
                  )}
                  {f.fix && (
                    <button onClick={() => copy(f.id, f.fix!)} className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-ink/90">
                      {copied === f.id ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                      {copied === f.id ? 'Copied. Paste into Claude Code / Codex' : 'Copy fix prompt'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        ))}
        <p className="px-1 text-xs text-ink-2/70">A health check, not an audit. Findings marked “inferred” are judgement calls from reading the repo. Nothing here has run the code.</p>
      </div>

      <div className="space-y-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <Eyebrow>Automation (GitHub Actions)</Eyebrow>
            {isLive && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 ring-1 ring-emerald-200">Live</span>}
          </div>
          <div className="mt-2">
            <CiBadge state={state} />
          </div>
          {wf.length === 0 ? (
            <p className="mt-3 text-sm text-ink-2">No workflow runs found.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {wf.map((w) => (
                <li key={w.name} className="flex items-start gap-2 text-[13px]">
                  <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', w.conclusion === 'success' ? 'bg-emerald-500' : w.conclusion === 'failure' ? 'bg-rose-500' : 'bg-slate-400')} />
                  <div className="min-w-0">
                    <div className="truncate font-medium" title={w.name}>{w.name}</div>
                    <div className="text-[11px] text-ink-2/70">
                      {w.conclusion} · {w.date}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {meta && (
            <a href={`${ghBase(repo.owner, repo.name)}/actions`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              Open Actions on GitHub <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <p className="mt-3 text-[11px] text-ink-2/60">Legend: {Object.values(CI_META).map((m) => m.label).join(' · ')}. Latest run per workflow.</p>
        </Card>
      </div>
    </div>
  );
}
