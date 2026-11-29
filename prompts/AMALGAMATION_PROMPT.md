# Task: synthesise three Repo Atlas builds into one reusable template, then run it on 10 repositories

You have access to one repository, `knarayanareddy/Repo-Atlas` (branch `main`), and this prompt.
Everything below that describes the repository is verifiable there — check it rather than trusting
this text.

---

## 0. Provenance: what is primary evidence and what is inference

Three builds of the same idea exist here. Two were produced by earlier agents from the prompts
reproduced **verbatim** in §2. The third (combined) was built afterwards by a different agent, which
wrote its own account in `packages/repo-atlas-combined/README.md` and `COMPARISON.md`.

Read §2 as requirements and §3 as evidence. Where a build disagrees with its own prompt, the prompt
wins. Where `COMPARISON.md` favours the combined build, treat that as a claim to test — it was
written by the party that built it.

Nothing in this brief should be presented to anyone else as fact without re-checking it.

---

## 1. What is in the repository

| Path | What it is |
| --- | --- |
| `packages/repo-atlas-visualizer/` | **Build A** — visual-first, hand-authored analysis. 42 files. |
| `packages/repo-atlas-dashboard/` | **Build B** — deterministic scanner, plain presentation. 32 files. |
| `packages/repo-atlas-combined/` | **Build C** — Build B's engine + some of Build A's UI + an output contract. 46 files. |
| `app/` | Working copy of Build C. Byte-identical build output. Not a fourth build. |
| `blueprint/` | `BLUEPRINT.md`, `atlas.schema.json`, `AGENT_TASK.md`, `migrate-provenance.mjs` |
| `.drive-review/workflow-visualizer/` | Original Build A ZIP, extracted. 40 files. |
| `.drive-review/analysis-dashboard/` | Original Build B ZIP, extracted. 31 files. |
| `packages/*.zip` | Builds A–C as standalone git repos with `origin` preconfigured |
| `prompts/AMALGAMATION_PROMPT.md` | This file |

Read `packages/repo-atlas-combined/COMPARISON.md` early, then argue with it.

---

## 2. The original prompts, verbatim

Both were recovered from the person who wrote them. Only Arena's link markup was normalised back to
plain URLs; the wording is unedited.

### 2.1 Prompt A — produced `repo-atlas-visualizer`

> i am thinking of building an app that visualises my repos on github using
> https://github.com/haydenschmitty/floorplan or any other repo that does something similar and i can
> click on various elements of the workflow to understand what it does end to end and i can better
> understand the state of the repo wether its just a spec file or a prototype or close to being a
> production ready build. can we do this? these are my repositories:
> https://github.com/knarayanareddy?tab=repositories .... can you select 10 repos and use the
> relevant methodologies like in floorplan or if there are any other methodologies and build the app
> pipeline with features i asked and other complimentary features so i can better visualize and
> understand the state of my repos???

### 2.2 Prompt B — produced `repo-atlas-dashboard`

