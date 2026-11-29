import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, ClipboardCopy, ExternalLink, FileCode2, FolderOpen, MessageSquareText, X } from 'lucide-react';
import type { FlowNode, RecentCommit, RepoData } from '../data/types';
import { LANES, STATUS_META } from '../lib/readiness';
import { copyText, fileUrl, shortDate } from '../lib/util';
import { Eyebrow, SEV_META, StatusBadge } from './ui';
import { cn } from '../utils/cn';

interface Props {
  repo: RepoData;
  node: FlowNode;
  dev: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  commits: RecentCommit[];
  onOpenTab: (tab: string) => void;
}

export default function NodePanel({ repo, node, dev, onSelect, onClose, commits, onOpenTab }: Props) {
  const noteKey = `atlas.note.${repo.id}.${node.id}`;
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    try {
      setNote(localStorage.getItem(noteKey) ?? '');
    } catch {
      setNote('');
    }
  }, [noteKey]);

  const saveNote = (v: string) => {
    setNote(v);
    try {
      if (v) localStorage.setItem(noteKey, v);
      else localStorage.removeItem(noteKey);
    } catch {
      /* ignore */
    }
  };

  const byId = Object.fromEntries(repo.nodes.map((n) => [n.id, n]));
  const upstream = repo.edges.filter((e) => e.to === node.id).map((e) => ({ n: byId[e.from], label: e.label }));
  const downstream = repo.edges.filter((e) => e.from === node.id).map((e) => ({ n: byId[e.to], label: e.label }));
  const findings = repo.findings.filter((f) => f.node === node.id);
  const lane = LANES.find((l) => l.id === node.lane)!;
  const m = STATUS_META[node.status];

  const doCopy = async (key: string, text: string) => {
    await copyText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1600);
  };

  const askPrompt = `In the repo ${repo.owner}/${repo.name}, look at the part called "${node.label}" (${node.files.join(', ') || 'no files listed'}).
1) Explain what it does end to end in plain English.
2) Say how much of it is real vs mocked or planned.
3) List what is missing before it could be trusted in production, and the smallest next step.`;

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-rule bg-white shadow-sm" aria-label={`Details for ${node.label}`}>
      <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4" style={{ background: `linear-gradient(180deg, ${m.soft}, #fff)` }}>
        <div className="min-w-0">
          <Eyebrow>{lane.label}</Eyebrow>
          <h3 className="mt-0.5 font-display text-xl font-semibold leading-tight">{node.label}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={node.status} />
            <span className="text-xs text-ink-2/70">{m.blurb}</span>
          </div>
        </div>
        <button onClick={onClose} aria-label="Close details" className="rounded-lg p-1.5 text-ink-2 hover:bg-paper"><X className="h-4 w-4" /></button>
      </div>

      <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 text-sm">
        <section>
          <Eyebrow>{dev ? 'Developer view' : 'What it does'}</Eyebrow>
          <p className="mt-1.5 leading-relaxed text-ink">{dev ? node.tech : node.plain}</p>
          {!dev && <p className="mt-2 text-xs text-ink-2/70">Switch to “Developer view” in the header for file-level detail.</p>}
          {dev && <p className="mt-2 border-l-2 border-rule pl-3 text-xs text-ink-2">{node.plain}</p>}
        </section>

        {(node.gaps?.length ?? 0) > 0 && (
          <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <Eyebrow className="text-amber-800">What is missing or unproven</Eyebrow>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] text-amber-900">
              {node.gaps!.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </section>
        )}

        {findings.length > 0 && (
          <section>
            <Eyebrow>Health findings on this part</Eyebrow>
            <div className="mt-1.5 space-y-2">
              {findings.map((f) => (
                <div key={f.id} className="rounded-xl border border-rule p-3">
                  <div className="flex items-start gap-2">
                    {SEV_META[f.severity].icon}
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold leading-snug">{f.title}</div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-2">{f.detail}</p>
                      {f.fix && (
                        <button onClick={() => doCopy(f.id, f.fix!)} className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-rule px-2 py-1 text-xs font-medium text-ink-2 hover:border-accent hover:text-accent">
                          {copied === f.id ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                          {copied === f.id ? 'Copied' : 'Copy fix prompt'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <Eyebrow>Flow</Eyebrow>
          <div className="mt-1.5 space-y-2">
            <FlowList icon={<ArrowDownToLine className="h-3.5 w-3.5" />} title="Receives from" items={upstream} onSelect={onSelect} />
            <FlowList icon={<ArrowUpFromLine className="h-3.5 w-3.5" />} title="Feeds into" items={downstream} onSelect={onSelect} />
          </div>
        </section>

        {node.files.length > 0 && (
          <section>
            <Eyebrow>Where to look</Eyebrow>
            <ul className="mt-1.5 space-y-1">
              {node.files.map((f) => {
                const isDir = f.endsWith('/') || !/\.[a-z0-9]+$/i.test(f);
                return (
                  <li key={f}>
                    <a href={fileUrl(repo.owner, repo.name, f)} target="_blank" rel="noreferrer" className="group flex items-center gap-2 rounded-lg px-2 py-1 font-mono text-[11.5px] text-ink-2 hover:bg-paper hover:text-accent">
                      {isDir ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-600" /> : <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
                      <span className="min-w-0 break-all">{f}</span>
                      <ExternalLink className="ml-auto h-3 w-3 shrink-0 opacity-0 group-hover:opacity-100" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {commits.length > 0 && (
          <section>
            <Eyebrow>Recent changes touching this</Eyebrow>
            <ul className="mt-1.5 space-y-2">
              {commits.map((c, i) => (
                <li key={i} className="rounded-xl bg-emerald-50/70 p-2.5 text-xs">
                  <div className="font-medium text-emerald-900">{c.msg}</div>
                  <div className="mt-0.5 text-emerald-800/80">
                    {shortDate(c.date)}
                    {c.why ? ` · ${c.why}` : ''}
                  </div>
                </li>
              ))}
            </ul>
            <button onClick={() => onOpenTab('recent')} className="mt-1.5 text-xs font-medium text-accent hover:underline">See all recent work →</button>
          </section>
        )}

        <section>
          <Eyebrow>My notes (saved in this browser)</Eyebrow>
          <textarea
            value={note}
            onChange={(e) => saveNote(e.target.value)}
            rows={3}
            placeholder="What do you want to remember about this part?"
            className="mt-1.5 w-full resize-y rounded-xl border border-rule bg-paper/60 px-3 py-2 text-[13px] outline-none focus:border-accent"
          />
        </section>
      </div>

      <div className="border-t border-rule bg-paper/60 p-3">
        <button onClick={() => doCopy('ask', askPrompt)} className={cn('flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ink/90')}>
          {copied === 'ask' ? <Check className="h-4 w-4" /> : <MessageSquareText className="h-4 w-4" />}
          {copied === 'ask' ? 'Prompt copied. Paste it into Claude Code or Codex' : 'Copy “ask your AI about this” prompt'}
        </button>
      </div>
    </aside>
  );
}

function FlowList({ icon, title, items, onSelect }: { icon: React.ReactNode; title: string; items: { n: FlowNode | undefined; label?: string }[]; onSelect: (id: string) => void }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        {icon}
        {title}
      </div>
      {items.length === 0 ? (
        <div className="mt-1 pl-5 text-xs text-ink-2/60">Nothing, this is an edge of the map.</div>
      ) : (
        <div className="mt-1 flex flex-wrap gap-1.5 pl-5">
          {items.map(
            (it) =>
              it.n && (
                <button key={it.n.id} onClick={() => onSelect(it.n!.id)} className="rounded-lg border border-rule bg-paper px-2 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent">
                  {it.n.label}
                  {it.label && <span className="ml-1 font-normal text-ink-2/60">· {it.label}</span>}
                </button>
              ),
          )}
        </div>
      )}
    </div>
  );
}
