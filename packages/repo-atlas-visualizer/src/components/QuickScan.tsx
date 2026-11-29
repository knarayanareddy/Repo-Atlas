import { useState } from 'react';
import { KeyRound, Loader2, ScanSearch, Trash2 } from 'lucide-react';
import { OWNER } from '../data';
import { parseRepoInput, quickScan } from '../lib/github';
import { useLive } from '../lib/live';
import { go, repoLink } from '../lib/route';
import { overallPct, repoStage } from '../lib/readiness';
import { ago } from '../lib/util';
import { Card, Eyebrow, StageBadge } from './ui';

const SUGGESTIONS = ['gitscour', 'appbuilder', 'workshop-agentic-harness', 'dutch-tutor-dataset', 'listguard', 'model-evidence', 'viscous-meshing', 'propulsor-operability', 'saaf-tripwire', 'groundtruth', 'whispering-grove', 'phalanx'];

export default function QuickScan() {
  const { scans, addScan, removeScan, token, setToken } = useLive();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (raw: string) => {
    const p = parseRepoInput(raw.includes('/') ? raw : `${OWNER}/${raw}`);
    if (!p) {
      setError('Enter a repo like owner/name or paste a GitHub URL.');
      return;
    }
    setError(null);
    setBusy(`${p.owner}/${p.name}`);
    try {
      const { data, meta } = await quickScan(p.owner, p.name, token || undefined);
      addScan({ data, meta, at: Date.now() });
      go(repoLink(data.id).replace('#/', ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 sm:px-6">
      <Eyebrow>Quick scan</Eyebrow>
      <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">Map any public repo in seconds</h1>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-2">
        The ten curated repos were read by hand. For the rest of your 100+ repos, Quick scan reads the file tree, CI runs and project signals from GitHub, then builds a first-pass floorplan and grades it on the <i>same</i> gates.
      </p>

      <Card className="mt-8 p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(input);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`${OWNER}/gitscour  or  https://github.com/owner/repo`}
            aria-label="Repository to scan"
            className="min-w-0 flex-1 rounded-xl border border-rule bg-white px-4 py-3 font-mono text-sm outline-none focus:border-accent"
          />
          <button disabled={!!busy || !input.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
            {busy ? `Scanning ${busy}…` : 'Scan repo'}
          </button>
        </form>
        {error && <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}

        <div className="mt-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-2/70">Other repos of yours</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} disabled={!!busy} onClick={() => run(s)} className="rounded-full border border-rule bg-paper px-3 py-1.5 text-xs font-semibold text-ink-2 hover:border-accent hover:text-accent disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
        </div>

        <details className="mt-5 rounded-xl bg-paper p-3 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-medium"><KeyRound className="h-4 w-4" /> Rate limits &amp; optional token</summary>
          <p className="mt-2 text-ink-2">GitHub allows 60 unauthenticated API calls per hour per IP. A scan uses 4. Paste a read-only personal access token to raise that to 5,000/hour. It is kept in this tab’s session storage only and sent only to api.github.com.</p>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder="github_pat_… (optional)" aria-label="GitHub token" className="mt-2 w-full rounded-lg border border-rule bg-white px-3 py-2 font-mono text-xs outline-none focus:border-accent" />
        </details>
      </Card>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          ['What it can see', 'Folders, file counts, tests, CI files and latest runs, licence, Docker, dependabot, lockfiles, recent commits.'],
          ['What it cannot see', 'Whether the code works, what a folder is really for, or whether CI covers the right things. Core and test scores are capped at 3.'],
          ['Why still use it', 'Same gates as the curated repos, so you can rank all 100+ and pick the next ones worth reading by hand.'],
        ].map(([t, d]) => (
          <Card key={t} className="p-4">
            <div className="font-semibold">{t}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{d}</p>
          </Card>
        ))}
      </div>

      <h2 className="mt-10 font-display text-2xl font-semibold">Your scans</h2>
      {Object.keys(scans).length === 0 ? (
        <p className="mt-2 text-sm text-ink-2">Nothing scanned yet. Scans are stored in this browser and appear on the portfolio page.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {Object.values(scans).map(({ data, at }) => (
            <li key={data.id}>
              <Card className="flex items-center gap-3 p-3 pl-4">
                <a href={repoLink(data.id)} className="min-w-0 flex-1">
                  <div className="truncate font-semibold hover:text-accent">{data.owner}/{data.name}</div>
                  <div className="text-xs text-ink-2">{overallPct(data.scores)}% · scanned {ago(new Date(at).toISOString())}</div>
                </a>
                <StageBadge stage={repoStage(data)} />
                <button onClick={() => removeScan(data.id)} aria-label={`Remove ${data.name}`} className="rounded-lg p-2 text-ink-2 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
