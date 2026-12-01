# Repo Atlas — the template

**This repository is the template.** Point it at any GitHub repository and it produces a legible,
evidence-linked atlas: a swim-lane map, a plain-English node panel, a C4 descent and an ecosystem view,
all driven by a deterministic read-only scanner, under a machine-checkable output contract, plus a
criteria layer that turns each repository's evidence into an ordered **pathway to production** in
saaf-tripwire's gate format.

It arrived here as the merge of two earlier standalone builds — see "How this build was merged" below.
Those builds, and the three packaged builds before them, have been removed; this is what survived.

> **To run this over more repositories, use [`prompts/TEMPLATE_RUN_PROMPT.md`](prompts/TEMPLATE_RUN_PROMPT.md).**

**There is no hand-written per-repo data anywhere.** `src/data/` holds only the generated `atlas.json`, and the validator
fails otherwise. The template is the deliverable; the ten-repository atlas in `src/data/atlas.json` is the proof.

```bash
npm install
npm run scan -- --only sdlc-framework,toolscour,AI-Daily,AI-Arsenal,Aeroscribe,openagent,Invitz,Hive,edge-hybrid-agent,cryogenic-systems --out src/data/atlas.json
npm run scan -- --append --only teachme --out src/data/atlas.json   # merge a new batch in; everything else is carried over byte-for-byte
npm run restamp        # stamp provenance (a no-op on freshly scanned data)
npm run check          # typecheck → test → validate → render-check → build
```

A scan replaces `src/data/atlas.json` unless `--append` is given: with it, the repositories scanned in this run
replace same-named entries, all others are carried over unchanged, and `selection`, `catalog` and `evidenceCheck`
are recomputed over the merged atlas (`scanner/lib/append.mjs`).

`npm run check` is the whole gate: `tsc --noEmit`, 39 scanner tests, the nine-check validator, the render check and
`vite build`. The individual stages are `npm run typecheck`, `test`, `validate`, `render-check`, `build`;
`node scripts/smoke-ui.mjs` (757 assertions over every view, panel and C4 level) runs separately.

Scanning takes roughly ten minutes for the ten repositories (blob-less partial clones with lazy fetches). A token is
optional (`GITHUB_TOKEN`, `GH_TOKEN` or `gh auth token`); it is only ever passed to `git` through environment variables.

## How this build was merged

This folder is the fourth build: **the Vite stack, with the template build's discipline.** Two earlier standalone builds
existed — a Next.js + PostgreSQL "template" build and this Vite single-file build. Both scanned the same ten
repositories; each was stronger somewhere. What was taken from each:

| From | Kept | Why |
| --- | --- | --- |
| **Vite build** | The whole stack: `vite` + `vite-plugin-singlefile`, 13 dependencies, no server, no database, one `dist/index.html`. Also the scanner, the C4 descent, the ecosystem view, `CommandPalette`, and the stricter pathway check that compares each verdict against its own manifest. | It builds and runs as shipped; the other build cannot start without `DATABASE_URL`. |
| **Template build** | `scripts/render-check.mjs` (+ `render-check.entry.txt`) only — ported to this build's views, with esbuild resolved from Vite instead of drizzle-kit. Plus its two extra validator checks: **verdict shape** and **secrets**. | Nothing else in it was reusable without its database. |
| **Dropped** | `pg`, `drizzle-orm`, `drizzle-kit`, `dotenv`, `@types/pg`, `src/db/`, `drizzle.config.json`, `app/api/health`. | The atlas is imported as JSON at build time; a database only added a required environment variable and a route to break. |

The validator now runs **nine** checks: schema, evidence (`2,486 refs, 0 invalid`), provenance, edge basis, node
evidence, pathway, **verdict shape**, **secrets**, no-hand-authored-data. The last two came from the template build;
the pathway check kept here is this build's stricter one.

`scripts/restamp-atlas.mjs` repairs an atlas produced before the provenance guard existed by running the scanner's own
`stampProvenance` over it — the same rules, no per-repo judgement, idempotent, no network.

