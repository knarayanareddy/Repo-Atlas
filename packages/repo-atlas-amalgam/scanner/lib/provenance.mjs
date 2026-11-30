// Provenance stamping: every `observed` finding/check must cite >=1 ref or declare where the observation came from
// (`source`). Some legitimate observations have no single line to cite (an absence in the tree, a git-history
// aggregate, a GitHub metadata field, a count over the sampled files). This module declares that source mechanically.
// It never invents a ref and never changes a finding's kind, text or confidence.
//
// Replaces blueprint/migrate-provenance.mjs for new scans (that script remains only to upgrade pre-v2 atlas files).
// If a finding cannot be classified the SCAN FAILS for that repository (it lands in selection.failures) rather than
// guessing: a human adds a rule here, with a test.

const ABSENCE = /^(no|none)\b|^0 files in tree|not found|no proof of|is not visible|cannot be (assessed|determined)|no source (read|files)/i;
const HISTORY = /\bcommit|author|history window|between \d{4}-\d{2}-\d{2}/i;
const METADATA = /^GitHub (description|metadata|topic)|^Stars?\b|^License\b|^Language\b|archived \(GitHub/i;
const SAMPLED = /sampled file|sampled code|\d+ of \d+ |environment-variable read|Declared\/imported building blocks/i;
const OVERRIDES = [
  [/^Docs\/description use design-stage wording/, 'github-metadata'],
  [/^Languages \(by source bytes\)/, 'sampled-files'],
  [/^Deployment\/packaging files:/, 'sampled-files'],
];

export function classify(f, inReadiness) {
  if (Array.isArray(f.refs) && f.refs.length > 0) return 'file';
  const t = String(f.text || f.detail || '');
  for (const [rx, src] of OVERRIDES) if (rx.test(t)) return src;
  if (METADATA.test(t)) return 'github-metadata';
  if (HISTORY.test(t)) return 'git-history';
  if (SAMPLED.test(t)) return 'sampled-files';
  if (ABSENCE.test(t)) return 'tree-absence';
  if (inReadiness) return 'sampled-files'; // every readiness check is computed from the read sample
  return null;
}

export function stampProvenance(root) {
  const stats = {};
  const unresolved = [];
  (function fix(obj, path) {
    if (Array.isArray(obj)) return obj.forEach((x, i) => fix(x, `${path}[${i}]`));
    if (!obj || typeof obj !== 'object') return;
    if (obj.kind === 'observed' && (Array.isArray(obj.refs) || 'state' in obj)) {
      const hasRefs = Array.isArray(obj.refs) && obj.refs.length > 0;
      if (!hasRefs && !obj.source) {
        const src = classify(obj, path.includes('.readiness.'));
        if (!src) unresolved.push({ path, text: String(obj.text || obj.detail || '').slice(0, 120) });
        else { obj.source = src; stats[src] = (stats[src] || 0) + 1; }
      } else if (hasRefs && !obj.source) { obj.source = 'file'; stats.file = (stats.file || 0) + 1; }
    }
    for (const [k, v] of Object.entries(obj)) fix(v, `${path}.${k}`);
  })(root, 'result');
  return { stats, unresolved };
}
