// Builds the evidence-linked architecture map from static inspection.
// Rule of thumb: a node exists only if a file/dependency/URL proves it; an edge is
//   observed  -> an import / reference line was read in a source file,
//   inferred  -> derived by a stated heuristic (e.g. URL string matches a route), or
//   unknown   -> code references something we could not identify.
// We never add an edge just to make the map look complete.
import { posix as pp } from 'node:path';
import * as P from './parse.mjs';
import { serviceFor, STDLIB_PY, NODE_BUILTINS } from './catalog.mjs';
import { ref, humanize, groupBy, clip, plural } from './util.mjs';

const EXT_LANG = { '.ts': 'js', '.tsx': 'js', '.mts': 'js', '.cts': 'js', '.js': 'js', '.jsx': 'js', '.mjs': 'js', '.cjs': 'js', '.vue': 'js', '.svelte': 'js', '.py': 'py', '.rs': 'rs', '.go': 'go', '.kt': 'jvm', '.java': 'jvm' };
export const langOf = (p) => EXT_LANG[pp.extname(p).toLowerCase()] || null;

const ROLE_RULES = [
  ['ui', /^(components?|pages?|views?|screens?|ui|frontend|client|web|templates?|layouts?|widgets?|hud|renderer|scenes?|styles?|public|static|canvas|game|render|island|islands|dashboard)$/i],
  ['api', /^(api|routes?|router|controllers?|handlers?|endpoints?|server|backend|rest|graphql|rpc|http|webhooks?|gateway)$/i],
  ['data', /^(db|database|models?|schemas?|migrations?|store|stores|storage|repositor(y|ies)|dao|orm|prisma|entities|persistence|ledger|lexicon|datasets?|memory)$/i],
  ['cli', /^(cli|cmd|bin|commands?)$/i],
  ['integration', /^(clients?|providers?|adapters?|integrations?|connectors?|sdk|plugins?|drivers?)$/i],
  ['logic', /^(services?|core|lib|domain|engine|logic|pipelines?|agents?|workers?|jobs?|tasks?|ingest\w*|validators?|validation|utils?|helpers?|common|shared|hooks|state|systems?|orchestrat\w*|analy\w+|scan\w*|policy|policies|rules|evaluat\w+|verif\w+)$/i],
  ['config', /^(config|configs?|settings|scripts?|tools|infra|deploy|ops|fixtures?|examples?|samples?|demo|mocks?|seeds?)$/i],
];

const ROLE_LABEL = { ui: 'User interface', api: 'Request handlers', logic: 'Core logic', data: 'Data layer', cli: 'Command line', integration: 'Integrations', config: 'Support (scripts, config, samples)', unknown: 'Module (role unclear)' };
const ROLE_TEXT = {
  ui: 'The part people see and interact with: screens, widgets and styling.',
  api: 'Receives requests (from a browser, another service or a command) and decides what should happen next.',
  logic: 'Core logic: the code that does the real work between an entry point and the data.',
  data: 'Defines or reads/writes stored data (models, schemas, persistence).',
  cli: 'Command-line commands a person runs from a terminal.',
  integration: 'Adapters that talk to outside systems.',
  config: 'Scripts and configuration that support building, running or operating the project.',
  unknown: 'What this does is not obvious from names alone. Read the listed files to confirm.',
};
const LAYER = { entry: 0, ui: 1, api: 2, cli: 2, logic: 3, integration: 3, config: 3, unknown: 3, data: 4, datastore: 4, external: 5 };

