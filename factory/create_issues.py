#!/usr/bin/env python3
"""Create GitHub issues for the factory from a JSON file (factory/issues.json).

  python3 factory/create_issues.py factory/issues.json [--label factory] [--dry-run]

Idempotent: an issue whose key marker already exists is skipped. Issues are created in file order,
so dependencies come first. `depends_on` lists keys; they become "Depends on: #n" lines that
factory/run.py uses to hold an issue back until its dependencies are closed. `milestone` becomes a
label (p1 … p5, the phases in docs/tickets.md). Needs `gh` logged in; the repo comes from GH_REPO (factory/.env).
"""
import argparse, json, os, subprocess
from pathlib import Path

MARK = "<!-- poc-factory-key: "
MILESTONE_COLORS = {"p1": "0e8a16", "p2": "1d76db", "p3": "5319e7", "p4": "b60205", "p5": "d93f0b"}


def gh(*a):
    return subprocess.run(["gh", *a], check=True, text=True, capture_output=True).stdout


def load_env():
    env = Path(__file__).resolve().parent / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def body(i, numbers):
    parts = [f"**Ticket:** {i['key'].upper()} · **Area:** {i.get('area', 'all')} · **Phase:** {i['milestone']}",
             f"## What\n{i['what']}"]
    if i.get("why"):
        parts.append(f"## Why\n{i['why']}")
    if i.get("notes"):
        parts.append("## Notes\n" + "\n".join(f"- {x}" for x in i["notes"]))
    parts.append("## Acceptance\n" + "\n".join(f"- [ ] {x}" for x in i["acceptance"]))
    if i.get("depends_on"):
        refs = [f"#{numbers[k]}" if k in numbers else f"`{k}` (not created yet)"
                for k in i["depends_on"]]
        parts.append("Depends on: " + ", ".join(refs))
    parts.append("Rules: `AGENTS.md` (including \"Applies to every ticket\"). Spec: `docs/spec.md`. "
                 "Checks: `factory/check.sh`.")
    parts.append(f"{MARK}{i['key']} -->")
    return "\n\n".join(parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--label", default="factory")
    ap.add_argument("--dry-run", action="store_true", help="print the issue bodies, create nothing")
    a = ap.parse_args()
    load_env()
    items = json.load(open(a.file))
    keys = [i["key"] for i in items]
    assert len(keys) == len(set(keys)), "duplicate keys"
    for i in items:
        for d in i.get("depends_on", []):
            assert keys.index(d) < keys.index(i["key"]), f"{i['key']} depends on later {d}"
    if a.dry_run:
        fake = {k: n for n, k in enumerate(keys, start=1)}
        for i in items:
            print(f"--- #{fake[i['key']]} [{i['milestone']}] {i['title']}\n{body(i, fake)}\n")
        return
    if not os.environ.get("GH_REPO"):
        raise SystemExit("Set GH_REPO in factory/.env")
    subprocess.run(["gh", "label", "create", a.label, "--color", "1d76db"], capture_output=True)
    for m, color in MILESTONE_COLORS.items():
        subprocess.run(["gh", "label", "create", m, "--color", color], capture_output=True)
    existing = json.loads(gh("issue", "list", "--state", "all", "--limit", "1000",
                             "--json", "number,body"))
    numbers = {}
    for b in existing:
        if MARK in (b["body"] or ""):
            numbers[b["body"].split(MARK, 1)[1].split(" -->", 1)[0]] = b["number"]
    for i in items:
        if i["key"] in numbers:
            print(f"exists #{numbers[i['key']]}:", i["title"])
            continue
        url = gh("issue", "create", "--title", i["title"], "--body", body(i, numbers),
                 "--label", a.label, "--label", i["milestone"]).strip()
        numbers[i["key"]] = int(url.rstrip("/").rsplit("/", 1)[1])
        print("created:", url)


if __name__ == "__main__":
    main()
