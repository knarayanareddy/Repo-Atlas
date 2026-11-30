# Agent Task Card — run the Repo Atlas template on any GitHub repository

Hand this file to an agent, fill in **Target**, and send it. The agent needs only this folder, `git`, Node 20+
and network access to `github.com` / `api.github.com`. Output must validate against `blueprint/atlas.schema.json`
(**schema v2**). `BLUEPRINT.md` is the authority on methodology; `DECISIONS.md` records three prompt conflicts and how
they were resolved. Where this card and a build disagree, this card wins.

---

**Target:** `OWNER` (profile) or `OWNER/REPO` (one repository)
**Repos to analyse:** `N` (default 10)
**Token available:** yes / no. A token is optional. If none, say so in the report: only public repositories are visible.

---

## 0. What the template is

One codebase, no hand-written per-repo data:

```
scripts/scan.mjs            discovery + selection + per-repo scan  ->  src/data/atlas.json
scanner/lib/*.mjs           the engine (graph, stage, readiness, NodeStatus, C4, DORA, criteria + pathway)
blueprint/atlas.schema.json the output contract (v2)
scripts/validate-atlas.mjs  enforces the contract (schema + evidence + pathway rules)
src/                        React UI: FlowMap + NodePanel render the scanner's graph; Pathway, C4, Ecosystem, Quick scan
config/selection.json       the chosen repos, each with a `bucket` and a `reason` written BEFORE scanning
```

**If you want to write a per-repo data file, that is a scanner gap. Fix the scanner.** `src/data/` may contain
only the generated `atlas.json`; the validator fails otherwise.

## 1. Hard constraints (violating any makes the output wrong, not merely incomplete)

1. **Read-only.** Never execute, install, build, modify, commit to or push an analysed repository. The scanner uses a
   blob-less partial clone into a temp directory and deletes it.
2. **Deterministic.** No LLM call and no paid key in the scan path. The same commit must give byte-identical `pathway`
   and `c4` output. No timestamp anywhere inside `pathway` (the verdict object has `additionalProperties: false`).
3. Every claim is `observed`, `inferred` or `unknown`, with a confidence, and (when observed) a `ref` or a `source`
   (`file | sampled-files | git-history | github-metadata | tree-absence`). `tree-absence` means we looked and did not find it.
4. **Never invent a connection** to make a map look complete. Every `inferred` edge states the rule that produced it.
5. No aggregate score and no “production-ready” verdict. Stage is one of seven values with entry criteria in code:
   `spec only, scaffold, prototype, pilot/beta, deployed/in use, archived, unknown`.
6. **Never estimate a DORA metric you cannot observe.** Cadence from commit history; lead time from PR
   `created_at -> merged_at`; change failure only as a labelled proxy (reverts and hotfix-worded commits); MTTR is
   `unavailable`.
7. **Never enable execution.** `rule` checks only read the tree. `test` / `command` checks may be *recommended* for a
   repository's own CI but are never run: they appear in the verdict as `error` (“execution disabled”), exactly as
   saaf-tripwire reports them without `--allow-exec`.
8. **Runtime instruments produce commands, not results.** Lighthouse and axe-core need a running page. They appear as
   pathway items with `status: "unknown"` and the command to run. A fabricated score is worse than none.
9. Never write a token into output, a log, or the browser bundle. Never send repository contents to an external service.
10. Record the commit SHA scanned and the scan timestamp (`scan.commit`, `scan.date`).

## 2. Steps

1. **Select first.** Edit `config/selection.json`: `{ name, bucket, reason }` per repo. Write each `reason` from GitHub
   metadata *before* scanning so selection cannot be reverse-engineered from results. Prefer owned over forks; spread
   project types and apparent stages; do not rank by stars.
2. **Scan.**
   ```bash
   npm install
   node scripts/scan.mjs --only name1,name2,... --out src/data/atlas.json
   ```
   `--only` restricts *which* repos are scanned; reasons still come from `config/selection.json`. The scan can take
   several minutes (lazy blob fetches). `--auto` picks a diverse set instead. `--offline` reuses `scanner/cache/repos.json`.
3. **Validate.** `node scripts/validate-atlas.mjs` must report **0 invalid references** and every group `ok`.
4. **Test.** `node --test scanner/test/analyze.test.mjs` (pass the *file*; on Node 22 a directory path fails with
   `MODULE_NOT_FOUND`).
