import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../utils/cn';
import { atlas } from '../lib/atlas';

type Item = {
  id: string;
  group: string;
  label: string;
  sub: string;
  repoId: string;
  /** extra search text not shown */
  haystack: string;
};

/** Jump to any repo, any part of a map, or any health finding. Opens with Cmd/Ctrl+K. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const r of atlas.repos) {
      out.push({
        id: `repo:${r.id}`, group: 'Repository', label: r.name, repoId: r.id,
        sub: `${r.kind.primary} · ${r.stage.value}`,
        haystack: `${r.name} ${r.fullName} ${r.description || ''} ${r.topics.join(' ')} ${r.kind.primary} ${r.stage.value}`,
      });
      for (const n of r.architecture.nodes) {
        out.push({
          id: `node:${r.id}:${n.id}`, group: `${r.name} · part`, label: n.label, repoId: r.id,
          sub: n.explanation.slice(0, 90), haystack: `${n.label} ${n.subtitle || ''} ${n.explanation} ${n.kind}`,
        });
      }
      for (const h of r.health?.checks || []) {
        out.push({
          id: `health:${r.id}:${h.id}`, group: `${r.name} · health`, label: h.title, repoId: r.id,
          sub: `${h.severity} · ${h.detail.slice(0, 80)}`, haystack: `${h.title} ${h.detail} ${h.id} ${h.severity}`,
        });
      }
    }
    return out;
  }, []);

  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const pool = needle ? items.filter((i) => (i.label + ' ' + i.haystack).toLowerCase().includes(needle)) : items.filter((i) => i.group === 'Repository');
    return pool.slice(0, 40);
  }, [q, items]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, matches.length - 1)); }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
      if (e.key === 'Enter') { e.preventDefault(); choose(matches[sel]); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, matches, sel]);

  useEffect(() => {
    const el = listRef.current?.children[sel] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!open) return null;
  const choose = (it?: Item) => { if (!it) return; window.location.hash = `/repo/${encodeURIComponent(it.repoId)}`; onClose(); setQ(''); };

  let lastGroup = '';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 p-3 pt-[12vh]" onClick={onClose} role="dialog" aria-modal="true" aria-label="Search the atlas">
      <div className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search repositories, parts and health findings…"
          className="w-full border-b border-slate-200 px-4 py-3 text-sm outline-none placeholder:text-slate-400"
          aria-label="Search"
        />
        <ul ref={listRef} className="max-h-[52vh] overflow-y-auto py-1">
          {matches.length === 0 && <li className="px-4 py-6 text-sm text-slate-500">Nothing matches “{q}”.</li>}
          {matches.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <li key={it.id}>
                {header && <p className="px-4 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{header}</p>}
                <button
                  onMouseEnter={() => setSel(i)} onClick={() => choose(it)}
                  className={cn('flex w-full flex-col gap-0.5 px-4 py-2 text-left', i === sel ? 'bg-indigo-50' : 'hover:bg-slate-50')}
                >
                  <span className="truncate text-sm font-semibold text-slate-900">{it.label}</span>
                  <span className="truncate text-xs text-slate-500">{it.sub}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">↑↓ to move · enter to open · esc to close</p>
      </div>
    </div>
  );
}
