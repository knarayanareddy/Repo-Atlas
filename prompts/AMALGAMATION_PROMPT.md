# Task: synthesise the three Repo Atlas builds into one reusable template, then run it on 10 repositories

You have access to one repository, `knarayanareddy/Repo-Atlas` (branch `main`), and this prompt.
Everything below that describes the repository is verifiable there — check it rather than trusting
this text.

---

## 0. Read this first: what is proven, and what is reconstruction

Three builds of the same idea exist in this repository. They were produced at different times by
different agents. **The prompts that produced the first two were not preserved.** That was verified:
neither source ZIP contains a prompt, instructions or agent-task file — the only markdown that
shipped with either is `analysis-dashboard/README.md`.

So §2 below is **reconstruction, not quotation**: design intent inferred from the code and data the
builds left behind. It is accurate as far as the artifacts show, but it is not what anyone typed.

> **If you have the original prompts, paste them into §2 before sending this.** Where a pasted prompt
> contradicts §2, the pasted prompt wins — it is primary evidence and §2 is inference.

Do not present §2 as the original wording, and do not invent prompts to fill the gap.

---

## 1. What is in the repository

| Path | What it is |
| --- | --- |
| `packages/repo-atlas-dashboard/` | **Build 1** — deterministic scanner + plain presentation. 32 files. |
| `packages/repo-atlas-visualizer/` | **Build 2** — visual-first, hand-authored analysis. 42 files. |
| `packages/repo-atlas-combined/` | **Build 3** — build 1's engine + some of build 2's UI + an output contract. 46 files. |
| `app/` | The working copy of build 3, byte-identical output. Same code, not a fourth build. |
| `blueprint/` | The specification: `BLUEPRINT.md`, `atlas.schema.json`, `AGENT_TASK.md`, `migrate-provenance.mjs` |
| `.drive-review/workflow-visualizer/` | The original visualizer ZIP, extracted. 40 files. |
| `.drive-review/analysis-dashboard/` | The original dashboard ZIP, extracted. 31 files. |
| `packages/*.zip` | Builds 1–3 as standalone git repos with `origin` preconfigured, for publishing |

Read `packages/repo-atlas-combined/COMPARISON.md` before anything else — it is the existing
three-way comparison, written by whoever built build 3 and therefore biased toward it. Treat it as a
claim to test, not a conclusion to accept.

---

## 2. The two source builds — reconstructed design intent

### 2.1 `repo-atlas-dashboard` (Build 1)

Intent, inferred from its code: *make every conclusion traceable, and let the presentation be dull.*

- Discovery via the GitHub REST API, cached to `scanner/cache/repos.json`.
- Selection driven by `config/selection.json` — an array of `{name, bucket, reason}` where `reason`
  is prose written **before** scanning, so selection cannot be reverse-engineered from results.
- Retrieval via depth-limited git partial clone (`--filter=blob:none --no-checkout`, sparse checkout,
  ≤150 source files). Git rather than REST because unauthenticated REST is 60 calls/hour.
- Analysis is rule-based: imports → graph; a client URL matching a server route → an **inferred**
  edge, never an observed one; CI config → delivery; README text → claims, not evidence.
- Every reference is re-checked against the inspected tree, and the count of broken ones is reported.
- Output: `src/data/atlas.json`.

### 2.2 `repo-atlas-visualizer` (Build 2)

Intent, inferred from its code: *make a repository understandable to someone who will never read it.*

- Analysis is **hand-authored TypeScript** in `src/data/repos/*.ts` — one file per repository, ten
  files, `OWNER = 'knarayanareddy'` in `src/data/index.ts`.
- Strongest assets: `FlowMap.tsx`, `NodePanel.tsx`, `Ecosystem.tsx`, `QuickScan.tsx`,
  `CommandPalette.tsx`, and four tabs (Health / Readiness / Anatomy / Recent).
- Flows have human names, e.g. sdlc-framework's "Brief → shipped product", openagent's "It works
  while you sleep", edge-hybrid-agent's "The autonomous builder loop".
- Zero test files. No reproducibility against a commit. **It cannot be re-run for a repository that
  nobody has written up by hand.**

### 2.3 `repo-atlas-combined` (Build 3)

- Build 1's scanner as the only data source; hand-authored records deleted.
- Some of build 2's tabs ported to run over scanner output; the command palette ported.
- Added a machine-checkable output contract (`blueprint/atlas.schema.json`, JSON Schema 2020-12) and
  `scripts/validate-atlas.mjs`, which asserts five things: structure validates; every citation
  resolves; every `observed` finding has a ref or a declared `source`; every `inferred` edge states
  the rule that produced it; no map node lacks both `basis` and `files`.
- **Not ported:** `FlowMap`, `NodePanel`, `Ecosystem`, `QuickScan`. The map renderer is still build
  1's `MapView`. This is the largest remaining gap and the main reason the amalgamation is worth
  doing.

---

## 3. What we are trying to achieve

A single **amalgamation template**: one codebase that, pointed at any GitHub repository, produces a
legible, evidence-linked atlas — build 2's readability from build 1's rigour, with no hand-written
per-repo data anywhere. Then prove the template works by running it on ten repositories and shipping
the result as a static app.

The template is the deliverable. The ten-repo atlas is the proof that it generalises.

---

## 4. Deliverable A — the amalgamation template

Produce one build that:

1. **Derives everything from the repository.** No hand-authored per-repo data file may exist in the
   finished template. If you find you want to write one, that is a scanner gap — fix the scanner.
2. **Ports build 2's presentation over build 1's data.** Specifically `FlowMap`, `NodePanel`,
   `Ecosystem` and `QuickScan`, rendering the scanner's nodes and edges. Nothing in the data layer
   changes to accommodate them.
