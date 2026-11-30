# Repo Atlas — Combined Blueprint

**Version 0.1 · 2026-11-29 · supersedes both prior builds**

This document merges the two existing implementations into one system and pins the
methodology down to rules an agent can execute. It is written to be handed to an agent
together with `AGENT_TASK.md`; the output contract is `atlas.schema.json`.

| Merged from | What it contributes | Verified state |
| --- | --- | --- |
| `github-repository-analysis-dashboard` | The **engine**: deterministic scanner, evidence ledger, stage ladder, readiness dimensions, Compare, Method page, unit tests | `node --test scanner/test/analyze.test.mjs` → 11 pass / 0 fail; `tsc --noEmit` → 0 errors; `npm run build` → 840 kB single file; `node scripts/smoke-ui.mjs` → all checks passed |
| `github-repository-workflow-visualizer` | The **surface**: zoomable map, node panel, Health / Readiness / Anatomy / Recent tabs, command palette, ecosystem view, in-browser live sync, Quick Scan | `tsc --noEmit` → 0 errors; `npm run build` → 496 kB single file; **no tests** (0 test files); data is hand-authored, so it cannot regenerate itself |

**The merge in one line:** the dashboard's scanner becomes the only source of truth; the
visualizer's components become the only renderer. No hand-authored repo data survives.

---

## 1. Non-negotiable rules

These outrank every other instruction in this document.

1. **Read-only.** Analysed repositories are never executed, installed, modified, committed
   to or pushed. Inspection uses a depth-limited partial clone (`git clone
   --filter=blob:none --no-checkout`) into a temp dir, then sparse-checkout of only the
   files to read. Delete the temp dir afterwards.
2. **Three evidence kinds, on everything.** Every finding, node, edge, check and stage
   signal carries `kind: "observed" | "inferred" | "unknown"` plus
   `confidence: "high" | "medium" | "low"`.
   - `observed` — something was read. Must carry **either** ≥1 `ref` **or** a `source`.
   - `inferred` — a stated rule connected two observations. Must carry `refs` **and** the
     rule in `basis`.
   - `unknown` — no evidence found. Never guess; never render as absent.

   **Provenance (`source`) is mandatory when there is no line to cite.** Three legitimate
   cases have no file line, and an empty `refs: []` with no explanation is a defect:

   | `source` | Use for | Example |
   | --- | --- | --- |
   | `file` | a line or file was read | `refs: [{path, start}]` |
   | `sampled-files` | aggregate over the files actually read | "35 environment-variable reads in sampled code" |
   | `git-history` | derived from the commit log | "41 commits by 4 authors between …" |
   | `github-metadata` | derived from API metadata | "GitHub description: …", archived flag |
   | `tree-absence` | a searched-for thing was not in the tree | "No deployment configuration found." |
3. **"Not found" ≠ "absent".** Checks that searched a sample say *"not found in the N files
   inspected"*. The `detail` string must say so.
4. **No opaque score.** No single number, no "production-ready" certificate, no weighted
   aggregate. Readiness is six separate dimensions of named checks. Stage is one ladder
   position with its entry criteria shown.
5. **README claims are claims.** Text asserting quality ("production-grade", "secure",
   "battle-tested") is recorded under `summary.claims` with a ref and is **never** allowed
   to raise stage or a readiness check.
6. **No LLM in the pipeline.** Analysis is deterministic. Same commit + same rules ⇒ same
   output. Free-text explanations are template-generated from evidence, not model prose.
7. **Token hygiene.** A token is read from `GITHUB_TOKEN` / `GH_TOKEN` / `gh auth token` by
   the scanner only. It is never written into `atlas.json`, never logged, never sent to the
   browser. The browser may offer an *optional* user-pasted, session-only PAT (visualizer
   behaviour) and must label it as such; a scanner token must never reach it.
8. **No external services.** Repository contents never leave the machine. The only network
   calls are to `api.github.com` and `git clone` from `github.com`.
9. **Determinism exception.** `generatedAt`, star/fork/issue counts and `pushedAt` are
   volatile by nature; they are recorded with their fetch timestamp and excluded from
   determinism assertions in tests.

---

## 2. Methodology mapping

Five sources, each mapped to a concrete mechanism. Nothing is borrowed by name only.

### 2.1 Floorplan (`haydenschmitty/floorplan`, MIT) — verified

