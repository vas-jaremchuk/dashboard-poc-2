"""Issue progress and questions on GitHub, for factory/run.py.

- One status comment per issue, edited in place: stage, files being edited / finished, timeline.
- Separate comments for the plan and for questions. A question adds the label factory:waiting;
  the loop checks the issue for a human reply every POLL_MIN minutes and continues with it.
- Human comments (anything without the factory markers) are passed to the agent as discussion.
Comments are posted with your `gh` login; factory comments carry hidden markers so replies
from the same account are still recognised as human.
(Copied from speedandfunction/dashboard-studio factory/progress.py.)
"""
import hashlib, json, os, subprocess, threading, time
from pathlib import Path

MARK = "<!-- poc-factory -->"
STATUS_MARK = "<!-- poc-factory-status -->"
WAIT_LABEL = "factory:waiting"
STATE_DIRS = (".factory/",)


def now():
    return time.strftime("%H:%M")


class IssueProgress:
    def __init__(self, root: Path, number: int, enabled: bool = True):
        self.root, self.n, self.enabled = root, number, enabled
        self.repo = os.environ["GH_REPO"]
        self.lock = threading.Lock()
        self.stage = "queued"
        self.meta = {}
        self.events = []
        self.files = {}  # path -> "editing" | "edited"
        self.status_id = None

    # ---------- GitHub ----------

    def _gh(self, *args, data=None):
        r = subprocess.run(["gh", *args], cwd=self.root, text=True, capture_output=True,
                           input=json.dumps(data) if data is not None else None)
        if r.returncode != 0:
            raise RuntimeError(f"gh {' '.join(args[:3])}: {r.stderr.strip()[-300:]}")
        return r.stdout

    def _comments(self):
        out = self._gh("api", f"repos/{self.repo}/issues/{self.n}/comments", "--paginate",
                       "--jq", ".[] | {id, body, created_at}")
        return [json.loads(line) for line in out.splitlines() if line.strip()]

    def post(self, body):
        """Post a factory comment; returns its created_at (ISO, UTC)."""
        if not self.enabled:
            return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        out = self._gh("api", "-X", "POST", f"repos/{self.repo}/issues/{self.n}/comments",
                       "--input", "-", data={"body": f"{MARK}\n{body}"})
        return json.loads(out)["created_at"]

    def discussion(self):
        """Human comments on the issue, oldest first, as markdown for the agent."""
        if not self.enabled:
            return ""
        try:
            human = [c for c in self._comments() if MARK not in c["body"]
                     and STATUS_MARK not in c["body"]]
        except RuntimeError:
            return ""
        return "\n\n".join(f"[{c['created_at']}]\n{c['body'].strip()}" for c in human)

    # ---------- status comment ----------

    def _render(self):
        meta = " · ".join(f"{k}: {v}" for k, v in self.meta.items() if v)
        editing = [p for p, s in self.files.items() if s == "editing"]
        edited = [p for p, s in self.files.items() if s == "edited"]
        lines = [STATUS_MARK, f"### 🏭 Factory: {self.stage}", meta, ""]
        if editing or edited:
            lines.append("**Files**")
            lines += [f"- ✏️ editing `{p}`" for p in editing]
            lines += [f"- ✅ edited `{p}`" for p in edited]
            lines.append("")
        lines.append("**Timeline**")
        lines += [f"- {t} {e}" for t, e in self.events[-40:]]
        lines.append(f"\n_Updated {now()}. This comment is edited in place by factory/run.py._")
        return "\n".join(lines)

    def _flush(self):
        if not self.enabled:
            return
        body = self._render()
        try:
            if self.status_id is None:
                for c in self._comments():
                    if STATUS_MARK in c["body"]:
                        self.status_id = c["id"]
            if self.status_id is None:
                out = self._gh("api", "-X", "POST",
                               f"repos/{self.repo}/issues/{self.n}/comments",
                               "--input", "-", data={"body": body})
                self.status_id = json.loads(out)["id"]
            else:
                self._gh("api", "-X", "PATCH",
                         f"repos/{self.repo}/issues/comments/{self.status_id}",
                         "--input", "-", data={"body": body})
        except RuntimeError as e:
            print(f"[progress] status comment not updated: {e}", flush=True)

    def event(self, text, stage=None, **meta):
        with self.lock:
            if stage:
                self.stage = stage
            self.meta.update(meta)
            self.events.append((now(), text))
            self._flush()

    # ---------- file activity while the agent runs ----------

    def _snapshot(self):
        out = subprocess.run(["git", "status", "--porcelain", "-uall"], cwd=self.root,
                             text=True, capture_output=True).stdout
        snap = {}
        for line in out.splitlines():
            path = line[3:].split(" -> ")[-1].strip('"')
            if not path or path.startswith(STATE_DIRS):
                continue
            f = self.root / path
            snap[path] = hashlib.sha1(f.read_bytes()).hexdigest() if f.is_file() else "deleted"
        return snap

    def watch(self, step, interval=None):
        """Context manager: report files as they start changing, and a summary at the end."""
        progress = self

        class _Watch:
            def __enter__(self):
                self.before = progress._snapshot()
                self.stop = threading.Event()
                self.thread = threading.Thread(target=self._loop, daemon=True)
                self.thread.start()
                return self

            def _loop(self):
                every = interval or int(os.environ.get("PROGRESS_SEC", "60"))
                while not self.stop.wait(every):
                    snap = progress._snapshot()
                    new = [p for p in snap if snap[p] != self.before.get(p)
                           and progress.files.get(p) != "editing"]
                    if new:
                        with progress.lock:
                            for p in new:
                                progress.files[p] = "editing"
                                progress.events.append((now(), f"started editing `{p}`"))
                            progress._flush()

            def __exit__(self, *exc):
                self.stop.set()
                self.thread.join(timeout=5)
                after = progress._snapshot()
                changed = [p for p in after if after[p] != self.before.get(p)]
                changed += [p for p in self.before if p not in after]  # reverted
                with progress.lock:
                    for p in changed:
                        progress.files[p] = "edited"
                    for p, s in progress.files.items():
                        if s == "editing":
                            progress.files[p] = "edited"
                    if changed:
                        shown = ", ".join(f"`{p}`" for p in changed[:15])
                        more = f" and {len(changed) - 15} more" if len(changed) > 15 else ""
                        progress.events.append(
                            (now(), f"{step}: finished edits in {shown}{more}"))
                    else:
                        progress.events.append((now(), f"{step}: no file changes"))
                    progress._flush()
                return False

        return _Watch()

    # ---------- questions ----------

    def ask_and_wait(self, question):
        """Post the question, label the issue, poll for a human reply. Returns it, or None."""
        poll = int(os.environ.get("POLL_MIN", "15"))
        timeout_h = float(os.environ.get("QUESTION_TIMEOUT_HOURS", "48"))
        mention = os.environ.get("FACTORY_ASK_MENTION", "").strip()
        body = (f"### ❓ Question from the factory\n\n{question.strip()}\n\n"
                f"{mention + ' ' if mention else ''}Reply in a comment on this issue. "
                f"The factory checks every {poll} minutes and continues with your answer.")
        if not self.enabled:
            print(body)
            return input("Answer (empty = stop): ").strip() or None
        since = self.post(body)
        subprocess.run(["gh", "label", "create", WAIT_LABEL, "--color", "fbca04"],
                       cwd=self.root, capture_output=True)
        subprocess.run(["gh", "issue", "edit", str(self.n), "--add-label", WAIT_LABEL],
                       cwd=self.root, capture_output=True)
        self.event("asked a question; waiting for an answer", stage="waiting for an answer")
        deadline = time.time() + timeout_h * 3600
        while time.time() < deadline:
            time.sleep(poll * 60)
            try:
                replies = [c for c in self._comments() if c["created_at"] > since
                           and MARK not in c["body"] and STATUS_MARK not in c["body"]]
            except RuntimeError as e:
                print(f"[progress] could not read comments: {e}", flush=True)
                continue
            if replies:
                subprocess.run(["gh", "issue", "edit", str(self.n), "--remove-label", WAIT_LABEL],
                               cwd=self.root, capture_output=True)
                self.event("answer received; continuing", stage="implementing")
                return "\n\n".join(c["body"].strip() for c in replies)
        self.event(f"no answer within {timeout_h:g} h; stopped", stage="stopped")
        return None
