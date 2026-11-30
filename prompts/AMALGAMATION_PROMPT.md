# Task: synthesise three Repo Atlas builds into one reusable template, then judge ten repositories against a criteria layer

You have access to one repository, `knarayanareddy/Repo-Atlas` (branch `main`), and this prompt.
Everything below that describes the repository is verifiable there — check it rather than trusting
this text.

> **Status: this task is complete, and the paths below no longer exist.** It asked for three builds to
> be synthesised into one reusable template. That happened, and the result is now the repository root
> itself — `README.md`, `scanner/`, `scripts/`, `src/`, `blueprint/`. The three builds this prompt
> refers to (`packages/repo-atlas-dashboard|visualizer|combined/`) were deleted once the merged build
> replaced them; they remain in git history (`git show 9bdff82:packages/`). Kept as the record of the
> requirements and the reasoning. **To run the template over more repositories, use
> `prompts/TEMPLATE_RUN_PROMPT.md` instead.**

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
  Ecosystem, QuickScan and RepoPage. See the decision point in §11.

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

The ten the visualizer covered. All ten verified to exist, public, non-fork, under `knarayanareddy`:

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

## 7. The criteria layer — instruments applied to the repositories being judged

`saaf-tripwire` is **not one of the ten subjects**. It is an instrument: a purpose-built static
detector for bugs and blockers, and the owner wants it — plus equivalents for the facets it does not
cover — used to *judge* the repositories under analysis and to generate each one's pathway to a full
production build.

### 7.1 `saaf-tripwire` itself

Verified by reading its source, not its marketing. It ships **16 rules across 6 classes**, each with
a severity, a one-line `why`, and a `seen_in` list naming real repositories where the pattern was
found — so every rule is grounded in an observed defect, not a theory.

| ID | Severity | Class | Title |
| --- | --- | --- | --- |
| `TW-LLM1` | high | ai-and-llm | Untrusted content reaches an LLM prompt without a fence |
| `TW-LLM2` | high | ai-and-llm | LLM verdict accepted without validation or quote check |
| `TW-KEY1` | high | client-side | Server secret reaches the browser |
| `TW-OUT1` | medium | client-side | Data written into HTML without escaping |
| `TW-OUT2` | low | client-side | CSV/Excel export without formula neutralisation |
| `TW-FS1` | medium | data-isolation | Tree walk follows symlinks / upload filename path traversal |
| `TW-GATE1` | high | resource-exhaustion | Fail-open gate: failure only logged, or unknown input defaults open |
| `TW-CI1` | low | supply-chain-and-release | Third-party GitHub Action not pinned to a full commit SHA |
| `TW-CI2` | high | supply-chain-and-release | Workflow injection or over-broad token scope |
| `TW-CI3` | low | supply-chain-and-release | CI guard replaceable by a same-named module in the scanned repo |
| `TW-DEP1` | medium | supply-chain-and-release | Unpinned dependencies in a network-facing app or CI install |
| `TW-SEC1` | critical | supply-chain-and-release | Credential committed to the repository (tree or git history) |
| `TW-NET1` | medium | web-protocol-and-auth | Server listens on all interfaces with no authentication |
| `TW-NET2` | medium | web-protocol-and-auth | CORS allows any origin |
| `TW-NET4` | medium | web-protocol-and-auth | Unauthenticated route deletes data or spends the LLM key |
| `TW-NET5` | high | web-protocol-and-auth | Server fetches a caller-controlled URL or path |

Three things about it matter more than the rules:

1. **Its criteria manifest is the right shape for a gate.** `.tripwire/criteria.yml` lists
   `{id, title, check}` where `check` is exactly one of `rule` (run one detector), `test` (run one
   pytest node) or `command` (run a command, exit 0 = pass). That is a machine-consumable pass/fail
   contract — adopt this format rather than inventing another.
2. **Its verdict is deterministic.** The JSON it emits is
   `{tool, version, agent, commit, criteria[], summary{total,pass,fail,error}, verdict}` with **no
   timestamp**, so the same commit and manifest produce byte-identical output. Exit codes are 0 all
   pass, 1 any fail, 2 guard error. Match this exactly.
3. **Its trust model is compatible with this project's read-only rule — but only for `rule` checks.**
   Its own documentation states that `rule` checks *only read the tree*, while `test` and `command`
   checks execute code from the scanned tree and are refused unless the caller opts in
   (`--allow-exec` / `criteria-exec: true`). So: **use `rule` checks freely; never enable exec.**
   A pathway item may *recommend* a `test` or `command` check for the repository's own CI, but this
   scanner must not run it.

### 7.2 The other facets