Inspected this session: `package.json` declares `"license": "MIT"` and zero dependencies;
`docs/unattended.md` states *"The scripts never call a model, here or anywhere else. They do
everything mechanical. A model only ever writes three kinds of JSON file."*

| Floorplan idea | How Repo Atlas implements it | Difference |
| --- | --- | --- |
| Plain-English part names | `MapNode.explanation`, templated from evidence | Deterministic templates, not LLM prose |
| Zoomable layers | C4 levels, §3 | Same |
| Guided flows | `GraphData.flows` from entry → handler → store/external | Flows derived from imports + route matching only |
| Health check with paste-ready fixes | New `health` block, §7 | Rules, not LLM judgment; "a check, not an audit" |
| "Recent work" lighting up | New `recent` block from git history, §8 | Commit-diff driven, no agent session needed |
| Dashed "blueprint" cards | `MapNode.kind === "planned"` — **already implemented** (`analyze.mjs:248`): doc heading with no matching code becomes a dashed unknown node | Same idea, deterministic trigger |
| **Not reused as a dependency** | — | Its naming needs Claude/Codex; it writes `floorplan/` into the mapped repo; it maps one app at a time. All three violate rules 1 and 6 |

### 2.2 C4 model (Simon Brown) — *not fetched here* (`c4model.com` unreachable from this sandbox)

**Two independent axes — do not conflate them.** This is a correction to an earlier draft
of this document, which wrongly equated `MapNode.layer` with C4 depth.

*Axis 1 — C4 depth (how far zoomed in you are).* Encoded in the new `Repo.c4` block.

| C4 | Level | View | Shows |
| --- | --- | --- | --- |
| System Context | **L0** | Portfolio | repo cards |
| Container | **L1** | Repo detail | entry, interface, handlers, data, external |
| Component | **L2** | Map → open a part | that part's files and endpoints |
| Code | **L3** | Node panel → refs | links to `github.com/...#L<n>` (never re-rendered) |

*Axis 2 — architecture band (what role a node plays inside one repo map).* This is what
`MapNode.layer: 0–5` already holds, and the band names are already declared in
`GraphData.layers`. Verified from the existing build:

| `layer` | Band (`architecture`) | Node kinds seen | Band (`delivery`) |
| --- | --- | --- | --- |
| 0 | Entry points | `entry`, `document` | `trigger` |
| 1 | Interface | `component`, `planned` | `workflow` |
| 2 | Handlers | `component` | `step` |
| 3 | Logic | `component` | `target` |
| 4 | Data stores | `datastore`, `component` | — |
| 5 | External services | `external`, `unknown` | — |

Zooming filters on axis 1; the band axis is the vertical layout of a single map.

### 2.3 NASA Technology Readiness Levels — *not fetched here* (`nasa.gov` unreachable)

Borrowed principle: **a ladder with explicit entry criteria, not a vibe.** The visualizer
simplified TRL to five rungs; the dashboard implemented seven values; the original brief
asked for seven. **Reconciliation (decision):** keep seven *values*, present them as five
*rungs* plus two off-ladder states. This satisfies both and loses no information.

| Rung | Stage value | TRL analogue | Entry criteria (ALL must hold) |
| --- | --- | --- | --- |
| 1 | `spec only` | TRL 1–2 | ≥2 documents, **0** source files |
| 2 | `scaffold` | TRL 3 | source files exist AND (starter-template text in README OR generic package name OR ≤4 source files and <8 KB) |
| 3 | `prototype` | TRL 4–5 | source files exist, no template markers, and the rung-4 bar is not met |
| 4 | `pilot/beta` | TRL 6–7 | (tests AND CI) OR (release markers AND tests) OR (release markers AND CI) |
| 5 | `deployed/in use` | TRL 8–9 | live URL referenced AND deploy config or deploy step AND (tests OR CI) |
| — | `archived` | n/a | GitHub `archived` flag true (overrides everything) |
| — | `unknown` | n/a | empty repo, or too little content to place |

These are the criteria already implemented in `analyze.mjs:556-562`. **Keep them exactly.**
Every stage must ship `why`, `signals[]` (with refs), `wouldChange[]` and `caveat`.
`deployed/in use` must always carry the caveat that running state and real usage are not
statically verifiable.

### 2.4 Production Readiness Review (Google SRE) — *not fetched here* (`sre.google` unreachable)

