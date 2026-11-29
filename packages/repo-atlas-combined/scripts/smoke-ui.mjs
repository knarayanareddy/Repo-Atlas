#!/usr/bin/env node
// UI smoke test: server-renders every view for every analysed repo using Vite's SSR loader.
// Catches runtime exceptions (bad data shapes, undefined access) without needing a browser.
//   node scripts/smoke-ui.mjs
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = { location: { hash: '' }, addEventListener() {}, removeEventListener() {}, scrollTo() {} };
globalThis.sessionStorage = { getItem: () => null, setItem() {} };

const server = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', plugins: [] });
let failures = 0;
const check = (name, fn) => {
  try {
    const html = renderToString(fn());
    if (html.length < 50) throw new Error('rendered almost nothing');
    console.log(`ok   ${name} (${(html.length / 1024).toFixed(0)} KB html)`);
    return html;
  } catch (e) {
    failures++;
    console.error(`FAIL ${name}: ${e.stack.split('\n').slice(0, 3).join(' | ')}`);
  }
};
try {
  const { atlas } = await server.ssrLoadModule('/src/lib/atlas.ts');
  const App = (await server.ssrLoadModule('/src/App.tsx')).default;
  const Detail = await server.ssrLoadModule('/src/views/Detail.tsx');
const { HealthTab } = await server.ssrLoadModule('/src/views/tabs/HealthTab.tsx');
const { RecentTab } = await server.ssrLoadModule('/src/views/tabs/RecentTab.tsx');
const { AnatomyTab } = await server.ssrLoadModule('/src/views/tabs/AnatomyTab.tsx');
const { CommandPalette } = await server.ssrLoadModule('/src/components/CommandPalette.tsx');
  const { Overview } = await server.ssrLoadModule('/src/views/Overview.tsx');
  const { Compare } = await server.ssrLoadModule('/src/views/Compare.tsx');
  const { Method } = await server.ssrLoadModule('/src/views/Method.tsx');
  const { MapView, MapDetails, FlowList } = await server.ssrLoadModule('/src/components/MapView.tsx');
  const h = React.createElement;
  const noop = () => {};

  check('App (home)', () => h(App));
  check('Overview', () => h(Overview, { onOpen: noop, compare: [], toggleCompare: noop, updates: {}, goCompare: noop }));
  check('Command palette (open)', () => h(CommandPalette, { open: true, onClose: noop }));
  check('Compare (3 repos)', () => h(Compare, { ids: atlas.repos.slice(0, 3).map((r) => r.id), setIds: noop, onOpen: noop }));
  check('Compare (empty)', () => h(Compare, { ids: [], setIds: noop, onOpen: noop }));
  check('Method', () => h(Method, { onOpen: noop }));
  for (const r of atlas.repos) {
    check(`${r.name}: header+summary`, () => h(Detail.Detail, { repo: r, onBack: noop, updates: {}, compare: [], toggleCompare: noop }));
    check(`${r.name}: map tab`, () => h(Detail.MapTab, { repo: r }));
    check(`${r.name}: readiness tab`, () => h(Detail.ReadinessTab, { repo: r }));
    check(`${r.name}: evidence tab`, () => h(Detail.EvidenceTab, { repo: r }));
    check(`${r.name}: health tab`, () => h(HealthTab, { repo: r }));
    check(`${r.name}: recent tab`, () => h(RecentTab, { repo: r, onOpenMap: noop }));
    check(`${r.name}: anatomy tab`, () => h(AnatomyTab, { repo: r }));
    for (const g of ['architecture', 'delivery']) {
      const graph = r[g];
      const names = g === 'delivery' ? ['Triggers', 'Workflows', 'Steps', 'Targets'] : r.architecture.layers;
      const html = check(`${r.name}: ${g} svg`, () => h(MapView, { graph, layerNames: names, selection: null, onSelect: noop, activeFlow: graph.flows[0] || null }));
      if (html && graph.nodes.length && !html.includes('<svg')) { failures++; console.error(`FAIL ${r.name}: ${g} has nodes but no svg`); }
      for (const n of graph.nodes.slice(0, 40)) check(`${r.name}: ${g} node ${n.id}`, () => h(MapDetails, { repo: r, graph, selection: { type: 'node', id: n.id }, onSelect: noop }));
      for (const e of graph.edges.slice(0, 40)) check(`${r.name}: ${g} edge ${e.id}`, () => h(MapDetails, { repo: r, graph, selection: { type: 'edge', id: e.id }, onSelect: noop }));
      if (g === 'architecture') check(`${r.name}: flows`, () => h(FlowList, { flows: graph.flows, graph, active: null, onPick: noop }));
    }
  }
} finally {
  await server.close();
}
console.log(failures ? `\n${failures} failure(s)` : '\nall UI smoke checks passed');
process.exitCode = failures ? 1 : 0;
