import { useState } from 'react';
import { cn } from '../../utils/cn';
import type { Repo } from '../../types';
import { Card, KindBadge, RefLinks } from '../../components/ui';

const SEV: Record<string, { label: string; cls: string; rank: number }> = {
  high: { label: 'High', cls: 'bg-rose-600 text-white', rank: 0 },
  medium: { label: 'Medium', cls: 'bg-amber-400 text-amber-950', rank: 1 },
  low: { label: 'Low', cls: 'bg-slate-200 text-slate-700', rank: 2 },
};

/** Floorplan's health check, rebuilt on deterministic rules: every finding cites
 *  evidence and carries a fix you can paste into an agent. A check, not an audit. */
export function HealthTab({ repo }: { repo: Repo }) {
  const [copied, setCopied] = useState<string | null>(null);
  const h = repo.health;
  if (!h) return <Card className="p-5 text-sm text-slate-600">No health data in this scan. Re-run the scanner.</Card>;
  const sorted = [...h.checks].sort((a, b) => SEV[a.severity].rank - SEV[b.severity].rank);

  const copy = async (id: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard blocked */ }
  };

  return (
    <div className="space-y-4">
      <Card className="border-amber-200 bg-amber-50/60 p-4">
        <p className="text-sm text-amber-900"><b>A check, not an audit.</b> {h.caveat}</p>
      </Card>
      {sorted.length === 0 ? (
        <Card className="p-5 text-sm text-slate-700">
          <b>Nothing matched.</b> None of the {Object.keys(repo.readiness).length * 4} health rules fired on the files inspected.
          That is not a clean bill of health — it means these particular patterns were not found.
        </Card>
      ) : (
        <div className="space-y-3">
          {sorted.map((f) => (
            <Card key={f.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', SEV[f.severity].cls)}>{SEV[f.severity].label}</span>
                <h4 className="text-sm font-bold text-slate-900">{f.title}</h4>
                <KindBadge kind={f.basis} />
                {f.node && <span className="font-mono text-[11px] text-slate-500">{f.node}</span>}
              </div>
              <p className="mt-1.5 text-sm leading-snug text-slate-700">{f.detail}</p>
              <RefLinks repo={repo} refs={f.refs || []} />
              <div className="mt-3 rounded-lg bg-slate-900 p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Ready-to-paste fix</span>
                  <button onClick={() => copy(f.id, f.fix)} className="rounded bg-slate-700 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-slate-600">
                    {copied === f.id ? 'copied' : 'copy'}
                  </button>
                </div>
                <p className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-100">{f.fix}</p>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
