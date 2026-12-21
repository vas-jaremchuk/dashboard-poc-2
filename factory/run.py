#!/usr/bin/env python3
"""dashboard-poc-2 factory loop: GitHub issues -> Claude Code, Cursor or OpenCode agent -> checked, merged PRs.

For each open issue with the `factory` label, lowest number first:
  0. skip it while an issue it depends on ("Depends on: #n" in the body) is still open
  1. branch `ai/issue-<n>` from origin/main, then factory/setup.sh (pnpm install) and factory/previous.sh
     (code of the previous version, for reference)
  2. the agent plans (posted as an issue comment), then implements the issue (non-interactive);
     when it needs a human decision it asks on the issue and the loop waits for the reply
  3. factory/check.sh locally; failures go back to the agent (MAX_FIX rounds)
  4. optional review pass against the issue's acceptance list
  5. commit, push, open a PR ("Closes #n")
  6. wait for GitHub CI; failures go back to the agent (MAX_CI rounds)
  7. squash-merge. PRs touching protected paths wait for your y/N.
Stops at the first issue it cannot finish and leaves the branch for you.

Usage (from the repo root; settings from factory/.env and the environment):
  python3 factory/run.py                 # work through the queue
  python3 factory/run.py --issue 12      # one issue only
  python3 factory/run.py --milestone p2  # only issues with the label p2 (phase 2)
  python3 factory/run.py --dry-run       # show agent, model and queue; change nothing
  python3 factory/run.py --no-review --no-merge
  python3 factory/run.py --issue 12 --resume [--continue]
  python3 factory/run.py --no-plan --no-comments

Adapted from speedandfunction/dashboard-studio factory/run.py (same flags and behaviour), with OpenCode
as a third agent and an optional separate agent for the review pass (FACTORY_REVIEW_AGENT).
"""
import argparse, json, os, re, shlex, shutil, subprocess, time
from pathlib import Path

from progress import IssueProgress

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".factory"
LOGS = STATE / "logs"
SUMMARY = STATE / "summary.md"
PLAN = STATE / "plan.md"
QUESTION = STATE / "question.md"
LABEL = "factory"
CHECK = ["factory/check.sh"]
PROTECTED = (".github/", "factory/", "AGENTS.md", "CLAUDE.md", ".nvmrc", "vercel.json", "drizzle/")
AGENTS = ("claude", "cursor", "opencode")
DEPENDS_RE = re.compile(r"^Depends on:(.*)$", re.MULTILINE)


def load_env():
    for env_file in (ROOT / "factory" / ".env", ROOT / ".env"):
        if env_file.exists():
            for line in env_file.read_text().splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    if not os.environ.get("GH_REPO"):
        raise SystemExit("Set GH_REPO (owner/name) in factory/.env")


def remote():
    return os.environ.get("FACTORY_REMOTE", "origin")


def base():
    return os.environ.get("FACTORY_BASE", "main")


def branch_name(n):
    return f"{os.environ.get('FACTORY_BRANCH_PREFIX', 'ai/issue-')}{n}"


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def run(cmd, check=True, capture=True, timeout=None):
    r = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=capture, timeout=timeout)
    if check and r.returncode != 0:
        raise SystemExit(f"command failed: {' '.join(cmd)}\n{(r.stderr or '')[-2000:]}")
    return r


def gh_json(*args):
    return json.loads(run(["gh", *args]).stdout or "null")


# ---------- dependencies ----------

def dependencies(issue):
    """Issue numbers listed on 'Depends on:' lines of the body."""
    deps = []
    for m in DEPENDS_RE.finditer(issue.get("body") or ""):
        deps += [int(x) for x in re.findall(r"#(\d+)", m.group(1))]
    return deps


def open_dependencies(issue, open_numbers):
    return [d for d in dependencies(issue) if d in open_numbers]


# ---------- agent ----------

def _check_kind(kind, var):
    if kind not in AGENTS:
        raise SystemExit(f"{var} must be one of: {', '.join(AGENTS)}")
    return kind