> You are an autonomous senior product engineer and coding agent. This is a one-shot task: I will not
> answer follow-up questions. Do not ask questions, pause for approval, or return only a plan. Make
> sensible assumptions, record them, and build the best complete working version you can in the
> available environment. If something is blocked, implement a useful fallback and explain the
> limitation honestly.
>
> **Goal**
>
> Build a read-only web app that helps me understand my GitHub repositories: what each project does,
> how its important workflows connect end to end, and what evidence exists about its development
> stage and engineering readiness.
>
> My GitHub profile: https://github.com/knarayanareddy?tab=repositories
>
> Reference project: https://github.com/haydenschmitty/floorplan
>
> **Discover and select repositories**
>
> Use the available GitHub access, tools, and network to inspect my accessible repositories. Select
> 10 for the initial dashboard if at least 10 are accessible. Prefer repositories I own over forks,
> but include forks if they contain my work or are needed to reach 10. Choose a useful mix of project
> types and apparent stages; do not rank by stars or recent activity alone. Show why each repository
> was selected.
>
> Only inspect repositories you can actually access. Use existing authorized access for private
> repositories if available; do not ask me for credentials. Never invent repositories or analysis. If
> you cannot inspect the profile now, build the app so it can discover repositories when run, and
> clearly report what could not be inspected. If fewer than 10 repositories are accessible, use those
> available and report the count.
>
> **Inspect Floorplan**
>
> Inspect Floorplan's actual capabilities, documentation, and license before deciding whether to
> reuse it. Reuse it only if that is practical and appropriate. Otherwise, build a comparable
> evidence-linked visualization using its relevant ideas. Do not let evaluating Floorplan block the
> rest of the work, and do not claim to use it if you do not.
>
> **Build the app**
>
> Inspect the current workspace and follow its existing stack if there is one. Otherwise, choose a
> simple, maintainable stack and build the app in a separate `repo-atlas` folder. Do not modify,
> commit, or push changes to the repositories being analyzed. Do not deploy anything.
>
> The app should include:
>
> - A portfolio overview of the selected repositories, with search, filters, scan date, stage, and
>   confidence.
> - A repository detail view explaining what the project appears to do and showing the evidence and
>   unknowns behind the analysis.
> - An interactive workflow or architecture map. Make nodes clickable so I can see a plain-English
>   explanation and relevant source files.
> - Useful end-to-end flows where the code supports them, such as user action/CLI → screen or entry
>   point → handler/service → data store or external service.
> - A clear visual distinction between observed evidence, inferred connections, and unknowns. Do not
>   invent workflow connections just to make a map look complete.
> - Basic repo comparison and a way to refresh the analysis if practical.
>
> **Analysis and evidence**
>
> Use read-only static inspection. Examine relevant material such as the README, file tree,
> manifests, entry points, tests, CI workflows, deployment files, and documentation. Do not run code
> from the analyzed repositories.
>
> Show these as separate concepts:
>
> 1. **Project stage:** spec only, scaffold, prototype, pilot/beta, deployed/in use, archived, or
>    unknown.
> 2. **Engineering-readiness evidence:** functionality, tests/CI, build/release/deployment,
>    security/privacy, operations, and documentation.
>
> Do not present "production-ready" as a certification or rely on one opaque score. For every
> meaningful conclusion, distinguish facts from inferences, show confidence, and link to source files
> (with line ranges where feasible). Record the commit inspected and scan date where available. If
> evidence is missing, say "unknown" rather than assuming it is present or absent.
>
> Use deterministic analysis for the core experience; the app must not require a paid LLM/API key to
> work. Never expose an available GitHub token to the browser or log it. Do not send repository
> contents to external services.
>
> **Finish and report**
>
> Implement the app, run its available tests/build checks, fix issues where possible, and add concise
> setup and run instructions. Do not stop after planning.
>
> When finished, report:
>
> - Where the app was created and how to run it.
> - The repositories selected and why.
> - What checks you ran and whether they passed.
> - Any access limitations, assumptions, and analysis caveats.
>
> If access to GitHub or the network is unavailable, do not fabricate results: still build the
> discovery and dashboard functionality you can, and make the limitation clear in the app and final
> report.

### 2.3 How the attribution was established

Not assumed from the order they were pasted. The dashboard's stage ladder in
`scanner/lib/analyze.mjs` contains exactly the seven values Prompt B enumerates — `'spec only'`,
`'scaffold'`, `'prototype'`, `'pilot/beta'`, `'deployed/in use'`, `'archived'`, `'unknown'`. The
visualizer's `Stage` type is instead `'spec' | 'prototype' | 'alpha' | 'beta' | 'production'`, five
rungs Prompt B never mentions. Only the visualizer has `FlowMap.tsx` and `NodePanel.tsx`, which is
what Prompt A asks for ("click on various elements of the workflow"). Build C matches neither
exactly, because it post-dates both prompts.

---

## 3. What each build actually did — and where it diverged from its own prompt

### 3.1 Build A, the visualizer (from Prompt A)

- Analysis is **hand-authored TypeScript**: one file per repository in `src/data/repos/*.ts`, ten
  files, `OWNER = 'knarayanareddy'` in `src/data/index.ts`.
- **Prompt A never asked for this.** It asked to "select 10 repos and … build the app pipeline". The
  hand-written data was the implementing agent's choice, and it is the build's central weakness: the
  atlas cannot be regenerated for a repository nobody has written up.
- Genuinely strong: `FlowMap.tsx` (swim-lanes, `col` for left-to-right order), `NodePanel.tsx`
  (plain-English `plain` plus developer `tech` plus `files`), `Ecosystem.tsx`, `QuickScan.tsx`,
  `CommandPalette.tsx`. `NodeStatus` — `built | partial | mock | planned | broken` — is a good
  Floorplan-derived idea the other builds lost.
