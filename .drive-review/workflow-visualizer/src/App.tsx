import { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { LiveProvider, useLive } from './lib/live';
import { useRoute } from './lib/route';
import { SNAPSHOT_DATE } from './data';
import Portfolio from './components/Portfolio';
import RepoPage from './components/RepoPage';
import Ecosystem from './components/Ecosystem';
import QuickScan from './components/QuickScan';
import Method from './components/Method';
import CommandPalette from './components/CommandPalette';
import { ago } from './lib/util';
import { cn } from './utils/cn';

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#16223b" />
      <path d="M8 10h7v6H8zM17 10h7v12h-7zM8 18h7v4H8z" fill="none" stroke="#f6f3ec" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="20.5" cy="16" r="1.8" fill="#2dd4bf" />
    </svg>
  );
}

function Header({ page, onSearch }: { page: string; onSearch: () => void }) {
  const { syncAll, syncing, lastSync, error, token, setToken } = useLive();
  const [menu, setMenu] = useState(false);
  const links = [
    { href: '#/', id: 'home', label: 'Portfolio' },
    { href: '#/ecosystem', id: 'ecosystem', label: 'Ecosystem' },
    { href: '#/scan', id: 'scan', label: 'Quick scan' },
    { href: '#/method', id: 'method', label: 'Method' },
  ];
  const active = page === 'repo' ? 'home' : page;
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 sm:px-6">
        <a href="#/" className="flex items-center gap-2.5" aria-label="Repo Floorplan Atlas home">
          <Logo />
          <span className="hidden font-display text-lg font-semibold tracking-tight sm:block">Floorplan Atlas</span>
        </a>
        <nav className="ml-2 flex items-center gap-0.5 sm:ml-6" aria-label="Main">
          {links.map((l) => (
            <a key={l.id} href={l.href} aria-current={active === l.id ? 'page' : undefined} className={cn('rounded-lg px-2.5 py-2 text-sm font-semibold transition sm:px-3.5', active === l.id ? 'bg-ink text-white' : 'text-ink-2 hover:bg-paper-2')}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={onSearch} className="flex items-center gap-2 rounded-xl border border-rule bg-white px-3 py-2 text-sm text-ink-2 hover:border-ink-2" aria-label="Search (Ctrl+K)">
            <Search className="h-4 w-4" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden rounded border border-rule px-1.5 text-[10px] md:inline">⌘K</kbd>
          </button>
          <div className="relative">
            <button
              onClick={() => (syncing ? null : setMenu((m) => !m))}
              className={cn('flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold', error ? 'border-amber-300 bg-amber-50 text-amber-900' : lastSync ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-rule bg-white text-ink-2 hover:border-ink-2')}
              aria-haspopup="dialog"
              aria-expanded={menu}
            >
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              <span className="hidden sm:inline">{syncing ? 'Syncing…' : lastSync ? `Live · ${ago(new Date(lastSync).toISOString())}` : 'Sync live'}</span>
            </button>
            {menu && (
              <div role="dialog" aria-label="Live sync" className="absolute right-0 mt-2 w-[min(92vw,340px)] rounded-2xl border border-rule bg-white p-4 shadow-xl">
                <div className="text-sm font-semibold">Refresh from GitHub</div>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">
                  Updates push dates, open issues, stars and CI status for the ten curated repos. Uses 20 API calls (limit is 60/hour without a token). Snapshot from <b>{SNAPSHOT_DATE}</b>.
                </p>
                <label className="mt-3 block text-xs font-medium text-ink-2">
                  Optional token (read-only, session only)
                  <input type="password" value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder="github_pat_…" className="mt-1 w-full rounded-lg border border-rule px-3 py-2 font-mono text-xs outline-none focus:border-accent" />
                </label>
                {error && <div role="alert" className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">{error}</div>}
                <button
                  onClick={async () => {
                    setMenu(false);
                    await syncAll();
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <RefreshCw className="h-4 w-4" /> Sync now
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      {error && !menu && (
        <div role="alert" className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">{error}</div>
      )}
    </header>
  );
}

function Shell() {
  const route = useRoute();
  const [palette, setPalette] = useState(false);
  const [dev, setDevState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('atlas.dev') === '1';
    } catch {
      return false;
    }
  });
  const setDev = (v: boolean) => {
    setDevState(v);
    try {
      localStorage.setItem('atlas.dev', v ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
      <Header page={route.page} onSearch={() => setPalette(true)} />
      <main id="main" className="flex-1">
        {route.page === 'home' && <Portfolio />}
        {route.page === 'repo' && route.id && <RepoPage key={route.key} id={route.id} params={route.params} dev={dev} setDev={setDev} />}
        {route.page === 'ecosystem' && <Ecosystem />}
        {route.page === 'scan' && <QuickScan />}
        {route.page === 'method' && <Method />}
      </main>
      <footer className="border-t border-rule bg-paper-2/60 px-4 py-6 text-center text-xs text-ink-2">
        Method inspired by{' '}
        <a className="font-medium text-accent hover:underline" href="https://github.com/haydenschmitty/floorplan" target="_blank" rel="noreferrer">Floorplan</a>
        {' '}· data snapshot {SNAPSHOT_DATE} from github.com/knarayanareddy · scores are judgement from reading READMEs, trees and CI, not from running the code
      </footer>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

export default function App() {
  return (
    <LiveProvider>
      <Shell />
    </LiveProvider>
  );
}