5. **Render.** `node scripts/smoke-ui.mjs`, `npx tsc --noEmit`, `npm run build`.
6. **Report.** Real numbers, not “checks pass”: repos analysed, stage distribution, evidence refs checked / invalid,
   pathway items per repo, UI smoke-check count, test count, build size, every repo whose honest answer is “unknown”,
   and every limitation (token, rate limits, unread files, history depth).

## 3. What the scanner derives for each repository

| Field | Source of truth | Notes |
| --- | --- | --- |
| `architecture`, `delivery` | imports, routes, manifests, workflows | nodes have `layer` (swim-lane), `status` (evidence) and `build` (NodeStatus) |
| `nodes[].build.state` | `scanner/lib/enrich.mjs::nodeStatuses` | `built / partial / mock / planned / broken / unknown`. `built` = source present, no unresolved relative import, no placeholder markers; **not** proof it runs. Services and data stores have no `build`. |
| `c4` | `enrich.mjs::buildC4` | context, containers (runnable surfaces found from files), components (= map nodes), code. Never from the README. |
| `dora` | `enrich.mjs::buildDora` + `scan.mjs::prLeadTime` | lead time is the only API-derived field |
| `scorecard` | `enrich.mjs::buildScorecard` | all 20 OpenSSF Scorecard checks, each `file` / `api` / `unknowable` |
| `pathway` | `scanner/lib/criteria.mjs::buildPathway` | manifest (`.tripwire/criteria.yml` shape), verdict (tripwire shape), ordered items, gates per readiness dimension, `cannotDetermine` |

### Pathway item contract

`id` (`repo/slug`), `facet`, `instrument`, `check` (exactly one of `rule` / `test` / `command`), `finding`
(`observed` | `tree-absence`, never `inferred`), `evidence` (refs with line ranges, or an explicit `absent` statement of what
was looked for), `why`, `change`, `verify`, `effort`, `blocking` (the stage rung it blocks, or `null`). Ordered by
`blocking` rung, then effort, then id. **No `verify`, no item.** No item may be closed by writing documentation *about*
a problem (adding `SECURITY.md` with a real contact closes “no security policy”; a SECURITY.md that says “we should think
about security” does not, which is why its verify command greps for a contact). Never pad: three real gaps, three items.

## 4. Extending the template (do not weaken a check to make it pass)

- **A new detector**: add it to `criteria.mjs` (`addRule` + `ruleItem` for a tripwire rule id, or `push` for a hygiene
  item with a `command` check). It must say what it looked for, include a unit test, and pass on a repo that does not
  have the problem. Add its facet to `FACET_DIM` if new.
- **A new field**: extend `atlas.schema.json`, bump `schema`, update `src/types.ts`, validate. Never add a side file.
- **A runtime instrument** (Lighthouse, axe, Playwright): pathway item, `status: "unknown"`, command in `check` and
  `verify`. The validator rejects an axe/Lighthouse item that is not an unknown-status command.
- Build A's hand-authored files are **hypotheses**: mine them for what to look for, then re-derive every fact from the
  repository. A claim you cannot reproduce from evidence does not go in the output.

## 5. Anti-patterns rejected in review

| Anti-pattern | Why |
| --- | --- |
| An edge drawn because it “probably” exists | constraint 4 |
| `observed` with `refs: []` and no `source` | constraint 3 |
| A readiness percentage / `overallPct` | constraint 5 |
| Stage raised because the README says “production-grade” | README claims go in `summary.claims` only |
| “No tests” when only a sample was searched | say which files were read (`coverage.sourceFilesRead`) |
| A Lighthouse or axe result without running it | constraint 8 |
| `--allow-exec` / running a recommended `command` check | constraint 7 |
| A guess at MTTR, or change-failure rate not labelled a proxy | constraint 6 |
| Hand-written repo data instead of scanner output | `src/data` must hold only `atlas.json` |
| Unknown silently dropped to tidy a map | add it to `unknowns[]` / `cannotDetermine` |

## 6. If you cannot finish

Ship what is verifiable and record the gap where the UI will show it: the repo goes in `selection.failures[]` with the
error, or the specific fact becomes an `unknowns[]` / `cannotDetermine` entry. **Never fill a gap with a plausible-looking
value.** An honest gap is acceptable; a fabricated one is the only real failure.
