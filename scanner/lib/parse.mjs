// Language-aware but intentionally shallow parsers (regex based). Nothing here executes analysed code.
import { lines } from './util.mjs';

/** JS/TS imports: [{spec, line}] */
export function jsImports(text) {
  const out = [];
  const ls = lines(text);
  const rx = [
    /(?:^|[;\s])(?:import|export)\s+(?:type\s+)?[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/,
    /^\s*import\s*['"]([^'"]+)['"]/,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/,
    /^\s*\}\s*from\s*['"]([^'"]+)['"]/,
  ];
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (/^\s*(\/\/|\*|\/\*)/.test(l)) continue;
    for (const r of rx) {
      const m = r.exec(l);
      if (m) {
        out.push({ spec: m[1], line: i + 1 });
        break;
      }
    }
  }
  return out;
}

/** Python imports: [{mod, level, line}] where level = number of leading dots. */
export function pyImports(text) {
  const out = [];
  const ls = lines(text);
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    let m = /^\s*from\s+(\.*)([\w.]*)\s+import\s+(.+)/.exec(l);
    if (m) {
      const level = m[1].length;
      if (level && !m[2]) {
        // "from . import a, b" -> modules a, b relative
        for (const name of m[3].replace(/[()]/g, '').split(',')) {
          const n = name.trim().split(/\s+as\s+/)[0];
          if (/^\w+$/.test(n)) out.push({ mod: n, level, line: i + 1 });
        }
      } else out.push({ mod: m[2], level, line: i + 1 });
      continue;
    }
    m = /^\s*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)\s*(#.*)?$/.exec(l);
    if (m) for (const part of m[1].split(',')) out.push({ mod: part.trim().split(/\s+as\s+/)[0], level: 0, line: i + 1 });
  }
  return out;
}

/** Rust: `mod x;` and `use a::b::c` -> [{kind:'mod'|'use', path, line}] */
export function rustUses(text) {
  const out = [];
  lines(text).forEach((l, i) => {
    let m = /^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+(\w+)\s*;/.exec(l);
    if (m) return out.push({ kind: 'mod', path: m[1], line: i + 1 });
    m = /^\s*(?:pub(?:\([^)]*\))?\s+)?use\s+([\w:]+)/.exec(l);
    if (m) out.push({ kind: 'use', path: m[1], line: i + 1 });
  });
  return out;
}

/** Go imports: [{spec, line}] */
export function goImports(text) {
  const out = [];
  const ls = lines(text);
  let inBlock = false;
  ls.forEach((l, i) => {
    if (/^\s*import\s*\(/.test(l)) return void (inBlock = true);
    if (inBlock && /^\s*\)/.test(l)) return void (inBlock = false);
    let m;
    if (inBlock && (m = /^\s*(?:[\w.]+\s+)?"([^"]+)"/.exec(l))) out.push({ spec: m[1], line: i + 1 });
    else if ((m = /^\s*import\s+(?:[\w.]+\s+)?"([^"]+)"/.exec(l))) out.push({ spec: m[1], line: i + 1 });
  });
  return out;
}

/** Kotlin / Java imports */
export function jvmImports(text) {
  const out = [];
  lines(text).forEach((l, i) => {
    const m = /^\s*import\s+([\w.]+)/.exec(l);
    if (m) out.push({ spec: m[1], line: i + 1 });
  });
  return out;
}

