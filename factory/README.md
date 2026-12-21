# dashboard-poc-2 factory

A local loop that turns GitHub issues into reviewed, tested, merged pull requests. The coding agent is
**Claude Code**, **Cursor** or **OpenCode**, using your own subscription or a free OpenCode model. It's
the dashboard-studio factory with two additions: **OpenCode** as a third agent, and an optional
**separate review agent**. For example, a free model implements and Claude reviews.

```
GitHub issue (labels "factory" + "p1".."p5", "Depends on: #n")
  → skip while a dependency is open
  → branch ai/issue-<n> from origin/main → factory/setup.sh (pnpm install)
  → agent plans (comment) → implements → factory/check.sh (fix rounds) → review agent reviews
  → commit, push, PR "Closes #n" → GitHub CI `ci` (same scripts; repair rounds)
  → squash-merge (asks y/N for protected paths)
```

| File | What it does |
|---|---|
| `factory/setup.sh` | `pnpm install --frozen-lockfile`, `.env.local` from `.env.example` |
| `factory/previous.sh` | Puts the code of the previous version into `.factory/previous/` (git-ignored) as reference. Reads `PREVIOUS_REPO`, by default `../dashboard-poc` |
| `factory/previous.md` | Guide for the agents: what to reuse from it, ticket by ticket, and what must change |
| `factory/check.sh` | Biome lint, typecheck, Vitest, `next build` |
| `factory/run.py` | The loop |
| `factory/progress.py` | Status comment, plan and questions on the GitHub issue |
| `factory/create_issues.py` | Creates the issues from `factory/issues.json`. It's safe to re-run: it resolves dependencies and adds phase labels. |
| `factory/issues.json` | The backlog: tickets RD-01 to RD-14 and the final check from `docs/tickets.md`, phases p1–p5 |
| `factory/design/` | Expected views of the public dashboard, original designs and icons; see its README |
| `factory/opencode.json` | OpenCode permissions for headless runs (edits and shell commands allowed) |
| `factory/.env.example` | Settings (agent, model, repo, limits) |
| `.github/workflows/ci.yml` | CI job `ci`: the same two scripts |

## 1. Prerequisites (once per machine)

- **Node ≥ 22** (24 recommended) and pnpm: `corepack enable`
- **GitHub CLI** logged in with access to the repository: `gh auth status`
- **Python 3**
- **At least one agent CLI, logged in:**
  - Claude Code: run `claude` once and log in. Check with `claude -p "say ok"`.
  - Cursor: `cursor-agent login`. Check with `cursor-agent -p "say ok"`.
  - OpenCode: run `opencode` once and pick a provider, or use its free models. List the models with
    `opencode models` and check one with `opencode run --model <provider/model> "say ok"`.

## 2. First commit and a factory clone (once)

The factory branches every issue from `origin/main`, so `main` needs a first commit on GitHub:

```bash
cd ~/Projects/dashboard-poc-2
git add -A && git commit -m "App template, factory, docs" && git push -u origin main
```

Then make a **separate clone** for the factory. The agent runs commands without asking, and the loop
switches branches.

```bash
git clone git@github.com:vas-jaremchuk/dashboard-poc-2.git ~/Projects/dashboard-poc-2-factory
cd ~/Projects/dashboard-poc-2-factory
cp factory/.env.example factory/.env      # FACTORY_AGENT, models, FACTORY_ASK_MENTION
factory/setup.sh && factory/check.sh      # green before giving the agent work
```

## 3. Choosing the agent

Set these in `factory/.env`:

```bash
# Claude Code for everything (default)
FACTORY_AGENT=claude

# OpenCode with a free model for everything
FACTORY_AGENT=opencode
OPENCODE_MODEL=opencode/<model id from `opencode models`>

# A free model implements, Claude reviews against the acceptance list
FACTORY_AGENT=opencode
OPENCODE_MODEL=opencode/<model id>
FACTORY_REVIEW_AGENT=claude
FACTORY_REVIEW_MODEL=sonnet
```