`saaf-tripwire` covers security, supply chain, client-side output, web protocol/auth, data isolation,
resource exhaustion and LLM safety. It does not cover UI quality, UX, accessibility, performance,
API design or language idiom. These instruments do. Each was checked for existence and a
machine-readable rule source; counts are what was actually counted.

| Facet | Instrument | Rule source | Statically applicable? |
| --- | --- | --- | --- |
| **Accessibility** | axe-core | `dequelabs/axe-core` — `doc/rule-descriptions.md` documents **105 rules**; `lib/rules/` holds the implementations | **No** — needs a rendered page. Becomes a pathway item with the command to run it. |
| **Accessibility (standard)** | WCAG | `w3c/wcag` — `guidelines/`, including `act-mapping.json` | Standard, not a scanner. Cite the criterion a pathway item maps to. |
| **UI code quality** | eslint-plugin-jsx-a11y | `jsx-eslint/eslint-plugin-jsx-a11y` — `src/rules/`, **39 rules** | **Yes** — lint runs on source without executing it. |
| **Performance / UI / SEO / best practices** | Lighthouse | `GoogleChrome/lighthouse` — `core/audits/` (42 top-level audits plus `accessibility/`, `byte-efficiency/` and other subdirectories) | **No** — needs a running page and a browser. Pathway item only. |
| **Python idiom and correctness** | Ruff | `astral-sh/ruff` — `crates/ruff_linter/src/rules/`, **60 rule-category directories** | **Yes** — static. Relevant to any Python subject. |
| **Kotlin idiom** | detekt | `detekt/detekt` — **14 `detekt-rules-*` modules** | **Yes** — static. Relevant to `edge-hybrid-agent`. |
| **API design** | Spectral | `stoplightio/spectral` — `packages/` monorepo, 11 packages | **Yes** for OpenAPI documents; n/a for repos without one. |
| **Security patterns, multi-language** | Semgrep rules | `semgrep/semgrep-rules` — `python/` alone has **23 category directories** | **Yes** — static. Overlaps `saaf-tripwire`; prefer tripwire where both apply, since its rules carry provenance. |
| **UI / UX / DX review (human)** | Front-End-Checklist | `thedaviddias/Front-End-Checklist` | A checklist, not a scanner. Use it to word UI and UX pathway items. |
| **Project hygiene** | OpenSSF Baseline | see §9 — **64 controls**, each demanding a justification link or an explicit N/A | **Yes** — and it is the best fit for the pathway format. |

**The rule that keeps this honest:** an instrument that needs a running application — Lighthouse,
axe-core — cannot be evaluated by a static scanner. Never report a result you did not obtain. Such
an item goes in the pathway as *"run X and fix what it reports"*, with the command, and its status
stays `unknown` until someone runs it. A fabricated Lighthouse score is worse than no score.

---

## 8. Deliverable C — a pathway to production, in a machine-consumable gate format

One pathway per repository, derived from the same evidence as everything else, expressed in
`saaf-tripwire`'s manifest and verdict shape so the owner's existing gate can consume it without
translation.

Each item:

| Field | Requirement |
| --- | --- |
| `id` | Stable, e.g. `Invitz/a11y-form-labels` |
| `facet` | One of: security, supply-chain, client-side, web-protocol, data-isolation, resource-exhaustion, ai-and-llm, ui, ux, accessibility, performance, api-design, language-idiom, project-hygiene, documentation, delivery |
| `instrument` | The rule or checklist item that produced it — `TW-NET5`, `axe:label`, `OSPS osps_ac_03_01`, `lighthouse:unused-javascript`, or `checklist:Front-End-Checklist#…` |
| `check` | `{rule: …}` / `{test: …}` / `{command: …}` — tripwire's three check kinds, exactly |
| `finding` | What is wrong or missing, as `observed` or `tree-absence` — never `inferred` |
| `evidence` | File paths and line ranges, or an explicit statement that the file was looked for and not found |
| `why` | One sentence of consequence |
| `change` | The concrete edit: path plus what to add or alter |
| `verify` | A command or observable outcome proving the item closed |
| `effort` | `trivial` / `small` / `medium` / `large` |
| `blocking` | The stage rung it blocks, or `null` |

Rules:

- **Order by blocking-ness, then effort.** An agent works top-down and stops when the pathway is
  empty.
- **No item without a `verify` field.** If you cannot say how to prove it closed, it is an opinion —
  delete it.
- **No item closed by writing documentation about a problem.** Adding `SECURITY.md` closes "no
  security policy". Adding one that says "we should think about security" does not.