/** HTTP route definitions in server code -> [{method, path, line}] */
export function findRoutes(path, text) {
  const out = [];
  const ls = lines(text);
  const rxs = [
    // express / koa-router / hono / fastify
    /\b(?:app|router|server|api|routes|r|fastify|hono)\.(get|post|put|delete|patch|all)\(\s*['"`](\/[^'"`]*)['"`]/i,
    // FastAPI / Flask
    /@\s*\w+\.(get|post|put|delete|patch)\(\s*['"](\/[^'"]*)['"]/i,
    /@\s*\w+\.route\(\s*['"](\/[^'"]*)['"](?:[^)]*methods\s*=\s*\[\s*['"](\w+)['"])?/i,
    // Go net/http, gin, echo, chi
    /\b(?:http\.HandleFunc|mux\.HandleFunc|r\.(?:GET|POST|PUT|DELETE|Get|Post|Put|Delete))\(\s*"(\/[^"]*)"/,
    // Rust axum / actix
    /\.route\(\s*"(\/[^"]*)"\s*,\s*(get|post|put|delete|patch)/i,
  ];
  ls.forEach((l, i) => {
    if (/^\s*(\/\/|#)/.test(l)) return;
    let m;
    if ((m = rxs[0].exec(l))) return out.push({ method: m[1].toUpperCase(), path: m[2], line: i + 1 });
    if ((m = rxs[1].exec(l))) return out.push({ method: m[1].toUpperCase(), path: m[2], line: i + 1 });
    if ((m = rxs[2].exec(l))) return out.push({ method: (m[2] || 'GET').toUpperCase(), path: m[1], line: i + 1 });
    if ((m = rxs[3].exec(l))) return out.push({ method: 'ANY', path: m[1], line: i + 1 });
    if ((m = rxs[4].exec(l))) return out.push({ method: m[2].toUpperCase(), path: m[1], line: i + 1 });
  });
  // Next.js file routes
  let m = /(?:^|\/)app\/(.*)\/route\.(?:ts|js)$/.exec(path) || /(?:^|\/)pages\/api\/(.*)\.(?:ts|js)$/.exec(path);
  if (m) out.push({ method: 'ANY', path: '/' + (path.includes('pages/api') ? 'api/' : '') + m[1].replace(/\/index$/, ''), line: 1, fileRoute: true });
  return out;
}

/** Client-side HTTP calls to relative / localhost paths -> [{method, path, line}] */
export function findClientCalls(text) {
  const out = [];
  lines(text).forEach((l, i) => {
    if (/^\s*(\/\/|#|\*)/.test(l)) return;
    let m = /\b(?:fetch|axios\.(get|post|put|delete|patch)|axios|\$http\.(?:get|post)|requests\.(get|post|put|delete|patch)|httpx\.(get|post|put|delete|patch))\(\s*[`'"](?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)?(\/[^`'"?]*)/.exec(l);
    if (m) {
      const method = (m[1] || m[2] || m[3] || (/method:\s*['"](\w+)['"]/.exec(l) || [])[1] || 'GET').toUpperCase();
      out.push({ method, path: m[4] || m[0].match(/(\/[^`'"?]*)$/)?.[1] || '/', line: i + 1 });
    }
  });
  return out;
}

export const normRoute = (p) =>
  p
    .replace(/\$\{[^}]*\}/g, ':p')
    .replace(/\{[^}]*\}/g, ':p')
    .replace(/\[[^\]]+\]/g, ':p')
    .replace(/\/+$/, '') || '/';

export function routeMatches(callPath, routePath) {
  const a = normRoute(callPath).split('/');
  const b = normRoute(routePath).split('/');
  if (a.length !== b.length) return false;
  if (a.length <= 2 && a.join('/') === '/') return false; // never match bare "/"
  return a.every((seg, i) => seg === b[i] || seg.startsWith(':') || b[i].startsWith(':') || seg.includes(':p') || b[i].includes(':p'));
}

/** Environment variable reads -> [{name, line}] */
export function envReads(text) {
  const out = [];
  lines(text).forEach((l, i) => {
    const rxs = [/process\.env\.([A-Z][A-Z0-9_]+)/g, /import\.meta\.env\.([A-Z][A-Z0-9_]+)/g, /os\.environ(?:\.get)?[\[(]\s*['"]([A-Z][A-Z0-9_]+)['"]/g, /os\.getenv\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g, /env::var\(\s*"([A-Z][A-Z0-9_]+)"/g, /os\.Getenv\(\s*"([A-Z][A-Z0-9_]+)"/g];
    for (const rx of rxs) {
      let m;
      while ((m = rx.exec(l))) out.push({ name: m[1], line: i + 1 });
    }
  });
  return out;
}

export const PLACEHOLDER_RX = /\b(TODO|FIXME|XXX|HACK)\b|NotImplementedError|unimplemented!\(|todo!\(|not implemented|throw new Error\(\s*['"`]not (?:yet )?implemented/i;

/** Secret-looking strings: returns [{line, type}] and never the value. */
const SECRET_RXS = [
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['OpenAI-style secret key', /\bsk-[A-Za-z0-9_-]{32,}\b/],
  ['Stripe live key', /\b[sr]k_live_[A-Za-z0-9]{16,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
];
export function secretHits(text) {
  const out = [];
  lines(text).forEach((l, i) => {
    for (const [type, rx] of SECRET_RXS) if (rx.test(l)) out.push({ line: i + 1, type });
  });
  return out;
}

/** Leading header comment / docstring of a source file: {text, line} | null */
export function headerDoc(path, text) {
  const ls = lines(text).slice(0, 40);
  if (/\.py$/.test(path)) {
    const joined = ls.join('\n');
    const m = /^(?:#!.*\n)?(?:#.*\n)*\s*(?:"""|''')([\s\S]*?)(?:"""|''')/.exec(joined);
    if (m) {
      const before = joined.slice(0, joined.indexOf(m[1]));
      const first = m[1].trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
      if (first.length > 15) return { text: first, line: before.split('\n').length };
    }
    return null;
  }
  let i = 0;
  while (i < ls.length && (/^\s*$/.test(ls[i]) || /^\s*(#!|['"]use strict['"])/.test(ls[i]))) i++;
  const buf = [];
  const start = i + 1;
  if (/^\s*\/\*\*?/.test(ls[i] || '')) {
    for (; i < ls.length; i++) {
      buf.push(ls[i].replace(/^\s*(\/\*+|\*+\/?|\*\/)\s?/, '').replace(/\*\/\s*$/, ''));
      if (/\*\//.test(ls[i])) break;
    }
  } else if (/^\s*(\/\/!?|\/\/\/)/.test(ls[i] || '')) {
    for (; i < ls.length && /^\s*\/\//.test(ls[i]); i++) buf.push(ls[i].replace(/^\s*\/\/[!/]?\s?/, ''));
  } else return null;
  const text2 = buf.join(' ').replace(/\s+/g, ' ').trim();
  if (text2.length < 15 || /^(copyright|licensed|spdx)/i.test(text2)) return null;
  return { text: text2, line: start };
}

/** Prose lines of a markdown file (outside code fences, tables, trees, indented code): [{line, text}] */
export function proseLines(text) {
  const out = [];
  let fence = false;
  lines(text).forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence || /^\s*\|/.test(l) || /[│├└]|──/.test(l) || /^( {4}|\t)/.test(l) || /^\s*[$>]\s/.test(l) || /\$[^$]+\$/.test(l)) return;
    if (l.trim()) out.push({ line: i + 1, text: l });
  });
  return out;
}

/** Parse README / markdown: title, intro, headings, links. */
export function parseMarkdown(text) {
  const ls = lines(text);
  const headings = [];
  let inFence = false;
  ls.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) inFence = !inFence;
    if (inFence) return;
    const m = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(l);
    if (m) headings.push({ level: m[1].length, text: m[2].replace(/[*_`[\]]/g, '').replace(/\(.*?\)/g, '').trim(), line: i + 1 });
  });
  // title: first h1 or html h1
  let title = headings.find((h) => h.level === 1);
  // intro: first paragraph of prose (skip badges, html, tables, images, headings, blockquote-only badges)
  let intro = null;
  inFence = false;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (/^\s*(```|~~~)/.test(l)) inFence = !inFence;
    if (inFence) continue;
    const t = l.trim();
    if (!t || /^#{1,6}\s/.test(t) || /^<[^>]*>?/.test(t) || /^!?\[!?\[|^!\[|^\|/.test(t) || /^[-*_=]{3,}$/.test(t) || /^\[!\[/.test(t) || /^<!--/.test(t)) continue;
    if (/^\[[^\]]*\]\([^)]*\)(\s*[·|]\s*\[[^\]]*\]\([^)]*\))*\s*$/.test(t)) continue; // link bars
    let end = i;
    const buf = [t];
    while (end + 1 < ls.length && ls[end + 1].trim() && !/^#{1,6}\s|^\s*(```|~~~)|^\|/.test(ls[end + 1])) buf.push(ls[++end].trim());
    intro = { text: buf.join(' ').replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim(), start: i + 1, end: end + 1 };
    break;
  }
  const links = [];
  ls.forEach((l, i) => {
    const rx = /\[[^\]]*\]\(([^)\s]+)\)/g;
    let m;
    while ((m = rx.exec(l))) links.push({ href: m[1], line: i + 1 });
  });
  return { title: title ? title.text : null, titleLine: title ? title.line : 0, intro, headings, links, lineCount: ls.length };
}
