// Small helpers shared by the scanner modules. Zero dependencies.

const nong = (re) => (re.global ? new RegExp(re.source, re.flags.replace('g', '')) : re);

export const lines = (text) => text.split(/\r?\n/);

/** 1-based line number of first line matching `re`, or 0. */
export function findLine(text, re) {
  const rx = nong(re);
  const ls = lines(text);
  for (let i = 0; i < ls.length; i++) if (rx.test(ls[i])) return i + 1;
  return 0;
}

/** All matching lines: [{line, text}] (max `max`). */
export function findLines(text, re, max = 50) {
  const rx = nong(re);
  const out = [];
  const ls = lines(text);
  for (let i = 0; i < ls.length && out.length < max; i++) if (rx.test(ls[i])) out.push({ line: i + 1, text: ls[i] });
  return out;
}

/** Evidence reference: a file, optionally with a 1-based line range. */
export function ref(path, start, end, note) {
  const r = { path };
  if (start) r.start = start;
  if (start && end && end > start) r.end = end;
  if (note) r.note = note;
  return r;
}

/**
 * A finding. kind: 'observed' (read directly from a file) | 'inferred' (derived by a stated rule)
 * | 'unknown' (could not be determined). confidence: 'high' | 'medium' | 'low'.
 */
export const F = (kind, text, confidence, refs = [], extra = {}) => ({ kind, text, confidence, refs, ...extra });

export const uniq = (arr) => [...new Set(arr)];
export const clip = (s, n = 200) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
export const humanize = (s) =>
  s
    .replace(/[_\-.]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

export function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** Redact the middle of a matched secret so values are never stored. */
export const redact = (s) => (s.length <= 8 ? '****' : s.slice(0, 4) + '…[redacted]');
