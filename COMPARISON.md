# Three-way comparison — for a second opinion

> **Historical.** The three builds compared below (`repo-atlas-dashboard`, `repo-atlas-visualizer`,
> `repo-atlas-combined`) were removed from this repository once the fourth, merged build became the
> template at the root. They are still in git history (`git show 9bdff82:packages/`). This document is
> kept because the reasoning in it — why a hand-authored atlas cannot be regenerated, why the scanner
> wins — is what the current build is built on.

Three builds, same goal: understand a GitHub portfolio without running any of it.

| | **repo-atlas-dashboard** | **repo-atlas-visualizer** | **repo-atlas-combined** |
| --- | --- | --- | --- |
| Analysis produced by | Deterministic scanner (git partial clone + rules) | **Hand-written TypeScript** per repo | Deterministic scanner (same engine) |
| Can be re-run for a new repo | Yes — `node scripts/scan.mjs` | **No** — a person writes the data | Yes |
| Reproducible against a commit | Yes — records sha, tree, files read | No | Yes |
| Unit tests | 11 | **0** | 11 |
| Render smoke checks | yes (fewer) | none | **572** |
| Output contract | implicit in `types.ts` | none | **`atlas.schema.json`, CI-enforced** |
| Evidence provenance | refs, but 247 findings had empty refs | none | refs **or** a declared `source`, enforced |
| Stage ladder | 7 values, explicit entry criteria | 5 rungs, hand-assigned | 7 values, explicit criteria |
| Readiness | 6 dimensions, 45 checks | 6 dimensions, hand-assigned | 6 dimensions, 45 checks |
| Aggregate score | none | none | none |
| Health check w/ fixes | no | yes, hand-written | **yes, 24 deterministic findings** |
| Recent work | no | yes, hand-written | **yes, from 100 real commits** |
| Command palette | no | yes | yes |
| Map renderer | functional, plain | **richer (`FlowMap` + `NodePanel`)** | still the dashboard's |
| Live refresh in browser | drift check only | **full live sync + Quick Scan** | drift check only |
| Installable on a phone | no manifest | no manifest | **manifest + service worker** |
| Build size (single file) | 839.76 kB | 496.03 kB | 937.68 kB |
| Repos analysed in the bundle | 10 | 10 (different ten) | 10 |

## The question that decides it

**Can the analysis be regenerated?** The visualizer cannot. Its data is authored, so scaling it to
190 repositories means writing 190 data files by hand and trusting them. The dashboard and the
combined build re-derive everything from the repository at a recorded commit.

If the goal is a one-off explainer for ten repos, the visualizer is the most pleasant to look at.
If the goal is to run this across every repo and keep it current, only a scanner-backed build
qualifies.

## Where each still wins

- **Dashboard** — the cleanest separation of engine and UI, and the smallest surface to audit. If
  you want to verify the methodology, read this one; it has no presentation layer in the way.
- **Visualizer** — the best map and the only in-browser live refresh. Its `FlowMap`, `NodePanel`
  and `QuickScan` are worth porting and have not been.
- **Combined** — the only one with a machine-checkable contract, which is what makes delegation to
  other agents safe. Weakest on map visuals.

## What the combined build deliberately refuses

- **No aggregate score.** Google's PRR ends in a gate; a static scan cannot hold the conversation a
  gate implies, so it publishes a list of blocking gaps instead of a number.
- **No estimated DORA metrics.** Three of the four need deploy and incident records a repository
  does not contain. Guessing them would be the only genuinely dishonest thing this app could do.
- **No "production-ready" verdict.** Whether code runs, tests pass, CI is green, anything is
  deployed, or anyone uses it is always `unknown`.

## Suggested evaluation

1. `npm install && npm run build` in each — all three build to a single file.
2. Run `node scripts/validate-atlas.mjs` in the combined build; there is no equivalent in the others.
3. Open each on a phone-width viewport. The combined build has a bottom tab bar; the others do not.
4. Pick one claim in the UI and try to trace it to a file and line. In the dashboard and combined
   build you can. In the visualizer you cannot — it was written by a person.

## If you amalgamate further

The merge is not finished. In order of value:

1. Port the visualizer's `FlowMap` + `NodePanel` over the scanner's graph data — the same nodes and
   edges, better presentation. Nothing in the data layer changes.
2. Port `QuickScan` — it already works against the public API and needs no scanner.
3. Populate `Repo.scorecard`, `Repo.c4`, `Repo.drift`; add Binary-Artifacts, Dangerous-Workflow, SBOM.
4. Emit `source` in the scanner so `migrate-provenance.mjs` becomes unnecessary.

Items 1 and 2 are presentation-only and carry no risk to the evidence model. Items 3 and 4 extend
the contract and should bump `Atlas.schema`.

### Status in this build (the fourth, merged one)

Items **1**, **2** and **4** are done: `FlowMap` + `NodePanel` render the scanner's graph, `QuickScan`
is tree-only in the browser, and the scanner emits `source` itself (`scanner/lib/provenance.mjs`,
enforced at scan time), so `migrate-provenance.mjs` is only for upgrading older atlases. Item 3 is
partly done: `c4` and `scorecard` are populated, `drift` is not.

This folder is also the merge of the two standalone builds that were reviewed side by side: this Vite
stack, plus the other build's `render-check.mjs` and its two extra validator checks (verdict shape,
secrets). See the "How this build was merged" section of `README.md`.
