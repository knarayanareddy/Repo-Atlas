import type { Dim, FlowNode, NodeStatus, RepoData, Stage } from '../data/types';

export const STAGES: { id: Stage; label: string; short: string; blurb: string }[] = [
  { id: 'spec', label: 'Spec only', short: 'Spec', blurb: 'Documents and plans. Nothing runs yet.' },
  { id: 'prototype', label: 'Prototype', short: 'Proto', blurb: 'Some code runs, but it is unproven or untested.' },
  { id: 'alpha', label: 'Alpha', short: 'Alpha', blurb: 'Core works and has tests. Gaps in automation or deployment.' },
  { id: 'beta', label: 'Beta', short: 'Beta', blurb: 'Core is solid, CI is healthy, deployment is defined. Hardening left.' },
  { id: 'production', label: 'Production-ready', short: 'Prod', blurb: 'Tested, automated, secured, deployable and maintained.' },
];

export const STAGE_ORDER: Stage[] = STAGES.map((s) => s.id);

export const DIMS: { id: Dim; label: string; short: string; question: string }[] = [
  { id: 'docs', label: 'Spec & docs', short: 'Docs', question: 'Is it written down well enough to be rebuilt or handed over?' },
  { id: 'core', label: 'Core functionality', short: 'Core', question: 'Does the main job actually work end to end?' },
  { id: 'tests', label: 'Tests', short: 'Tests', question: 'Would a regression be caught automatically?' },
  { id: 'ci', label: 'CI / automation', short: 'CI', question: 'Is every change built and checked by a robot, and is it green?' },
  { id: 'security', label: 'Security posture', short: 'Security', question: 'Are secrets, auth, inputs and dependencies handled deliberately?' },
  { id: 'ops', label: 'Deploy & operate', short: 'Ops', question: 'Can it be shipped, monitored and rolled back?' },
  { id: 'upkeep', label: 'Maintenance', short: 'Upkeep', question: 'Is someone (or something) still looking after it?' },
];

export const SCORE_LABELS = ['None', 'Minimal', 'Partial', 'Solid', 'Excellent'];

/** Minimum score per dimension to *hold* a stage. Missing dim = no requirement. n/a counts as met. */
export const GATES: Record<Stage, Partial<Record<Dim, number>>> = {
  spec: {},
  prototype: { core: 1 },
  alpha: { core: 2, tests: 1 },
  beta: { core: 3, tests: 2, ci: 2, ops: 2, docs: 2 },
  production: { core: 3, tests: 3, ci: 3, security: 3, ops: 3, docs: 3, upkeep: 2 },
};

type Scores = RepoData['scores'];

function meets(scores: Scores, stage: Stage): boolean {
  const gate = GATES[stage];
  return (Object.keys(gate) as Dim[]).every((d) => {
    const s = scores[d].score;
    return s === null || s >= (gate[d] as number);
  });
}

export function deriveStage(scores: Scores): Stage {
  if ((scores.core.score ?? 0) === 0) return 'spec';
  let current: Stage = 'prototype';
  for (const st of STAGE_ORDER.slice(1)) {
    // must satisfy every lower gate as well
    if (meets(scores, st)) current = st;
    else break;
  }
  return current;
}

export interface Blocker {
  dim: Dim;
  have: number;
  need: number;
}

export function nextStage(stage: Stage): Stage | null {
  const i = STAGE_ORDER.indexOf(stage);
  return i < STAGE_ORDER.length - 1 ? STAGE_ORDER[i + 1] : null;
}

export function blockersFor(scores: Scores, target: Stage): Blocker[] {
  const gate = GATES[target];
  const out: Blocker[] = [];
  (Object.keys(gate) as Dim[]).forEach((d) => {
    const s = scores[d].score;
    if (s !== null && s < (gate[d] as number)) out.push({ dim: d, have: s, need: gate[d] as number });
  });
  return out;
}

export function overallPct(scores: Scores): number {
  const vals = (Object.keys(scores) as Dim[]).map((d) => scores[d].score).filter((v): v is number => v !== null);
  if (!vals.length) return 0;
  return Math.round((vals.reduce((a, b) => a + b, 0) / (vals.length * 4)) * 100);
}

export function stageIndex(stage: Stage) {
  return STAGE_ORDER.indexOf(stage);
}

// ── presentation tokens ───────────────────────────────────────

export const STAGE_STYLE: Record<Stage, { bg: string; text: string; ring: string; dot: string; hex: string }> = {
  spec: { bg: 'bg-slate-100', text: 'text-slate-700', ring: 'ring-slate-300', dot: 'bg-slate-400', hex: '#94a3b8' },
  prototype: { bg: 'bg-amber-50', text: 'text-amber-800', ring: 'ring-amber-300', dot: 'bg-amber-500', hex: '#f59e0b' },
  alpha: { bg: 'bg-orange-50', text: 'text-orange-800', ring: 'ring-orange-300', dot: 'bg-orange-500', hex: '#f97316' },
  beta: { bg: 'bg-sky-50', text: 'text-sky-800', ring: 'ring-sky-300', dot: 'bg-sky-500', hex: '#0ea5e9' },
  production: { bg: 'bg-emerald-50', text: 'text-emerald-800', ring: 'ring-emerald-300', dot: 'bg-emerald-500', hex: '#10b981' },
};

export const STATUS_META: Record<NodeStatus, { label: string; blurb: string; hex: string; soft: string; text: string }> = {
  built: { label: 'Built', blurb: 'Implemented, and backed by tests or CI.', hex: '#059669', soft: '#ecfdf5', text: '#047857' },
  partial: { label: 'Partial', blurb: 'Exists but incomplete or unproven in real use.', hex: '#d97706', soft: '#fffbeb', text: '#b45309' },
  mock: { label: 'Mocked', blurb: 'Runs on fixtures, simulators or stand-ins, not the real thing.', hex: '#7c3aed', soft: '#f5f3ff', text: '#6d28d9' },
  planned: { label: 'Planned', blurb: 'Specified or intended, no working code yet.', hex: '#64748b', soft: '#f8fafc', text: '#475569' },
  broken: { label: 'Failing', blurb: 'Automation for this part is red right now.', hex: '#e11d48', soft: '#fff1f2', text: '#be123c' },
};

export const LANES: { id: FlowNode['lane']; label: string; hint: string }[] = [
  { id: 'spec', label: 'Spec & planning', hint: 'Docs, designs, decisions' },
  { id: 'external', label: 'Outside world', hint: 'APIs, services, devices' },
  { id: 'data', label: 'Data & storage', hint: 'Content, databases, artifacts' },
  { id: 'core', label: 'Engine', hint: 'Logic and pipelines' },
  { id: 'app', label: 'Interface', hint: 'What people touch' },
  { id: 'quality', label: 'Tests & gates', hint: 'Checks that protect quality' },
  { id: 'ship', label: 'CI/CD & shipping', hint: 'Automation and deployment' },
];

export function stageLabel(s: Stage) {
  return STAGES.find((x) => x.id === s)!.label;
}

export function repoStage(r: RepoData): Stage {
  return deriveStage(r.scores);
}

/** One-line plain-English "what stands between this and the next stage". */
export function blockerSentence(r: RepoData): string {
  const st = repoStage(r);
  const nx = nextStage(st);
  if (!nx) return 'Meets every production gate.';
  const b = blockersFor(r.scores, nx);
  if (!b.length) return `Meets the ${stageLabel(nx)} gates.`;
  const names = b.map((x) => DIMS.find((d) => d.id === x.dim)!.short.toLowerCase());
  return `Blocked from ${stageLabel(nx)} by ${names.join(', ')}.`;
}
