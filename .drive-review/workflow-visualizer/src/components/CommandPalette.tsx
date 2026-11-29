import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, FileText, Folder, Search, ShieldAlert } from 'lucide-react';
import { useLive } from '../lib/live';
import { go, repoLink } from '../lib/route';
import { repoStage, stageLabel } from '../lib/readiness';
import { cn } from '../utils/cn';

interface Hit {
  key: string;
  kind: 'repo' | 'part' | 'finding';
  title: string;
  sub: string;
  href: string;
  score: number;
}

export default function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { allRepos } = useLive();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const hits = useMemo<Hit[]>(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out: Hit[] = [];
    const rank = (text: string, base: number) => {
      const t = text.toLowerCase();
      if (!terms.length) return base;
      let s = 0;
      for (const term of terms) {
        const i = t.indexOf(term);
        if (i < 0) return -1;
        s += i === 0 ? 3 : 1;
      }
      return s + base;
    };
    for (const r of allRepos) {
      const rs = rank(`${r.name} ${r.tagline} ${r.kind}`, 10);
      if (rs >= 0) out.push({ key: r.id, kind: 'repo', title: r.name, sub: `${stageLabel(repoStage(r))} · ${r.tagline}`, href: repoLink(r.id), score: rs });
      if (!terms.length) continue;
      for (const n of r.nodes) {
        const ns = rank(`${n.label} ${n.plain} ${n.tech} ${n.files.join(' ')}`, 0);
        if (ns >= 0) out.push({ key: `${r.id}/${n.id}`, kind: 'part', title: n.label, sub: `${r.name} · ${n.plain}`, href: repoLink(r.id, { node: n.id }), score: ns });
      }
      for (const f of r.findings) {
        const fs = rank(`${f.title} ${f.detail}`, -1);
        if (fs >= 0) out.push({ key: `${r.id}/f/${f.id}`, kind: 'finding', title: f.title, sub: `${r.name} · ${f.severity}`, href: repoLink(r.id, { tab: 'health', node: f.node }), score: fs });
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 12);
  }, [q, allRepos]);

  useEffect(() => setIdx(0), [q]);

  if (!open) return null;

  const pick = (h: Hit) => {
    onClose();
    go(h.href.replace('#/', ''));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={onClose} role="dialog" aria-modal="true" aria-label="Search">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-rule bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-rule px-4">
          <Search className="h-4 w-4 text-ink-2" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIdx((i) => Math.min(hits.length - 1, i + 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              }
              if (e.key === 'Enter' && hits[idx]) pick(hits[idx]);
            }}
            placeholder="Search repos, parts, files, findings…  (try “auth”, “SSRF”, “deploy”)"
            className="h-14 w-full bg-transparent text-[15px] outline-none"
            aria-label="Search the atlas"
          />
          <kbd className="rounded border border-rule px-1.5 py-0.5 text-[10px] text-ink-2">esc</kbd>
        </div>
        <ul className="scroll-thin max-h-[50vh] overflow-y-auto p-2">
          {hits.length === 0 && <li className="px-4 py-8 text-center text-sm text-ink-2">No matches.</li>}
          {hits.map((h, i) => (
            <li key={h.key}>
              <button onMouseEnter={() => setIdx(i)} onClick={() => pick(h)} className={cn('flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left', i === idx ? 'bg-paper' : '')}>
                <span className="mt-0.5 text-ink-2">{h.kind === 'repo' ? <Folder className="h-4 w-4" /> : h.kind === 'part' ? <FileText className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{h.title}</span>
                  <span className="block truncate text-xs text-ink-2">{h.sub}</span>
                </span>
                {i === idx && <CornerDownLeft className="mt-1 h-3.5 w-3.5 text-ink-2" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