- **Runtime instruments produce pathway items, not results.** See §7.2.
- **Never pad.** A repository with three real gaps gets three items.
- **What cannot be known goes in a separate `cannot-determine` list** with the reason: branch
  protection, deploy targets, incident history, real usage, and anything needing a running app.
- Emit, per repository, a `.tripwire/criteria.yml`-shaped manifest and a verdict object matching
  tripwire's: `{tool, version, agent, commit, criteria[], summary{total,pass,fail,error}, verdict}`,
  **no timestamp**, exit codes 0/1/2.
- All of it is data in the atlas, schema-validated like everything else. Extend `atlas.schema.json`;
  do not bolt on side files.

The pathway is the answer to the owner's actual question: not *"how ready is this repo?"* but *"what
do I do, in what order, to get it to production, and how do I prove each step worked?"*

---

## 9. Additional methodologies — researched, with what was and was not reachable

The five methods the builds already borrow are assessed in §10. These are the ones worth adding,
each checked against a source rather than remembered. Reachability matters: this sandbox reaches
`github.com` and `api.github.com` and nothing else, so `c4model.com`, `nasa.gov`, `sre.google`,
`securityscorecards.dev` and `dora.dev` all return `000`. Where a source could not be fetched, that
is stated — do not present un-fetched material as verified.

| Method | Source | Reachable | Worth adding? |
| --- | --- | --- | --- |
| **OpenSSF Baseline (OSPS controls)** | `coreinfrastructure/best-practices-badge`, `criteria/baseline_criteria.yml` | **Yes** — 43,772 B, machine-readable | **Yes — highest value.** 64 controls: 24 / 19 / 21 across `baseline-1/2/3`. Each carries `met_url_required`, `na_allowed`, `na_justification_required` — i.e. it demands a justification link or an explicit not-applicable reason. That is exactly this project's evidence model, so it maps onto the pathway almost for free. IDs look like `osps_ac_03_01` ("a direct commit on the primary branch requires an enforced review"). |
| **OpenSSF Scorecard** | `ossf/scorecard`, `docs/checks.md` | **Yes** — 46,550 B | Already partly covered. The 20 checks, fetched fresh: Binary-Artifacts, Branch-Protection, CI-Tests, CII-Best-Practices, Code-Review, Contributors, Dangerous-Workflow, Dependency-Update-Tool, Fuzzing, License, Maintained, Packaging, Pinned-Dependencies, SAST, SBOM, Security-Policy, Signed-Releases, Token-Permissions, Vulnerabilities, Webhooks. Classify each honestly as file-observable (Binary-Artifacts, Dangerous-Workflow, SBOM, License, Security-Policy, Pinned-Dependencies, Token-Permissions, Dependency-Update-Tool), API-observable (CI-Tests, Maintained, Contributors, Code-Review, SAST, Fuzzing, Vulnerabilities, Packaging, Signed-Releases, Webhooks), or **unknowable with this token** — Branch-Protection returns 403, verified. |
| **OWASP ASVS 5.0** | `OWASP/ASVS`, `5.0/docs_en/…flat.json` | **Yes** — 162,870 B | **As a checklist, not a scan.** 345 requirements: L1 70, L2 183, L3 92, across 16 chapters. Most need a running application or human code review and must not be reported from a static scan. The ones that are statically checkable are mostly `Configuration` (21) and the documentation-shaped ones. Use ASVS to word pathway items, and mark the rest out of scope. |
| **Twelve-Factor** | `adamwiggins/12factor`, `content/*.md` | **Yes** — the original site source | Partially. `config`, `logs`, `build-release-run`, `disposability`, `dev-prod-parity` are checkable from files and CI; the rest need runtime behaviour. Useful for the `deployed/in use` rung, which is currently the weakest-defined rung. |
| **SLSA** | `slsa-framework/slsa` | Repo reachable; spec path not found | Only the statically visible part: pinned dependencies, provenance-producing workflows, no binaries committed. Do not claim a SLSA level — build provenance needs attestation data, not files. |
| **Google SRE PRR** | `sre.google` | **No — 000** | Already borrowed on the owner's summary. `captn3m0/google-sre-ebook` on GitHub ships generator scripts and metadata but **no chapter text**, so the primary wording could not be checked. Keep the dimensions; label the source as owner-supplied. |
| **DORA** | `dora.dev` | **No — 000** | See the correction below. |
| **C4 model** | `c4model.com` | **No — 000** | Already borrowed as zoom levels. No official spec repository was found either. Keep the idea, label the source. |
| **NASA TRL** | `nasa.gov` | **No — 000** | Already borrowed as the stage ladder. Same labelling rule. |

