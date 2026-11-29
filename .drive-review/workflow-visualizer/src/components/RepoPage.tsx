import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, ClipboardCopy, Code2, ExternalLink, Globe, Map as MapIcon, Pause, Play, Route as RouteIcon, ScanLine, Sparkles, Stethoscope, Gauge, X } from 'lucide-react';
import type { Severity } from '../data/types';
import { LANES, STATUS_META, blockerSentence, overallPct, repoStage } from '../lib/readiness';
import { ago, copyText, ghBase, repoReport, ciState } from '../lib/util';
import { useLive } from '../lib/live';
import FlowMap, { type Lens } from './FlowMap';
import NodePanel from './NodePanel';
import ReadinessTab from './tabs/ReadinessTab';
import HealthTab from './tabs/HealthTab';
import RecentTab from './tabs/RecentTab';
import AnatomyTab from './tabs/AnatomyTab';
import { Card, CiBadge, Eyebrow, ScoreRing, StageBadge, StageLadder, StatusIcon } from './ui';
import { cn } from '../utils/cn';

type Tab = 'map' | 'readiness' | 'health' | 'recent' | 'anatomy';

interface Props {
  id: string;
  params: URLSearchParams;
  dev: boolean;
  setDev: (v: boolean) => void;
}

export default function RepoPage({ id, params, dev, setDev }: Props) {
  const { getRepo, getMeta, live } = useLive();
  const repo = getRepo(id);
  const meta = getMeta(id);

  const initialTab = (params.get('tab') as Tab) || 'map';
  const [tab, setTab] = useState<Tab>(['map', 'readiness', 'health', 'recent', 'anatomy'].includes(initialTab) ? initialTab : 'map');
  const [selected, setSelected] = useState<string | null>(params.get('node'));
  const [lens, setLens] = useState<Lens>('status');
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(params.get('node') ? { id: params.get('node')!, nonce: 1 } : null);
  const [flowId, setFlowId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const flow = repo?.flows.find((f) => f.id === flowId) ?? null;

  const selectNode = useCallback(
    (nid: string | null, opts: { focus?: boolean } = {}) => {
      setSelected(nid);
      if (nid && opts.focus) setFocus({ id: nid, nonce: Date.now() });
      if (nid && typeof window !== 'undefined' && window.innerWidth < 1024) {
        setTimeout(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    },
    [],
  );

  // flow step → select + focus
  useEffect(() => {
    if (!flow) return;
    const s = flow.steps[step];
    if (s) {
      setSelected(s.node);
      setFocus({ id: s.node, nonce: Date.now() });
    }
  }, [flow, step]);

  useEffect(() => {
    if (!playing || !flow) return;
    const t = setInterval(() => {
      setStep((s) => {
        if (s >= flow.steps.length - 1) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, 4200);
    return () => clearInterval(t);
  }, [playing, flow]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const recent = useMemo(() => new Set(repo?.commits.flatMap((c) => c.touches) ?? []), [repo]);
  const severityByNode = useMemo(() => {
    const rank: Record<Severity, number> = { high: 3, medium: 2, low: 1, good: 0 };
    const out: Record<string, Severity | undefined> = {};
    repo?.findings.forEach((f) => {
      if (!f.node) return;
      const cur = out[f.node];
      if (!cur || rank[f.severity] > rank[cur]) out[f.node] = f.severity;
    });
    return out;
  }, [repo]);

  if (!repo) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="font-display text-2xl font-semibold">Repo not found</h1>
        <p className="mt-2 text-ink-2">That repo is not in the atlas. Auto-scans are stored in your browser, so they only exist where you ran them.</p>
        <a href="#/" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white">
          <ArrowLeft className="h-4 w-4" /> Back to portfolio
        </a>
      </div>
    );
  }

  const stage = repoStage(repo);
  const pct = overallPct(repo.scores);
  const ci = ciState(meta?.ci.workflows);
  const node = selected ? repo.nodes.find((n) => n.id === selected) : undefined;
  const flowVisited = flow ? Array.from(new Set(flow.steps.slice(0, step + 1).map((s) => s.node))) : [];
  const flowActive = flow ? flow.steps[step]?.node ?? null : null;
  const issueCount = repo.findings.filter((f) => f.severity !== 'good').length;
  const isLive = !!live[repo.id];

  const startFlow = (fid: string) => {
    setFlowId(fid);
    setStep(0);
    setPlaying(true);
    setLens('status');
  };
  const stopFlow = () => {
    setFlowId(null);
    setPlaying(false);
    setStep(0);
  };

  const goMap = (nid: string) => {
    setTab('map');
    setLens('status');
    stopFlow();
    selectNode(nid, { focus: true });
  };

  const tabs: { id: Tab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'map', label: 'Floorplan', icon: <MapIcon className="h-4 w-4" /> },
    { id: 'readiness', label: 'Readiness', icon: <Gauge className="h-4 w-4" /> },
    { id: 'health', label: 'Health check', icon: <Stethoscope className="h-4 w-4" />, badge: issueCount },
    { id: 'recent', label: 'Recent work', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'anatomy', label: 'Anatomy', icon: <ScanLine className="h-4 w-4" /> },
  ];

  const lanesUsed = LANES.filter((l) => repo.nodes.some((n) => n.lane === l.id));

  return (
    <div className="mx-auto max-w-[1500px] px-4 pb-16 pt-6 sm:px-6">
      {/* header */}
      <a href="#/" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-accent">
        <ArrowLeft className="h-4 w-4" /> Portfolio
      </a>

      <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{repo.name}</h1>
            <StageBadge stage={stage} className="px-3 py-1 text-sm" />
            {meta && <CiBadge state={ci} />}
            {repo.live && <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />Live site</span>}
          </div>
          <div className="mt-1 text-sm font-medium text-ink-2">{repo.kind}</div>
          <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-ink">{repo.summary}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-2">
            {meta && (
              <>
                <span>{meta.commits ? `${meta.commits} commits` : 'commits n/a'}</span>
                <span>pushed {ago(meta.pushed)}{isLive && <span className="ml-1 font-bold text-emerald-600">· live</span>}</span>
                <span>{meta.issues} open issue{meta.issues === 1 ? '' : 's'}</span>
                <span>★ {meta.stars}</span>
                <span>{meta.license ?? 'no licence'}</span>
              </>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={ghBase(repo.owner, repo.name)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-rule bg-white px-3 py-2 text-sm font-medium hover:border-accent hover:text-accent">
              <Code2 className="h-4 w-4" /> GitHub <ExternalLink className="h-3 w-3 opacity-60" />
            </a>
            {meta?.homepage && (
              <a href={meta.homepage} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-rule bg-white px-3 py-2 text-sm font-medium hover:border-accent hover:text-accent">
                <Globe className="h-4 w-4" /> Live site <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
            )}
            <button
              onClick={async () => {
                await copyText(repoReport(repo, meta));
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rule bg-white px-3 py-2 text-sm font-medium hover:border-accent hover:text-accent"
            >
              {copied ? <Check className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />}
              {copied ? 'Report copied' : 'Copy status report'}
            </button>
            <div className="inline-flex overflow-hidden rounded-xl border border-rule bg-white text-sm font-medium" role="group" aria-label="Explanation level">
              <button onClick={() => setDev(false)} className={cn('flex items-center gap-1.5 px-3 py-2', !dev ? 'bg-ink text-white' : 'text-ink-2 hover:bg-paper')} aria-pressed={!dev}>
                <BookOpen className="h-4 w-4" /> Plain English
              </button>
              <button onClick={() => setDev(true)} className={cn('flex items-center gap-1.5 px-3 py-2', dev ? 'bg-ink text-white' : 'text-ink-2 hover:bg-paper')} aria-pressed={dev}>
                <Code2 className="h-4 w-4" /> Developer
              </button>
            </div>
          </div>
        </div>

        <Card className="w-full p-4 lg:w-[340px]">
          <div className="flex items-center gap-4">
            <ScoreRing pct={pct} stage={stage} size={64} />
            <div className="min-w-0">
              <Eyebrow>Readiness</Eyebrow>
              <div className="mt-0.5 text-sm font-semibold leading-snug">{blockerSentence(repo)}</div>
            </div>
          </div>
          <div className="mt-4">
            <StageLadder stage={stage} />
          </div>
        </Card>
      </div>

      {/* tabs */}
      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-rule scroll-thin" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition', tab === t.id ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink')}
          >
            {t.icon}
            {t.label}
            {t.badge ? <span className="rounded-full bg-rose-100 px-1.5 text-[11px] font-bold text-rose-700">{t.badge}</span> : null}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'map' && (
          <div>
            {/* guided flows */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-2/70">
                <RouteIcon className="h-4 w-4" /> Guided flows
              </span>
              {repo.flows.length === 0 && <span className="text-xs text-ink-2/70">Not available for auto-scanned repos. Click any box to explore.</span>}
              {repo.flows.map((f) => (
                <button key={f.id} onClick={() => startFlow(f.id)} title={f.blurb} className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition', flowId === f.id ? 'border-accent bg-accent text-white' : 'border-rule bg-white text-ink-2 hover:border-accent hover:text-accent')}>
                  <Play className="mr-1 inline h-3 w-3" />
                  {f.name}
                </button>
              ))}
            </div>

            {flow && (
              <div className="mb-3 overflow-hidden rounded-2xl border border-accent/30 bg-teal-50/70">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-accent">
                      {flow.name} · Step {step + 1} of {flow.steps.length}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold">{repo.nodes.find((n) => n.id === flow.steps[step].node)?.label}</div>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{flow.steps[step].say}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button aria-label="Previous step" disabled={step === 0} onClick={() => { setPlaying(false); setStep((s) => Math.max(0, s - 1)); }} className="rounded-lg border border-rule bg-white p-2 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                    <button aria-label={playing ? 'Pause' : 'Play'} onClick={() => { if (!playing && step >= flow.steps.length - 1) setStep(0); setPlaying((p) => !p); }} className="rounded-lg bg-accent p-2 text-white">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
                    <button aria-label="Next step" disabled={step >= flow.steps.length - 1} onClick={() => { setPlaying(false); setStep((s) => Math.min(flow.steps.length - 1, s + 1)); }} className="rounded-lg border border-rule bg-white p-2 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                    <button aria-label="Exit flow" onClick={stopFlow} className="ml-1 rounded-lg p-2 text-ink-2 hover:bg-white"><X className="h-4 w-4" /></button>
                  </div>
                </div>
                <div className="flex h-1 gap-0.5 bg-teal-100">
                  {flow.steps.map((_, i) => (
                    <button key={i} aria-label={`Go to step ${i + 1}`} onClick={() => { setPlaying(false); setStep(i); }} className={cn('h-1 flex-1 transition', i <= step ? 'bg-accent' : 'bg-transparent')} />
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
              <div className="h-[62vh] min-h-[460px] lg:h-[calc(100vh-110px)] lg:min-h-[560px]">
                <FlowMap
                  repo={repo}
                  selected={selected}
                  onSelect={(nid) => selectNode(nid)}
                  lens={lens}
                  onLens={setLens}
                  recent={recent}
                  severityByNode={severityByNode}
                  flowVisited={flowVisited}
                  flowActive={flowActive}
                  focus={focus}
                />
              </div>
              <div ref={panelRef} className="h-auto min-h-[420px] scroll-mt-4 lg:h-[calc(100vh-110px)] lg:min-h-[560px]">
                {node ? (
                  <NodePanel
                    repo={repo}
                    node={node}
                    dev={dev}
                    onSelect={(nid) => selectNode(nid, { focus: true })}
                    onClose={() => setSelected(null)}
                    commits={repo.commits.filter((c) => c.touches.includes(node.id))}
                    onOpenTab={(t) => setTab(t as Tab)}
                  />
                ) : (
                  <Card className="flex h-full flex-col overflow-hidden">
                    <div className="border-b border-rule bg-paper/60 px-5 py-4">
                      <Eyebrow>How to read this map</Eyebrow>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
                        Boxes run left → right in the order things happen. Rows group them by layer. <b className="text-ink">Click any box</b> to see what it does, how real it is, and where to look. Dashed boxes are planned, hatched boxes are mocked.
                      </p>
                    </div>
                    <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
                      {lanesUsed.map((l) => (
                        <div key={l.id}>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-2/70">{l.label}</div>
                          <ul className="mt-1.5 space-y-1">
                            {repo.nodes
                              .filter((n) => n.lane === l.id)
                              .sort((a, b) => a.col - b.col)
                              .map((n) => (
                                <li key={n.id}>
                                  <button onClick={() => selectNode(n.id, { focus: true })} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-paper">
                                    <StatusIcon status={n.status} className="h-4 w-4 shrink-0" />
                                    <span className="font-medium">{n.label}</span>
                                    <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide" style={{ color: STATUS_META[n.status].text }}>{STATUS_META[n.status].label}</span>
                                  </button>
                                </li>
                              ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'readiness' && <ReadinessTab repo={repo} />}
        {tab === 'health' && <HealthTab repo={repo} meta={meta} isLive={isLive} onShow={goMap} />}
        {tab === 'recent' && (
          <RecentTab
            repo={repo}
            onLight={() => {
              setTab('map');
              setLens('recent');
              stopFlow();
              setSelected(null);
            }}
            onNode={goMap}
          />
        )}
        {tab === 'anatomy' && <AnatomyTab meta={meta} />}
      </div>
    </div>
  );
}
