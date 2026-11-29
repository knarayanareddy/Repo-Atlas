#!/usr/bin/env python3
"""Repo Atlas scanner — deterministic, read-only GitHub inspection.

Reads ``selected.json`` (10 repos), inspects each via the GitHub REST API
(repo metadata, HEAD commit, recursive file tree, README, manifest), then
classifies:

  * project stage (spec only / scaffold / prototype / pilot-beta /
    deployed-in-use / archived / unknown) — separate from
  * engineering-readiness evidence (functionality, tests/CI, build-release-
    deploy, security/privacy, operations, documentation).

It also builds an evidence-linked workflow graph (nodes = entry / screens /
API / CLI / store / external) with every edge labelled ``observed`` or
``inferred`` and its reason, plus end-to-end candidate flows and an explicit
``unknowns`` list. Writes ``data.json`` for the static web app.

Rules are plain and auditable: no LLM, no paid API. Code in the analysed
repositories is never executed — only file paths and manifest/README text are
read over HTTPS.

Token handling: read from ``GITHUB_TOKEN``/``GH_TOKEN`` or ``gh auth token``.
Never written to ``data.json``, never printed.

Usage:
    python3 scanner.py                      # scan selected.json -> data.json
    python3 scanner.py --check              # validate data.json, no network
    python3 scanner.py --repo OWNER/NAME    # single-repo debug scan
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import subprocess
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = "https://api.github.com"
HERE = Path(__file__).resolve().parent
OUT = HERE / "data.json"
SELECTED_FILE = HERE / "selected.json"

CODE_EXTS = {".py", ".js", ".ts", ".tsx", ".jsx", ".go", ".rs", ".java", ".kt",
             ".rb", ".php", ".cs", ".swift", ".c", ".cpp", ".h", ".vue",
             ".svelte", ".sh", ".sql", ".mjs", ".cjs"}
MANIFESTS = ("package.json", "pyproject.toml", "Cargo.toml", "go.mod",
             "requirements.txt", "Gemfile", "composer.json", "pom.xml",
             "build.gradle")
ENTRY_HINTS = ("main.", "app.", "index.", "server.", "cli.", "manage.py",
               "src/main", "src/app", "src/index", "src/server", "cmd/",
               "__main__.py", "bin/")
STORE_HINTS = ("sqlite", "postgres", "prisma", "drizzle", "mongoose", "redis",
               "database", "migrations/", "schema.sql", ".db", ".sqlite",
               "db/schema", "models/")
EXTERNAL_DEPS = {
    "stripe": "Stripe (payments)", "openai": "OpenAI API", "anthropic": "Anthropic API",
    "sendgrid": "SendGrid (email)", "twilio": "Twilio (SMS/voice)",
    "supabase": "Supabase", "firebase": "Firebase", "prisma": "Prisma ORM",
    "drizzle": "Drizzle ORM", "langchain": "LangChain", "langgraph": "LangGraph",
    "fastapi": "FastAPI", "flask": "Flask", "express": "Express",
    "next": "Next.js", "react": "React", "three": "Three.js", "vite": "Vite",
    "playwright": "Playwright", "modal": "Modal (compute)",
    "discord": "Discord", "telegram": "Telegram", "whatsapp": "WhatsApp",
    "huggingface": "Hugging Face", "resend": "Resend (email)",
    "axios": "Axios (HTTP client)", "node-fetch": "node-fetch",
}
# README fenced-command verbs that count as a *documented* entry point.
CMD_RE = re.compile(
    r"^\s*(?:python3?|pip3?|node|npm|npx|pnpm|yarn|bun|cargo|go|make|uv|poetry|docker|docker-compose|./[\w./-]+)\s+\S",
    re.MULTILINE)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_token() -> str | None:
    """Token stays server-side: used only for Authorization headers."""
    for key in ("GITHUB_TOKEN", "GH_TOKEN"):
        v = os.environ.get(key, "").strip()
        if v:
            return v
    try:
        out = subprocess.run(["gh", "auth", "token"], capture_output=True,
                             text=True, timeout=10)
        if out.returncode == 0 and out.stdout.strip():
            return out.stdout.strip()
    except Exception:
        return None
    return None


class GitHub:
    def __init__(self, token: str | None):
        self.token = token

    def get(self, path: str):
        req = urllib.request.Request(API + path, headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "repo-atlas-scanner/1.1",
            "X-GitHub-Api-Version": "2022-11-28",
        })
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 422):
                return None
            raise
        except Exception:
            return None

    def get_text(self, owner: str, name: str, path: str, ref: str) -> str | None:
        data = self.get(f"/repos/{owner}/{name}/contents/{path}?ref={ref}")
        if not isinstance(data, dict) or data.get("encoding") != "base64":
            return None
        try:
            return base64.b64decode(data["content"]).decode("utf-8", errors="replace")
        except Exception:
            return None


def blob_url(owner: str, name: str, sha: str, path: str, line: int | None = None) -> str:
    u = f"https://github.com/{owner}/{name}/blob/{sha}/{path}"
    return f"{u}#L{line}" if line else u


def has_sub(paths_lower: list[str], *needles: str) -> list[str]:
    """Substring match over lowercased paths (a path *contains* a needle)."""
    hits = []
    for p in paths_lower:
        if any(n in p for n in needles):
            hits.append(p)
    return hits


# --------------------------------------------------------------- detectors
def detect_entry(paths: list[str], readme: str, manifest_text: str,
                 manifest_path: str | None) -> dict:
    """Entry evidence: conventional filename, manifest declaration, or a
    run command documented in the README that names a file in the tree."""
    lower = [p.lower() for p in paths]
    by_name = dict(zip(lower, paths))
    conv = [by_name[p] for p in has_sub(lower, *ENTRY_HINTS)
            if Path(by_name[p]).suffix.lower() in CODE_EXTS]
    declared: list[str] = []
    if manifest_path == "package.json" and manifest_text:
        try:
            pkg = json.loads(manifest_text)
        except Exception:
            pkg = {}
        scripts = pkg.get("scripts") or {}
        if isinstance(scripts, dict):
            declared += [f"package.json scripts.{k}: {v}"
                         for k, v in scripts.items() if k in ("start", "dev", "build", "serve")]
        if pkg.get("bin"):
            declared.append("package.json bin: " + json.dumps(pkg["bin"]))
    if manifest_path == "pyproject.toml" and manifest_text:
        if "[project.scripts]" in manifest_text:
            declared.append("pyproject.toml [project.scripts] declares console entry points")
    if manifest_path == "Cargo.toml" and manifest_text:
        if "[[bin]]" in manifest_text:
            declared.append("Cargo.toml [[bin]] declares binary entry point")
        if "src/main.rs" in lower:
            declared.append("Cargo default binary src/main.rs present")
    if manifest_path == "go.mod" and "cmd/" in "".join(lower):
        declared.append("go module with cmd/ package (conventional Go entry)")
    documented = []
    if readme:
        lines = readme.splitlines()
        for i, line in enumerate(lines, 1):
            m = CMD_RE.match(line)
            if not m:
                continue
            cmd = line.strip().strip("`")
            # Only count it when the command names a file that really exists.
            for tok in re.findall(r"[\w./-]+\.\w{1,5}", cmd):
                base = tok.split("/")[-1]
                for p in paths:
                    if p.lower().endswith(tok.lower()) or Path(p).name.lower() == base:
                        documented.append({"command": cmd, "readme_line": i,
                                           "script": p})
                        break
                if documented and documented[-1].get("readme_line") == i:
                    break
    kind = "observed" if (conv or declared or documented) else "unknown"
    files = conv[:6] or sorted({d["script"] for d in documented})[:6]
    reasons = []
    if conv:
        reasons.append(f"Conventional entry filename(s): {', '.join(conv[:3])}.")
    if declared:
        reasons.append("Manifest declares entry: " + declared[0])
    if documented:
        d = documented[0]
        reasons.append(f"README line {d['readme_line']} documents `{d['command']}` "
                       f"and {d['script']} exists in the tree.")
    if not reasons:
        reasons.append("No conventional entry filename, manifest declaration, or "
                       "documented run command found.")
    return {"kind": kind, "files": files, "declared": declared,
            "documented": documented[:6], "reasons": reasons}


def detect_screens(paths: list[str]) -> list[dict]:
    """Screens/routes a user can reach. Evidence = the route file itself."""
    out = []
    for p in sorted(paths):
        lp = p.lower()
        m = re.match(r"^(?:src/)?app/(.+?)/page\.(tsx|jsx)$", lp)
        if m:
            out.append({"route": "/" + m.group(1), "path": p, "framework": "Next.js App Router"})
            continue
        if lp in ("src/app/page.tsx", "app/page.tsx"):
            out.append({"route": "/", "path": p, "framework": "Next.js App Router"})
            continue
        m = re.match(r"^(?:src/)?pages/(.+?)\.(tsx|jsx|vue)$", lp)
        if m and "api/" not in lp:
            out.append({"route": "/" + m.group(1), "path": p, "framework": "file-based pages"})
    return out[:24]


def detect_api(paths: list[str], manifest_text: str) -> dict:
    lower = [p.lower() for p in paths]
    by_name = dict(zip(lower, paths))
    routes = [by_name[p] for p in has_sub(lower, "/api/", "routes", "route.ts",
                                          "handlers", "controllers", "endpoints")
              if Path(by_name[p]).suffix.lower() in CODE_EXTS]
    server_files = [by_name[p] for p in has_sub(lower, "server", "service",
                                                "worker", "api")
                    if Path(by_name[p]).suffix.lower() in CODE_EXTS]
    framework_words = [w for w in ("express", "fastify", "hono", "koa", "nestjs",
                                   "fastapi", "flask", "django", "axum", "actix",
                                   "next", "sveltekit", "remix")
                       if w in manifest_text.lower()]
    return {"routes": sorted(set(routes))[:24],
            "server_files": sorted(set(server_files))[:24],
            "frameworks": framework_words,
            "kind": "observed" if routes else ("inferred" if server_files or framework_words else "unknown")}


def detect_store(paths: list[str], manifest_text: str) -> dict:
    lower = [p.lower() for p in paths]
    by_name = dict(zip(lower, paths))
    hits = [by_name[p] for p in has_sub(lower, *STORE_HINTS)]
    kinds = []
    mt = manifest_text.lower()
    for k, label in (("prisma", "Prisma schema"), ("drizzle", "Drizzle ORM"),
                     ("sqlite", "SQLite file"), ("pg", "PostgreSQL client"),
                     ("psycopg", "PostgreSQL client"), ("redis", "Redis client"),
                     ("mongoose", "MongoDB")):
        if k in mt:
            kinds.append(label)
    if any(p.lower().endswith((".db", ".sqlite")) for p in paths):
        kinds.append("SQLite file in tree")
    if any("/migrations/" in p.lower() or p.lower().startswith("drizzle/") or p.lower().startswith("migrations/") for p in paths):
        kinds.append("DB migrations in tree")
    return {"files": sorted(set(hits))[:12], "kinds": sorted(set(kinds)),
            "kind": "observed" if hits else "unknown"}


def detect_cli(paths: list[str], manifest_text: str) -> dict:
    lower = [p.lower() for p in paths]
    by_name = dict(zip(lower, paths))
    files = [by_name[p] for p in has_sub(lower, "cli", "cmd/", "__main__.py", "bin/")
             if Path(by_name[p]).suffix.lower() in CODE_EXTS]
    mt = manifest_text.lower()
    words = [w for w in ("clap", "argparse", "click", "typer", "commander",
                         "yargs", "cobra") if w in mt]
    return {"files": sorted(set(files))[:8], "words": words,
            "kind": "observed" if (files and words) else ("inferred" if files or words else "unknown")}


def detect_tests_ci(paths: list[str]) -> dict:
    lower = [p.lower() for p in paths]
    by_name = dict(zip(lower, paths))
    tests = [by_name[p] for p in has_sub(lower, "test", "spec", "__tests__",
                                         "pytest", "conftest")]
    ci = [by_name[p] for p in paths if p.startswith(".github/workflows/")]
    return {"tests": sorted(tests)[:12], "ci": sorted(ci)[:12],
            "kind": "observed" if (tests or ci) else "unknown"}


def detect_deploy(paths: list[str]) -> dict:
    cfg = [p for p in paths if p in ("Dockerfile", "vercel.json", "netlify.toml",
                                     "fly.toml", "render.yaml", "railway.json",
                                     "docker-compose.yml", "docker-compose.yaml",
                                     "Procfile", "app.yaml", "wrangler.toml")]
    hosted = [p for p in paths if re.match(r"^\.github/workflows/.*deploy", p.lower())
              or "deploy" in Path(p).name.lower() and p.startswith(".github/")]
    return {"files": cfg + hosted, "kind": "observed" if (cfg or hosted) else "unknown"}


def classify_stage(s: dict) -> tuple[str, str, list[str]]:
    """Transparent rules. Returns (stage, confidence, reasons)."""
    reasons: list[str] = []
    desc = (s.get("description") or "").lower()
    if s.get("archived"):
        return "archived", "high", ["GitHub `archived` flag is true."]
    n_code = s["counts"]["code_files"]
    n_src = s["counts"]["source_files"]
    entry = s["entry"]["kind"]
    tc = s["tests_ci"]
    dep = s["deploy"]
    homepage = bool(s.get("homepage"))
    if n_code == 0:
        reasons.append("0 code files in tree — documentation/specification only.")
        return "spec only", "high", reasons
    if entry == "observed" and dep["kind"] == "observed" and (tc["ci"] or tc["tests"]) and homepage:
        reasons += ["Entry point evidenced.", "Deploy config present.",
                    "CI/tests present.", f"homepage set: {s.get('homepage')}"]
        return "deployed / in use", "medium", reasons
    if tc["ci"] or dep["kind"] == "observed":
        if tc["ci"] and tc["tests"]:
            reasons.append("CI workflows and test files both present.")
        elif tc["ci"]:
            reasons.append("CI workflow present; test files not found.")
        if dep["kind"] == "observed":
            reasons.append("Deploy/build config present.")
        reasons.append("Automated verification or deployment evidence implies more than a prototype.")
        return "pilot / beta", "medium", reasons
    if entry == "observed" and (s["manifest"] or n_src >= 5):
        reasons += s["entry"]["reasons"][:2]
        if s["manifest"]:
            reasons.append(f"Manifest present ({s['manifest']}).")
        else:
            reasons.append(f"{n_src} source files, no manifest.")
        reasons.append("No CI, test, or deploy evidence found.")
        return "prototype", "medium", reasons
    if n_src >= 5 or s["manifest"]:
        reasons.append("Source files exist but no evidenced entry point.")
        return "scaffold", "low", reasons
    reasons.append("Too little evidence to classify (few files, no entry).")
    return "unknown", "low", reasons


def readiness(s: dict) -> list[dict]:
    """Six evidence dimensions. present / partial / absent / unknown — never a
    single opaque score, and never a 'production-ready' certification."""
    def dim(name, status, evidence, note):
        return {"dimension": name, "status": status, "evidence": evidence, "note": note}
    ev = s["evidence_files"]
    out = []
    # 1 Functionality
    n_src = s["counts"]["source_files"]
    if s["entry"]["kind"] == "observed" and n_src >= 3:
        out.append(dim("Functionality", "present", [ev.get("entry"), *s["entry"]["files"][:3]],
                       "Entry point evidenced and %d source files present." % n_src))
    elif s["entry"]["kind"] == "observed":
        out.append(dim("Functionality", "partial", [ev.get("entry")],
                       "Entry point evidenced but only %d source files." % n_src))
    elif n_src >= 3:
        out.append(dim("Functionality", "partial", s["entry"]["files"][:3] or [ev.get("manifest")],
                       "%d source files present, but no evidenced entry point." % n_src))
    elif s["counts"]["code_files"] == 0:
        out.append(dim("Functionality", "absent", [], "No code files in tree — spec/docs only."))
    else:
        out.append(dim("Functionality", "unknown", [], "Could not establish from tree/manifest."))
    # 2 Tests / CI
    tc = s["tests_ci"]
    if tc["tests"] and tc["ci"]:
        out.append(dim("Tests / CI", "present", [ev.get("tests"), ev.get("ci")],
                       "%d test-ish files and %d CI workflow(s)." % (len(tc["tests"]), len(tc["ci"]))))
    elif tc["tests"]:
        out.append(dim("Tests / CI", "partial", [ev.get("tests")],
                       "%d test-ish files, but no CI workflow found." % len(tc["tests"])))
    elif tc["ci"]:
        out.append(dim("Tests / CI", "partial", [ev.get("ci")],
                       "CI workflow present, but no test files matched."))
    else:
        out.append(dim("Tests / CI", "absent", [], "No test files or CI workflows in tree."))
    # 3 Build / release / deploy
    if s["deploy"]["kind"] == "observed":
        out.append(dim("Build / release / deploy", "present", [ev.get("deploy")],
                       "Deploy config: " + ", ".join(s["deploy"]["files"][:3])))
    elif s["manifest"]:
        out.append(dim("Build / release / deploy", "partial", [ev.get("manifest")],
                       "Manifest present (%s); no deploy config found." % s["manifest"]))
    elif s["counts"]["code_files"] > 0:
        out.append(dim("Build / release / deploy", "absent", [], "No manifest or deploy config found."))
    else:
        out.append(dim("Build / release / deploy", "absent", [], "Spec-only repo: nothing to build."))
    # 4 Security / privacy
    sec_ev = [ev.get("security"), ev.get("license"), ev.get("env_example")]
    if "security" in ev:
        out.append(dim("Security / privacy", "partial", sec_ev,
                       "SECURITY.md present. A policy is not a security audit."))
    elif "env_example" in ev:
        out.append(dim("Security / privacy", "partial", sec_ev,
                       ".env.example present (secrets kept out of code); no security policy found."))
    elif "license" in ev:
        out.append(dim("Security / privacy", "partial", sec_ev,
                       "License only — no security-specific evidence found."))
    else:
        out.append(dim("Security / privacy", "absent", [],
                       "No SECURITY.md, license, or .env.example found."))
    # 5 Operations
    if tc["ci"] and s["deploy"]["kind"] == "observed":
        out.append(dim("Operations", "present", [ev.get("ci"), ev.get("deploy")],
                       "CI plus deploy config — signs of an operated service."))
    elif tc["ci"] or s["deploy"]["kind"] == "observed":
        out.append(dim("Operations", "partial", [ev.get("ci"), ev.get("deploy")],
                       "Only CI or only deploy evidence found."))
    else:
        out.append(dim("Operations", "absent", [], "No CI or deploy evidence found."))
    # 6 Documentation
    rl = s["counts"]["readme_lines"]
    if rl >= 50 and "docs" in ev:
        out.append(dim("Documentation", "present", [ev.get("readme"), ev.get("docs")],
                       "README %d lines plus a docs/ folder." % rl))
    elif rl >= 40:
        out.append(dim("Documentation", "present", [ev.get("readme")],
                       "README with %d lines; no docs/ folder." % rl))
    elif rl >= 10:
        out.append(dim("Documentation", "partial", [ev.get("readme")],
                       "README present but short (%d lines)." % rl))
    elif rl > 0:
        out.append(dim("Documentation", "partial", [ev.get("readme")],
                       "README is very short (%d lines)." % rl))
    else:
        out.append(dim("Documentation", "absent", [], "No README found."))
    return out


def build_graph(s: dict) -> dict:
    """Nodes/edges with a stated basis on every edge. Missing links are
    reported as unknowns rather than invented."""
    nodes, edges, unknowns = [], [], []
    ev = s["evidence_files"]
    sha = s["commit"]["sha"]

    def node(nid, label, kind, plain, files, basis, extra=None):
        links = [{"label": Path(f).name, "url": blob_url(s["owner"], s["name"], sha, f)}
                 for f in (files or [])[:6]] if sha else []
        nodes.append({"id": nid, "label": label, "kind": kind, "plain": plain,
                      "files": files or [], "links": links, "basis": basis,
                      "extra": extra or {}})

    def edge(a, b, label, kind, why):
        edges.append({"from": a, "to": b, "label": label, "kind": kind, "why": why})

    entry = s["entry"]
    screens = s["screens"]
    api = s["api"]
    store = s["store"]
    cli = s["cli"]
    externals = s["externals"]

    if entry["kind"] == "observed":
        node("entry", "Entry point", "entry",
             "Where the program starts — the file or command that kicks things off.",
             entry["files"], "observed", {"reasons": entry["reasons"]})
    else:
        node("entry", "Entry point", "entry",
             "Source files exist, but no entry point could be evidenced.",
             entry["files"], "unknown", {"reasons": entry["reasons"]})
        unknowns.append("No evidenced entry point (no conventional filename, manifest "
                        "declaration, or documented run command).")
    if screens:
        node("screens", "Screens / routes", "ui",
             "Pages a person can open. Each card links to the route file that renders it.",
             [x["path"] for x in screens], "observed",
             {"routes": [{"route": x["route"], "path": x["path"]} for x in screens],
              "framework": screens[0]["framework"]})
    elif api["routes"] or s["counts"]["source_files"]:
        node("screens", "Screens / UI", "ui",
             "No route files matched a known screen convention, so no screens are claimed.",
             [], "unknown")
        unknowns.append("No screen/route files matched known conventions (Next.js App Router, "
                        "file-based pages). UI may exist under a different structure.")
    if api["routes"] or api["server_files"]:
        node("api", "API / handlers", "api",
             "Server-side code that receives requests and does the work.",
             api["routes"] or api["server_files"], api["kind"],
             {"routes": api["routes"][:12], "frameworks": api["frameworks"]})
    else:
        unknowns.append("No API/handler files found. Either the project has no server side, "
                        "or it uses a structure this scanner does not match.")
    if cli["files"]:
        node("cli", "CLI", "cli", "Command-line interface — commands a person types.",
             cli["files"], cli["kind"], {"words": cli["words"]})
    if store["files"] or store["kinds"]:
        node("store", "Data store", "store",
             "Where data lives: database schema, migrations, or committed data files.",
             store["files"], store["kind"], {"kinds": store["kinds"]})
    else:
        unknowns.append("No data-store evidence found (no schema, migrations, DB file, or DB client).")
    for i, ext in enumerate(externals[:5]):
        node("ext%d" % i, ext["label"], "external",
             "Outside service or library the project depends on.", [], "inferred",
             {"why": "Referenced in %s. Call sites were not verified." % ext["where"]})

    # ---- edges, each with an explicit basis -------------------------------
    if entry["kind"] == "observed" and screens:
        edge("entry", "screens", "renders", "inferred",
             "Entry point and route files both exist. Which file renders which route is "
             "not traced (import-level parsing is out of scope).")
    if entry["kind"] == "observed" and api["routes"]:
        edge("entry", "api", "serves", "inferred",
             "Entry point and route files co-exist; the server wiring is not traced.")
    if entry["kind"] == "observed" and cli["files"]:
        edge("entry", "cli", "dispatches", "inferred",
             "Entry point and CLI files co-exist; argument dispatch is not traced.")
    if screens and (api["routes"] or api["server_files"]):
        edge("screens", "api", "requests", "inferred",
             "Screens and server handlers both exist. Request→endpoint matching "
             "(what Floorplan does with an LLM) is not performed here.")
    if (api["routes"] or api["server_files"]) and (store["files"] or store["kinds"]):
        edge("api", "store", "reads / writes", "inferred",
             "Handlers and a data store both exist; queries are not traced.")
    if cli["files"] and (store["files"] or store["kinds"]):
        edge("cli", "store", "reads / writes", "inferred",
             "CLI and a data store both exist; file/DB access is not traced.")
    if entry["kind"] == "observed" and (store["files"] or store["kinds"]) and not api["routes"]:
        edge("entry", "store", "reads / writes", "inferred",
             "Entry point and data store exist with no server layer between them.")
    if entry["kind"] == "observed" and not (api["routes"] or api["server_files"]) \
            and not (store["files"] or store["kinds"]) and not screens and externals:
        edge("entry", "ext0", "calls", "inferred",
             "Entry point and a declared dependency co-exist; call sites not verified.")
    for i, ext in enumerate(externals[:5]):
        src = "api" if (api["routes"] or api["server_files"]) else ("entry" if entry["kind"] == "observed" else None)
        if src:
            edge(src, "ext%d" % i, "calls", "inferred",
                 "Dependency '%s' appears in %s. No call site was verified." % (ext["key"], ext["where"]))
    if not edges:
        unknowns.append("No workflow connections could be evidenced from tree + manifest alone. "
                        "Nothing was invented to fill the map.")
    if s["counts"]["code_files"] == 0 and s.get("doc_files"):
        node("docs", "Specification documents", "doc",
             "This repository holds documents, not code. These are the files that exist.",
             s["doc_files"], "observed",
             {"note": "No workflow map is drawn: there is no code to trace."})
    return {"nodes": nodes, "edges": edges, "unknowns": unknowns}


def build_flows(graph: dict) -> list[dict]:
    """End-to-end candidate flows: walks from source nodes (entry/cli/screens)
    along the graph to sinks. Every step keeps its edge basis, so an inferred
    flow never looks observed."""
    edges = graph["edges"]
    if not edges:
        return []
    adj: dict[str, list[dict]] = {}
    for e in edges:
        adj.setdefault(e["from"], []).append(e)
    label = {n["id"]: n["label"] for n in graph["nodes"]}
    starts = [s for s in ("cli", "screens", "entry") if s in adj]
    flows, seen = [], set()

    def walk(node_id, trail, visited):
        if len(trail) > 6 or node_id in visited:
            return
        visited = visited | {node_id}
        outs = adj.get(node_id, [])
        if not outs or len(trail) >= 4:
            key = tuple(t["to"] for t in trail)
            if len(trail) >= 1 and key not in seen:
                seen.add(key)
                bases = {t["kind"] for t in trail}
                kind = "observed" if bases == {"observed"} else ("inferred" if "inferred" in bases else "mixed")
                flows.append({
                    "steps": [{"id": trail[0]["from"], "label": label.get(trail[0]["from"], trail[0]["from"])}]
                             + [{"id": t["to"], "label": label.get(t["to"], t["to"])} for t in trail],
                    "kinds": [t["kind"] for t in trail],
                    "kind": kind,
                    "why": trail[0]["why"],
                })
            return
        for e in outs:
            walk(e["to"], trail + [e], visited)

    for st in starts:
        for e in adj[st]:
            walk(e["to"], [e], {st})
    return flows[:8]


def scan_repo(gh: GitHub, owner: str, name: str, why: str, scan_date: str) -> dict:
    repo = gh.get(f"/repos/{owner}/{name}")
    if not isinstance(repo, dict):
        return {"owner": owner, "name": name, "error": "not_found_or_no_access",
                "why_selected": why, "scan_date": scan_date}
    branch = repo.get("default_branch") or "main"
    commits = gh.get(f"/repos/{owner}/{name}/commits?per_page=1&sha={branch}")
    sha = commit_date = None
    if isinstance(commits, list) and commits:
        sha = commits[0].get("sha")
        commit_date = (commits[0].get("commit") or {}).get("committer", {}).get("date")
    tree = gh.get(f"/repos/{owner}/{name}/git/trees/{branch}?recursive=1")
    paths, truncated = [], False
    if isinstance(tree, dict):
        truncated = bool(tree.get("truncated"))
        paths = [t["path"] for t in tree.get("tree", []) if t.get("type") == "blob"]
    readme = ""
    readme_path = next((p for p in paths if Path(p).name.lower() == "readme.md"
                        and "/" not in p), None)
    if readme_path:
        readme = gh.get_text(owner, name, readme_path, branch) or ""
    manifest_path = next((m for m in MANIFESTS if m in paths), None)
    manifest_text = gh.get_text(owner, name, manifest_path, branch) if manifest_path else ""
    manifest_text = manifest_text or ""

    entry = detect_entry(paths, readme, manifest_text, manifest_path)
    screens = detect_screens(paths)
    api = detect_api(paths, manifest_text)
    store = detect_store(paths, manifest_text)
    cli = detect_cli(paths, manifest_text)
    tests_ci = detect_tests_ci(paths)
    deploy = detect_deploy(paths)
    lower_paths = [p.lower() for p in paths]
    code_files = sum(1 for p in paths if Path(p).suffix.lower() in CODE_EXTS)
    source_files = sum(1 for p in paths if Path(p).suffix.lower() in CODE_EXTS
                       and "test" not in p.lower() and "node_modules" not in p)
    has_docs = any(p.startswith("docs/") for p in paths)

    # external dependencies: manifest keyword or a path mention
    externals = []
    mt = manifest_text.lower()
    for key, label in sorted(EXTERNAL_DEPS.items()):
        where = None
        if manifest_path and key in mt:
            where = manifest_path
        elif any("/%s" % key in p or "%s." % key in Path(p).name.lower() for p in lower_paths):
            where = "file paths"
        if where:
            externals.append({"key": key, "label": label, "where": where})

    ev: dict[str, str | None] = {}
    if sha:
        if manifest_path:
            ev["manifest"] = blob_url(owner, name, sha, manifest_path)
        if readme_path:
            ev["readme"] = blob_url(owner, name, sha, readme_path)
        for p in paths:
            lp = p.lower()
            if "entry" not in ev and p in entry["files"]:
                ev["entry"] = blob_url(owner, name, sha, p)
            if "tests" not in ev and p in tests_ci["tests"]:
                ev["tests"] = blob_url(owner, name, sha, p)
            if "ci" not in ev and p in tests_ci["ci"]:
                ev["ci"] = blob_url(owner, name, sha, p)
            if "deploy" not in ev and p in deploy["files"]:
                ev["deploy"] = blob_url(owner, name, sha, p)
            if "security" not in ev and lp == "security.md":
                ev["security"] = blob_url(owner, name, sha, p)
            if "license" not in ev and lp.startswith("license"):
                ev["license"] = blob_url(owner, name, sha, p)
            if "env_example" not in ev and lp == ".env.example":
                ev["env_example"] = blob_url(owner, name, sha, p)
            if "docs" not in ev and p.startswith("docs/"):
                ev["docs"] = blob_url(owner, name, sha, p)
            if "screens" not in ev and screens and p == screens[0]["path"]:
                ev["screens"] = blob_url(owner, name, sha, p)
            if "api" not in ev and api["routes"] and p == api["routes"][0]:
                ev["api"] = blob_url(owner, name, sha, p)
    ev = {k: v for k, v in ev.items() if v}

    s = {"owner": owner, "name": name, "counts": {
            "files_in_tree": len(paths), "code_files": code_files,
            "source_files": source_files, "readme_lines": len(readme.splitlines())},
         "archived": bool(repo.get("archived")), "description": repo.get("description"),
         "homepage": repo.get("homepage"), "manifest": manifest_path,
         "evidence_files": ev, "entry": entry, "tests_ci": tests_ci,
         "deploy": deploy, "commit": {"sha": sha},
         "screens": screens, "api": api, "store": store, "cli": cli,
         "externals": externals,
         "doc_files": [p for p in paths
                       if p.lower().endswith((".md", ".mdx", ".rst"))
                       and Path(p).parent.name not in ("node_modules",)][:12]}
    stage, confidence, stage_reasons = classify_stage(s)
    graph = build_graph(s)
    flows = build_flows(graph)

    summary = (repo.get("description") or "").strip()
    if readme:
        for line in readme.splitlines():
            t = line.strip().lstrip("#").strip()
            if len(t) > 30 and not t.startswith(("!", "[", "<")) and "http" not in t[:20]:
                summary = t[:300]
                break

    return {
        "owner": owner, "name": name, "full_name": repo.get("full_name"),
        "url": repo.get("html_url"), "description": repo.get("description"),
        "summary": summary, "why_selected": why, "language": repo.get("language"),
        "stars": repo.get("stargazers_count", 0), "forks": repo.get("forks_count", 0),
        "open_issues": repo.get("open_issues_count", 0),
        "archived": bool(repo.get("archived")), "fork": bool(repo.get("fork")),
        "private": bool(repo.get("private")), "homepage": repo.get("homepage"),
        "topics": repo.get("topics") or [], "size_kb": repo.get("size"),
        "default_branch": branch, "pushed_at": repo.get("pushed_at"),
        "created_at": repo.get("created_at"), "updated_at": repo.get("updated_at"),
        "commit": {"sha": sha, "date": commit_date, "branch": branch},
        "commit_url": blob_url(owner, name, sha, "") if sha else None,
        "scan_date": scan_date, "tree_truncated": truncated,
        "counts": s["counts"], "stage": stage, "confidence": confidence,
        "stage_reasons": stage_reasons, "readiness": readiness(s),
        "graph": graph, "flows": flows, "screens": screens,
        "entry": entry, "tests_ci": tests_ci, "deploy": deploy,
        "api": api, "store": store, "cli": cli, "externals": externals,
        "evidence_files": ev, "manifest": manifest_path,
        "tree_sample": paths[:150],
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="validate data.json, no network")
    ap.add_argument("--repo", help="scan a single OWNER/NAME (debug)")
    ap.add_argument("--selected", default=str(SELECTED_FILE))
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()

    out = Path(args.out)
    if args.check:
        if not out.exists():
            print("data.json missing — run: python3 scanner.py", file=sys.stderr)
            return 1
        data = json.loads(out.read_text())
        assert isinstance(data.get("repos"), list) and data["repos"], "no repos"
        assert data.get("scan_date"), "no scan_date"
        for r in data["repos"]:
            if "error" in r:
                continue
            for k in ("stage", "confidence", "readiness", "graph", "flows",
                      "commit", "evidence_files", "scan_date"):
                assert k in r, f"{r.get('name')} missing {k}"
            assert len(r["readiness"]) == 6, f"{r['name']} readiness != 6 dims"
            assert r["stage"] in ("spec only", "scaffold", "prototype",
                                  "pilot / beta", "deployed / in use",
                                  "archived", "unknown"), r["stage"]
            for e in r["graph"]["edges"]:
                assert e["kind"] in ("observed", "inferred") and e["why"], e
            for n in r["graph"]["nodes"]:
                assert n["basis"] in ("observed", "inferred", "unknown"), n
        errs = [r["name"] for r in data["repos"] if "error" in r]
        print(f"OK: {len(data['repos'])} repos validated "
              f"({len(errs)} inaccessible: {', '.join(errs) or 'none'})")
        return 0

    sel_path = Path(args.selected)
    if not sel_path.exists():
        print(f"selected list missing: {sel_path}", file=sys.stderr)
        return 1
    selected = json.loads(sel_path.read_text())
    if args.repo:
        o, _, n = args.repo.partition("/")
        selected = [{"owner": o, "name": n, "why": "single-repo debug scan"}]
    gh = GitHub(get_token())
    scan_date = now_iso()
    repos = [scan_repo(gh, x["owner"], x["name"], x.get("why", ""), scan_date)
             for x in selected]
    payload = {
        "app": "Repo Atlas",
        "owner": "knarayanareddy",
        "profile_url": "https://github.com/knarayanareddy?tab=repositories",
        "scan_date": scan_date,
        "generated_by": "repo-atlas/scanner.py v1.1 — deterministic, read-only, no LLM",
        "method": ("GitHub REST API only: repo metadata, HEAD commit, recursive file tree, "
                   "README text and one manifest per repo. Analysed code is never executed "
                   "and its contents are never sent to any external service."),
        "floorplan_note": ("Floorplan (haydenschmitty/floorplan, MIT) was inspected. It is a "
                           "Claude Code / Codex plugin: its map is drawn by an LLM, so it needs "
                           "an AI session per repo and no headless API. Not reused as a "
                           "dependency. Its ideas are adopted — plain-English nodes, zoomable "
                           "map, screens, flows, health evidence — implemented here with "
                           "auditable deterministic rules instead of model output."),
        "evidence_legend": {
            "observed": "Directly seen in the repository (file exists, flag set, text present).",
            "inferred": "Reasonable inference from co-existing evidence; not traced through code.",
            "unknown": "No evidence found. Absence of evidence is reported, never assumed absence.",
        },
        "repos": repos,
    }
    out.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    ok = sum(1 for r in repos if "error" not in r)
    print(f"Wrote {out} — {ok}/{len(repos)} repos scanned at {scan_date}")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
