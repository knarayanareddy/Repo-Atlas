// Incremental atlas merging (--append).
//
// A scan normally REPLACES src/data/atlas.json, so scanning a new batch of ten would delete the
// previous ninety. --append merges instead: freshly scanned repositories replace any entry with the
// same name, every other entry is carried over untouched, and the envelope (selection, catalog,
// evidenceCheck) is recomputed over the WHOLE merged atlas rather than over this run alone.
//
// Two invariants this module is responsible for:
//
//   1. Carried-over repositories are byte-stable. Their JSON is parsed from the previous file and
//      re-serialised without being read or written, in the same key order and the same position, so
//      `JSON.stringify` reproduces the original bytes exactly. Nothing here inspects their content.
//
//   2. evidenceCheck describes the merged file, not this run. `refs` is recounted for every
//      repository from the JSON itself, so the total is exact whether or not the repository was
//      scanned now. `invalid` cannot be recounted for a carried-over repository — that needs the
//      inspected tree, which is not stored in the atlas — so a carried-over repository contributes
//      0 only because the previous file was accepted with `evidenceCheck.invalid === 0`, and every
//      per-repository count is non-negative. If the previous file reported any invalid ref, this
//      module refuses to merge rather than quietly launder the count to zero.
//
// The reference walk here is the same walk scripts/scan.mjs has always used, over the same nine
// top-level keys, so a single-repository scan produces the numbers it always produced.

/** The nine repository keys whose citations are counted. Must match the historical scan walk. */
export const REF_ROOTS = [
  ['s', 'summary'],
  ['st', 'stage'],
  ['r', 'readiness'],
  ['a', 'architecture'],
  ['d', 'delivery'],
  ['e', 'endpoints'],
  ['c4', 'c4'],
  ['p', 'pathway'],
  ['sc', 'scorecard'],
];

/**
 * Count citations in one analysed repository.
 *
 * A citation is an object carrying a string `path` that is not itself a file-listing entry
 * (`method`/`mod`/`lines` mark those). With a `tree` set, paths outside the inspected tree are
 * counted as invalid. With `tree === null` the repository cannot be verified — refs are still
 * exact, invalid is reported as 0 and `verifiable` is false so the caller cannot mistake that 0
 * for a check that ran.
 *
 * @param {object} repo analysed repository object
 * @param {Set<string>|null} tree inspected file paths, or null when unavailable
 * @returns {{refs: number, invalid: number, verifiable: boolean}}
 */
export function countRepoRefs(repo, tree) {
  let refs = 0;
  let invalid = 0;
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === 'object') {
      if (typeof o.path === 'string' && !('method' in o) && !('mod' in o) && !('lines' in o)) {
        refs++;
        if (tree && !tree.has(o.path)) invalid++;
      }
      Object.values(o).forEach(walk);
    }
  })(Object.fromEntries(REF_ROOTS.map(([k, prop]) => [k, repo[prop]])));
  return { refs, invalid, verifiable: !!tree };
}

/**
 * Merge freshly analysed repositories into a previous atlas.
 *
 * @param {object} previous parsed contents of the existing atlas file
 * @param {object[]} fresh repositories analysed by this run, in scan order
 * @param {object} opts
 * @param {Map<string, {refs: number, invalid: number}>} opts.freshCounts per-repository citation
 *   counts from this run, measured against each repository's real inspected tree
 * @param {object} opts.discovery this run's discovery block
 * @param {{target: number, method: string}} opts.selection this run's selection block
 * @param {object[]} opts.failures this run's failures
 * @param {object[]} opts.catalog this run's catalogue rows
 * @param {string} opts.generatedAt ISO timestamp for the merged file
 * @param {object|null} opts.floorplan
 * @param {object} opts.criteria
 * @param {number} opts.schema schema version both files must share
 * @returns {{atlas: object, report: object}}
 */
export function mergeAtlas(previous, fresh, opts) {
  if (!previous || typeof previous !== 'object' || !Array.isArray(previous.repos)) {
    throw new Error('--append: the existing atlas file is not a readable atlas (no repos array).');
  }
  if (previous.schema !== opts.schema) {
    throw new Error(`--append: refusing to merge schema ${previous.schema} into schema ${opts.schema}; re-scan instead.`);
  }
  const prevInvalid = previous.evidenceCheck?.invalid;
  if (typeof prevInvalid !== 'number' || prevInvalid > 0) {
    throw new Error(`--append: the existing atlas reports ${prevInvalid ?? 'an unknown number of'} invalid citation(s), which cannot be attributed per repository. Fix and re-scan it before appending.`);
  }

  const freshByName = new Map(fresh.map((r) => [r.name, r]));
  const prevNames = new Set(previous.repos.map((r) => r.name));

  // Previous order is preserved and replacements happen in place, so a carried-over repository keeps
  // both its bytes and its position; repositories new to the atlas go at the end.
  const repos = previous.repos.map((r) => freshByName.get(r.name) || r);
  const added = [];
  for (const r of fresh) {
    if (!prevNames.has(r.name)) { repos.push(r); added.push(r.name); }
  }
  const replaced = fresh.filter((r) => prevNames.has(r.name)).map((r) => r.name);
  const carried = repos.filter((r) => !freshByName.has(r.name));

  // Citation counts over the whole merged file.
  let refs = 0;
  let invalid = 0;
  let scannedRefs = 0;
  let scannedInvalid = 0;
  for (const r of repos) {
    const mine = opts.freshCounts.get(r.name);
    if (mine) {
      refs += mine.refs; invalid += mine.invalid; scannedRefs += mine.refs; scannedInvalid += mine.invalid;
    } else {
      // Not scanned now: refs are recounted from the JSON, invalid is 0 by the argument in the header.
      refs += countRepoRefs(r, null).refs;
    }
  }

  const names = new Set(repos.map((r) => r.name));
  const catalog = opts.catalog.map((c) => ({ ...c, selected: names.has(c.name) }));

  // A previous failure stays listed only while its repository is still missing from the merged
  // atlas; a repository this run analysed successfully is no longer a failure.
  const failures = [
    ...opts.failures,
    ...(previous.selection?.failures || []).filter((f) => !names.has(f.name) && !freshByName.has(f.name)),
  ];

  const carriedNote = carried.length
    ? `--append: ${carried.length} of ${repos.length} repositories are carried over unchanged from the previous atlas (written ${previous.generatedAt || 'at an unknown time'}); the discovery block above describes only the ${fresh.length} scanned in this run.`
    : null;
  const limitations = [...(opts.discovery.limitations || [])];
  if (carriedNote) limitations.push(carriedNote);

  const atlas = {
    ...previous,
    generatedAt: opts.generatedAt,
    tool: previous.tool || { name: 'repo-atlas', version: '0.2.0' },
    discovery: { ...opts.discovery, limitations },
    selection: { target: opts.selection.target, method: opts.selection.method, count: repos.length, failures },
    evidenceCheck: {
      refs,
      invalid,
      merged: true,
      scanned: { repos: fresh.length, refs: scannedRefs, invalid: scannedInvalid },
      carried: { repos: carried.length, refs: refs - scannedRefs, invalidUnverifiable: 0 },
    },
    floorplan: opts.floorplan === undefined ? previous.floorplan ?? null : opts.floorplan,
    criteria: opts.criteria,
    catalog,
    repos,
  };

  return {
    atlas,
    report: {
      total: repos.length,
      added: added.length,
      replaced: replaced.length,
      carried: carried.length,
      addedNames: added,
      replacedNames: replaced,
      refs,
      invalid,
    },
  };
}