Borrowed principle: **score per area, then gate** — but the gate must stay transparent
(rule 4). Six dimensions, each a list of named checks with state
`present | partial | not-found | unknown`:

| Dimension | Key | PRR area |
| --- | --- | --- |
| Functionality | `functionality` | architecture & behaviour |
| Tests / CI | `testsCI` | testing, CI |
| Build / release / deploy | `buildDeploy` | release engineering |
| Security / privacy | `security` | security, privacy |
| Operations | `operations` | operations, monitoring |
| Documentation | `documentation` | docs, ownership signals |

**Gate, expressed as blocking gaps rather than a score.** For a repo to be presented at
rung ≥ 4, the report must list every one of these that is not `present`:
automated tests, CI, deployment config, health check, logging/observability, security
policy. The UI shows *"N blocking gaps"* with the list — never a number out of 100.
Checks that are structurally unknowable statically (`runs and behaves as documented`,
`monitoring / alerting / incident process`, `GitHub settings`) stay `unknown` forever and
are excluded from the gap count.

### 2.5 OpenSSF Scorecard & DORA — Scorecard **verified**, DORA *not fetched*

The 20 Scorecard checks were read from `ossf/scorecard/docs/checks.md` this session. Split
by whether a read-only file scan can observe them:

**Statically observable — implement as checks:**
`License`, `Security-Policy`, `Dependency-Update-Tool`, `SAST`, `Binary-Artifacts`,
`Dangerous-Workflow`, `Pinned-Dependencies`, `Token-Permissions`, `CI-Tests`, `SBOM`,
`Packaging`, `Signed-Releases`.

**Needs API or repo settings — report as `unknown` with the reason, never guess:**
`Branch-Protection`, `Code-Review`, `Contributors`, `Maintained`, `Vulnerabilities`,
`Fuzzing`, `CII-Best-Practices`, `Webhooks`.

**DORA — one of four metrics is observable.** Delivery cadence can be derived from commit
history and release tags (already collected: `scan.history`). Lead time for changes, change
failure rate and MTTR require deploy and incident records that do not exist in a repository;
they are recorded as `unknown` with that explanation. Do not estimate them.

---

## 3. Data format

Single file, `src/data/atlas.json`, schema in **`atlas.schema.json`** (JSON Schema
2020-12). The existing `Atlas` / `Repo` types in the dashboard's `src/types.ts` are the
base; the schema adds exactly these blocks:

```
Repo.c4        { level, parents[], children[] }         per-node C4 placement
Repo.health    { checks[], important[], caveat }        Floorplan-style, with `fix` text
Repo.recent    { window, commits[], touchedNodes[] }    from git history
Repo.drift     { behind: bool, remoteSha, localSha, checkedAt }   in-app update check
Repo.scorecard { observed[], unavailable[] }            §2.5 split, explicit
Finding.source / Check.source                           provenance, §1 rule 2
Atlas.schema   integer, bumped on any breaking change
```

**Schema status, verified this session.** `atlas.schema.json` is valid JSON Schema 2020-12.
The existing 10-repo `atlas.json` was validated against it:

- as-is (v0.1): **247 violations** — every one a missing `source` on an `observed`
  finding/check with empty `refs` (25 stage signals, 12 summary facts, 210 readiness checks).
- after `node blueprint/migrate-provenance.mjs … --write`: **0 violations**, with stage
  values, repo names and `evidenceCheck` (1897 refs, 0 invalid) unchanged.

So the contract is achievable by a mechanical backfill; the permanent fix is for the scanner
to emit `source` at the three call sites that currently emit `refs: []`.

Removed from the visualizer: `src/data/repos/*.ts` and `snapshot.ts`. Hand-authored data is
a defect, not a fallback. If a repo cannot be scanned, it appears in
`selection.failures[]` with the error — never as a stub.

Every `Ref` must resolve inside the inspected tree. The scanner already validates this
(`evidenceCheck: { refs, invalid }`); `invalid` must be `0` for a scan to be accepted.

---

## 4. Views

