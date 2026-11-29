# Three packaged builds — for second opinion

Three ways of doing the same job. Each is a **complete, self-contained git repository**, already
committed on `main` with its remote configured, ready to push.

| Package | One line | Files | Build |
| --- | --- | --- | --- |
| `repo-atlas-dashboard` | Deterministic evidence engine — rigour first, plain presentation | 32 | 839.76 kB |
| `repo-atlas-visualizer` | Visual-first — best map and the only in-browser live refresh, but hand-authored data | 42 | 496.03 kB |
| `repo-atlas-combined` | Dashboard engine + visualizer legibility + a machine-checkable output contract | 46 | 937.68 kB |

**Read `repo-atlas-combined/COMPARISON.md` first** — it has the full side-by-side, the criteria for
choosing, what each still wins at, and what the combined build deliberately refuses to do.

The short version: the visualizer's analysis is written by a person, so it cannot be regenerated
for a new repository. The other two re-derive everything from the repository at a recorded commit.
If the goal is to run this across 190 repositories and keep it current, only a scanner-backed build
qualifies.

## Publishing them

GitHub repo creation is not permitted with the current connection (the token has no
`administration` scope — `createRepository` returns `Resource not accessible by integration`), so
these were not created on GitHub. To publish, create three empty private repos and push:

```bash
cd repo-atlas-dashboard  && git push -u origin main
cd repo-atlas-visualizer && git push -u origin main
cd repo-atlas-combined   && git push -u origin main
```

Remotes are already set to `https://github.com/knarayanareddy/<name>.git`; change them with
`git remote set-url origin <url>` if you prefer different names. Or create and push in one step:

```bash
gh repo create knarayanareddy/repo-atlas-combined --private --source=repo-atlas-combined --push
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