def agent_kind():
    """The agent that plans, implements and fixes."""
    return _check_kind(os.environ.get("FACTORY_AGENT", "claude").lower(), "FACTORY_AGENT")


def review_kind():
    """The agent for the review pass; defaults to FACTORY_AGENT (e.g. implement with a free
    OpenCode model, review with Claude)."""
    kind = os.environ.get("FACTORY_REVIEW_AGENT", "").lower()
    return _check_kind(kind, "FACTORY_REVIEW_AGENT") if kind else agent_kind()


def agent_bin(kind=None):
    kind = kind or agent_kind()
    if kind == "claude":
        b = os.environ.get("CLAUDE_BIN", "claude")
        if shutil.which(b):
            return b
        raise SystemExit("Claude Code CLI not found (claude). Install it and run `claude` once to log in.")
    if kind == "opencode":
        b = os.environ.get("OPENCODE_BIN", "opencode")
        if shutil.which(b):
            return b
        raise SystemExit("OpenCode CLI not found (opencode). Install it and run `opencode` once to log in.")
    b = os.environ.get("CURSOR_AGENT_BIN")
    if b:
        return b
    for cand in ("cursor-agent", "agent"):
        if shutil.which(cand):
            return cand
    raise SystemExit("Cursor Agent CLI not found (cursor-agent / agent). Set CURSOR_AGENT_BIN.")


def _model_for(kind):
    return os.environ.get({"claude": "CLAUDE_MODEL", "cursor": "CURSOR_MODEL",
                           "opencode": "OPENCODE_MODEL"}[kind])


def default_model():
    return os.environ.get("FACTORY_MODEL") or _model_for(agent_kind())


def review_model():
    kind = review_kind()
    if kind != agent_kind():  # a different review agent uses its own model setting
        return os.environ.get("FACTORY_REVIEW_MODEL") or _model_for(kind)
    return (os.environ.get("FACTORY_REVIEW_MODEL")
            or os.environ.get({"claude": "CLAUDE_REVIEW_MODEL", "cursor": "CURSOR_REVIEW_MODEL",
                               "opencode": "OPENCODE_REVIEW_MODEL"}[kind])
            or default_model())


def agent_cmd(prompt, model, kind=None):
    kind = kind or agent_kind()
    if kind == "opencode":
        # `opencode run` is OpenCode's non-interactive mode. Permissions come from
        # factory/opencode.json (OPENCODE_CONFIG), which allows edits and shell commands.
        flags = os.environ.get("OPENCODE_FLAGS", "")
        cmd = [agent_bin(kind), "run", *shlex.split(flags)]
        if model:
            cmd += ["--model", model]
        return cmd + [prompt]
    if kind == "claude":
        flags = os.environ.get("CLAUDE_FLAGS", "--dangerously-skip-permissions")
    else:
        flags = os.environ.get("CURSOR_AGENT_FLAGS", "--force")
    cmd = [agent_bin(kind), "-p", *shlex.split(flags), "--output-format", "text"]
    if model:
        cmd += ["--model", model]
    cmd.append(prompt)
    return cmd


def agent_env(kind):
    env = dict(os.environ)
    if kind == "opencode":
        env.setdefault("OPENCODE_CONFIG", str(ROOT / "factory" / "opencode.json"))
    return env


