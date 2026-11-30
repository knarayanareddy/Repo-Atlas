# Four packaged builds — for second opinion

Three ways of doing the same job, plus the merge that followed. The first three are **complete,
self-contained git repositories**, already committed on `main` with their remote configured.

| Package | One line | Files | Build |
| --- | --- | --- | --- |
| `repo-atlas-dashboard` | Deterministic evidence engine — rigour first, plain presentation | 32 | 839.76 kB |
| `repo-atlas-visualizer` | Visual-first — best map and the only in-browser live refresh, but hand-authored data | 42 | 496.03 kB |
| `repo-atlas-combined` | Dashboard engine + visualizer legibility + a machine-checkable output contract | 46 | 937.68 kB |
| **`repo-atlas-amalgam`** | **The merge: the Vite single-file stack with the template build's provenance discipline and a nine-check validator** | 64 | 1,397.00 kB (gz 301.83) |

## The fourth build

`repo-atlas-amalgam/` is the result of reviewing two further standalone builds side by side and taking
the best of each: this Vite stack (no server, no database, one `dist/index.html`) plus the other
build's `render-check.mjs` and its two extra validator checks — **verdict shape** and **secrets**.
Its database layer (`pg`, `drizzle-orm`, `drizzle-kit`, `dotenv`, `src/db/`, `drizzle.config.json`,
`/api/health`) is not carried over; the atlas is imported as JSON at build time.

It is the only build whose data passes a nine-check contract **and** whose views are asserted by a
render check: `npm run check` runs typecheck → 28 tests → validator (9/9) → render-check → build, and
exits 0. `REPORT.md` records what the ten-repository scan did and did not establish.

**Read `repo-atlas-combined/COMPARISON.md` first** — it has the full side-by-side, the criteria for
choosing, what each still wins at, and what the combined build deliberately refuses to do.

The short version: the visualizer's analysis is written by a person, so it cannot be regenerated
for a new repository. The other two re-derive everything from the repository at a recorded commit.
If the goal is to run this across 190 repositories and keep it current, only a scanner-backed build
qualifies.

## Folders vs zips

- **The folders** (`repo-atlas-dashboard/`, `repo-atlas-visualizer/`, `repo-atlas-combined/`,
  `repo-atlas-amalgam/`) are the source, tracked in this repository so you can browse and diff them
  directly. They carry no `.git` of their own — a nested repository would make git store a pointer
  instead of the files.
- **The zips** are the first three builds as standalone git repositories: committed on `main`, with
  `origin` already set to `https://github.com/knarayanareddy/<name>.git`. Unzip one and it is ready
  to publish. The merged build ships as a folder only; `git init -b main && git add -A` inside it
  makes it a repository in one step.

## Publishing them

GitHub repo creation is not permitted with the current connection (the token has no
`administration` scope — `createRepository` returns `Resource not accessible by integration`), so
these were not created on GitHub. To publish, create three empty private repos and push:

```bash
unzip repo-atlas-dashboard.zip  -d push-dashboard  && cd push-dashboard  && git push -u origin main
unzip repo-atlas-visualizer.zip -d push-visualizer && cd push-visualizer && git push -u origin main
unzip repo-atlas-combined.zip   -d push-combined   && cd push-combined   && git push -u origin main
```

Change the remote first with `git remote set-url origin <url>` if you prefer different names. Or
create and push in one step from a folder:

```bash
cd repo-atlas-combined && git init -b main && git add -A && git commit -m "Repo Atlas (combined)"
gh repo create knarayanareddy/repo-atlas-combined --private --source=. --push
```

## Verifying the merged build

```bash
cd repo-atlas-amalgam
npm install
npm run check      # typecheck → 28 tests → 9-check validator → render-check → vite build
```

## Verifying any of them

```bash
unzip repo-atlas-combined.zip -d repo-atlas-combined && cd repo-atlas-combined
npm install
npm run build                       # single self-contained dist/index.html
```

Then the checks the README of each package documents:

```bash
node scripts/validate-atlas.mjs                 # combined only — output contract
node --test scanner/test/analyze.test.mjs       # dashboard + combined — 11 tests
node scripts/smoke-ui.mjs                       # dashboard + combined — 572 checks (combined)
npx tsc --noEmit
```

Last run on all three, from a clean install: `tsc` clean, 11/11 tests where tests exist,
`validate-atlas` and `smoke-ui` pass, all three build. The visualizer has **zero test files** — that
is stated in its README rather than hidden.

## What is in the zips

Source, blueprint, lockfiles, and the full git history — no `node_modules`, no `dist`. Nothing
sensitive: no tokens, no `.env`, and no private repository data in the bundled analyses
(verified — `discovery.authenticated` is `false` in both bundled datasets).

## Relationship to this repository

`app/` here is the working copy of the combined build; `blueprint/` holds the specification.
`packages/repo-atlas-combined` is that same code packaged to stand alone. Since Tailwind's sources
are now pinned explicitly, `app/` and the package build **byte-identically** — verified with `cmp`.
