// ─────────────────────────────────────────────────────────────
// Core types for the repo floorplan atlas
// ─────────────────────────────────────────────────────────────

/** Where a repo sits on the maturity ladder (derived from readiness gates). */
export type Stage = 'spec' | 'prototype' | 'alpha' | 'beta' | 'production';

/** How "real" a single box on the map is (Floorplan: blueprint vs built). */
export type NodeStatus = 'built' | 'partial' | 'mock' | 'planned' | 'broken';

/** Swim-lanes on the map, in display order. */
export type Lane = 'spec' | 'external' | 'data' | 'core' | 'app' | 'quality' | 'ship';

/** Production-readiness review dimensions (each scored 0-4, or null = n/a). */
export type Dim = 'docs' | 'core' | 'tests' | 'ci' | 'security' | 'ops' | 'upkeep';

export type Severity = 'high' | 'medium' | 'low' | 'good';

export interface FlowNode {
  id: string;
  label: string;
  lane: Lane;
  /** column index, left → right = order things happen */
  col: number;
  status: NodeStatus;
  /** plain-English explanation */
  plain: string;
  /** developer view */
  tech: string;
  files: string[];
  /** what is missing / unproven in this box */
  gaps?: string[];
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
}

export interface FlowStep {
  node: string;
  say: string;
}

export interface Flow {
  id: string;
  name: string;
  blurb: string;
  steps: FlowStep[];
}

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** node on the map this relates to */
  node?: string;
  /** ready-to-paste prompt for Claude Code / Codex */
  fix?: string;
  /** observed = seen in repo/CI data; declared = repo says so; inferred = my judgement */
  basis: 'observed' | 'declared' | 'inferred';
}

export interface RecentCommit {
  date: string;
  sha?: string;
  msg: string;
  /** map nodes this change most plausibly touched */
  touches: string[];
  why?: string;
}

export interface Score {
  /** 0-4, or null when the dimension does not apply to this kind of repo */
  score: number | null;
  evidence: string[];
}

export interface RepoData {
  id: string;
  name: string;
  owner: string;
  kind: string;
  tagline: string;
  /** What this repo is, in plain words */
  summary: string;
  /** what the repo says about itself, if anything */
  selfDeclared?: string;
  live?: boolean;
  nodes: FlowNode[];
  edges: FlowEdge[];
  flows: Flow[];
  scores: Record<Dim, Score>;
  findings: Finding[];
  commits: RecentCommit[];
  /** ordered, concrete next steps toward shipping */
  next: string[];
  /** extra context shown on the readiness tab */
  verdict: string;
}

export interface WorkflowRun {
  name: string;
  conclusion: string | null;
  date: string;
}

export interface RepoMeta {
  name: string;
  stars: number;
  forks: number;
  issues: number;
  sizeKb: number;
  created: string;
  pushed: string;
  license: string | null;
  homepage: string | null;
  pages: boolean;
  language: string | null;
  topics: string[];
  branch: string;
  commits: number | null;
  ci: { total: number; workflows: WorkflowRun[] };
  anatomy: {
    files: number;
    dirs: { name: string; count: number }[];
    ext: { ext: string; count: number }[];
    signals: {
      testFiles: number;
      workflows: number;
      docker: boolean;
      license: boolean;
      security: boolean;
      envExample: boolean;
      lockfile: boolean;
      changelog: boolean;
      contributing: boolean;
      dependabot: boolean;
      docsMd: number;
    };
  };
}

// ── tiny builders to keep the data files compact ──────────────
export function node(
  id: string,
  label: string,
  lane: Lane,
  col: number,
  status: NodeStatus,
  plain: string,
  tech: string,
  files: string[] = [],
  gaps: string[] = [],
): FlowNode {
  return { id, label, lane, col, status, plain, tech, files, gaps };
}

export function sc(score: number | null, ...evidence: string[]): Score {
  return { score, evidence };
}

export function chain(ids: string[], labels: Record<number, string> = {}): FlowEdge[] {
  const out: FlowEdge[] = [];
  for (let i = 0; i < ids.length - 1; i++) out.push({ from: ids[i], to: ids[i + 1], label: labels[i] });
  return out;
}