| View | Level | Content |
| --- | --- | --- |
| **Portfolio** | L0 | Cards + table; search; filters for stage, type, language, confidence; sort; scan date and commit; readiness tally bars; *why selected*; drift badge |
| **Repo → Summary & stage** | L1 | Headline (with source), facts vs inference vs claims kept apart, stage rung with entry criteria, signals with refs, `wouldChange`, caveat |
| **Repo → Map & flows** | L1→L3 | Zoomable map; click node → plain-English explanation, "how we know" (basis), files with line links; click edge → why it is drawn and whether observed or inferred; highlight an end-to-end flow; second map for CI → deploy pipeline |
| **Repo → Health** | — | Deterministic findings by severity, each with affected node and a paste-ready fix |
| **Repo → Readiness** | — | Six dimensions as checklists; state chips; blocking-gaps list; no aggregate score |
| **Repo → Recent** | — | Last N commits, files touched, which map nodes light up |
| **Repo → Evidence & unknowns** | — | Filterable evidence ledger (by kind, dimension, confidence) and the explicit unknowns list |
| **Compare** | L0 | 2–4 repos side by side on the same checks; differences-only toggle |
| **Method & discovery** | — | What was and was not inspected, limitations, this methodology, Floorplan evaluation, full discovered catalogue, refresh instructions |
| **Quick Scan** | L0 | Scan an arbitrary `owner/repo` in-browser from public metadata; clearly labelled lower-confidence, 4 API calls |

**Mobile.** Both builds already emit a single self-contained `index.html` (840 kB / 496 kB)
and declare `viewport width=device-width`. Neither has a service worker or web manifest —
verified absent. Required additions: `manifest.webmanifest` (installable), a service worker
caching `index.html` + `atlas.json` (offline on a phone), and touch targets ≥44 px on the
map. Target: opens from the home screen with no network and shows the last scan.

---

## 5. Map semantics

- **Node kinds in use today** (verified from the existing build): `entry`, `component`,
  `datastore`, `external`, `document`, `planned`, `workflow`, `trigger`, `step`, `target`,
  `unknown`. Reserved for v0.2 additions: `screen`, `api`, `cli`, `module`, `store`,
  `package`. `planned` is the Floorplan dashed-blueprint case; `unknown` is a node whose role
  could not be determined and must never be silently dropped.
- **Edge status:** `observed` (import statement, route table, workflow step read directly)
  or `inferred` (client URL string matched to a server route; workflow step string matched
  to a deploy file). `MapEdge.basis` must state which.
- **Never invent an edge to complete a picture.** If a plausible connection cannot be
  evidenced, add an entry to `unknowns[]` instead. This is the single most important
  behavioural rule for the map.
- **Flows** start at an entry point or screen and follow edges to a store or external
  service. `Flow.evidence` is `"observed"` only if every step is observed, otherwise
  `"mixed"`.

---

## 6. Health checks (deterministic, with fixes)

Each finding: `{ id, severity: high|medium|low, basis: observed|inferred, title, detail,
node, fix }`. `fix` is paste-ready text. Every finding cites refs.

| id | Trigger | Severity |
| --- | --- | --- |
| `secret-in-code` | secret-shaped string in sampled source | high |
| `env-committed` | `.env` tracked while `.gitignore` does not list it | high |
| `unauth-endpoint` | route with no auth middleware/dependency in evidence | high |
| `token-perms-wide` | workflow without `permissions:` narrowing | medium |
| `unpinned-deps` | unpinned action SHA or floating dependency range | medium |
| `dangerous-workflow` | `pull_request_target` with checkout + secrets | high |
| `no-dependency-updates` | no Dependabot/Renovate config | medium |
| `no-security-policy` | no `SECURITY.md` | medium |
| `no-healthcheck` | service/container present, no health endpoint or `HEALTHCHECK` | low |
| `stale` | last commit older than the portfolio median | low |

Stated plainly in the UI: **a check, not an audit.**

---

## 7. Recent work

From `git log` over the scanned window (default last 14 days or last 20 commits):
commit sha, date, author, subject, files changed → mapped onto node ids via each node's
`files[]`. Nodes with touched files get `recent: true` and light up. No agent session, no
model — this is the part Floorplan needs an LLM for, replaced by a diff.

---

## 8. Refresh and automation

Three tiers, cheapest first:

1. **In-app drift check** (browser, no token): `GET /repos/{owner}/{name}` per repo,
   compare `pushed_at`/HEAD sha to `scan.commit.sha`, set `Repo.drift`. 60 req/hour
   unauthenticated; label the limit and the retry time.
2. **CLI rescan** (machine): `node scripts/scan.mjs [--only a,b] [--auto] [--offline]
   [--user X --count N]`, then `npm run build`. Browsers cannot clone; a real refresh needs
   this.
