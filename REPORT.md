# REPORT.md — what the ten-repository scan did and did not establish

Generated from `src/data/atlas.json` (scan `2026-11-30T13:48:44.918Z`, tool `repo-atlas 0.2.0`).
Every number in this file is read out of that file; nothing here is written by hand about a repository.

## 1. What was scanned, and how

Discovery ran against the GitHub API **without a token**: 167 repositories visible (162 owned, 5 forks,
0 private, 0 archived), 56 unauthenticated API calls left at the end of the run. The ten subjects were
selected beforehand in `config/selection.json`, with a written reason and expected bucket for each, so
the selection could not be tuned to the result.

| repository | language | map kind | stage | confidence | nodes | edges | files read | source files | last commit (days) | pathway items | criteria checks | verdict | cannot determine |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sdlc-framework | JavaScript | code | pilot/beta | medium | 20 | 16 | 99 | 86 | 2 | 7 | 16 | error | 9 |
| toolscour | JavaScript | code | prototype | medium | 23 | 17 | 22 | 13 | 2 | 8 | 14 | error | 7 |
| AI-Daily | JavaScript | code | pilot/beta | medium | 36 | 38 | 70 | 51 | 2 | 9 | 14 | error | 7 |
| AI-Arsenal | JavaScript | documents | spec only | high | 48 | 34 | 28 | 0 | 3 | 0 | 3 | pass | 7 |
| Aeroscribe | TypeScript | code | deployed/in use | medium | 48 | 32 | 182 | 150 | 28 | 4 | 14 | error | 9 |
| openagent | HTML | code | pilot/beta | medium | 27 | 30 | 78 | 67 | 4 | 8 | 12 | error | 8 |
| Invitz | TypeScript | code | pilot/beta | medium | 28 | 33 | 85 | 68 | 4 | 7 | 17 | error | 9 |
| Hive | TypeScript | code | pilot/beta | medium | 35 | 43 | 72 | 49 | 4 | 7 | 12 | error | 8 |
| edge-hybrid-agent | Kotlin | code | pilot/beta | medium | 24 | 20 | 142 | 133 | 49 | 10 | 12 | error | 9 |
| cryogenic-systems | — | documents | spec only | high | 9 | 27 | 6 | 0 | 27 | 1 | 2 | error | 6 |
| **total** | | | | | **298** | **290** | **784** | **617** | | **61** | | | **79** |

Stages: `pilot/beta` 6 · `spec only` 2 · `prototype` 1 · `deployed/in use` 1.
Evidence: **2,486 refs, 0 invalid** — every citation in the atlas resolves to a real file and line in the
inspected tree.

Note on the two `documents` maps. AI-Arsenal's 48 nodes and cryogenic-systems' 9 nodes are
**documentation** nodes: headings and the markdown links between them. Neither repository was padded
with code nodes to look substantial, and AI-Arsenal consequently has **zero** pathway items and the only
`pass` verdict in the set — a docs-only tree has no unpinned dependency to pin.

## 2. What the verdicts mean — and what they are not

Nine repositories return `error`, one returns `pass`. `error` is **not** a grade. It means the gate could
not be completed: a `test` or `command` check was recommended, and this scanner never executes
code in an analysed repository, so the check is reported as *not run* rather than guessed. The verdict
therefore reads "the gate is incomplete", not "the repository failed".

`pass` means every criterion that could be evaluated read-only was evaluated and none failed. It is not a
certificate: `AI-Arsenal` passes because only 3 read-only criteria apply to a document tree.

Exit codes follow tripwire's precedence — `0` all pass, `1` any fail, `2` guard error — and the validator
checks that the stored exit code, the summary counts and the verdict string all agree.

## 3. The pathway: 61 items

Every item carries `verify` (the command or check that closes it) and `instrument` (what produced it).
Items are ordered by the stage they block, then by effort. Nothing is closed by writing documentation.

| facet | items | | severity | items |
|---|---|---|---|---|
| supply-chain | 15 | | low | 39 |
| accessibility | 15 | | medium | 21 |
| project-hygiene | 13 | | high | 1 |
| performance | 8 | | | |
| language-idiom | 4 | | | |
| delivery | 3 | | | |
| client-side | 2 | | | |
| documentation | 1 | | | |

Accessibility is co-equal with supply chain only because it is the one facet with a cheap, purely static
instrument (`eslint-plugin-jsx-a11y`, 39 rules) that can be recommended as a command. It is **not** a
measurement: axe-core (105 rules) and Lighthouse (42+ audits) need a rendered page, so wherever they
apply the item is a command with `status: unknown`, never a result.

