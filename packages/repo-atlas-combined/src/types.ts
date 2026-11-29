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
  anatomy?: {
    files: number;
    dirs: { name: string; count: number }[];
    ext: { ext: string; count: number }[];
    largest: { path: string; kb: number }[];
  };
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
  generatedAt: string;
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
