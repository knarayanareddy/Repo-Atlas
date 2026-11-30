# Decisions recorded before building

The two prompts conflict in three places. Each is resolved here in writing; none was resolved silently.
(The same text appears in the app under **Criteria**.)

## 1. The score

**Decision: no rollup. Per-dimension status with named blocking gaps.**

Build A computed `overallPct()`, an unweighted mean of the non-null dimension scores divided by `n × 4`, and showed it in
Portfolio, Ecosystem, QuickScan and RepoPage. Prompt B says: *“Do not present ‘production-ready’ as a certification or rely
on one opaque score.”* An unweighted mean of six dimensions is exactly that: a repository with excellent documentation and
a committed credential would read “70%”, and the number hides which dimension is failing.

What replaces it: each readiness dimension carries `gate: { blockedBy[], open[] }`, the pathway item ids that block it
(the *gate* half of Google's production-readiness review, which Build C had refused to approximate), and the verdict is
saaf-tripwire's `pass | fail | error` over named criteria. `overallPct` was not ported. No rollup is kept, so there is
nothing to label as a heuristic.

## 2. Stage vocabulary

**Decision: Prompt B's seven values, with entry criteria in code** (`scanner/lib/analyze.mjs`):
`spec only, scaffold, prototype, pilot/beta, deployed/in use, archived, unknown`.

Build A's five rungs (`spec / prototype / alpha / beta / production`) cannot say `archived` or `unknown`, and `unknown` is
an honest answer a static scan frequently has to give. The “simplified to five stages” description of NASA TRL was
considered and rejected for that reason. The TRL source (nasa.gov) could not be fetched from the sandbox, so it is
labelled owner-supplied rather than verified.

## 3. `production` as a stage label

**Decision: renamed to `deployed/in use`.**

Prompt B forbids treating “production-ready” as a certification; a rung named `production` invites exactly that reading.
`deployed/in use` describes what is observable (a live URL plus hosting configuration). The app states that real use is
never verified statically, and `stage.caveat` says so.

---

## Smaller calls made along the way

| Question | Call | Why |
| --- | --- | --- |
| `NodeStatus` | kept, plus an `unknown` value | Floorplan-derived and the clearest idea in Build A. `unknown` follows the evidence rule: a part whose files were not read is not “built”. Services and data stores carry no status at all, because their build state is not the repository's to claim. |
| What `built` means | source present, no unresolved relative import, no placeholder markers | Never “works”. Nothing is executed. |
| tripwire rules | 12 of 16 ported by *pattern*; 4 listed as not ported with reasons | A regex port of LLM1/LLM2/GATE1/CI3 would guess. They are reported as `cannotDetermine`, not as passes. |
| Verdict `tool` | `repo-atlas`, not `saaf-tripwire` | The detectors are re-implementations, not tripwire's code. The shape and the exit codes (0 / 1 / 2) match exactly; the authoritative result is tripwire's own read-only `rule` check. |
| `command` checks in the verdict | reported `error` (“execution disabled”) | Same behaviour as tripwire without `--allow-exec`. It makes most verdicts `error`, which is accurate: the gate is incomplete until the repository's CI runs them. |
| axe-core / Lighthouse | pathway items with `status: unknown` | Needs a running page. The validator rejects an axe/Lighthouse item that is not an unknown-status command. |
| WCAG items found statically | cited as `WCAG x.y.z`, not as `axe:*` | A missing `lang` attribute is a file fact, not an axe result. |
| Quick scan | tree-only, no token field | Contents are needed for a map; a token typed into a browser would break the “never expose a token” rule's spirit. |
| Ecosystem | derived (shared observed services, text mentions) | Build A's `RELATIONS` table and fixed node positions were hand-written. “Same domain” links were dropped: similarity is not evidence. |