`python3 factory/run.py --dry-run` prints which agent, model and review agent will be used.

How OpenCode is called: `opencode run --model $OPENCODE_MODEL "<prompt>"`, in the repository folder,
with `OPENCODE_CONFIG=factory/opencode.json`. That config allows file edits and shell commands without
asking, like `--dangerously-skip-permissions` for Claude, so use it only in the factory clone. OpenCode
reads `AGENTS.md` by itself. Add extra CLI flags with `OPENCODE_FLAGS`.

Free models are slower and weaker than Claude on multi-file work. Start with one issue and
`--no-merge`, and raise `AGENT_TIMEOUT_MIN` if runs time out.

## 4. Create the issues

```bash
python3 factory/create_issues.py factory/issues.json --dry-run   # read the bodies first
python3 factory/create_issues.py factory/issues.json
```

Issues are created in file order: RD-01 to RD-14, then the final check. `depends_on` keys become `Depends on: #n` lines, and each
issue gets the label of its phase (`p1` Foundation, `p2` Admin access, `p3` Dashboard management,
`p4` Public dashboard, `p5` Widgets).

RD-01 has steps for a person: create the Vercel project from the GitHub repository, and add Neon from the
Vercel Marketplace (which sets `DATABASE_URL`). The agent writes the schema and the first migration.

## 5. Run

```bash
python3 factory/run.py --dry-run                      # agent, model, queue, what waits for what
python3 factory/run.py --issue 1 --no-merge           # first time: one issue, keep the PR open
python3 factory/run.py --milestone p1                 # one phase
python3 factory/run.py                                # the whole queue, unattended
caffeinate -dims python3 factory/run.py               # macOS: keep the Mac awake
```

Options: `--issue N`, `--milestone pX`, `--no-plan`, `--no-review`, `--no-merge`, `--no-comments`,
`--label X`, `--resume`, `--resume --continue`.

With `--no-merge`, the loop skips any issue that depends on an unmerged one, because its branch wouldn't
contain that code. Merge the PR, then run again.

While it runs:
- agent output: `.factory/logs/issue-<n>-<step>.log`
- the agent's summary, which goes into the PR body: `.factory/summary.md`
- PRs: `gh pr list`. CI: `gh run watch`.

## 6. Talking to the factory on the issue

The factory posts three kinds of comment:

- 🏭 **Status:** one comment, edited in place. It shows the stage, the agent, the files being edited, and a timeline.
- 🗺️ **Plan:** posted before implementing. If an issue says "Ask before implementing", the loop waits for your approval.
- ❓ **Question:** the issue gets the label `factory:waiting`. Reply in a normal comment. The loop checks
  every `POLL_MIN` minutes and continues with your answer.

Any comment you add is passed to the agent at its next step and takes priority over the issue text. To
see what waits for you: `gh issue list --label factory:waiting`. Set `FACTORY_ASK_MENTION=@your-login` to
get notified.

## 7. When it stops

| Situation | What to do |
|---|---|
| Agent timed out or hit the subscription limit | Wait, then `python3 factory/run.py --issue N --resume --continue` |
| You fixed it by hand on the branch | `python3 factory/run.py --issue N --resume` (checks, PR, CI, merge) |
| Local checks keep failing | Read the last `issue-N-fix*.log`. Clarify the issue, or switch to a stronger agent, then `--resume --continue` |
| PR touches protected paths | Review the PR, then answer `y`, or merge it yourself |
| GitHub Actions cannot start (billing) | `FACTORY_CI_FALLBACK=local` (default) continues with the local result |

Protected paths ask before merge: `.github/`, `factory/`, `AGENTS.md`, `CLAUDE.md`, `.nvmrc`,
`vercel.json` and `drizzle/`. The migrations folder is protected so that a person reviews every schema
change.

## Adding work later

Add the ticket to `docs/tickets.md`. Then append an item to `factory/issues.json` with a unique `key`, a
`milestone` (the phase label) and `depends_on` keys of earlier items, and run `create_issues.py` again;
existing issues are skipped. You can also open an issue from the "Factory task" template.