def call_agent(prompt, tag, model=None, progress=None, step=None, kind=None):
    if progress is not None:
        with progress.watch(step or tag):
            return call_agent(prompt, tag, model, kind=kind)
    kind = kind or agent_kind()
    LOGS.mkdir(parents=True, exist_ok=True)
    cmd = agent_cmd(prompt, model or default_model(), kind)
    logfile = LOGS / f"{tag}.log"
    timeout = int(os.environ.get("AGENT_TIMEOUT_MIN", "45")) * 60
    log(f"agent ({kind}): {tag} (log {logfile.relative_to(ROOT)})")
    with open(logfile, "w") as out:
        try:
            r = subprocess.run(cmd, cwd=ROOT, text=True, stdout=out, stderr=subprocess.STDOUT,
                               timeout=timeout, env=agent_env(kind), stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            log(f"agent timed out after {timeout // 60} min")
            return False
    if r.returncode != 0:
        log(f"agent exited {r.returncode}:\n{logfile.read_text()[-1500:]}")
        return False
    return True


BASE_RULES = """You are working in dashboard-poc-2: one Next.js (App Router, TypeScript) application for the
Reporting Dashboard PoC: an admin area where admins manage users and dashboards and enter weekly data, and
published client dashboards that viewers open with an email code or magic link (Neon Postgres via
Drizzle, email via Resend, hosted on Vercel).
Before changing anything, read AGENTS.md, docs/spec.md and the parts of docs/tickets.md the task touches,
and follow them. For public dashboard pages also read factory/design/README.md and build to the views in
factory/design/expected (where a picture and docs/spec.md differ, docs/spec.md wins).
If .factory/previous/src exists, it holds the code of the previous version: read factory/previous.md first
and start from the old files it names for this ticket. The new docs win over the old code.
Environment: Node and pnpm on the host, dependencies installed (`pnpm install` done).
  - Scripts: `pnpm lint|typecheck|test|build`; everything: `factory/check.sh`
    (or `factory/check.sh lint|types|test|build`)
Rules for this session:
- Work only on the task below. Do not start other issues.
- Do NOT run git commit, git push, git checkout, git stash or create branches; the factory does that.
- Do not edit .github/, factory/, AGENTS.md, CLAUDE.md or any .env file unless the issue says so.
- New dependencies with `pnpm add` (package.json + pnpm-lock.yaml), and only with a reason in the summary.
- Run `factory/check.sh` before you finish and fix what fails.
- If you cannot continue without a decision only a human can make (unclear or conflicting
  requirements, missing design or credentials, a change to protected files), write the
  question to .factory/question.md (what you need, the options you see, your recommendation)
  and stop. The factory asks on the GitHub issue and runs you again with the answer.
  Smaller choices: decide yourself and note them in the summary.
- Finish by writing a short summary of what you changed, how to test it, and anything left open
  to .factory/summary.md (overwrite it)."""


def issue_context(issue, progress):
    text = issue["body"] or ""
    talk = progress.discussion()
    if talk:
        text += f"\n\n## Discussion on the issue (answers from people; they override the text above)\n\n{talk}"
    return text


def plan_prompt(issue, context):
    return f"""{BASE_RULES}

PLANNING ONLY for GitHub issue #{issue['number']}: {issue['title']}
Do not change any project files in this session. Read the issue, AGENTS.md and the code it
touches, then write .factory/plan.md (overwrite it) with these sections:
## Approach (3-8 bullet points)
## Files to change (path: what changes)
## Architectural decisions (each with the reason and the alternative you rejected)
## Checks (how you will verify it: commands, tests, widths)
## Risks / open points
If a decision blocks the work, also write .factory/question.md as described in the rules.
If the issue text says "Ask before implementing" (or otherwise asks to approve the plan first),
always write .factory/question.md asking for approval of the plan, with a short summary of it.

Issue:
{context}
"""


def implement_prompt(issue, context):
    plan = PLAN.read_text().strip() if PLAN.exists() else "(no plan)"
    return f"""{BASE_RULES}

TASK: GitHub issue #{issue['number']}: {issue['title']}

{context}

Your plan for this issue (.factory/plan.md; follow it, update it if you change course):
{plan}
"""


def answer_prompt(base_prompt, question, answer):
    return base_prompt + f"""

You stopped earlier to ask this on the issue:
{question}

The answer:
{answer}

Continue from the current state (see `git status`, `git diff`, .factory/plan.md). Do not start over."""


def fix_prompt(issue, what, output, context=None):
    return f"""{BASE_RULES}

You are continuing issue #{issue['number']}: {issue['title']}.
The {what} failed. Fix the cause (not the check). Output, last part:

```
{output[-6000:]}
```

Issue text for reference:
{context or issue['body']}
"""


def review_prompt(issue, diff, context=None):
    return f"""{BASE_RULES}

Review the current changes for issue #{issue['number']}: {issue['title']} as a strict reviewer.
Check every item of the issue's acceptance list; that code taken from the previous version follows the
new rules (factory/previous.md); the "Applies to every ticket" rules in AGENTS.md;
tables defined only in src/db/schema.ts with a generated migration in drizzle/; tests for new
behaviour; access control (admin pages need an admin session, viewers see only published dashboards
they have access to); public pages match the views in factory/design/expected; secrets only from env and listed in .env.example; docs/spec.md updated when
behaviour, tables, routes or configuration changed.
Fix the problems you find directly. Do not add features beyond the issue. If everything is fine,
change nothing. Append a "Review" section to .factory/summary.md listing what you checked and fixed.

Issue text:
{context or issue['body']}

Diff against {base()} (may be truncated):
```diff
{diff[:40000]}
```
"""


# ---------- checks / git ----------

def local_checks():
    r = run(CHECK, check=False, timeout=3600)
    if r.returncode != 0:
        return False, f"$ {' '.join(CHECK)}\n{r.stdout}\n{r.stderr}"
    return True, ""


def setup_env():
    log("factory/setup.sh (pnpm install)")
    r = run(["factory/setup.sh"], check=False, timeout=3600)
    if r.returncode != 0:
        raise SystemExit(f"factory/setup.sh failed:\n{(r.stdout + r.stderr)[-3000:]}")
    log("factory/previous.sh (code of the previous version)")
    r = run(["factory/previous.sh"], check=False, timeout=300)
    if r.returncode != 0:
        raise SystemExit(f"factory/previous.sh failed:\n{(r.stdout + r.stderr)[-3000:]}")


def changed_files():
    out = run(["git", "status", "--porcelain"]).stdout
    return [l[3:] for l in out.splitlines() if l.strip()]


def ensure_clean():
    if changed_files():
        raise SystemExit("Working tree has uncommitted changes. Commit or stash them first.")
    run(["git", "fetch", remote(), "--prune"])


def start_branch(n):
    branch = branch_name(n)
    exists = run(["git", "ls-remote", "--heads", remote(), branch]).stdout.strip()
    if exists:
        log(f"resuming existing branch {branch}")
        run(["git", "checkout", "-B", branch, f"{remote()}/{branch}"])
    else:
        run(["git", "checkout", "-B", branch, f"{remote()}/{base()}"])
    return branch


def commit_push(branch, message):
    run(["git", "add", "-A"])
    if not run(["git", "diff", "--cached", "--name-only"]).stdout.strip():
        return False
    run(["git", "commit", "-m", message])
    run(["git", "push", "-u", remote(), branch])
    return True


def diff_vs_base():
    run(["git", "add", "-A", "-N"], check=False)
    return run(["git", "diff", f"{remote()}/{base()}"]).stdout


def summary_text():
    return SUMMARY.read_text().strip() if SUMMARY.exists() else "(no summary written by the agent)"


# ---------- PR / CI ----------

def find_pr(branch):
    prs = gh_json("pr", "list", "--head", branch, "--state", "open", "--json", "number,url")
    return prs[0] if prs else None


def open_pr(issue, branch):
    pr = find_pr(branch)
    if pr:
        return pr
    body = (f"Closes #{issue['number']}\n\n{summary_text()}\n\n"
            f"_Built by factory/run.py ({agent_kind()} agent)._")
    run(["gh", "pr", "create", "--base", base(), "--head", branch,
         "--title", f"#{issue['number']}: {issue['title']}", "--body", body])
    return find_pr(branch)


def ci_mode():
    mode = os.environ.get("FACTORY_CI", "github").lower()
    if mode not in ("github", "local"):
        raise SystemExit("FACTORY_CI must be github or local")
    return mode


def set_status(state, description):
    """Commit status `factory/check` on HEAD, so the PR shows the local check result."""
    sha = run(["git", "rev-parse", "HEAD"]).stdout.strip()
    r = run(["gh", "api", "-X", "POST", f"repos/{os.environ['GH_REPO']}/statuses/{sha}",
             "-f", f"state={state}", "-f", "context=factory/check",
             "-f", f"description={description[:140]}"], check=False)
    if r.returncode != 0:
        log(f"could not set commit status: {r.stderr.strip()[-200:]}")


def run_not_started(run_id):
    """True when no job of the run started (billing, spending limit, no runner)."""
    info = gh_json("run", "view", str(run_id), "--json", "jobs") or {}
    jobs = info.get("jobs") or []
    return not any(job.get("steps") for job in jobs)


def wait_ci(pr_number):
    """Return (passed, failure_log, unavailable). unavailable: GitHub CI never ran."""
    time.sleep(20)  # let GitHub register the run
    head = run(["git", "rev-parse", "HEAD"]).stdout.strip()
    for attempt in range(180):  # up to ~90 min
        rollup = (gh_json("pr", "view", str(pr_number), "--json", "statusCheckRollup")
                  or {}).get("statusCheckRollup") or []
        rollup = [c for c in rollup if c.get("context") != "factory/check"]
        if not rollup and attempt >= 10:  # ~5 min and still nothing
            if not gh_json("run", "list", "--commit", head, "--json", "databaseId"):
                return False, "no GitHub Actions run started for this commit", True
        states = set()
        for c in rollup:
            if c.get("__typename") == "StatusContext" or ("state" in c and "status" not in c):
                states.add(c.get("state") or "PENDING")
            elif (c.get("status") or "").upper() != "COMPLETED":
                states.add("PENDING")
            else:
                states.add((c.get("conclusion") or "PENDING").upper())
        if rollup and not states & {"PENDING", "QUEUED", "IN_PROGRESS", "WAITING", "REQUESTED"}:
            if states <= {"SUCCESS", "SKIPPED", "NEUTRAL"}:
                return True, "", False
            break
        time.sleep(30)
    else:
        return False, "CI did not finish within 90 minutes", False
    runs = gh_json("run", "list", "--commit", head, "--json", "databaseId,conclusion") or []
    failed = [r for r in runs if r.get("conclusion") == "failure"]
    if not failed:
        return False, "CI failed (no failed run log found)", False
    if all(run_not_started(r["databaseId"]) for r in failed):
        return False, ("GitHub CI jobs did not start (Actions billing, spending limit or no "
                       "runner); see the run's annotations"), True
    logtxt = run(["gh", "run", "view", str(failed[0]["databaseId"]), "--log-failed"],
                 check=False).stdout
    return False, logtxt[-8000:], False


def touches_protected():
    files = run(["git", "diff", "--name-only", f"{remote()}/{base()}...HEAD"]).stdout.split()
    return [f for f in files if f.startswith(PROTECTED)]


# ---------- agent steps with questions ----------

def agent_step(progress, prompt, tag, step, model=None, kind=None):
    """Run the agent; while it leaves a question, ask on the issue and run it again."""
    QUESTION.unlink(missing_ok=True)
    ok = call_agent(prompt, tag, model, progress, step, kind)
    round_no = 0
    while ok and QUESTION.exists():
        round_no += 1
        question = QUESTION.read_text().strip()
        QUESTION.unlink()
        log(f"agent asked a question (round {round_no}); posting it on the issue")
        answer = progress.ask_and_wait(question)
        if answer is None:
            return False
        ok = call_agent(answer_prompt(prompt, question, answer), f"{tag}-answer{round_no}",
                        model, progress, f"{step} (after answer)", kind)
    return ok


def stop(progress, msg):
    log(msg)
    progress.event(f"⛔ {msg}", stage="stopped")
    return False


# ---------- main loop ----------

def work_issue(issue, args):
    n = issue["number"]
    log(f"=== issue #{n}: {issue['title']}")
    progress = IssueProgress(ROOT, n, enabled=not args.no_comments
                             and os.environ.get("FACTORY_COMMENTS", "1") != "0")
    branch = branch_name(n) if args.resume else start_branch(n)
    progress.event("picked up", stage="setting up", agent=agent_kind(), review=review_kind(),
                   model=default_model() or "CLI default", branch=f"`{branch}`")
    STATE.mkdir(exist_ok=True)
    if not args.resume:
        SUMMARY.unlink(missing_ok=True)
        PLAN.unlink(missing_ok=True)
        setup_env()
        progress.event("environment ready (pnpm install)")

    context = issue_context(issue, progress)
    if not args.resume and not args.no_plan:
        progress.event("planning", stage="planning")
        if not agent_step(progress, plan_prompt(issue, context), f"issue-{n}-plan", "plan"):
            return stop(progress, "planning failed")
        if PLAN.exists():
            progress.post("### 🗺️ Plan\n\n" + PLAN.read_text().strip())
            progress.event("plan posted")
        context = issue_context(issue, progress)

    if args.resume and args.cont:
        progress.event("continuing the work in the tree", stage="implementing")
        prompt = implement_prompt(issue, context) + """
NOTE: A previous session on this issue was stopped before it finished. Its changes are
already in the working tree (see `git status`, `git diff`). Do not start over: review what is
there, complete the remaining acceptance items, and make all checks pass."""
        if not agent_step(progress, prompt, f"issue-{n}-continue", "continue"):
            return stop(progress, "agent did not finish (continue)")
    elif args.resume:
        log("--resume: keeping the work in the tree, skipping implement")
    else:
        progress.event("implementing", stage="implementing")
        if not agent_step(progress, implement_prompt(issue, context), f"issue-{n}-implement",
                          "implement"):
            return stop(progress, "agent did not finish (implement)")

    max_fix = int(os.environ.get("MAX_FIX", "3"))
    for attempt in range(max_fix + 1):
        progress.event("running factory/check.sh", stage="checking")
        ok, out = local_checks()
        if ok:
            progress.event("✅ local checks passed")
            break
        if attempt == max_fix:
            return stop(progress, "local checks still failing after fix rounds")
        progress.event(f"❌ local checks failed; fix round {attempt + 1}", stage="fixing")
        if not agent_step(progress, fix_prompt(issue, "local check (factory/check.sh)", out, context),
                          f"issue-{n}-fix{attempt + 1}", f"fix round {attempt + 1}"):
            return stop(progress, "agent did not finish (fix)")

    if not args.no_review:
        progress.event("reviewing against the acceptance list", stage="reviewing")
        agent_step(progress, review_prompt(issue, diff_vs_base(), context), f"issue-{n}-review",
                   "review", model=review_model(), kind=review_kind())
        ok, out = local_checks()
        if not ok:
            if not agent_step(progress, fix_prompt(issue, "local check after review", out, context),
                              f"issue-{n}-review-fix", "review fix") or not local_checks()[0]:
                return stop(progress, "checks fail after review")
        progress.event("review done")

    if not commit_push(branch, f"#{n}: {issue['title']}") and not find_pr(branch):
        return stop(progress, "agent made no changes")
    pr = open_pr(issue, branch)
    log(f"PR {pr['url']}")
    progress.event(f"PR opened: {pr['url']}", stage="waiting for CI", pr=f"#{pr['number']}")

    max_ci = int(os.environ.get("MAX_CI", "2"))
    if ci_mode() == "local":
        set_status("success", "factory/check.sh passed locally")
        progress.event("✅ local checks recorded on the PR as `factory/check` (FACTORY_CI=local)")
    else:
        for attempt in range(max_ci + 1):
            passed, failure, unavailable = wait_ci(pr["number"])
            if passed:
                progress.event("✅ CI green")
                break
            if unavailable:
                if os.environ.get("FACTORY_CI_FALLBACK", "local").lower() == "local":
                    set_status("success", "GitHub CI did not run; factory/check.sh passed locally")
                    progress.event(f"⚠️ {failure}; using the local checks (`factory/check` on the PR)")
                    break
                return stop(progress, failure)
            if attempt == max_ci:
                return stop(progress, "CI still failing after repair rounds")
            progress.event(f"❌ CI failed; repair round {attempt + 1}", stage="fixing CI")
            if not agent_step(progress, fix_prompt(issue, "GitHub CI", failure, context),
                              f"issue-{n}-ci{attempt + 1}", f"CI repair {attempt + 1}"):
                return stop(progress, "agent did not finish (CI repair)")
            if not local_checks()[0]:
                return stop(progress, "local checks fail after CI repair")
            commit_push(branch, f"#{n}: fix CI")
            progress.event("pushed CI fix", stage="waiting for CI")

    if args.no_merge:
        progress.event("checks green; PR left open for review (--no-merge)", stage="ready for review")
        log("CI green; --no-merge given, leaving the PR open")
        return True
    protected = touches_protected()
    if protected:
        progress.event("PR changes protected paths; waiting for a person to merge",
                       stage="waiting for merge approval")
        print(f"\nPR {pr['url']} changes protected paths:\n  " + "\n  ".join(protected))
        if input("Merge it? [y/N] ").strip().lower() != "y":
            return stop(progress, "not merged; left for review")
    run(["gh", "pr", "merge", str(pr["number"]), "--squash", "--delete-branch"])
    log(f"merged #{pr['number']}")
    progress.event(f"merged PR #{pr['number']}", stage="done")
    run(["git", "fetch", remote(), "--prune"], check=False)
    run(["git", "checkout", "-B", base(), f"{remote()}/{base()}"], check=False)
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--issue", type=int)
    ap.add_argument("--milestone", help="only issues that also have this label (p1 … p5)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-review", action="store_true")
    ap.add_argument("--no-merge", action="store_true")
    ap.add_argument("--no-plan", action="store_true", help="skip the planning step")
    ap.add_argument("--no-comments", action="store_true",
                    help="no GitHub comments; questions are asked in this terminal")
    ap.add_argument("--label", default=None, help=f"issue label (default FACTORY_LABEL or {LABEL})")
    ap.add_argument("--resume", action="store_true",
                    help="continue on the current branch with the work already in the tree")
    ap.add_argument("--continue", dest="cont", action="store_true",
                    help="with --resume: run the agent again to finish the work in the tree")
    args = ap.parse_args()
    load_env()
    label = args.label or os.environ.get("FACTORY_LABEL", LABEL)
    if agent_kind() == "cursor" and not os.environ.get("CURSOR_API_KEY"):
        log("CURSOR_API_KEY not set: relying on `cursor-agent login`")
    issues = gh_json("issue", "list", "--label", label, "--state", "open", "--limit", "200",
                     "--json", "number,title,body,labels")
    issues.sort(key=lambda i: i["number"])
    open_numbers = {i["number"] for i in gh_json("issue", "list", "--state", "open", "--limit", "500",
                                                 "--json", "number")}
    if args.milestone:
        issues = [i for i in issues if args.milestone in {l["name"] for l in i.get("labels") or []}]
    if args.issue:
        issues = [i for i in issues if i["number"] == args.issue]
    if args.dry_run:
        print(f"repo: {os.environ['GH_REPO']}  remote: {remote()}/{base()}  label: {label}")
        print(f"agent: {agent_kind()} ({agent_bin()})  model: {default_model() or '(CLI default)'}")
        print(f"review: {review_kind()} ({agent_bin(review_kind())})  model: "
              f"{review_model() or '(CLI default)'}")
        for i in issues:
            blocked = open_dependencies(i, open_numbers)
            note = f"  (waits for {', '.join(f'#{d}' for d in blocked)})" if blocked else ""
            print(f"#{i['number']}: {i['title']}{note}")
        return
    if not args.resume:
        ensure_clean()
    done = set()
    for issue in issues:
        blocked = [d for d in open_dependencies(issue, open_numbers) if d not in done]
        if blocked and not args.issue:
            msg = f"#{issue['number']} waits for open issue(s) {', '.join(f'#{d}' for d in blocked)}"
            if os.environ.get("FACTORY_DEPS", "skip") == "stop":
                raise SystemExit(msg)
            log(f"skip {msg}")
            continue
        if not work_issue(issue, args):
            raise SystemExit(f"stopped at issue #{issue['number']}; "
                             f"branch {branch_name(issue['number'])} kept")
        if not args.no_merge:  # unmerged work is not on main, so dependents must still wait
            done.add(issue["number"])
    log("queue empty")


if __name__ == "__main__":
    main()
