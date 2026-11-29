import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { RepoData, RepoMeta } from '../data/types';
import { OWNER, REPOS, SNAPSHOT } from '../data';
import { fetchLive, type LiveInfo } from './github';

export interface ScanEntry {
  data: RepoData;
  meta: RepoMeta;
  at: number;
}

interface Ctx {
  live: Record<string, LiveInfo>;
  syncing: boolean;
  error: string | null;
  lastSync: number | null;
  token: string;
  setToken: (t: string) => void;
  syncAll: () => Promise<void>;
  scans: Record<string, ScanEntry>;
  addScan: (e: ScanEntry) => void;
  removeScan: (id: string) => void;
  /** every repo, curated + scanned */
  allRepos: RepoData[];
  getRepo: (id: string) => RepoData | undefined;
  /** snapshot meta overlaid with any live data */
  getMeta: (id: string) => RepoMeta | undefined;
}

const LiveCtx = createContext<Ctx | null>(null);

const SCAN_KEY = 'atlas.scans.v1';

export function LiveProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<Record<string, LiveInfo>>({});
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [token, setTokenState] = useState<string>(() => {
    try {
      return sessionStorage.getItem('atlas.token') ?? '';
    } catch {
      return '';
    }
  });
  const [scans, setScans] = useState<Record<string, ScanEntry>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SCAN_KEY) ?? '{}');
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SCAN_KEY, JSON.stringify(scans));
    } catch {
      /* storage full or unavailable */
    }
  }, [scans]);

  const setToken = useCallback((t: string) => {
    setTokenState(t);
    try {
      if (t) sessionStorage.setItem('atlas.token', t);
      else sessionStorage.removeItem('atlas.token');
    } catch {
      /* ignore */
    }
  }, []);

  const syncAll = useCallback(async () => {
    setSyncing(true);
    setError(null);
    const next: Record<string, LiveInfo> = {};
    try {
      // sequential-ish in small batches to be kind to the unauthenticated rate limit
      for (const r of REPOS) {
        next[r.id] = await fetchLive(OWNER, r.name, token || undefined);
        setLive((prev) => ({ ...prev, [r.id]: next[r.id] }));
      }
      setLastSync(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sync failed');
      if (Object.keys(next).length) setLastSync(Date.now());
    } finally {
      setSyncing(false);
    }
  }, [token]);

  const addScan = useCallback((e: ScanEntry) => setScans((s) => ({ ...s, [e.data.id]: e })), []);
  const removeScan = useCallback(
    (id: string) =>
      setScans((s) => {
        const n = { ...s };
        delete n[id];
        return n;
      }),
    [],
  );

  const allRepos = useMemo(() => [...REPOS, ...Object.values(scans).map((s) => s.data)], [scans]);

  const getRepo = useCallback((id: string) => allRepos.find((r) => r.id === id), [allRepos]);

  const getMeta = useCallback(
    (id: string): RepoMeta | undefined => {
      const base = SNAPSHOT[id] ?? scans[id]?.meta;
      if (!base) return undefined;
      const l = live[id];
      if (!l) return base;
      return {
        ...base,
        pushed: l.pushed,
        issues: l.issues,
        stars: l.stars,
        ci: { total: l.totalRuns, workflows: l.workflows.length ? l.workflows : base.ci.workflows },
      };
    },
    [live, scans],
  );

  const value: Ctx = { live, syncing, error, lastSync, token, setToken, syncAll, scans, addScan, removeScan, allRepos, getRepo, getMeta };
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

export function useLive(): Ctx {
  const c = useContext(LiveCtx);
  if (!c) throw new Error('LiveProvider missing');
  return c;
}
