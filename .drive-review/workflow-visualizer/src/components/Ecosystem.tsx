import { useState } from 'react';
import { RELATIONS } from '../data';
import { repoStage, STAGE_STYLE, overallPct, stageLabel } from '../lib/readiness';
import { useLive } from '../lib/live';
import { repoLink } from '../lib/route';
import { Card, Eyebrow } from './ui';
import { cn } from '../utils/cn';

const POS: Record<string, [number, number]> = {
  gitscour: [150, 50],
  toolscour: [150, 190],
  'AI-Arsenal': [330, 300],
  'AI-Daily': [140, 400],
  'sdlc-framework': [470, 70],
  openagent: [650, 220],
  Hive: [820, 90],
  'edge-hybrid-agent': [820, 350],
  Invitz: [570, 420],
  Aeroscribe: [350, 500],
  'cryogenic-systems': [110, 540],
};

const KIND: Record<string, { color: string; dash?: string; width: number; label: string }> = {
  'built-on': { color: '#0f766e', width: 3, label: 'Built on (stated)' },
  complements: { color: '#c2410c', width: 2.2, label: 'Complements' },
  'same-domain': { color: '#6366f1', dash: '6 5', width: 2, label: 'Same domain' },
  'same-workflow': { color: '#94a3b8', dash: '2 5', width: 1.6, label: 'Same build workflow' },
};

const W = 960;
const H = 620;
const NW = 150;
const NH = 52;

export default function Ecosystem() {
  const { getRepo } = useLive();
  const [hover, setHover] = useState<number | null>(null);

  const rels = [
    { a: 'gitscour', b: 'toolscour', kind: 'built-on' as const, label: 'codebase foundation', basis: 'Stated in toolscour’s README: “Codebase foundation: knarayanareddy/gitscour”. gitscour is not one of the ten curated repos. Use Quick scan to map it.' },
    ...RELATIONS,
  ];

  const nodeFor = (id: string) => {
    const r = getRepo(id);
    return r ? { r, stage: repoStage(r), pct: overallPct(r.scores) } : null;
  };

  return (
    <div className="mx-auto max-w-[1300px] px-4 pb-20 pt-10 sm:px-6">
      <Eyebrow>Ecosystem</Eyebrow>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">How your repos relate</h1>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-ink-2">
        Repos rarely stand alone. This map shows what builds on what, what covers the same ground, and which share a build workflow. Every line says <i>why</i> it exists, and whether that is observed or just my inference.
      </p>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card className="overflow-hidden">
          <div className="blueprint">
            <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Relationship map between repos">
              {rels.map((rel, i) => {
                const pa = POS[rel.a];
                const pb = POS[rel.b];
                if (!pa || !pb) return null;
                const k = KIND[rel.kind];
                const mx = (pa[0] + pb[0]) / 2;
                const my = (pa[1] + pb[1]) / 2 - 18;
                const active = hover === i;
                return (
                  <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} tabIndex={0} style={{ cursor: 'pointer' }} opacity={hover === null || active ? 1 : 0.25}>
                    <path d={`M${pa[0]},${pa[1]} Q${mx},${my} ${pb[0]},${pb[1]}`} fill="none" stroke="transparent" strokeWidth={16} />
                    <path d={`M${pa[0]},${pa[1]} Q${mx},${my} ${pb[0]},${pb[1]}`} fill="none" stroke={k.color} strokeWidth={active ? k.width + 1.5 : k.width} strokeDasharray={k.dash} strokeLinecap="round" />
                  </g>
                );
              })}
              {Object.entries(POS).map(([id, [x, y]]) => {
                const n = nodeFor(id);
                const ghost = !n;
                const col = n ? STAGE_STYLE[n.stage].hex : '#94a3b8';
                const body = (
                  <g transform={`translate(${x - NW / 2},${y - NH / 2})`} className="cursor-pointer">
                    <rect width={NW} height={NH} rx={14} fill={ghost ? '#fbf9f3' : '#fff'} stroke={col} strokeWidth={2} strokeDasharray={ghost ? '5 4' : undefined} />
                    <rect width={6} height={NH} rx={3} fill={col} />
                    <text x={18} y={22} fontSize={13} fontWeight={700} fill="#16223b">{id.length > 17 ? id.slice(0, 16) + '…' : id}</text>
                    <text x={18} y={39} fontSize={10.5} fontWeight={600} fill={col}>
                      {n ? `${stageLabel(n.stage)} · ${n.pct}%` : 'not in curated set'}
                    </text>
                  </g>
                );
                return n ? (
                  <a key={id} href={repoLink(id)} aria-label={`${id}: ${stageLabel(n.stage)}`}>
                    {body}
                  </a>
                ) : (
                  <a key={id} href="#/scan" aria-label={`${id}: scan it`}>{body}</a>
                );
              })}
            </svg>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-rule bg-white px-5 py-3 text-xs">
            {Object.values(KIND).map((k) => (
              <span key={k.label} className="inline-flex items-center gap-2 text-ink-2">
                <svg width="30" height="8"><line x1="0" y1="4" x2="30" y2="4" stroke={k.color} strokeWidth={k.width} strokeDasharray={k.dash} strokeLinecap="round" /></svg>
                {k.label}
              </span>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <Eyebrow>{hover === null ? 'Hover a line' : 'Why this link exists'}</Eyebrow>
          {hover === null ? (
            <p className="mt-2 text-sm text-ink-2">Hover or focus any connection to see the evidence behind it.</p>
          ) : (
            <div className="mt-2 text-sm">
              <div className="font-semibold">{rels[hover].a} ↔ {rels[hover].b}</div>
              <div className="mt-0.5 font-medium text-accent">{rels[hover].label}</div>
              <p className="mt-2 leading-relaxed text-ink-2">{rels[hover].basis}</p>
            </div>
          )}
          <div className="mt-6 border-t border-rule pt-4">
            <Eyebrow>All links</Eyebrow>
            <ul className="mt-2 space-y-1.5 text-[13px]">
              {rels.map((rel, i) => (
                <li key={i}>
                  <button onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} className={cn('w-full rounded-lg px-2 py-1 text-left hover:bg-paper', hover === i && 'bg-paper')}>
                    <span className="font-medium">{rel.a}</span> <span className="text-ink-2/60">→</span> <span className="font-medium">{rel.b}</span>
                    <span className="block text-[11px] text-ink-2/70">{KIND[rel.kind].label} · {rel.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Insight title="Three repos run a daily curation bot" body="toolscour, AI-Daily and AI-Arsenal all merge “chore: daily curation” PRs every day. They are the ones with automation cadence. That makes red workflows matter most here: in AI-Daily the daily-curation merges kept landing on 2026-11-27 and 11-28 while its CI was red." />
        <Insight title="Five were built through the same agent workflow" body="sdlc-framework, openagent, Hive, Invitz and Aeroscribe all merge from branches named arena/<id>-<repo>. That makes sdlc-framework’s gate tooling the natural way to raise the bar on the other four." />
        <Insight title="A cluster of agent systems" body="openagent (a single agent), Hive (coordination and verification for many) and edge-hybrid-agent (on the phone) all deal with the same hard problems: permissioning, memory, MCP and safe action. Shared modules could save work." />
      </div>
    </div>
  );
}

function Insight({ title, body }: { title: string; body: string }) {
  return (
    <Card className="p-5">
      <h3 className="font-display text-lg font-semibold leading-snug">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">{body}</p>
    </Card>
  );
}
