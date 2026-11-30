export type Evidence = 'observed' | 'inferred' | 'unknown';
export type Confidence = 'high' | 'medium' | 'low';
export type CheckState = 'present' | 'partial' | 'not-found' | 'unknown';

export interface Ref {
  path: string;
  start?: number;
  end?: number;
  note?: string;
}
export type Source = 'file' | 'sampled-files' | 'git-history' | 'github-metadata' | 'tree-absence';

export interface Finding {
  kind: Evidence;
  text: string;
  confidence: Confidence;
  refs: Ref[];
  note?: string;
  basis?: string[];
  /** Where an observation came from when there is no single line to cite. */
  source?: Source;
}
export type NodeState = 'built' | 'partial' | 'mock' | 'planned' | 'broken' | 'unknown';
export interface NodeBuild { state: NodeState; why: string; confidence: Confidence; kind: Evidence; refs: Ref[]; source?: Source }
export interface MapNode {
  id: string;
  label: string;
  subtitle?: string;
  kind: string;
  status: Evidence;
  layer: number;
  role?: string;
  roleConfidence?: Confidence;
  explanation: string;
  basis: Finding[];
  files: Ref[];
  fileCount?: number;
  readCount?: number;
  build?: NodeBuild;
  endpoints?: { method: string; path: string; ref: Ref }[];
}
export interface MapEdge {
  id: string;
  from: string;
  to: string;
  status: Evidence;
  label: string;
  refs: Ref[];
  count: number;
  basis?: string;
}
export interface Flow {
  id: string;
  title: string;
  summary: string;
  confidence: Confidence;
  evidence: 'observed' | 'mixed';
  steps: { node: string; via: string | null }[];
  note: string;
}
export interface GraphData {
  nodes: MapNode[];
  edges: MapEdge[];
  flows: Flow[];
  kind?: string;
  layers?: string[];
}
export interface Check {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
  refs: Ref[];
  confidence: Confidence;
  kind: Evidence;
  source?: Source;
}
export interface Dimension {
  gate?: { blockedBy: string[]; open: string[] };
  checks: Check[];
  tally: { present: number; partial: number; notFound: number; unknown: number };
}
export type DimKey = 'functionality' | 'testsCI' | 'buildDeploy' | 'security' | 'operations' | 'documentation';

export interface Repo {
  id: string;
  name: string;
  fullName: string;
  url: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  description: string | null;
  homepage: string | null;
  license: string | null;
  topics: string[];
  githubLanguage: string | null;
  stars: number | null;
  defaultBranch: string | null;
  createdAt: string | null;
  pushedAt: string | null;
  selection: { reason: string; bucket: string | null };
  scan: {
    date: string;
    commit: { sha: string; date: string; subject: string } | null;
    method: string;
    treeFiles: number;
    sourceFiles: number;
    sourceFilesRead: number;
    filesRead: number;
    history: { count: number; first: string | null; last: string | null; authors: number; truncated: boolean };
    lastCommitAgeDays: number | null;
  };
  kind: { primary: string; all: { name: string; why: string; refs: Ref[] }[] };
  languages: { name: string; percent: number }[];
  stack: { name: string; cat: string; ref: Ref | null }[];
  stage: { value: string; confidence: Confidence; why: string; signals: Finding[]; wouldChange: string[]; caveat: string };
  summary: { headline: string | null; headlineSource: string | null; inference: Finding; facts: Finding[]; claims: Finding[] };
  readiness: Record<DimKey, Dimension>;
  architecture: GraphData;
  delivery: GraphData;
  entries: { id: string; label: string; kind: string; file: string | null }[];
  endpoints: { method: string; path: string; ref: Ref }[];
  workflows: { path: string; name: string; triggers: string[]; stepCategories: string[] }[];
  unknowns: string[];
  tree: { topLevel: string[]; docs: string[] };
  health?: {
    checks: {
      id: string;
      severity: 'high' | 'medium' | 'low';
      basis: Evidence;
      title: string;
      detail: string;
      fix: string;
      refs?: Ref[];
      node?: string | null;
    }[];
    important?: string[];
    caveat: string;
  };
  recent?: {
    window: string;
    commits: { sha: string; date: string; author?: string; subject: string; files: string[] }[];
    touchedNodes: string[];
    matchBasis?: string;
  };
  c4: C4;
  dora: Dora;
  scorecard: ScorecardCheck[];
  pathway: Pathway;
  anatomy?: {
    files: number;
    dirs: { name: string; count: number }[];
    ext: { ext: string; count: number }[];
    largest: { path: string; kb: number }[];
  };
}