/** Assign every source file to a component (directory-based). */
export function deriveComponents(paths) {
  const total = paths.length;
  const comp = new Map();
  function assign(files, prefix, depth) {
    const direct = [];
    const groups = new Map();
    for (const f of files) {
      const rest = prefix ? f.slice(prefix.length + 1) : f;
      const i = rest.indexOf('/');
      if (i < 0) direct.push(f);
      else {
        const seg = rest.slice(0, i);
        if (!groups.has(seg)) groups.set(seg, []);
        groups.get(seg).push(f);
      }
    }
    if (direct.length) for (const f of direct) comp.set(f, prefix ? prefix + '/(root)' : '(top-level)');
    for (const [seg, fs] of groups) {
      const p = prefix ? prefix + '/' + seg : seg;
      const sub = new Set(fs.map((f) => { const r = f.slice(p.length + 1); const j = r.indexOf('/'); return j < 0 ? '.' : r.slice(0, j); }));
      const hard = /^(src|source|sources|pkg|internal|packages|apps|libs|modules)$/.test(seg);
      const umbrella = sub.size >= 3 && fs.length > 0.5 * total && fs.length >= 8;
      if ((hard || umbrella) && depth < 4) assign(fs, p, depth + 1);
      else for (const f of fs) comp.set(f, p);
    }
  }
  assign(paths, '', 0);
  // A flat package would collapse into one box: split the biggest component into per-file parts.
  {
    const c0 = new Map();
    for (const k of comp.values()) c0.set(k, (c0.get(k) || 0) + 1);
    if (c0.size <= 3 && total >= 5) {
      const biggest = [...c0.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const members = [...comp.entries()].filter(([, k]) => k === biggest).map(([f]) => f);
      for (const f of members.slice(0, 12)) comp.set(f, f);
    }
  }
  // cap component count
  const counts = new Map();
  for (const k of comp.values()) counts.set(k, (counts.get(k) || 0) + 1);
  if (counts.size > 14) {
    const keep = new Set([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 13).map((e) => e[0]));
    for (const [f, k] of comp) if (!keep.has(k)) comp.set(f, '(other)');
  }
  return comp;
}

function roleOf(key, files, routeFiles) {
  const segs = key.split('/').filter((s) => s !== '(root)').map((s) => s.replace(/\.(tsx?|jsx?|mjs|cjs|py|rs|go|kt|java|vue|svelte)$/, ''));
  const last = segs[segs.length - 1] || '';
  for (const seg of [last, ...segs.slice(0, -1).reverse()]) {
    for (const [role, rx] of ROLE_RULES) if (rx.test(seg)) return { role, basis: `directory name “${seg}” follows the usual convention for ${ROLE_LABEL[role].toLowerCase()}`, confidence: seg === last ? 'medium' : 'low' };
  }
  if (files.some((f) => routeFiles.has(f))) return { role: 'api', basis: 'contains HTTP route definitions', confidence: 'medium' };
  const uiShare = files.filter((f) => /\.(tsx|jsx|vue|svelte)$/.test(f)).length / files.length;
  if (uiShare >= 0.6) return { role: 'ui', basis: `${Math.round(uiShare * 100)}% of its files are UI component files (.tsx/.jsx/.vue/.svelte)`, confidence: 'medium' };
  const names = files.map((f) => pp.basename(f)).join(' ');
  if (/(model|schema|database|\bdb\b|store|repo)/i.test(names) && files.length <= 8) return { role: 'data', basis: 'file names mention models/schema/db/store', confidence: 'low' };
  if (/(cli|command|__main__|main\.)/i.test(names)) return { role: 'cli', basis: 'file names mention cli/command/main', confidence: 'low' };
  return { role: 'unknown', basis: 'no naming convention matched', confidence: 'low' };
}

const PY_ALIAS = [
  [/^google\.generativeai/, 'google-generativeai'],
  [/^google\.genai/, 'google-genai'],
  [/^google\.cloud/, 'google-cloud-'],
  [/^slack_sdk/, 'slack_sdk'],
  [/^openai/, 'openai'],
  [/^anthropic/, 'anthropic'],
];

function npmName(spec) {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

export function buildGraph(ctx) {
  const { srcPaths, pathSet, contents, entries, deps, tree, goModule, routeFiles } = ctx;
  const nodes = new Map();
  const edges = new Map();
  const addEdge = (from, to, status, label, r, basis) => {
    if (!from || !to || from === to) return;
    const id = `${from}->${to}`;
    let e = edges.get(id);
    if (!e) edges.set(id, (e = { id, from, to, status, label, refs: [], count: 0, basis }));
    const rank = { observed: 3, inferred: 2, unknown: 1 };
    if (rank[status] > rank[e.status]) {
      e.status = status;
      e.basis = basis;
    }
    if (label && !e.label.split(' · ').includes(label)) e.label = e.label ? e.label + ' · ' + label : label;
    e.count++;
    if (r && e.refs.length < 5) e.refs.push(r);
  };

  // ---- components -------------------------------------------------------
  const codePaths = srcPaths.filter((p) => langOf(p));
  const compMap = deriveComponents(codePaths);
  const entryFiles = new Map(); // file -> entry id
  for (const e of entries) if (e.file) entryFiles.set(e.file, e.id);
  const compFiles = groupBy([...compMap.entries()], ([, k]) => k);
  const dropped = new Set();
  for (const [k, arr] of compFiles) if (arr.every(([f]) => entryFiles.has(f))) dropped.add(k);
  const compId = (k) => 'comp:' + k;
  const nodeOf = (file) => {
    const k = compMap.get(file);
    if (!k) return null;
    return dropped.has(k) ? 'entry:' + entryFiles.get(file) : compId(k);
  };

  // ---- read-file analysis -------------------------------------------------
  const readSrc = codePaths.filter((p) => contents.has(p));
  const pyIndex = new Map();
  for (const p of codePaths) {
    if (!p.endsWith('.py')) continue;
    const segs = p.slice(0, -3).split('/');
    if (segs[segs.length - 1] === '__init__') segs.pop();
    for (let i = 0; i < segs.length; i++) {
      const d = segs.slice(i).join('.');
      if (!pyIndex.has(d)) pyIndex.set(d, []);
      pyIndex.get(d).push(p);
    }
  }
  const resolveJs = (from, spec) => {
    let bases;
    if (spec.startsWith('.')) bases = [pp.normalize(pp.join(pp.dirname(from), spec))];
    else if (/^[@~]\//.test(spec)) bases = ['src/', 'app/', ''].map((r) => r + spec.slice(2));
    else return null;
    const exts = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte'];
    for (const b of bases) {
      const alt = b.replace(/\.(m?js|cjs)$/, '');
      for (const base of [b, alt]) for (const x of exts) {
        if (pathSet.has(base + x) && langOf(base + x)) return base + x;
        if (pathSet.has(base + '/index' + x) && langOf(base + '/index' + x)) return base + '/index' + x;
      }
    }
    return 'asset';
  };
  const resolvePy = (from, imp) => {
    if (imp.level) {
      let base = pp.dirname(from);
      for (let i = 1; i < imp.level; i++) base = pp.dirname(base);
      const rel = imp.mod.replace(/\./g, '/');
      for (const c of [pp.join(base, rel + '.py'), pp.join(base, rel, '__init__.py')]) if (pathSet.has(c)) return c;
      return null;
    }
    const segs = imp.mod.split('.');
    for (let n = segs.length; n >= 1; n--) {
      const hits = pyIndex.get(segs.slice(0, n).join('.'));
      if (hits && hits.length) return hits.find((h) => h.split('/')[0] === from.split('/')[0]) || [...hits].sort((a, b) => a.length - b.length)[0];
    }
    return null;
  };
  const resolveRs = (from, u) => {
    if (u.kind === 'mod') {
      const base = /(^|\/)(main|lib|mod)\.rs$/.test(from) ? pp.dirname(from) : from.replace(/\.rs$/, '');
      for (const c of [`${base}/${u.path}.rs`, `${base}/${u.path}/mod.rs`]) if (pathSet.has(c)) return c;
      return null;
    }
    const segs = u.path.split('::');
    if (segs[0] !== 'crate') return null;
    const i = from.lastIndexOf('src/');
    const root = i >= 0 ? from.slice(0, i + 4) : 'src/';
    for (let n = 2; n >= 1; n--) {
      const rel = segs.slice(1, 1 + n).join('/');
      for (const c of [`${root}${rel}.rs`, `${root}${rel}/mod.rs`]) if (pathSet.has(c)) return c;
    }
    return null;
  };

  const services = new Map(); // label -> {svc, refs:[], users:Set, declared}
  const touchService = (svc, r, user, declared) => {
    let s = services.get(svc.label);
    if (!s) services.set(svc.label, (s = { svc, refs: [], users: new Set(), declared: false, imported: false }));
    if (declared) s.declared = true;
    else s.imported = true;
    if (r && s.refs.length < 6) s.refs.push(r);
    if (user) s.users.add(user);
  };
  const localEdgeRefs = [];
  const addLocal = (from, toFile, r) => {
    const a = nodeOf(from);
    const b = nodeOf(toFile);
    if (a && b && a !== b) addEdge(a, b, 'observed', 'imports', r, 'import statement read in source');
  };
  const goDirFiles = groupBy(codePaths.filter((p) => p.endsWith('.go')), (p) => pp.dirname(p));
  for (const f of readSrc) {
    const text = contents.get(f);
    const lang = langOf(f);
    const me = nodeOf(f);
    if (lang === 'js') {
      for (const im of P.jsImports(text)) {
        const t = resolveJs(f, im.spec);
        if (t && t !== 'asset') addLocal(f, t, ref(f, im.line, 0, `imports ${im.spec}`));
        else if (!t && !im.spec.startsWith('.') && !im.spec.startsWith('node:') && !NODE_BUILTINS.has(im.spec.split('/')[0])) {
          const s = serviceFor(npmName(im.spec));
          if (s) touchService(s, ref(f, im.line, 0, `imports ${im.spec}`), me, false);
        }
      }
    } else if (lang === 'py') {
      for (const im of P.pyImports(text)) {
        const t = resolvePy(f, im);
        if (t) addLocal(f, t, ref(f, im.line, 0, `imports ${im.mod}`));
        else if (!im.level) {
          const top = im.mod.split('.')[0];
          let name = top.toLowerCase();
          for (const [rx, to] of PY_ALIAS) if (rx.test(im.mod)) name = to;
          if (name === 'sqlite3' || !STDLIB_PY.has(top)) {
            const s = serviceFor(name);
            if (s) touchService(s, ref(f, im.line, 0, `imports ${im.mod}`), me, false);
          }
        }
      }
    } else if (lang === 'rs') {
      for (const u of P.rustUses(text)) {
        const t = resolveRs(f, u);
        if (t) addLocal(f, t, ref(f, u.line, 0, u.kind === 'mod' ? `declares module ${u.path}` : `uses ${u.path}`));
        else if (u.kind === 'use') {
          const first = u.path.split('::')[0];
          if (!['crate', 'self', 'super', 'std', 'core', 'alloc'].includes(first)) {
            const s = serviceFor(first.replace(/_/g, '-'));
            if (s) touchService(s, ref(f, u.line, 0, `uses ${u.path}`), me, false);
          }
        }
      }
    } else if (lang === 'go') {
      for (const im of P.goImports(text)) {
        if (goModule && im.spec.startsWith(goModule + '/')) {
          const dir = im.spec.slice(goModule.length + 1);
          const target = (goDirFiles.get(dir) || [])[0];
          if (target) addLocal(f, target, ref(f, im.line, 0, `imports ${im.spec}`));
        } else {
          const s = serviceFor(im.spec) || serviceFor(im.spec.split('/').pop());
          if (s) touchService(s, ref(f, im.line, 0, `imports ${im.spec}`), me, false);
        }
      }
    } else if (lang === 'jvm') {
      for (const im of P.jvmImports(text)) {
        const rel = im.spec.replace(/\./g, '/');
        const t = codePaths.find((p) => p.endsWith(`/${rel}.kt`) || p.endsWith(`/${rel}.java`));
        if (t) addLocal(f, t, ref(f, im.line, 0, `imports ${im.spec}`));
      }
    }
  }

  // declared-but-not-imported services (manifest evidence only)
  for (const [name, d] of deps) {
    const s = serviceFor(name);
    if (s) touchService(s, ref(d.path, d.line, 0, `declares dependency ${name}`), null, true);
  }

  // ---- routes & client calls (inferred connections) -------------------------
  const endpoints = []; // {method,path,file,line}
  const calls = [];
  for (const f of readSrc) {
    const text = contents.get(f);
    for (const r of P.findRoutes(f, text)) endpoints.push({ ...r, file: f });
    for (const c of P.findClientCalls(text)) calls.push({ ...c, file: f });
  }
  for (const f of codePaths) if (!contents.has(f)) for (const r of P.findRoutes(f, '')) endpoints.push({ ...r, file: f });
  for (const c of calls) {
    const target = endpoints.find((e) => (e.method === 'ANY' || e.method === c.method) && P.routeMatches(c.path, e.path));
    if (target) {
      const a = nodeOf(c.file);
      const b = nodeOf(target.file);
      if (a && b && a !== b) addEdge(a, b, 'inferred', `${c.method} ${c.path}`, ref(c.file, c.line, 0, `calls ${c.method} ${c.path}; route declared at ${target.file}:${target.line}`), 'URL path in a client call matches a server route (string match; not verified at runtime)');
    }
  }

  // ---- other observed signals ---------------------------------------------
  const hostCounts = new Map();
  const SKIP_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|(.*\.)?example\.(com|org|net)|.*\.(invalid|test|local|localhost)|(www\.)?w3\.org|schema\.org|(www\.)?(github|npmjs)\.com|fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|img\.shields\.io|(www\.)?googletagmanager\.com|(.*\.)?(youtube|youtu)\.(com|be)|(.*\.)?wikipedia\.org|json-schema\.org|opensource\.org|(.*\.)?mozilla\.org|(.*\.)?creativecommons\.org|(.*\.)?apache\.org|tailwindcss\.com|reactjs\.org|react\.dev|vitejs\.dev|nodejs\.org|python\.org|docs\.python\.org|(.*\.)?readthedocs\.io|raw\.githubusercontent\.com|(.*\.)?googleusercontent\.com|picsum\.photos|images\.unsplash\.com|(.*\.)?openstreetmap\.org|(.*\.)?arxiv\.org|doi\.org|(.*\.)?europa\.eu)$/i;
  let browserStorage = null;
  const envs = new Map(); // name -> {refs, users}
  for (const f of readSrc) {
    if (/(^|\/)(tests?|__tests__)\//.test(f) || /\.(test|spec)\./.test(f)) continue;
    const text = contents.get(f);
    const ls = text.split('\n');
    ls.forEach((l, i) => {
      if (/^\s*(\/\/|#|\*|\/\*)/.test(l)) return;
      const m = /['"`](https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,}))(?::\d+)?[^'"`\s]*['"`]/i.exec(l);
      if (m && !SKIP_HOST.test(m[2]) && /(fetch|get|post|request|url|endpoint|api|base)/i.test(l)) {
        const h = m[2].toLowerCase();
        if (!hostCounts.has(h)) hostCounts.set(h, { refs: [], users: new Set() });
        const hc = hostCounts.get(h);
        if (hc.refs.length < 3) hc.refs.push(ref(f, i + 1, 0, `URL literal ${h}`));
        hc.users.add(nodeOf(f));
      }
      if (!browserStorage && /\b(localStorage|sessionStorage|indexedDB)\b/.test(l) && langOf(f) === 'js') browserStorage = { r: ref(f, i + 1, 0, 'uses browser storage'), users: new Set() };
      if (browserStorage && /\b(localStorage|sessionStorage|indexedDB)\b/.test(l)) browserStorage.users.add(nodeOf(f));
    });
    for (const e of P.envReads(text)) {
      if (!envs.has(e.name)) envs.set(e.name, { refs: [], users: new Set() });
      const ev = envs.get(e.name);
      if (ev.refs.length < 2) ev.refs.push(ref(f, e.line, 0, `reads ${e.name}`));
      ev.users.add(nodeOf(f));
    }
  }

  // ---- data files in tree ------------------------------------------------
  const dataNodes = [];
  const dbFiles = tree.filter((t) => t.type === 'blob' && /\.(db|sqlite3?)$/i.test(t.path) && !/node_modules/.test(t.path));
  const sqlFiles = tree.filter((t) => t.type === 'blob' && /\.sql$/i.test(t.path) && !/node_modules/.test(t.path));
  const dsDirs = groupBy(tree.filter((t) => t.type === 'blob' && /\.(csv|tsv|jsonl|ndjson|parquet)$/i.test(t.path) && !/node_modules/.test(t.path)), (t) => pp.dirname(t.path));
  const mentionIn = (needle) => {
    for (const f of readSrc) {
      const text = contents.get(f);
      const idx = text.indexOf(needle);
      if (idx >= 0) return { f, line: text.slice(0, idx).split('\n').length };
    }
    return null;
  };
  for (const d of dbFiles.slice(0, 3)) dataNodes.push({ id: 'data:file:' + d.path, label: `Database file: ${pp.basename(d.path)}`, files: [ref(d.path)], needle: pp.basename(d.path), what: `A committed ${pp.extname(d.path).slice(1)} database file (${Math.round(d.size / 1024)} KB).` });
  if (sqlFiles.length) dataNodes.push({ id: 'data:sql', label: `SQL files (${sqlFiles.length})`, files: sqlFiles.slice(0, 5).map((s) => ref(s.path)), needle: pp.basename(sqlFiles[0].path), what: `SQL files such as ${sqlFiles.slice(0, 3).map((s) => s.path).join(', ')}: schema or queries.` });
  for (const [dir, arr] of [...dsDirs.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 2)) {
    const bytes = arr.reduce((s, t) => s + t.size, 0);
    if (arr.length >= 2 || bytes > 500_000) dataNodes.push({ id: 'data:dir:' + dir, label: `Data files: ${dir === '.' ? 'repo root' : dir}`, files: arr.slice(0, 5).map((t) => ref(t.path)), needle: dir === '.' ? null : dir.split('/').pop() + '/', what: `${plural(arr.length, 'tabular/line-delimited data file')} (${(bytes / 1048576).toFixed(1)} MB) in ${dir}.` });
  }

  // ---- materialise nodes --------------------------------------------------
  const compInfo = [];
  for (const [k, arr] of compFiles) {
    if (dropped.has(k)) continue;
    const files = arr.map(([f]) => f).sort();
    const { role, basis, confidence } = roleOf(k, files, new Set(endpoints.map((e) => e.file)));
    const myEndpoints = endpoints.filter((e) => files.includes(e.file));
    // header doc from the best candidate file
    let doc = null;
    for (const f of [...files].sort((a, b) => (/__init__|index|main|mod\.rs|lib\.rs/.test(b) ? 1 : 0) - (/__init__|index|main|mod\.rs|lib\.rs/.test(a) ? 1 : 0))) {
      if (!contents.has(f)) continue;
      const d = P.headerDoc(f, contents.get(f));
      if (d) { doc = { ...d, file: f }; break; }
    }
    const display = k === '(top-level)' ? 'Top-level files' : k === '(other)' ? 'Other modules' : k.endsWith('/(root)') ? `${k.replace('/(root)', '')} (root files)` : k;
    const label = k === '(top-level)' ? 'Top-level files' : k === '(other)' ? 'Other modules' : humanize((k.split('/').filter((s) => s !== '(root)').pop() || k).replace(/\.(tsx?|jsx?|mjs|cjs|py|rs|go|kt|java|vue|svelte)$/, '')) + (k.endsWith('/(root)') ? ' (root)' : '');
    const sample = files.slice(0, 5).map((f) => pp.basename(f)).join(', ');
    const basisList = [
      { kind: 'observed', text: `${plural(files.length, 'source file')} under ${display}${files.length > 5 ? `, e.g. ${sample}` : `: ${sample}`}.`, confidence: 'high', refs: files.slice(0, 4).map((f) => ref(f)) },
      { kind: 'inferred', text: `Role “${ROLE_LABEL[role]}”: ${basis}.`, confidence, refs: [] },
    ];
    if (doc) basisList.push({ kind: 'observed', text: `A header comment in ${pp.basename(doc.file)} says: “${clip(doc.text, 220)}”`, confidence: 'high', refs: [ref(doc.file, doc.line)] });
    if (myEndpoints.length) basisList.push({ kind: 'observed', text: `Declares ${plural(myEndpoints.length, 'HTTP route')}: ${myEndpoints.slice(0, 4).map((e) => `${e.method} ${e.path}`).join(', ')}.`, confidence: 'high', refs: myEndpoints.slice(0, 4).map((e) => ref(e.file, e.line)) });
    const readCount = files.filter((f) => contents.has(f)).length;
    if (readCount < files.length) basisList.push({ kind: 'unknown', text: `Only ${readCount} of ${files.length} files were read, so outgoing connections from this part may be incomplete.`, confidence: 'high', refs: [] });
    nodes.set(compId(k), {
      id: compId(k), label, subtitle: ROLE_LABEL[role], kind: 'component', status: 'observed', role, roleConfidence: confidence, layer: LAYER[role],
      explanation: `${ROLE_TEXT[role]}${doc ? ` Its own header comment says: “${clip(doc.text, 160)}”.` : ''}`,
      basis: basisList, files: files.slice(0, 12).map((f) => ref(f)), fileCount: files.length, readCount,
      endpoints: myEndpoints.slice(0, 8).map((e) => ({ method: e.method, path: e.path, ref: ref(e.file, e.line) })),
    });
    compInfo.push(k);
  }

  // entries
  for (const e of entries) {
    const id = 'entry:' + e.id;
    nodes.set(id, {
      id, label: e.label, subtitle: e.subtitle, kind: 'entry', status: 'observed', layer: 0,
      explanation: e.explanation, basis: [{ kind: 'observed', text: e.basisText, confidence: 'high', refs: e.refs }], files: e.refs, fileCount: e.file ? 1 : 0, readCount: 0, role: 'entry', roleConfidence: 'high',
    });
    if (e.file) {
      const k = compMap.get(e.file);
      if (k && !dropped.has(k)) addEdge(id, compId(k), 'observed', 'runs', e.refs[0], 'entry point file belongs to this part');
    }
    if (e.inferTo) {
      const k = compMap.get(e.inferTo.file);
      const target = e.inferTo.nodeId || (k && (dropped.has(k) ? 'entry:' + entryFiles.get(e.inferTo.file) : compId(k)));
      if (target) addEdge(id, target, 'inferred', e.inferTo.label, e.refs[0], e.inferTo.basis);
    }
  }
  if (!entries.length && codePaths.length) {
    nodes.set('entry:none', { id: 'entry:none', label: 'Entry point: not identified', subtitle: 'unknown', kind: 'unknown', status: 'unknown', layer: 0, explanation: 'No package.json script, bin, console-script, main file, index.html or Dockerfile CMD pointing at a source file was found, so how this project is started is unknown.', basis: [{ kind: 'unknown', text: 'No recognised entry point in inspected files.', confidence: 'medium', refs: [] }], files: [], fileCount: 0, readCount: 0 });
  }

  // services & datastores
  for (const [label, s] of services) {
    const id = (s.svc.kind === 'datastore' ? 'data:' : 'svc:') + label;
    const imported = s.imported;
    nodes.set(id, {
      id, label, subtitle: s.svc.kind === 'datastore' ? 'Data store' : 'External service', kind: s.svc.kind, status: 'observed', layer: s.svc.kind === 'datastore' ? 4 : 5,
      explanation: `${s.svc.kind === 'datastore' ? 'Stores data in' : 'Talks to'} ${s.svc.what}.${imported ? '' : ' Declared as a dependency, but no import was found in the files we read, so how (or whether) it is used is unknown.'}`,
      basis: [{ kind: 'observed', text: imported ? `Source imports a client library for ${label}.` : `A manifest declares a dependency for ${label}.`, confidence: 'high', refs: s.refs }, ...(imported ? [] : [{ kind: 'unknown', text: 'No usage found in sampled source files.', confidence: 'medium', refs: [] }])],
      files: s.refs, fileCount: 0, readCount: 0,
    });
    for (const u of s.users) addEdge(u, id, imported ? 'observed' : 'inferred', s.svc.kind === 'datastore' ? 'reads/writes' : 'calls', s.refs[0], 'import of a client library');
  }
  for (const [host, h] of [...hostCounts.entries()].sort((a, b) => b[1].refs.length - a[1].refs.length).slice(0, 5)) {
    const id = 'svc:host:' + host;
    nodes.set(id, { id, label: host, subtitle: 'Web API (from URL)', kind: 'external', status: 'inferred', layer: 5, explanation: `A URL for ${host} appears in source. It is probably an outside web service the project calls, but we did not verify what it is used for.`, basis: [{ kind: 'observed', text: `URL literal for ${host} found in source.`, confidence: 'high', refs: h.refs }, { kind: 'inferred', text: 'Treated as an outbound call because it appears next to request-like code.', confidence: 'low', refs: [] }], files: h.refs, fileCount: 0, readCount: 0 });
    for (const u of h.users) addEdge(u, id, 'inferred', 'calls (URL)', h.refs[0], 'URL literal near request code');
  }
  if (browserStorage) {
    nodes.set('data:browser', { id: 'data:browser', label: 'Browser storage', subtitle: 'Data store', kind: 'datastore', status: 'observed', layer: 4, explanation: 'Saves data inside the visitor’s own browser (localStorage / sessionStorage / IndexedDB). Nothing is stored on a server by this alone.', basis: [{ kind: 'observed', text: 'Source uses a browser storage API.', confidence: 'high', refs: [browserStorage.r] }], files: [browserStorage.r], fileCount: 0, readCount: 0 });
    for (const u of browserStorage.users) addEdge(u, 'data:browser', 'observed', 'saves', browserStorage.r, 'browser storage API call');
  }
  for (const d of dataNodes) {
    nodes.set(d.id, { id: d.id, label: d.label, subtitle: 'Data store (file)', kind: 'datastore', status: 'observed', layer: 4, explanation: d.what, basis: [{ kind: 'observed', text: d.what, confidence: 'high', refs: d.files }], files: d.files, fileCount: d.files.length, readCount: 0 });
    const m = d.needle && d.needle.length >= 4 ? mentionIn(d.needle) : null;
    if (m) addEdge(nodeOf(m.f), d.id, 'observed', 'reads/writes', ref(m.f, m.line, 0, `mentions ${d.needle}`), 'source references this file/dir by name');
    else nodes.get(d.id).basis.push({ kind: 'unknown', text: 'No code reference to this file was found in the sampled sources, so which part uses it is unknown.', confidence: 'medium', refs: [] });
  }
  // unknown external dependencies from env vars
  const labels = [...nodes.values()].map((n) => n.label.toLowerCase());
  const unknownEnv = [...envs.entries()].filter(([n]) => /(DATABASE_URL|DB_URL|DB_HOST|REDIS_URL|MONGO\w*|\w+_API_KEY|\w+_SECRET|\w+_TOKEN|\w+_WEBHOOK\w*|\w+_ENDPOINT|\w+_BASE_URL|\w+_URL)$/.test(n)).filter(([n]) => {
    const prefix = n.split('_')[0].toLowerCase();
    return prefix.length < 3 || !labels.some((l) => l.replace(/[^a-z]/g, '').includes(prefix));
  });
  for (const [name, ev] of unknownEnv.slice(0, 3)) {
    const id = 'unk:env:' + name;
    nodes.set(id, { id, label: `Something behind ${name}`, subtitle: 'Unidentified dependency', kind: 'unknown', status: 'unknown', layer: 5, explanation: `Code reads the setting ${name}, which looks like a connection to an outside system, but which service it is can’t be told from the code we read.`, basis: [{ kind: 'observed', text: `Environment variable ${name} is read.`, confidence: 'high', refs: ev.refs }, { kind: 'unknown', text: 'Target service not identified.', confidence: 'high', refs: [] }], files: ev.refs, fileCount: 0, readCount: 0 });
    for (const u of ev.users) addEdge(u, id, 'unknown', 'reads setting', ev.refs[0], 'environment variable read; target unidentified');
  }

  // ---- finish edges: drop edges touching missing nodes -----------------------
  const edgeList = [...edges.values()].filter((e) => nodes.has(e.from) && nodes.has(e.to));
  for (const e of edgeList) {
    if (e.status === 'observed' && e.label === 'imports') e.label = e.count > 1 ? `imports (${e.count} places)` : 'imports';
  }
  // ---- flows ----------------------------------------------------------------
  const out = new Map();
  for (const e of edgeList) {
    if (!out.has(e.from)) out.set(e.from, []);
    out.get(e.from).push(e);
  }
  const flows = [];
  const entryNodes = [...nodes.values()].filter((n) => n.kind === 'entry');
  const seen = new Set();
  for (const en of entryNodes) {
    const paths = [];
    const dfs = (id, path, edgePath) => {
      const nexts = (out.get(id) || []).filter((e) => !path.includes(e.to) && e.status !== 'unknown');
      if (!nexts.length || path.length >= 7) {
        if (path.length >= 2) paths.push({ path: [...path], edges: [...edgePath] });
        return;
      }
      for (const e of nexts) dfs(e.to, [...path, e.to], [...edgePath, e]);
    };
    dfs(en.id, [en.id], []);
    paths.sort((a, b) => scorePath(b, nodes) - scorePath(a, nodes));
    let taken = 0;
    for (const p of paths) {
      const sig = p.path.join('>');
      const endNode = nodes.get(p.path[p.path.length - 1]);
      if (seen.has(sig) || taken >= 2) continue;
      if (flows.some((f) => f.steps[f.steps.length - 1].node === endNode.id && f.steps[0].node === en.id)) continue;
      seen.add(sig);
      taken++;
      const hasInferred = p.edges.some((e) => e.status === 'inferred');
      flows.push({
        id: 'flow:' + flows.length,
        title: `${nodes.get(p.path[0]).label} → ${endNode.label}`,
        summary: `Starts at “${nodes.get(p.path[0]).label}” and follows ${plural(p.edges.length, 'connection')} to “${endNode.label}”.`,
        confidence: hasInferred ? 'medium' : p.edges.length > 4 ? 'medium' : 'high',
        evidence: hasInferred ? 'mixed' : 'observed',
        steps: p.path.map((id, i) => ({ node: id, via: i === 0 ? null : p.edges[i - 1].id })),
        note: hasInferred ? 'Includes at least one inferred connection (dashed).' : 'Every hop is backed by an import/reference line.',
      });
    }
  }
  flows.splice(8);
  flows.forEach((f, i) => (f.id = 'flow:' + i));
  const layout = [...nodes.values()];
  return { nodes: layout, edges: edgeList, flows, endpoints, compCount: compInfo.length };
}

function scorePath(p, nodes) {
  const end = nodes.get(p.path[p.path.length - 1]);
  const terminal = end && (end.kind === 'datastore' || end.kind === 'external') ? 3 : 0;
  const obs = p.edges.filter((e) => e.status === 'observed').length;
  return terminal + p.path.length + obs * 0.1;
}