## What was built on top of Build C

| Area | Change |
| --- | --- |
| Map | `FlowMap` (swim-lanes by the scanner's `layer`, pan / zoom / pinch, flow highlight) and `NodePanel` (plain English, build status, basis, files, connections with the rule behind each inferred edge) render the scanner's graph. Nothing in the data layer bends to them. |
| `NodeStatus` | `built / partial / mock / planned / broken / unknown`, derived from evidence (unresolved relative imports → broken, placeholder markers → partial, mock naming → mock, docs-only → planned). `built` never means “runs”. |
| C4 | `repo.c4`: context, containers (runnable surfaces found from files), components (the map's nodes), code. The map descends through them. |
| Criteria | 12 of saaf-tripwire's 16 rules ported **by pattern**; OpenSSF Baseline file-observable controls; Scorecard's 20 checks classified `file / api / unknowable`; WCAG, jsx-a11y, Ruff, detekt and Spectral as commands to run; axe-core and Lighthouse as `status: unknown` commands, never results. |
| Pathway | Per repository: ordered items (`facet, instrument, check, finding, evidence, why, change, verify, effort, blocking`), a `.tripwire/criteria.yml`-shaped manifest, a tripwire-shaped verdict with no timestamp (exit 0 / 1 / 2), gates per readiness dimension, and a `cannotDetermine` list. |
| DORA | Commit cadence from history, PR lead time from `created_at → merged_at`, change failure only as a labelled proxy, MTTR `unavailable`. |
| Provenance | The scanner now stamps `source` itself (`scanner/lib/provenance.mjs`) and fails a repo rather than guess. `migrate-provenance.mjs` is only for upgrading old atlases. |
| Ecosystem / Quick scan | Ecosystem links come only from observed shared services or one repo's text naming another. Quick scan is tree-only, in the browser, no token. |
| Contract | `atlas.schema.json` is v2 (verdict `additionalProperties: false`, so no timestamp can enter). `validate-atlas.mjs` runs **nine** checks: schema, evidence, provenance, edge basis, node evidence, pathway, verdict shape, secrets, no hand-authored data. |

See `blueprint/DECISIONS.md` (the three prompt conflicts, resolved in writing), `blueprint/AGENT_TASK.md` (run the
template unaided) and `REPORT.md` (what the ten-repository scan did and did not establish).

## Trust model

`rule` checks only read the tree. This scanner **never** runs a `test` or `command` check: it reports them `error`
(“execution disabled”) exactly as saaf-tripwire does without `--allow-exec`, and recommends them for the repository's own
CI. Analysed repositories are never executed, installed, built or modified.

## What else is in this repository

Everything above the line is the template. Below it is history, kept because it explains why the
template looks the way it does — none of it is built, tested or required:

| Path | What it is |
| --- | --- |
| `prompts/TEMPLATE_RUN_PROMPT.md` | **The one to use.** How to run this template over more repositories. |
| `prompts/AMALGAMATION_PROMPT.md` | The completed task that produced this template: both original prompts verbatim, the divergence between them, the criteria layer and the pathway rules. Historical — the paths it names no longer exist. |
| `COMPARISON.md` | Three-way comparison of the packaged builds this template descends from. Historical. |
| `REPORT.md` | **Current.** What the ten-repository scan did and did not establish. |
| `blueprint/` | The output contract: `atlas.schema.json` (v2), `BLUEPRINT.md`, `DECISIONS.md`, `AGENT_TASK.md`. |
| `blueprint/v1/` | The superseded v1 schema and task sheet. |
| `app/` | Working copy of the earlier "combined" build (40 files). Not maintained. |
| `repo-atlas/` | The first-generation Python scanner and its data (3 files). Superseded by `scanner/`. |
| `.drive-review/` | Two first-generation builds, extracted for review (71 files). |

The three packaged builds and their zips that used to live in `packages/` were removed when this
build became the template. They are in git history: `git show 9bdff82:packages/`.