export type Facet = 'security' | 'supply-chain' | 'client-side' | 'web-protocol' | 'data-isolation' | 'resource-exhaustion' | 'ai-and-llm' | 'ui' | 'ux' | 'accessibility' | 'performance' | 'api-design' | 'language-idiom' | 'project-hygiene' | 'documentation' | 'delivery';
export type Check_ = { rule: string } | { test: string } | { command: string };
export interface PathwayItem {
  id: string; title: string; facet: Facet; instrument: string; check: Check_; criterion: string | null;
  finding: { kind: 'observed' | 'tree-absence'; text: string; confidence: Confidence };
  evidence: { refs: Ref[]; absent?: { lookedFor: string[]; statement: string } };
  why: string; change: string; verify: string; effort: 'trivial' | 'small' | 'medium' | 'large';
  blocking: string | null; status: 'open' | 'unknown'; severity: 'critical' | 'high' | 'medium' | 'low'; dimension: DimKey; confidence?: Confidence; note?: string;
}
export interface Verdict {
  tool: string; version: string; agent: string; commit: string | null;
  criteria: { id: string; title: string; check: Check_; status: 'pass' | 'fail' | 'error'; detail: string }[];
  summary: { total: number; pass: number; fail: number; error: number }; verdict: 'pass' | 'fail' | 'error';
}
export interface Pathway {
  schema: number; stage: string; nextRung: string | null;
  manifest: { version: number; agent: string; criteria: { id: string; title: string; check: Check_ }[] }; manifestYaml: string;
  verdict: Verdict; exitCode: 0 | 1 | 2; items: PathwayItem[];
  gates: Record<DimKey, { blockedBy: string[]; open: string[] }>;
  cannotDetermine: { topic: string; reason: string }[];
  coverage: { evaluated: string[]; notApplicable: { id: string; reason: string }[]; notImplemented: { id: string; reason: string }[]; sourceFiles: number; sourceFilesRead: number };
}
export interface C4 {
  levels: string[];
  context: { system: { name: string; description: string | null }; people: { label: string; status: Evidence; basis: string }[]; systems: { id: string; label: string; kind: string; status: Evidence; refs: Ref[] }[] };
  containers: { id: string; kind: string; label: string; dir: string; why: string; refs: Ref[]; nodeIds: string[]; status: Evidence; confidence: Confidence }[];
  components: string[]; unassigned: string[];
  code: { node: string; files: { path: string; lines: number | null; read: boolean }[]; total: number }[];
  note: string;
}
export interface Dora {
  cadence: { state: string; reason?: string; anchor?: string; windowDays?: number; commitsInWindow?: number; activeWeeksOf13?: number; medianGapDays?: number | null; commitsRead?: number; truncated?: boolean; note?: string };
  releases: { state: string; tags?: number; reason?: string; note?: string };
  leadTime: { state: string; reason?: string; prs?: number; medianHours?: number; p90Hours?: number; note?: string };
  changeFailureProxy: { state: string; commitsRead: number; reverts: number; hotfixes: number; examples: { sha: string; subject: string }[]; label: string };
  mttr: { state: string; reason: string };
}
export interface ScorecardCheck { check: string; class: 'file' | 'api' | 'unknowable'; state: CheckState; detail: string; refs: Ref[]; source?: Source; needs?: string }
export interface CriteriaCatalog {
  tripwire: { source: string; commit: string; version: string; rules: { id: string; severity: string; class: string; title: string; why: string; seenIn: string[]; port: 'pattern-port' | 'not-ported' }[] };
  osps: { source: string; total: number; byLevel: Record<string, number>; used: string[] };
  instruments: { facet: string; instrument: string; mode: string; use: string }[]; notes: string[];
}

export interface CatalogEntry {
  name: string;
  description: string | null;
  language: string | null;
  sizeKB: number;
  pushedAt: string;
  fork: boolean;
  private: boolean;
  archived: boolean;
  stars: number;
  url: string;
  selected: boolean;
}

export interface Atlas {
  schema: number;
  generatedAt: string;
  criteria: CriteriaCatalog;
  tool: { name: string; version: string };
  profile: { user: string; url: string };
  discovery: {
    mode: 'api' | 'cache' | 'none';
    authenticated: boolean;
    fetchedAt: string | null;
    apiRemaining: number | null;
    total: number;
    owned: number;
    forks: number;
    private: number;
    archived: number;
    limitations: string[];
  };
  selection: { target: number; method: string; count: number; failures: { name: string; error: string }[] };
  evidenceCheck: { refs: number; invalid: number };
  floorplan: null | {
    repo: string;
    inspectedAt: string;
    license: string;
    whatItIs: string;
    capabilities: string[];
    decision: string;
    reasons: string[];
    adopted: string[];
    notLearnedFromFloorplan: string;
  };
  catalog: CatalogEntry[];
  repos: Repo[];
}
