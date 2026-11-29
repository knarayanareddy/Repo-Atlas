import { useEffect, useState } from 'react';

export type Page = 'home' | 'repo' | 'ecosystem' | 'scan' | 'method';

export interface Route {
  page: Page;
  id?: string;
  params: URLSearchParams;
  key: string;
}

export function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, q = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(q);
  const first = parts[0] ?? 'home';
  const page: Page = (['home', 'repo', 'ecosystem', 'scan', 'method'] as const).includes(first as Page)
    ? (first as Page)
    : 'home';
  return { page, id: parts[1] ? decodeURIComponent(parts[1]) : undefined, params, key: raw };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash());
  useEffect(() => {
    const on = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string) {
  window.location.hash = path.startsWith('/') ? path : '/' + path;
}

export function repoLink(id: string, opts: { tab?: string; node?: string } = {}) {
  const q = new URLSearchParams();
  if (opts.tab) q.set('tab', opts.tab);
  if (opts.node) q.set('node', opts.node);
  const qs = q.toString();
  return `#/repo/${encodeURIComponent(id)}${qs ? '?' + qs : ''}`;
}
