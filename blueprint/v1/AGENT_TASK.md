# Agent Task Card — generate a Repo Atlas analysis

Copy this whole file to an agent, fill in **Target** below, and send it. The agent's output
must validate against `atlas.schema.json`. Read `BLUEPRINT.md` first; it is the authority
on every rule referenced here.

---

**Target:** `OWNER` (profile) or `OWNER/REPO` (single repository)
**Token available:** yes / no  ← if no, public repos only, and say so in the output
**Repos to analyse:** `N` (default 10)

---

## 1. Hard constraints

Violating any of these makes the output wrong, not merely incomplete. See `BLUEPRINT.md §1`.

1. Read-only. Never execute, install, modify, commit to or push an analysed repository.
   Inspect with `git clone --filter=blob:none --no-checkout` into a temp dir, sparse-checkout
   only the files you read, then delete it.
2. No LLM in the analysis. Deterministic rules only; explanations are templated from
   evidence.
3. Every finding, node, edge, check and stage signal carries `kind`
   (`observed|inferred|unknown`), `confidence` (`high|medium|low`), and — when `observed` —
   either ≥1 `ref` or a `source` (`file|sampled-files|git-history|github-metadata|tree-absence`).
4. Never invent a connection to complete a picture. No evidence ⇒ an entry in `unknowns[]`.
5. "Not found in the files inspected" is not "absent". Say which.
6. No aggregate score, no "production-ready" verdict. Six readiness dimensions of named
   checks, and one stage value with its entry criteria shown.
7. README claims go in `summary.claims` and never raise a stage or a check.
8. Never write the token into the output, a log, or the browser bundle.

## 2. Steps

1. **Discover.** `GET /users/{owner}/repos` (or `/user/repos` with a token). Record
   `discovery.mode` (`api|cache|none`), `authenticated`, `total`, and every limitation in
   `discovery.limitations[]`. If rate-limited, fall back to a cached list and say so.
2. **Select.** Prefer owned over forks. Choose for a spread of project type and apparent
   stage, not for stars or recency. Write one `selection.reason` per repo — a real reason,
   not a restatement of the description. Record skipped/inaccessible repos in
   `selection.failures[]`.
3. **Inspect.** Per repo: HEAD commit sha + date + subject, recursive file tree, README,
   manifests, CI workflows, deploy configs, docs, entry points, and a sample of ≤150 source
   files. Record exactly what was read in `scan` (`treeFiles`, `sourceFiles`,
   `sourceFilesRead`, `filesRead`, `history`).
4. **Analyse** with the rules in `BLUEPRINT.md`:
   - stage — the entry criteria in §2.3, verbatim;
   - readiness — the six dimensions in §2.4;
   - architecture graph — bands per §2.2, node kinds per §5;
   - delivery graph — trigger → workflow → step → target;
   - flows — entry/screen → handler → store/external;
   - health — §6, each finding with a paste-ready `fix`;
   - recent — §7, from the commit log;
   - scorecard — §2.5, split `observed` from `unavailable` with a reason each.
5. **Verify refs.** Every `Ref.path` must exist in the inspected tree. Report the result in
   `evidenceCheck: { refs, invalid }`. **`invalid` must be 0.**
6. **Emit** one `atlas.json` matching `atlas.schema.json`, with `Atlas.schema` set to the
   schema version you targeted.

## 3. Definition of done

All of these must pass; paste the output.

```bash
node scripts/validate-atlas.mjs                 # 0 schema violations, evidenceCheck.invalid === 0
node --test 'scanner/test/**/*.test.mjs'        # all pass
node scripts/smoke-ui.mjs                       # every view, node and edge renders
npx tsc --noEmit                                # clean
npm run build                                   # single-file dist/index.html
```

Plus these assertions about the content itself:

- every `inferred` edge has a non-empty `basis` stating the rule;
- every `observed` finding has a ref or a `source`;
- no node was added without evidence, and every gap appears in `unknowns[]`;
- `stage.caveat` is present, and for `deployed/in use` it states that running state and real
  usage were not verified;
- the report states whether a token was used and which repos were therefore out of reach.

## 4. Anti-patterns that must be rejected in review

| Anti-pattern | Why it fails |
| --- | --- |
| An edge drawn because it "probably" exists | rule 4 |
| `kind: "observed"` with `refs: []` and no `source` | rule 3 |
| Stage raised because the README says "production-grade" | rule 7 |
| A readiness percentage or a single readiness score | rule 6 |
| "No tests" when only a sample was searched | rule 5 |
| Hand-written repo data instead of scanner output | §3 of the blueprint |
| `unknown` silently dropped to make a map look tidy | rule 4 |
| A guess at lead time, MTTR or change failure rate | §2.5 — not observable |

## 5. If you cannot finish

Ship what is verifiable and record the gap where the UI will show it: the repo goes in
`selection.failures[]` with the error, or the specific fact becomes an `unknowns[]` entry.
**Never fill a gap with a plausible-looking value.** An honest gap is acceptable; a
fabricated one is the only real failure.