3. **Scheduled automatic update** — the missing piece, and cheap because `scan.mjs` is
   already headless and token-from-env:

```yaml
# .github/workflows/atlas-refresh.yml  (in the ATLAS repo, never in an analysed repo)
name: atlas-refresh
on:
  schedule: [{ cron: '17 4 * * *' }]   # daily 04:17 UTC
  workflow_dispatch: {}
permissions: { contents: write }
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
      - run: node scripts/scan.mjs
        env: { GITHUB_TOKEN: '${{ secrets.ATLAS_READ_TOKEN }}' }   # read-only, fine-grained
      - run: node --test 'scanner/test/**/*.test.mjs'
      - run: node scripts/smoke-ui.mjs
      - run: npx tsc --noEmit
      - run: npm run build
      - run: |
          git config user.name  'atlas-bot'
          git config user.email 'atlas-bot@users.noreply.github.com'
          git add src/data/atlas.json dist/index.html
          git diff --cached --quiet || git commit -m "atlas: refresh $(date -u +%F)"
          git push
```

A read-only fine-grained PAT is sufficient; it never enters the browser or the bundle.
Publishing `dist/index.html` to Pages gives the phone a URL that updates itself daily.

---

## 9. Acceptance checks

A build is not done until all of these pass:

```bash
node --test 'scanner/test/**/*.test.mjs'   # NOTE: name the glob. `node --test scanner/test/`
                                           # fails on Node 22 with MODULE_NOT_FOUND
node scripts/smoke-ui.mjs                  # server-renders every view, node and edge
npx tsc --noEmit
npm run build
node scripts/validate-atlas.mjs            # NEW: ajv against atlas.schema.json
node blueprint/migrate-provenance.mjs src/data/atlas.json   # v0.1 -> v0.2 backfill (dry run)
```

Baseline measured this session, so regressions are detectable: scanner tests 11/11,
`tsc --noEmit` clean, `smoke-ui` all passed, build 840 kB, schema violations 0 after
migration, `evidenceCheck.invalid` 0.

`validate-atlas.mjs` is new and required: it validates `src/data/atlas.json` against
`atlas.schema.json`, asserts `evidenceCheck.invalid === 0`, and asserts every `observed`
finding has ≥1 ref and every `inferred` edge has a non-empty `basis`.

---

## 10. Limits that must be stated in the app

- Whether code runs, tests pass, CI is green, anything is deployed, or anyone uses it is
  **never** established. Always `unknown`.
- An import-derived map cannot see dynamic loading, runtime configuration, or files outside
  the sample. Missing lines ≠ no connection.
- GitHub settings (branch protection, secret scanning, access) are invisible to a file scan.
- Private repositories appear only if a token with access was present at scan time; the
  report must say which mode was used (`discovery.mode`, `discovery.authenticated`).
- Only the sampled files were read (`scan.sourceFilesRead` of `scan.sourceFiles`).

---

## 11. What changed versus each prior build

| Area | Dashboard (before) | Visualizer (before) | Combined (this blueprint) |
| --- | --- | --- | --- |
| Data source | scanner | hand-written `.ts` | scanner only |
| Tests | 11 unit + smoke UI | none | 11 unit + smoke UI + schema validation |
| Map | functional, plain | rich, tabbed | rich renderer over scanner data |
| Health | not present | present, hand-authored | present, deterministic (§6) |
| Recent work | not present | hand-authored | git-diff derived (§7) |
| C4 levels | implicit in `layer` | implicit | explicit `Repo.c4` |
| Scorecard signals | partial, unnamed | partial, unnamed | named, split observable/unavailable (§2.5) |
| Stage ladder | 7 values, correct criteria | 5 rungs | 7 values presented as 5 rungs + 2 off-ladder |
| Mobile | responsive, no PWA | responsive, no PWA | PWA manifest + service worker |
| Auto-update | manual CLI + drift badge | in-app sync button | drift badge + CLI + scheduled Action (§8) |
| Token in browser | none | optional user PAT | optional user PAT, clearly labelled; scanner token never reaches it |
| Provenance on uncited observations | absent (247 empty `refs`) | absent | mandatory `source`, schema-enforced |
| Output contract | implicit in `types.ts` | none | `atlas.schema.json`, machine-validated |