3. **Keeps the output contract** and passes it. Extend `atlas.schema.json` and bump it if you add
   fields; do not weaken it to make a check pass.
4. **Uses build 2's hand-authored files as hypotheses, not as ground truth.** They contain real
   insight about these ten repositories. Mine them for what to look for — flow shapes, node
   vocabulary, health concerns — then re-derive every fact from the repository. Where a hand-written
   claim cannot be reproduced from evidence, it does not go in the output.
5. **Documents itself well enough that another agent can run it unaided** — update
   `blueprint/AGENT_TASK.md` so the task card matches what you actually built.

---

## 5. Deliverable B — run it on these ten repositories

These are the ten the **visualizer** covered. All ten were verified to exist as public, non-fork
repositories under `knarayanareddy`:

| Repository | Language | Last push |
| --- | --- | --- |
| `sdlc-framework` | JavaScript | 2026-11-28 |
| `toolscour` | JavaScript | 2026-11-28 |
| `AI-Daily` | JavaScript | 2026-11-28 |
| `AI-Arsenal` | JavaScript | 2026-11-27 |
| `Aeroscribe` | TypeScript | 2026-11-27 |
| `openagent` | HTML | 2026-11-26 |
| `Invitz` | TypeScript | 2026-11-26 |
| `Hive` | TypeScript | 2026-11-26 |
| `edge-hybrid-agent` | Kotlin | 2026-11-16 |
| `cryogenic-systems` | none detected | 2026-11-03 |

Note that only two of these — `sdlc-framework` and `Invitz` — have ever been analysed by the
scanner. The other eight are new to it, which is exactly the point: if the template only works on
the two it has seen, it is not a template.

Replace `config/selection.json` with these ten, each with a `bucket` and a `reason` written before
you scan it, then:

```bash
cd packages/repo-atlas-combined     # or wherever you build the amalgamation
npm install
node scripts/scan.mjs --only sdlc-framework,toolscour,AI-Daily,AI-Arsenal,Aeroscribe,openagent,Invitz,Hive,edge-hybrid-agent,cryogenic-systems --out src/data/atlas.json
node scripts/validate-atlas.mjs
node --test scanner/test/analyze.test.mjs
node scripts/smoke-ui.mjs
npx tsc --noEmit
npm run build
```

`cryogenic-systems` has no detected language and may be documentation-only — it will most likely
land in the `spec only` stage. That is a correct result, not a failure. Do not pad it with nodes to
make the output look substantial.

---

## 6. Rules that are not negotiable

- **Read-only.** Never run, install, build or modify an analysed repository. Never push to one.
- **Deterministic analysis.** No LLM call in the scan path, no paid API key. An LLM may write prose
  you commit, but the analysis must re-derive identically from the same commit.
- **Evidence discipline.** Every claim is `observed`, `inferred` or `unknown`, with a confidence and
  either a file reference or a declared `source` from: `file`, `sampled-files`, `git-history`,
  `github-metadata`, `tree-absence`. Missing evidence means `unknown` — never assume present, never
  assume absent. `tree-absence` means *we looked and did not find it*.
- **No aggregate score and no "production-ready" verdict**, anywhere, in any form. Readiness is a
  list of gaps across six dimensions.
- **Never estimate a DORA metric** you cannot observe. Delivery cadence is derivable from commit
  history; lead time, MTTR and change-failure rate are not.
- **Never expose a token** to the browser, to a log, or in any output file. Never send repository
  contents to an external service.
- Record the scanned commit SHA and scan timestamp in the output.

---

## 7. Acceptance checks

All of these must pass, and you must report the real numbers rather than saying "checks pass":

```bash
node scripts/validate-atlas.mjs      # must report 0 invalid references
node --test scanner/test/analyze.test.mjs
node scripts/smoke-ui.mjs
npx tsc --noEmit
npm run build
```

Plus:

- The output contains **10 repositories** and **zero hand-authored data files**.
- Every `inferred` edge in the output states the rule that produced it.
- `FlowMap` and `NodePanel` render the scanner's graph, not a parallel hand-written one.
- The app is legible at 375 px width with no horizontal scroll.

## 8. Known traps, all previously hit

- `node --test scanner/test/` fails on Node 22 with `MODULE_NOT_FOUND`. Pass the **file** path.
- `import Ajv from 'ajv'` throws on a Draft 2020-12 schema. Use `ajv/dist/2020.js`.
- `import.meta.env` fails `tsc --noEmit` without `src/vite-env.d.ts` containing
  `/// <reference types="vite/client" />`.
- Tailwind v4 auto-detects sources by walking up to the git root and will compile CSS out of
  `node_modules` and neighbouring directories. `src/index.css` pins sources explicitly — keep it
  that way or builds stop being reproducible.
- Merge commits list no files under `git log --name-only`, so recent-work under-reports. Known and
  accepted; say so in the output rather than silently dropping them.
- A token-less scan lists only the profile's own public repositories. Verified figures: the bundled
  cache holds 166 entries; an authenticated `gh api --paginate user/repos` returns 190, of which 167
  are owned by `knarayanareddy`, 23 belong to organisations the account collaborates with, and **0
  are private**. All ten targets here are owned and public, so none of this affects Deliverable B —
  but state it if you widen scope to the whole profile.
- `gh` works but the available token has **no `administration` scope**: `createRepository` returns
  `Resource not accessible by integration`. You cannot create a GitHub repository. Do not plan to.

## 9. Definition of done

One template, committed, that another agent could point at an eleventh repository and get a correct
atlas from; the ten-repo atlas built from it and passing every check above; and a short report
stating what the scan could and could not establish — including every repository where the answer is
"unknown".