- Zero test files. No commit pinning.
- **It computes the score Prompt B forbids.** `overallPct()` in `src/lib/readiness.ts` averages the
  non-null dimension scores and divides by `n × 4` to emit a percentage, surfaced in Portfolio,
  Ecosystem, QuickScan and RepoPage. See the decision point in §7.

### 3.2 Build B, the dashboard (from Prompt B)

- REST discovery cached to `scanner/cache/repos.json`; selection from `config/selection.json`, an
  array of `{name, bucket, reason}` where `reason` is written **before** scanning, so selection
  cannot be reverse-engineered from results.
- Depth-limited git partial clone (`--filter=blob:none --no-checkout`, sparse checkout, ≤150 source
  files) — git rather than REST because unauthenticated REST is 60 calls/hour.
- Rule-based analysis: imports → graph; a client URL matching a server route → an **inferred** edge,
  never an observed one; CI config → delivery; README text → claims, not evidence.
- Every reference re-checked against the inspected tree, with the broken count reported.
- `config/floorplan.json` records the Floorplan decision honestly: MIT, a Claude Code/Codex plugin
  whose mechanics are deterministic but whose map content is LLM-written, so it was **not reused**
  and "No Floorplan code was copied or executed." That satisfies Prompt B's "do not claim to use it
  if you do not."
- Dull but auditable. Its presentation is the reason Build C exists.

### 3.3 Build C, the combined build (no originating prompt)

- Build B's scanner as the only data source; hand-authored records deleted.
- Some of Build A's tabs ported to run over scanner output; command palette ported.
- Adds a machine-checkable contract — `blueprint/atlas.schema.json` (JSON Schema 2020-12) and
  `scripts/validate-atlas.mjs`, which currently reports:

  ```
  ok    schema: valid (10 repos, schema v1)
  ok    evidenceCheck: 1897 refs, 0 invalid
  ok    provenance: every observed finding has a ref or a source
  ok    edges: every inferred edge states its basis
  ok    nodes: none lack both basis and files
  ```

- **Not ported:** `FlowMap`, `NodePanel`, `Ecosystem`, `QuickScan`. The map is still Build B's
  `MapView`. This is the biggest gap and the main reason to do this work.

---

## 4. What we are trying to achieve

One **amalgamation template**: a single codebase that, pointed at any GitHub repository, produces a
legible, evidence-linked atlas — Build A's readability driven by Build B's rigour, with no
hand-written per-repo data anywhere in it. Then prove it generalises by running it on ten
repositories and shipping the result as a static app.

The template is the deliverable. The ten-repo atlas is the proof.

---

## 5. Deliverable A — the template

1. **Derive everything from the repository.** No hand-authored per-repo data file may survive. If you
   find yourself wanting to write one, that is a scanner gap — fix the scanner instead.
2. **Port Build A's presentation over Build B's data**: `FlowMap`, `NodePanel`, `Ecosystem`,
   `QuickScan`, rendering the scanner's nodes and edges. Nothing in the data layer bends to
   accommodate them.
3. **Keep the output contract** and pass it. Extend `atlas.schema.json` and bump it when you add
   fields; never weaken a check to make it pass.
4. **Treat Build A's hand-authored files as hypotheses, not ground truth.** They encode real insight
   about these ten repositories — flow shapes, node vocabulary, health concerns. Mine them for what
   to look for, then re-derive every fact from the repository. A claim you cannot reproduce from
   evidence does not go in the output.
5. **Keep `NodeStatus`** (`built | partial | mock | planned | broken`) or an equivalent — it is the
   clearest idea in Build A and both later builds dropped it.
6. **Update `blueprint/AGENT_TASK.md`** so another agent could run the template unaided.

---

## 6. Deliverable B — run it on these ten repositories

The ten the visualizer covered. All verified to exist, public, non-fork, under `knarayanareddy`:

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

Only `sdlc-framework` and `Invitz` have ever been through the scanner. The other eight are new to
it — which is the point. A template that only works on the two it has already seen is not a template.

Replace `config/selection.json` with these ten, each with a `bucket` and a `reason` written **before**
you scan, then:

```bash
cd packages/repo-atlas-combined
npm install
node scripts/scan.mjs --only sdlc-framework,toolscour,AI-Daily,AI-Arsenal,Aeroscribe,openagent,Invitz,Hive,edge-hybrid-agent,cryogenic-systems --out src/data/atlas.json
node scripts/validate-atlas.mjs
node --test scanner/test/analyze.test.mjs
node scripts/smoke-ui.mjs
npx tsc --noEmit
npm run build
```

