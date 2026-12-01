# Run the Repo Atlas template over more repositories

You have access to one repository: `knarayanareddy/Repo-Atlas`. Everything you need is already in it.
**This repository *is* the template** — a working scanner, a machine-checkable output contract, a
criteria layer and a single-file viewer. Your job is not to design anything. It is to point the
existing machinery at repositories it has not scanned yet, and to keep every guarantee it already
provides.

Read these before you write a line of code:

| File | Why |
| --- | --- |
| `README.md` | What the template is, the commands, the trust model, how this build was merged. |
| `blueprint/BLUEPRINT.md` | The output contract in prose. |
| `blueprint/DECISIONS.md` | The three prompt conflicts, already resolved in writing. Do not relitigate them. |
| `REPORT.md` | What the current ten-repository scan did and did not establish. Your output extends this. |
| `blueprint/AGENT_TASK.md` | How to run the template unaided. |

---

## 1. The task

Extend `src/data/atlas.json` from its current **10** repositories to the rest of the accessible
portfolio, and regenerate `REPORT.md` to cover them.

Two ways to be asked, both valid:

- **One repository.** "Add `<name>`." Scan it, validate, report.
- **The portfolio.** "Do all of them." Work in batches of ten; commit after each batch so a failure
  never costs more than one batch.

Discovery is already implemented. Without a token it sees **167** public repositories (162 owned, 5
forks, 0 private); with `GITHUB_TOKEN` or `GH_TOKEN` it sees **190** (167 owned public + 23
organisation). Ten repositories take roughly ten minutes, so the full unauthenticated portfolio is
about **2.5–3 hours**. Budget for it and say so before you start; do not silently scan a subset and
present it as the whole set.

## 2. Commands

```bash
npm install
npm run scan -- --only repo-a,repo-b --out src/data/atlas.json   # REPLACES src/data/atlas.json
npm run scan -- --append --only repo-c --out src/data/atlas.json # MERGES repo-c into the existing atlas
npm run scan -- --offline --only repo-a                          # skip discovery, reuse scanner/cache/repos.json
npm run restamp            # stamp provenance; a no-op on freshly scanned data
npm run check              # typecheck → 39 tests → 9-check validator → render-check → vite build
```

A scan without `--append` replaces the output file, so `--only <the new ten>` on its own would delete
every repository scanned earlier. To grow the atlas a batch at a time, use `--append`: repositories
analysed by this run replace any entry with the same name, every other entry is carried over
byte-for-byte, and `selection`, `catalog` and `evidenceCheck` are recomputed over the merged file
(`scanner/lib/append.mjs`). `--append` refuses to run if the existing atlas reports any invalid
citation or was written against a different schema version — re-scan rather than merge over that.
Either way the whole atlas must satisfy `npm run check` afterwards, not just the new batch.

`npm run check` is the gate. It must exit `0`. If it does not, you are not finished — fix the cause,
do not relax the check.

## 3. Non-negotiable rules

These are the template's guarantees. Every one of them is enforced somewhere; none may be weakened to
make a scan succeed.

1. **Read-only.** Analysed repositories are never installed, built, executed, modified or pushed to.
   The scanner clones them blob-less and reads files.
2. **No `test` or `command` check is ever executed.** Report them `error` / "not run", exactly as
   `saaf-tripwire` does without `--allow-exec`. Never pass `--allow-exec` or set `criteria-exec`.
3. **`saaf-tripwire` is judging criteria, never a scan subject.** It lives in the criteria layer
   (`scanner/lib/tripwire-rules.json`). It must never appear in `--only` or in `config/selection.json`
   as a target.
4. **No aggregate score, no "production-ready" verdict.** Stages are
   `spec only / scaffold / prototype / pilot/beta / deployed/in use / archived / unknown`. Gates name
   what blocks them. A `pass` verdict means "every criterion that could be evaluated read-only was
   evaluated and none failed" — it is not a certificate.
5. **No hand-authored per-repo data.** `src/data/` holds only the generated `atlas.json`; check 9 of
   the validator fails otherwise. If you find yourself writing a fact about a repository into source,
   stop — it belongs in the scanner as a rule, with a test.
6. **Every observed finding has a ref or a declared `source`.** `file`, `tree-absence`,
   `git-history`, `github-metadata`, `sampled-files`. Nothing may be both uncited and unclassified;
   `scanner/lib/analyze.mjs` throws rather than return such an analysis.
7. **Unknown stays unknown.** Branch protection is `403` without push access. MTTR is not observable.
   Runtime facets need a rendered page. Record them as `cannotDetermine`, never as a guess.
8. **Never emit a secret.** The scanner reports credential-shaped strings by location only. The
   validator's secrets check fails the build if a token-shaped string reaches the output.
9. **Determinism.** No paid LLM, no API key beyond an optional GitHub token passed to `git` through
   the environment. The same commit must produce the same bytes; the verdict carries no timestamp.

## 4. Before you scan a repository, write down what you expect

`config/selection.json` is a list of `{name, bucket, reason}` entries written **before** scanning,
from GitHub metadata only — size, language, description, topics. That is what stops the selection
being tuned to the result. Add an entry for every repository you scan, and keep the existing ten
untouched.

Follow the shape of what is already there, for example:

```json
{
  "name": "some-repo",
  "bucket": "expected stage or category",
  "reason": "Written before scanning, from GitHub metadata only: …"
}
```

If a repository turns out to contradict its predicted bucket, that is a result worth reporting — not
a reason to edit the prediction afterwards.

## 5. What "done" looks like

- [ ] `npm run check` exits `0`: `tsc` clean, 39 tests passing, validator **9/9 ok**, render-check
      covering every repository, `vite build` producing `dist/index.html`.
- [ ] `evidenceCheck.invalid === 0`.
- [ ] `npm run restamp` reports "already fully stamped; no change".
- [ ] Every scanned repository has a pre-written `config/selection.json` entry.
- [ ] `REPORT.md` updated: the per-repository table, stage counts, pathway facet and severity totals,
      and — most importantly — **what the scan could not establish**. Keep section 7 honest; if a new
      limitation appeared, name it.
- [ ] No repository appears in the atlas that was not scanned; no scanned repository is missing.
- [ ] Nothing was committed that contains a token, a `.env`, or private repository data
      (`discovery.authenticated` says which mode the data came from — keep it truthful).

## 6. Traps that have already bitten this project

- **Piping a validator into `head`/`tail` hides its exit code.** Run `cmd >file 2>&1; echo $?`.
  `scripts/validate-atlas.mjs` exits `1` on failure, and a pipe will tell you `0`.
- **`node --test <directory>` fails on Node 22.** Pass the file: `node --test scanner/test/analyze.test.mjs`.
- **Ajv 2020 lives at `ajv/dist/2020.js`**, not the default export.
- **`import.meta.env` needs `src/vite-env.d.ts`** to typecheck.
- **A schema violation count is often one defect multiplied.** 209 unstamped findings produced 836
  schema violations (four constraints each). Find the one cause.
- **Two builds of this project shipped `schema: 2` data that was not interchangeable.** Trust the
  validator, not the version number.
- **Do not simplify the stage ladder or invent an overall percentage.** Both were tried and both were
  wrong; `blueprint/DECISIONS.md` records why.

## 7. Reporting back

State, in numbers: how many repositories were scanned, how long it took, the stage distribution, the
pathway item total by facet, the validator result, the render-check result and the build size. Then
state plainly what you could not determine and why. A scan that covers 40 repositories and says what
it missed is worth more than one that claims 167 and quietly skipped the awkward ones.