**Correction to an earlier claim in this brief.** §14 said lead time is not derivable. That is wrong,
and it was verified wrong: `GET /repos/{owner}/{repo}/pulls?state=closed` returns `created_at` and
`merged_at`, so PR lead time **is** computable — `saaf-tripwire` shows six merged PRs with both
timestamps. So: delivery cadence from commit history, **lead time from PR timestamps**, change-failure
rate only as a labelled proxy (reverts and hotfix commits — it is a proxy, say so), and MTTR remains
genuinely unavailable because nothing in a repository records incidents.

---

## 10. The borrowed methods — expand or leave alone?

The owner asked whether the visualisations should be expanded to cover all five borrowed methods, or
whether the current approach is already better. Assessed one by one:

| Method | Status now | Verdict |
| --- | --- | --- |
| **Floorplan** | All six ideas implemented: plain-English parts, zoomable layers, guided flows, health check with paste-ready fixes, recent work, dashed planned cards | **Leave alone.** Nothing to add conceptually. The gap is presentational — port `FlowMap` and `NodePanel`, which is Deliverable A. |
| **C4 model** | Implicit. The UI zooms portfolio → repo → band → file, but `Repo.c4` is schema-only and unpopulated | **Expand — this is the one real win.** A repository that is simultaneously a GitHub Action, an installable package, a skill and a demo has four surfaces a flat band map cannot separate. Populate `Repo.c4` with four explicit levels (context, container, component, code) and let the map descend. |
| **NASA TRL** | Seven rungs with entry criteria in code | **Leave alone — and do not simplify.** The borrowed description says "simplified to five stages"; the seven-rung ladder is strictly better because it can say `archived` and `unknown`. Five rungs cannot express "we do not know". |
| **Google SRE PRR** | Six dimensions, 45 distinct checks, no score | **Refine, do not expand.** Keep refusing the score. What is missing is the *gate*: each dimension should say what specifically blocks it, which is what Deliverable C's `blocking` field provides. A gate you can act on beats a number you can argue with. |
| **OpenSSF Scorecard & DORA** | ~7 of 20 checks as equivalents; 1 of 4 DORA metrics | **Expand modestly.** Add the three cheap file-observable checks (Binary-Artifacts, Dangerous-Workflow, SBOM), add PR lead time, and add the OpenSSF Baseline controls from §9 — that last one adds more actionable coverage than the other three combined. |

The expansion worth doing is therefore not more map chrome. It is: C4 depth, the gate-per-dimension,
the OpenSSF Baseline controls, and the pathway. Those four change what a reader can *do* with the
atlas.

---

## 11. Decision points — resolve these explicitly, in writing, before you build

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

## 12. Rules that are not negotiable

- **Read-only.** Never run, install, build or modify an analysed repository. Never push to one.
- **Deterministic analysis.** No LLM call in the scan path, no paid API key. An LLM may write prose
  you commit; the analysis must re-derive identically from the same commit.
- **Evidence discipline.** Every claim is `observed`, `inferred` or `unknown`, with a confidence and
  either a file reference or a declared `source` from: `file`, `sampled-files`, `git-history`,
  `github-metadata`, `tree-absence`. Missing evidence means `unknown` — never assume present, never
  assume absent. `tree-absence` means *we looked and did not find it*.
- **Never invent a workflow connection** to make a map look complete. Prompt A and Prompt B both
  demand this; it is the single most important rule here.
- **Never estimate a DORA metric you cannot observe.** Delivery cadence comes from commit history and
  lead time from PR `created_at` → `merged_at` (verified derivable). Change-failure rate is only ever
  a labelled proxy from reverts and hotfixes. MTTR is not observable at all — nothing in a repository
  records incidents.
- **Never expose a token** to the browser, a log, or any output file. Never send repository contents
  to an external service.
- Record the scanned commit SHA and scan timestamp in the output.

---

## 13. Acceptance checks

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
- Every repository has a pathway; every item has a non-empty `verify` field and a named `instrument`.
- Each repository's pathway includes a `.tripwire/criteria.yml`-shaped manifest, and the verdict
  object contains no timestamp — running the build twice on the same commit yields identical output.
- No item reports a result from a runtime instrument (Lighthouse, axe-core). Those appear as
  commands to run, with status `unknown`.
- Every `inferred` edge states the rule that produced it.
- `FlowMap` and `NodePanel` render the scanner's graph, not a parallel hand-written one.
- Legible at 375 px width with no horizontal scroll.
- The three §11 decisions are recorded with reasoning.

## 14. Traps already hit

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

## 15. Definition of done

One template, committed, that another agent could point at an eleventh repository and get a correct
atlas from; the ten-repo atlas built from it and passing every check above; and a short report
stating what the scan could and could not establish — including every repository where the honest
answer is "unknown".
