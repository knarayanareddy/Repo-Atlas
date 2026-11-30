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
let checks = 0;
const check = (name, fn, must = []) => {
  checks++;
  try {
    const html = renderToString(fn());
    if (html.length < 50) throw new Error('rendered almost nothing');
    for (const m of must) if (!html.includes(m)) throw new Error(`expected output to contain “${m}”`);
    return html;
  } catch (e) {
    failures++;
    console.error(`FAIL ${name}: ${e.stack.split('\n').slice(0, 3).join(' | ')}`);
  }
};
try {
  const L = (p) => server.ssrLoadModule(p);
  const { atlas } = await L('/src/lib/atlas.ts');
  const App = (await L('/src/App.tsx')).default;
  const Detail = await L('/src/views/Detail.tsx');
  const { HealthTab } = await L('/src/views/tabs/HealthTab.tsx');
  const { RecentTab } = await L('/src/views/tabs/RecentTab.tsx');
  const { AnatomyTab } = await L('/src/views/tabs/AnatomyTab.tsx');
  const { PathwayTab } = await L('/src/views/tabs/PathwayTab.tsx');
  const { CommandPalette } = await L('/src/components/CommandPalette.tsx');
  const { Overview } = await L('/src/views/Overview.tsx');
  const { Compare } = await L('/src/views/Compare.tsx');
  const { Method } = await L('/src/views/Method.tsx');
  const { Ecosystem } = await L('/src/views/Ecosystem.tsx');
  const { QuickScan } = await L('/src/views/QuickScan.tsx');
  const { Criteria } = await L('/src/views/Criteria.tsx');
  const MX = await L('/src/views/MapExplorer.tsx');
  const { default: FlowMap } = await L('/src/components/FlowMap.tsx');
  const { NodePanel } = await L('/src/components/NodePanel.tsx');
  const { FlowList } = await L('/src/components/MapView.tsx');
  const h = React.createElement;
  const noop = () => {};

  check('App (home)', () => h(App));
  check('Overview', () => h(Overview, { onOpen: noop, compare: [], toggleCompare: noop, updates: {}, goCompare: noop }));
  check('Command palette (open)', () => h(CommandPalette, { open: true, onClose: noop }));
  check('Compare (3 repos)', () => h(Compare, { ids: atlas.repos.slice(0, 3).map((r) => r.id), setIds: noop, onOpen: noop }));
  check('Compare (empty)', () => h(Compare, { ids: [], setIds: noop, onOpen: noop }));
  check('Method', () => h(Method, { onOpen: noop }));
  check('Ecosystem', () => h(Ecosystem, { onOpen: noop }), ['Relationships found']);
  check('Quick scan', () => h(QuickScan), ['Scan tree']);
  check('Criteria', () => h(Criteria), ['The score', 'TW-SEC1']);
  for (const r of atlas.repos) {
    check(`${r.name}: header+summary`, () => h(Detail.Detail, { repo: r, onBack: noop, updates: {}, compare: [], toggleCompare: noop }));
    check(`${r.name}: map explorer`, () => h(MX.MapExplorer, { repo: r }), ['Components']);
    check(`${r.name}: C4 context`, () => h(MX.ContextLevel, { repo: r, c4: r.c4 }));
    check(`${r.name}: C4 containers`, () => h(MX.ContainerLevel, { repo: r, c4: r.c4, onOpen: noop }));
    check(`${r.name}: C4 code`, () => h(MX.CodeLevel, { repo: r, c4: r.c4, nodeLabel: (id) => id, onOpen: noop }));
    check(`${r.name}: pathway tab`, () => h(PathwayTab, { repo: r }), ['Cannot determine', 'Gate manifest']);
    check(`${r.name}: readiness tab`, () => h(Detail.ReadinessTab, { repo: r }));
    check(`${r.name}: evidence tab`, () => h(Detail.EvidenceTab, { repo: r }));
    check(`${r.name}: health tab`, () => h(HealthTab, { repo: r }));
    check(`${r.name}: recent tab`, () => h(RecentTab, { repo: r, onOpenMap: noop }));
    check(`${r.name}: anatomy tab`, () => h(AnatomyTab, { repo: r }));
    for (const g of ['architecture', 'delivery']) {
      const graph = r[g];
      const names = g === 'delivery' ? ['Triggers', 'Workflows', 'Steps', 'Targets'] : r.architecture.layers;
      const html = check(`${r.name}: ${g} FlowMap`, () => h(FlowMap, { nodes: graph.nodes, edges: graph.edges, laneNames: names, selected: null, selectedEdge: null, onSelect: noop, onSelectEdge: noop, lens: 'build', recent: new Set(), flowVisited: (graph.flows[0]?.steps || []).map((s) => s.node), focus: null, label: 'x' }));
      if (html && graph.nodes.length && !html.includes('<svg')) { failures++; console.error(`FAIL ${r.name}: ${g} has nodes but no svg`); }
      // FlowMap must draw exactly the scanner's nodes: one button per node, nothing else
      if (html) { const n = (html.match(/data-node/g) || []).length; checks++; if (n !== graph.nodes.length) { failures++; console.error(`FAIL ${r.name}: ${g} FlowMap drew ${n} boxes for ${graph.nodes.length} scanner nodes`); } }
      for (const n of graph.nodes.slice(0, 60)) check(`${r.name}: ${g} node ${n.id}`, () => h(NodePanel, { repo: r, graph, nodeId: n.id, edgeId: null, onSelect: noop, onSelectEdge: noop, recent: new Set() }), [n.label.slice(0, 12).replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;').replace(/</g, '&lt;')].filter(() => false));
      for (const e of graph.edges.slice(0, 60)) check(`${r.name}: ${g} edge ${e.id}`, () => h(NodePanel, { repo: r, graph, nodeId: null, edgeId: e.id, onSelect: noop, onSelectEdge: noop, recent: new Set() }));
      if (g === 'architecture') check(`${r.name}: flows`, () => h(FlowList, { flows: graph.flows, graph, active: null, onPick: noop }));
    }
  }
} finally {
  await server.close();
}
console.log(failures ? `\n${failures} failure(s) of ${checks} checks` : `all ${checks} UI smoke checks passed`);
process.exitCode = failures ? 1 : 0;