`cryogenic-systems` has no detected language and is probably documentation-only; it will most likely
land in `spec only`. That is a correct result. Do not pad it with nodes to look substantial.

---

## 7. Decision points — resolve these explicitly, in writing, before you build

These are real conflicts between the two prompts. Do not resolve them silently.

1. **The score.** Build A emits an `overallPct` percentage. Prompt B says: *"Do not present
   'production-ready' as a certification or rely on one opaque score."* An unweighted mean of
   seven dimensions is exactly such a score, and it hides which dimension is failing. Recommendation:
   keep per-dimension status with named blocking gaps, drop the rollup. If you keep a rollup, justify
   it against Prompt B in one paragraph and label it clearly as a heuristic.
2. **Stage vocabulary.** Build A's five rungs (`spec`/`prototype`/`alpha`/`beta`/`production`) versus
   Prompt B's seven, which include `archived`, `deployed/in use` and `unknown` — the last being
   essential, since "unknown" is an honest answer and A's ladder cannot express it. Recommendation:
   Prompt B's seven, with entry criteria in code.
3. **`production` as a stage label.** Prompt B forbids treating "production-ready" as a
   certification. A stage named `production` invites exactly that reading. Recommendation: rename to
   `deployed/in use`, which describes what is observable.

---

## 8. Rules that are not negotiable

- **Read-only.** Never run, install, build or modify an analysed repository. Never push to one.
- **Deterministic analysis.** No LLM call in the scan path, no paid API key. An LLM may write prose
  you commit; the analysis must re-derive identically from the same commit.
- **Evidence discipline.** Every claim is `observed`, `inferred` or `unknown`, with a confidence and
  either a file reference or a declared `source` from: `file`, `sampled-files`, `git-history`,
  `github-metadata`, `tree-absence`. Missing evidence means `unknown` — never assume present, never
  assume absent. `tree-absence` means *we looked and did not find it*.
- **Never invent a workflow connection** to make a map look complete. Prompt A and Prompt B both
  demand this; it is the single most important rule here.
- **Never estimate a DORA metric** you cannot observe. Delivery cadence is derivable from commit
  history; lead time, MTTR and change-failure rate are not.
- **Never expose a token** to the browser, a log, or any output file. Never send repository contents
  to an external service.
- Record the scanned commit SHA and scan timestamp in the output.

---

## 9. Acceptance checks

Report the real numbers. "Checks pass" is not a result.

```bash
node scripts/validate-atlas.mjs      # must report 0 invalid references
node --test scanner/test/analyze.test.mjs
node scripts/smoke-ui.mjs
npx tsc --noEmit
npm run build
```

Plus:

- Output contains **10 repositories** and **zero hand-authored data files** (`grep` for them).
- Every `inferred` edge states the rule that produced it.
- `FlowMap` and `NodePanel` render the scanner's graph, not a parallel hand-written one.
- Legible at 375 px width with no horizontal scroll.
- The three §7 decisions are recorded with reasoning.

## 10. Traps already hit

- `node --test scanner/test/` fails on Node 22 with `MODULE_NOT_FOUND`. Pass the **file** path.
- `import Ajv from 'ajv'` throws on a Draft 2020-12 schema. Use `ajv/dist/2020.js`.
- `import.meta.env` fails `tsc --noEmit` without `src/vite-env.d.ts` containing
  `/// <reference types="vite/client" />`.
- Tailwind v4 auto-detects sources by walking up to the git root and will compile CSS out of
  `node_modules` and neighbouring directories. `src/index.css` pins sources explicitly — keep it.
- Merge commits list no files under `git log --name-only`, so recent-work under-reports them. State
  this in the output rather than silently dropping them.
- A token-less scan lists only the profile's own public repositories. Verified: the bundled cache
  holds 166 entries; an authenticated `gh api --paginate user/repos` returns 190, of which 167 are
  owned by `knarayanareddy`, 23 belong to organisations the account collaborates with, and **0 are
  private**. All ten targets here are owned and public, so this does not affect Deliverable B.
- `gh` works but the available token has **no `administration` scope**: `createRepository` returns
  `Resource not accessible by integration`. You cannot create a GitHub repository. Do not plan to.

## 11. Definition of done

One template, committed, that another agent could point at an eleventh repository and get a correct
atlas from; the ten-repo atlas built from it and passing every check above; and a short report
stating what the scan could and could not establish — including every repository where the honest
answer is "unknown".