**79 `cannotDetermine` entries** are listed in the UI. Those are the questions this scan refused to
answer — whether the code builds, whether anything is deployed, whether an implementation exists
elsewhere — and they are the honest boundary of the result.

## 4. The criteria layer

| source | scope | what is used |
|---|---|---|
| `knarayanareddy/saaf-tripwire` @ `5688169` v0.1.0 | 16 rules, 6 classes | **12 re-implemented as read-only patterns**, 4 recorded as `not-ported` (they need execution or an LLM) |
| OpenSSF Best Practices baseline | 64 controls | 6 used: `osps_le_03_01`, `osps_vm_02_01`, `osps_qa_05_01`, `osps_qa_06_01`, `osps_ac_04_01`, `osps_do_07_01` |
| other facet instruments | 12 catalogued | jsx-a11y, Ruff, detekt, Spectral, Semgrep, Front-End-Checklist, WCAG (a standard, not a scanner), axe-core and Lighthouse as runtime-only |

`saaf-tripwire` is **judging criteria, never a scan subject**. The `TW-*` detectors here are pattern
re-implementations of its rule catalogue, not its code; no analysed repository was executed and no
`--allow-exec` / `criteria-exec` was used.

## 5. Provenance: every observed finding is stamped

Every `observed` finding carries either `refs` (a file and line) or a declared `source` from a fixed
vocabulary — `file`, `tree-absence`, `git-history`, `github-metadata`, `sampled-files`. Nothing may be
both uncited and unclassified: `scanner/lib/analyze.mjs` refuses to return an analysis that contains
such a finding, and `scripts/validate-atlas.mjs` fails the build if one reaches `atlas.json`.

The shipped data in this build came from an earlier scan and predated that wiring, so it was repaired by
running the scanner's own stamping pass over it (`npm run restamp`), which stamped:

`file` 566 · `tree-absence` 141 · `sampled-files` 48 · `git-history` 10 · `github-metadata` 10 — **775
findings, 0 unclassifiable**. The script is idempotent: a second run reports "already fully stamped; no
change" and writes nothing.

## 6. Verification log

`npm run check` runs all five stages in order and exits `0`:

| stage | result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | 0 errors |
| `npm run test` (`node --test scanner/test/analyze.test.mjs`) | **28 passed, 0 failed** |
| `npm run validate` (`scripts/validate-atlas.mjs`) | **9/9 ok**, exit 0 |
| `npm run render-check` (`scripts/render-check.mjs`) | maps + node panel + pathway + criteria render for all 10 repositories |
| `npm run build` (`vite build`) | `dist/index.html` 1,397.00 kB, gzip 301.83 kB |

`render-check` is the part tests cannot substitute for: it server-renders the real `MapExplorer`,
`NodePanel`, `PathwayTab` and `Criteria` views and fails if a map node is missing from the markup, if a
pathway item's title, instrument or verify command is absent, or if the criteria view drops a tripwire
rule id.

## 7. What this scan could not establish

- **Private and organisation repositories.** No token was available, so only 167 public repositories were
  discoverable. An authenticated run sees 190 (167 owned public + 23 organisation).
- **Branch protection, secret scanning, CI status.** `branches/main/protection` returns `403` without
  push access, so branch protection is recorded as `unknown`, not as absent.
- **Whether anything builds, passes or runs.** No analysed repository was installed, built, tested or
  executed. Stage and readiness come from files only.
- **MTTR.** Revert/hotfix commits give a labelled *proxy* for change-failure rate; time-to-restore is not
  observable from a tree, and no number is invented for it.
- **Runtime facets.** Accessibility and performance results need a rendered page; they are recommended
  commands with `status: unknown`.
- **Deployment.** `deployed/in use` for Aeroscribe rests on an observed live URL. It is a statement about
  evidence, not a claim of quality or of users.

## 8. Reproduce

```bash
npm install
npm run scan -- --only sdlc-framework,toolscour,AI-Daily,AI-Arsenal,Aeroscribe,openagent,Invitz,Hive,edge-hybrid-agent,cryogenic-systems --offline
npm run restamp        # stamps provenance; a no-op on freshly scanned data
npm run check          # typecheck → test → validate → render-check → build
```

`--offline` skips the discovery API call and reads the repository list from `scanner/cache/repos.json`
(167 repositories, fetched `2026-11-30T13:50:43.958Z`); the trees themselves are still fetched by partial
`git clone`, so a scan needs network for that step either way. A full scan of the ten repositories takes
roughly ten minutes with blob-less partial clones. An authenticated run (`GITHUB_TOKEN` or `GH_TOKEN`) sees 190 repositories instead of 167.
