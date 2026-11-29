# Repo Atlas — Combined

The dashboard's **analysis engine** with the visualizer's **legibility**, plus a machine-checkable
output contract. Built to be run against every repository in a profile and then packaged as an app.

```
┌─ scanner ──────────────────────────────────────┐   ┌─ UI ──────────────────────┐
│ git partial clone → rules → evidence with      │ → │ Portfolio · Story · Map   │
│ provenance → atlas.json (schema-validated)     │   │ Evidence · Activity       │
└────────────────────────────────────────────────┘   └───────────────────────────┘
        deterministic, no LLM, no API key              installable, works offline
```

## The merge decision

The two prior builds failed in opposite ways. The dashboard was rigorous but read like an audit
report — seven tabs, dense tables. The visualizer was legible but its analysis was **hand-written
TypeScript**, so it could not be regenerated for a new repository.

So the merge is not "add the visualizer's tabs to the dashboard" — that produces seven tabs, which
is the union of two designs, not a decision. The principle used here:

> **Rigour belongs in the data layer. Simplicity belongs in the presentation layer.**

The scanner emits evidence with provenance; the UI asks four questions per repository and answers
each at a glance — *what is it, how far along, what is the evidence, anything risky.*

## Run

```bash
npm install
npm run dev
npm run build          # single self-contained dist/index.html (installable PWA)
npm run preview
```

Bundled analysis: `src/data/atlas.json`, scanned **2026-11-29T21:32:23Z**, 10 repositories,
1,897 evidence refs with **0 invalid**.

## Checks — all passing

```bash
node scripts/validate-atlas.mjs                 # output contract
node --test scanner/test/analyze.test.mjs       # 11 unit tests
node scripts/smoke-ui.mjs                       # 572 render checks
npx tsc --noEmit
npm run build
```

| Check | Result |
| --- | --- |
| `validate-atlas.mjs` | atlas.json meets the contract (10 repos, 1897 refs, 0 invalid) |
| scanner unit tests | 11 pass / 0 fail |
| `smoke-ui.mjs` | 572 ok / 0 failures |
| `tsc --noEmit` | 0 errors |
| `npm run build` | 937.68 kB single file (gzip 203.91 kB) |

## Methodology — what is actually implemented

Verified against the committed data, not just claimed:

| Method | Status | Evidence in the data |
| --- | --- | --- |
| **Floorplan** (MIT) | **Implemented, all six ideas** | 213 plain-English node explanations · 38 guided flows · 24 health findings, each with a paste-ready fix · 10 recent-work blocks over 100 commits · 4 dashed `planned` nodes · zoomable bands |
| **NASA TRL** | **Implemented** | 7 stage values, each with `why`, `wouldChange` and `caveat`; entry criteria in `scanner/lib/analyze.mjs` |
| **Google SRE PRR** | **Dimensions yes, score refused** | 6 dimensions, **45 distinct checks**. No `score`-like key exists anywhere in the data |
| **C4 model** | Functional, not formalised | Portfolio → repo → band → file line works; 6 bands declared. `Repo.c4` is in the schema but not implemented |
| **OpenSSF Scorecard** | ~7 of 20 as equivalents | `ci-tests`, `license`, `policy`, `updates`, `scan`, `lock`, `token-perms-wide`. 3 more are statically possible (Binary-Artifacts, Dangerous-Workflow, SBOM); 8 need repo settings and stay `unknown` |
| **DORA** | 1 of 4 metrics available | Delivery cadence from `scan.history`. Lead time, MTTR and change-failure rate are **not observable** from a repository and are never estimated |
| **Audit evidence practice** | **Implemented — the load-bearing one** | Every claim is `observed` / `inferred` / `unknown` with a confidence and either a file+line ref or a declared `source`: `file`, `sampled-files`, `git-history`, `github-metadata`, `tree-absence` |

`tree-absence` is the detail worth noticing: "no deployment configuration found" is recorded as
*we looked and did not find it*, never as *it does not exist*. Absence of evidence stays distinct
from evidence of absence.

## Reproducible builds

`src/index.css` pins Tailwind's sources explicitly:

```css
@import "tailwindcss" source(none);
@source "../index.html";
@source "./**/*.{ts,tsx,js,jsx,css,html}";
```

Tailwind v4 otherwise auto-detects sources by walking up to the git root, so this project used to
compile ~10 kB of CSS for `scale-*` classes found in `node_modules` (csstype, tailwind-merge,
lucide-react) and in whatever else sat beside it — the app's own `src` uses `scale-` zero times.
With sources pinned, a build of this folder and a build of the same folder nested inside a larger
repository produce **byte-identical** output. Verified.

## The output contract

`blueprint/atlas.schema.json` (JSON Schema 2020-12) defines the format. `scripts/validate-atlas.mjs`
enforces it in CI and asserts:

1. structure validates;
2. `evidenceCheck.invalid === 0` — every citation resolves in the inspected tree;
3. every `observed` finding has a ref **or** a declared `source`;
4. every `inferred` edge states the rule that produced it;
5. no node lacks both `basis` and `files` — nothing is drawn without evidence.

This is what makes "repeat the process for all repos" safe: any repo can be analysed by any agent,
and the output either meets the contract or the build fails.

## Blueprint

`blueprint/` holds the reusable specification:

| File | What it is |
| --- | --- |
| `BLUEPRINT.md` | The full design: non-negotiable rules, methodology mapping, stage ladder with entry criteria, health rules, refresh tiers, acceptance checks |
| `atlas.schema.json` | Machine-checkable output contract |
| `AGENT_TASK.md` | Copy-paste task card — hand it to an agent with a target repo and it produces the same format |
| `migrate-provenance.mjs` | Backfills `source` onto older scans |

## Extending to every repository

```bash
GITHUB_TOKEN=… node scripts/scan.mjs --user <owner> --count 190
node scripts/validate-atlas.mjs
npm run build
```

For automatic updates, `BLUEPRINT.md` §8 has a ready GitHub Actions workflow: a read-only
fine-grained token, `scan.mjs` on a schedule, then validate → test → build → commit. No LLM, no
paid API key.

## On a phone

`npm run build` produces one self-contained `index.html` plus a web manifest and service worker.
Add it to the home screen; after the first load it opens offline and shows the last scan.

## Not yet merged — the honest list

- The **map renderer** is still the dashboard's `MapView`, not the visualizer's `FlowMap` /
  `NodePanel` treatment. This is the biggest remaining visual gap.
- **Ecosystem** view and **Quick Scan** are not ported.
- `Repo.c4`, `Repo.scorecard` and `Repo.drift` are specified in the schema but not populated.
- Three cheap static Scorecard checks are missing: Binary-Artifacts, Dangerous-Workflow, SBOM.
- The scanner still relies on `migrate-provenance.mjs` for some findings; the permanent fix is to
  emit `source` at the three call sites that currently emit empty `refs`.

## Guarantees

Read-only — analysed repositories are never executed, installed, modified or pushed. No LLM in the
analysis. Repository contents never leave the machine. A scanner token is never written to output,
logged, or sent to the browser. No overall score and no "production-ready" verdict anywhere.
