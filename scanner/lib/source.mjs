// Read-only repository source built on `git` partial clones.
//
// Why git instead of the REST API: the unauthenticated REST API allows only 60 requests/hour, while the git
// protocol has no such limit. We clone with --filter=blob:none (history + trees only), then fetch just the
// blobs we want via sparse-checkout. Nothing from an analysed repository is ever executed, installed or modified,
// and clones live in a temp directory that is deleted afterwards.
//
// A token (GITHUB_TOKEN / GH_TOKEN / `gh auth token`) is only passed to git through environment variables
// (never argv, never logged, never written to output).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_FILE = 400_000;

function git(args, { cwd, env, input, timeout = 240_000 } = {}) {
  const r = spawnSync('git', args, { cwd, env, input, timeout, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout || '', err: (r.stderr || '').replace(/Authorization: [^\n]*/gi, 'Authorization: ***') };
}

export function gitEnv(token) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull };
  delete env.GITHUB_TOKEN;
  delete env.GH_TOKEN;
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${basic}`;
  }
  return env;
}

const escapeGlob = (p) => '/' + p.replace(/([\\*?[\]])/g, '\\$1').replace(/ $/, '\\ ');

/**
 * Open a repository for inspection.
 * @returns {{ok:true, sha, commitDate, subject, tree, tags, history, read(paths), close()} | {ok:false, error}}
 */
export function openRepo({ owner, name, token, depth = 200, workRoot }) {
  const env = gitEnv(token);
  const dir = fs.mkdtempSync(path.join(workRoot || os.tmpdir(), `atlas-${name.replace(/[^\w.-]/g, '_')}-`));
  const close = () => fs.rmSync(dir, { recursive: true, force: true });
  const url = `https://github.com/${owner}/${name}.git`;
  const c = git(['clone', '--quiet', '--depth', String(depth), '--filter=blob:none', '--no-checkout', '--no-tags', url, dir], { env });
  if (!c.ok) {
    close();
    return { ok: false, error: c.err.trim().split('\n').pop() || 'clone failed' };
  }
  const head = git(['log', '-1', '--format=%H%x1f%cI%x1f%s'], { cwd: dir, env });
  const empty = !head.ok || !head.out.trim();
  const [sha, commitDate, subject] = empty ? [null, null, null] : head.out.trim().split('\x1f');

  let tree = [];
  if (!empty) {
    const t = git(['ls-tree', '-r', '-l', '-z', 'HEAD'], { cwd: dir, env });
    for (const rec of t.out.split('\0')) {
      const m = /^(\d+) (\w+)\s+([0-9a-f]+)\s+(-|\d+)\t([\s\S]*)$/.exec(rec);
      if (m) tree.push({ mode: m[1], type: m[2], sha: m[3], size: m[4] === '-' ? 0 : Number(m[4]), path: m[5] });
    }
  }

  let history = { count: 0, first: null, last: null, authors: 0, truncated: false };
  if (!empty) {
    const h = git(['log', '--format=%cI%x1f%an'], { cwd: dir, env });
    const rows = h.out.trim().split('\n').filter(Boolean).map((l) => l.split('\x1f'));
    const shallow = git(['rev-parse', '--is-shallow-repository'], { cwd: dir, env }).out.trim() === 'true';
    history = { count: rows.length, last: rows[0]?.[0] || null, first: rows[rows.length - 1]?.[0] || null, authors: new Set(rows.map((r) => r[1])).size, truncated: shallow };
  }

  const tg = git(['ls-remote', '--tags', '--refs', 'origin'], { cwd: dir, env });
  const tags = tg.ok ? tg.out.trim().split('\n').filter(Boolean).map((l) => l.split('refs/tags/')[1]).filter(Boolean) : null;

  /**
   * Last `limit` commits with the files each touched, for the Recent view.
   * Read from the shallow clone, so it is bounded by `depth`.
   */
  function recent(limit = 15) {
    if (empty) return [];
    const r = git(['log', `-${limit}`, '--format=%x1e%H%x1f%cI%x1f%an%x1f%s', '--name-only'], { cwd: dir, env });
    if (!r.ok) return [];
    return r.out.split('\x1e').map((rec) => rec.trim()).filter(Boolean).map((rec) => {
      const [head, ...rest] = rec.split('\n');
      const [sha, date, author, subject] = head.split('\x1f');
      return { sha, date, author, subject, files: rest.map((l) => l.trim()).filter(Boolean) };
    });
  }

  /** Every commit in the inspected window: [{sha, date, subject}] (subjects only; no file lists, so merge commits are not under-counted here). */
  function commitLog() {
    if (empty) return [];
    const r = git(['log', '--format=%H%x1f%cI%x1f%s'], { cwd: dir, env });
    if (!r.ok) return [];
    return r.out.split('\n').filter(Boolean).map((l) => { const [sha, date, subject] = l.split('\x1f'); return { sha, date, subject: subject || '' }; });
  }

  const cache = new Map();
  const byPath = new Map(tree.map((t) => [t.path, t]));

  function read(paths) {
    const want = [...new Set(paths)].filter((p) => !cache.has(p) && byPath.has(p) && byPath.get(p).type === 'blob' && byPath.get(p).mode !== '120000' && byPath.get(p).size <= MAX_FILE && !/[\n\r\0]/.test(p));
    if (want.length) {
      git(['sparse-checkout', 'set', '--no-cone', '--stdin'], { cwd: dir, env, input: want.map(escapeGlob).join('\n') + '\n' });
      git(['-c', 'core.symlinks=false', 'checkout', '-q', 'HEAD'], { cwd: dir, env });
      for (const p of want) {
        const full = path.join(dir, p);
        try {
          const st = fs.lstatSync(full);
          if (!st.isFile()) continue;
          const buf = fs.readFileSync(full);
          if (buf.includes(0)) cache.set(p, null); // binary
          else cache.set(p, buf.toString('utf8'));
        } catch {
          /* not materialised; leave unknown */
        }
      }
    }
    const out = new Map();
    for (const p of paths) if (typeof cache.get(p) === 'string') out.set(p, cache.get(p));
    return out;
  }

  return { ok: true, sha, commitDate, subject, tree, tags, history, empty, read, recent, commitLog, close };
}
