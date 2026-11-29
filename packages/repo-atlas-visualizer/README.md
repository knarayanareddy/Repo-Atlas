# Repo Atlas — Visualizer (visual-first)

An interactive, map-first view of GitHub repositories: clickable workflow parts with plain-English
explanations, health findings with ready-to-paste fixes, recent work, and an ecosystem view.

This is the **as-shipped** version of the visualizer build, kept unmodified so it can be compared
fairly against the dashboard and the combined build.

## What it is best at

Legibility. It is the clearest of the three to look at, and the only one that refreshes live from
the browser:

- **Portfolio** and **Repo** views with Anatomy / Health / Readiness / Recent tabs
- **Flow map** — click any part or connection for a plain-English explanation
- **Quick Scan** — analyse an arbitrary `owner/repo` in the browser (4 API calls)
- **Live sync** — `src/lib/github.ts` pulls `pushed_at`, open issues, stars and Actions runs
- **Command palette**

## Run

```bash
npm install
npm run dev
npm run build        # single self-contained dist/index.html
```

## Checks

```bash
npx tsc --noEmit     # clean
npm run build        # 496.03 kB single file
```

**There are no tests in this build** (0 test files).

## The trade-off you should weigh

**Its analysis is hand-authored.** The ten repositories live in `src/data/repos/*.ts` as written
TypeScript, with `src/data/snapshot.ts` fixed at `SNAPSHOT_DATE = '2026-11-28'`. There is no
scanner, so:

- the analysis **cannot be regenerated** for a new repository — a person or an agent has to write it;
- the claims are **not reproducible** and cannot be re-verified against a commit;
- extending it to all repositories means writing the data by hand for each one.

Quick Scan is the exception: it derives a limited view live from the public API.

## Token handling

An optional personal access token can be pasted into the UI to raise the rate limit. It is kept in
that tab's session storage only and sent only to `api.github.com`. It is a **user-pasted** token,
not one lifted from the environment.

## Methodology (as claimed by this build)

Floorplan (map, plain-English parts, health + fixes, recent work, blueprint cards) · C4 model (zoom
levels) · NASA TRL (stage ladder) · Google SRE PRR (readiness dimensions) · OpenSSF Scorecard &
DORA (observable signals).

Because there is no scanner, these are **design influences rather than implemented mechanisms** —
the stage and readiness values are written into the data files, not computed.

## How the three relate

`repo-atlas-visualizer` (this one) is the visual-first build with hand-authored data.
`repo-atlas-dashboard` is the deterministic evidence engine.
`repo-atlas-combined` merges the two and adds a machine-checkable output contract — see its
`COMPARISON.md` for the side-by-side and the criteria for choosing between them.
