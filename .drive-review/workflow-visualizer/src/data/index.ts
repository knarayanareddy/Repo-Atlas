import type { RepoData, RepoMeta } from './types';
import { SNAPSHOT, SNAPSHOT_DATE } from './snapshot';
import { sdlc } from './repos/sdlc';
import { toolscour } from './repos/toolscour';
import { aidaily } from './repos/aidaily';
import { arsenal } from './repos/arsenal';
import { aeroscribe } from './repos/aeroscribe';
import { openagent } from './repos/openagent';
import { invitz } from './repos/invitz';
import { hive } from './repos/hive';
import { edge } from './repos/edge';
import { cryo } from './repos/cryo';

export const REPOS: RepoData[] = [sdlc, toolscour, aidaily, arsenal, aeroscribe, openagent, invitz, hive, edge, cryo];

export const OWNER = 'knarayanareddy';

export function repoById(id: string): RepoData | undefined {
  return REPOS.find((r) => r.id === id);
}

export function metaFor(id: string): RepoMeta | undefined {
  return SNAPSHOT[id];
}

export { SNAPSHOT, SNAPSHOT_DATE };

/** Relationships shown on the Ecosystem page. */
export interface Relation {
  a: string;
  b: string;
  kind: 'built-on' | 'same-domain' | 'complements' | 'same-workflow';
  label: string;
  basis: string;
}

export const RELATIONS: Relation[] = [
  { a: 'toolscour', b: 'AI-Arsenal', kind: 'same-domain', label: 'both catalogue AI tooling', basis: 'Inferred from READMEs: toolscour maps tools spatially; AI-Arsenal documents them in Markdown.' },
  { a: 'AI-Daily', b: 'AI-Arsenal', kind: 'same-domain', label: 'news ↔ reference', basis: 'Inferred: daily AI news feeds a knowledge base’s freshness.' },
  { a: 'toolscour', b: 'AI-Daily', kind: 'same-workflow', label: 'daily “chore: daily curation” PRs', basis: 'Observed in commit history of toolscour, AI-Daily and AI-Arsenal.' },
  { a: 'AI-Arsenal', b: 'toolscour', kind: 'same-workflow', label: 'daily “chore: daily curation” PRs', basis: 'Observed in commit history.' },
  { a: 'openagent', b: 'Hive', kind: 'complements', label: 'agent runtime ↔ agent coordination plane', basis: 'Inferred: openagent runs one agent; Hive coordinates many and verifies their work.' },
  { a: 'openagent', b: 'edge-hybrid-agent', kind: 'complements', label: 'server agent ↔ on-device agent', basis: 'Observed: both implement MCP and a guard/safety gate; edge adds SKILL.md packs.' },
  { a: 'sdlc-framework', b: 'openagent', kind: 'same-workflow', label: 'arena/… agent branches', basis: 'Observed: merge commits come from branches named arena/<id>-<repo>.' },
  { a: 'sdlc-framework', b: 'Hive', kind: 'same-workflow', label: 'arena/… agent branches', basis: 'Observed in merge commits.' },
  { a: 'sdlc-framework', b: 'Invitz', kind: 'same-workflow', label: 'arena/… agent branches', basis: 'Observed in merge commits.' },
  { a: 'sdlc-framework', b: 'Aeroscribe', kind: 'same-workflow', label: 'arena/… agent branches', basis: 'Observed in merge commits.' },
  { a: 'Aeroscribe', b: 'cryogenic-systems', kind: 'same-domain', label: 'aerospace engineering', basis: 'Inferred from subject matter.' },
  { a: 'sdlc-framework', b: 'edge-hybrid-agent', kind: 'complements', label: 'method ↔ autonomous builder', basis: 'Inferred: both automate build/verify loops with agents.' },
];
