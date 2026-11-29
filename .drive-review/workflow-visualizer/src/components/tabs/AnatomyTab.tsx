import { Check, X } from 'lucide-react';
import type { RepoMeta } from '../../data/types';
import { Card, Eyebrow } from '../ui';
import { shortDate } from '../../lib/util';

const SIGNALS: { key: keyof RepoMeta['anatomy']['signals']; label: string; why: string }[] = [
  { key: 'workflows', label: 'CI workflows', why: 'Automated builds and checks' },
  { key: 'testFiles', label: 'Test files', why: 'Regressions get caught' },
  { key: 'docker', label: 'Docker / compose', why: 'Reproducible runtime' },
  { key: 'license', label: 'LICENSE', why: 'Legal right to reuse' },
  { key: 'security', label: 'SECURITY.md', why: 'Vulnerability reporting' },
  { key: 'dependabot', label: 'Dependabot', why: 'Dependencies stay patched' },
  { key: 'lockfile', label: 'Lockfile', why: 'Deterministic installs' },
  { key: 'envExample', label: '.env.example', why: 'Config is documented' },
  { key: 'changelog', label: 'CHANGELOG', why: 'Versioned history' },
  { key: 'contributing', label: 'CONTRIBUTING', why: 'Others can help' },
];

const EXT_COLORS = ['#0f766e', '#d97706', '#6366f1', '#e11d48', '#0ea5e9', '#84cc16', '#a855f7'];

export default function AnatomyTab({ meta }: { meta?: RepoMeta }) {
  if (!meta) return <Card className="p-6 text-sm text-ink-2">No anatomy data for this repo.</Card>;
  const a = meta.anatomy;
  const maxDir = Math.max(1, ...a.dirs.map((d) => d.count));
  const extTotal = a.ext.reduce((s, e) => s + e.count, 0) || 1;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-5">
        <Eyebrow>Repo vital signs</Eyebrow>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Files', a.files.toLocaleString()],
            ['Commits', meta.commits?.toLocaleString() ?? '—'],
            ['Size', meta.sizeKb > 1024 ? `${(meta.sizeKb / 1024).toFixed(1)} MB` : `${meta.sizeKb} KB`],
            ['Created', shortDate(meta.created)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-paper p-3">
              <div className="text-[11px] font-medium uppercase tracking-wide text-ink-2/70">{k}</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {SIGNALS.map((s) => {
            const v = a.signals[s.key];
            const ok = typeof v === 'number' ? v > 0 : v;
            return (
              <li key={s.key} className="flex items-center gap-3 rounded-xl border border-rule px-3 py-2">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-50 text-rose-500'}`}>{ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold">
                    {s.label}
                    {typeof v === 'number' && v > 0 && <span className="ml-1.5 font-mono text-xs font-medium text-ink-2">×{v}</span>}
                  </div>
                  <div className="text-[11px] text-ink-2/70">{s.why}</div>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="space-y-6">
        <Card className="p-5">
          <Eyebrow>Where the files live (top folders)</Eyebrow>
          <ul className="mt-3 space-y-2">
            {a.dirs.map((d) => (
              <li key={d.name} className="flex items-center gap-3 text-[13px]">
                <span className="w-40 shrink-0 truncate font-mono text-xs" title={d.name}>{d.name === '(root)' ? '/ (root)' : d.name + '/'}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#e7e1d2]">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(d.count / maxDir) * 100}%` }} />
                </div>
                <span className="w-10 text-right font-mono text-xs tabular-nums text-ink-2">{d.count}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <Eyebrow>What it is made of (file types)</Eyebrow>
          <div className="mt-3 flex h-4 overflow-hidden rounded-full">
            {a.ext.map((e, i) => (
              <div key={e.ext} title={`.${e.ext}: ${e.count}`} style={{ width: `${(e.count / extTotal) * 100}%`, background: EXT_COLORS[i % EXT_COLORS.length] }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
            {a.ext.map((e, i) => (
              <li key={e.ext} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: EXT_COLORS[i % EXT_COLORS.length] }} />
                <span className="font-mono">.{e.ext}</span>
                <span className="text-ink-2/70">{e.count}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
