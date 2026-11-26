"""Hidden acceptance checks. Agents never see these. Every check drives the tool from outside
(the command line, or serve mode's stdin/stdout), so it holds for any internal structure.

A check written for step N keeps running at every later step: that is how regressions show up.
From step 2 (serve mode) on, every behavioural check runs through both routes, so a rule that
was changed on one route but not the other is caught."""
import json, select, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

NODE_TIMEOUT = 20
ARGV = {"add": ["page", "text"], "list": ["page"], "pages": [], "edit": ["id", "text"],
        "delete": ["id"], "mark": ["id", "state"], "tasks": ["state"], "undo": []}


class App:
    """One version of the tool: a directory holding notes.ts."""
    def __init__(self, code): self.code = str(code)

    def _node(self, d, *argv, **kw):
        return subprocess.run(["node", "notes.ts", "--dir", str(d), *argv], cwd=self.code,
                              capture_output=True, text=True, timeout=NODE_TIMEOUT, **kw)

    def cli(self, d, *argv):
        r = self._node(d, *argv)
        lines = [l for l in r.stdout.splitlines() if l.strip()]
        assert len(lines) == 1, f"`{' '.join(argv)}` printed {len(lines)} lines, wanted 1: {(r.stdout or r.stderr)[:200]!r}"
        out = json.loads(lines[0])
        assert isinstance(out, dict), f"`{' '.join(argv)}` printed {out!r}, wanted an object"
        assert ("error" in out) == (r.returncode != 0), f"`{' '.join(argv)}` exit code {r.returncode} disagrees with {out}"
        return out

    def serve(self, d, reqs):
        text = "".join((q if isinstance(q, str) else json.dumps(q)) + "\n" for q in reqs)
        r = self._node(d, "serve", input=text)
        outs = [json.loads(l) for l in r.stdout.splitlines() if l.strip()]
        assert len(outs) == len(reqs), f"serve answered {len(outs)} of {len(reqs)} requests: {(r.stdout or r.stderr)[:200]!r}"
        assert r.returncode == 0, f"serve exited {r.returncode}"
        return outs

    def call(self, surface, d, op, **f):
        if surface == "serve": return self.serve(d, [{"op": op, **f}])[0]
        return self.cli(d, op, *[f[k] for k in ARGV[op] if k in f], *(["--parent", f["parent"]] if "parent" in f else []))


class Live:
    """A serve process kept open, to ask one request at a time."""
    def __init__(self, app, d):
        self.p = subprocess.Popen(["node", "notes.ts", "--dir", str(d), "serve"], cwd=app.code, text=True, bufsize=1,
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    def ask(self, req):
        self.p.stdin.write(json.dumps(req) + "\n"); self.p.stdin.flush()
        assert select.select([self.p.stdout], [], [], NODE_TIMEOUT)[0], "serve did not answer while stdin was still open"
        return json.loads(self.p.stdout.readline())
    def close(self):
        try: self.p.stdin.close(); self.p.wait(timeout=NODE_TIMEOUT)
        finally: self.p.kill()


class T:
    """What a check works with: one app, one route, and a fresh collection directory."""
    def __init__(self, app, surface, root):
        self.app, self.surface, self.root, self.n = app, surface, Path(root), 0
        self.d = self.newdir()
    def newdir(self):
        self.n += 1
        return self.root / f"c{self.n}" / "notes"          # missing and nested: the tool must create it
    def do(self, op, **f): return self.app.call(self.surface, self.d, op, **f)
    def ok(self, op, **f):
        r = self.do(op, **f)
        assert "error" not in r, f"{op} {f} failed: {r}"
        return r
    def err(self, op, **f):
        r = self.do(op, **f)
        assert isinstance(r.get("error"), str), f"{op} {f} should be an error, got {r}"
    def add(self, page, text, **f):
        r = self.ok("add", page=page, text=text, **f)
        assert isinstance(r.get("id"), str) and r["id"], f"add returned {r}"
        return r["id"]
    def ls(self, page): return self.ok("list", page=page)["blocks"]
    def ids(self, page): return [b["id"] for b in self.ls(page)]
    def texts(self, page): return [b["text"] for b in self.ls(page)]
    def pages(self): return self.ok("pages")["pages"]
    def tasks(self, **f): return [(x["id"], x["page"], x["text"], x["state"]) for x in self.ok("tasks", **f)["tasks"]]
    def snap(self, *pages):
        return self.pages(), [[(b["id"], b["text"], b.get("state"), b.get("depth")) for b in self.ls(p)] for p in pages]


# ---- step 0: build -------------------------------------------------------------------------
def add_and_list(t):
    a, b, c = t.add("Inbox", "first"), t.add("Inbox", "second"), t.add("Other", "elsewhere")
    assert len({a, b, c}) == 3, "ids are not unique"
    assert [(x["id"], x["text"]) for x in t.ls("Inbox")] == [(a, "first"), (b, "second")]
    assert t.ls("Nowhere") == []

def pages_sorted(t):
    assert t.pages() == []
    t.add("Inbox", "x"); t.add("Alpha", "y"); t.add("Inbox", "z")
    assert t.pages() == ["Alpha", "Inbox"]

def empty_text_rejected(t):
    t.add("Inbox", "keep")
    t.err("add", page="Inbox", text=""); t.err("add", page="Inbox", text="   ")
    assert t.texts("Inbox") == ["keep"]

def text_stored_exactly(t):
    odd = ['  say "hi" — [[Página]] \t 100% ', "line one\nline two", "{\"op\": \"x\"}"]
    for s in odd: t.add("Inbox", s)
    assert t.texts("Inbox") == odd

def dirs_independent(t):
    first = t.d
    t.add("Inbox", "one")
    t.d = t.newdir()
    assert t.pages() == []
    t.add("Inbox", "two")
    assert t.texts("Inbox") == ["two"]
    t.d = first
    assert t.texts("Inbox") == ["one"]

# ---- step 1: edit and delete ---------------------------------------------------------------
def edit_keeps_place(t):
    a, b, c = t.add("Inbox", "a"), t.add("Inbox", "b"), t.add("Inbox", "c")
    assert t.ok("edit", id=b, text="B!")["id"] == b
    assert [(x["id"], x["text"]) for x in t.ls("Inbox")] == [(a, "a"), (b, "B!"), (c, "c")]
    t.err("edit", id=b, text="  ")
    assert t.texts("Inbox") == ["a", "B!", "c"]

def delete_removes(t):
    a, b = t.add("Inbox", "a"), t.add("Inbox", "b"); t.add("Other", "o")
    assert t.ok("delete", id=a)["id"] == a
    assert t.texts("Inbox") == ["b"]
    t.ok("delete", id=b)
    assert t.pages() == ["Other"] and t.ls("Inbox") == []

def unknown_id_rejected(t):
    a = t.add("Inbox", "a")
    t.err("edit", id=a + "-nope", text="x"); t.err("delete", id=a + "-nope")
    t.ok("delete", id=a)
    t.err("delete", id=a); t.err("edit", id=a, text="x")

def ids_never_reused(t):
    a, b = t.add("Inbox", "a"), t.add("Inbox", "b")
    t.ok("delete", id=b)
    c = t.add("Inbox", "c")
    t.ok("delete", id=a); t.ok("delete", id=c)
    d = t.add("Inbox", "d")
    assert len({a, b, c, d}) == 4, f"an id was reused: {[a, b, c, d]}"

# ---- step 2: serve mode --------------------------------------------------------------------
def serve_session(t):
    o = t.app.serve(t.d, [{"op": "add", "page": "Inbox", "text": "a"}, {"op": "add", "page": "Inbox", "text": "b"},
                          {"op": "list", "page": "Inbox"}, {"op": "pages"}])
    assert [(x["id"], x["text"]) for x in o[2]["blocks"]] == [(o[0]["id"], "a"), (o[1]["id"], "b")]
    assert o[3] == {"pages": ["Inbox"]}

def serve_survives_bad_requests(t):
    o = t.app.serve(t.d, ["this is not json", {"op": "frobnicate"}, {"op": "add", "page": "Inbox"},
                          {"op": "add", "page": "Inbox", "text": 7}, {"op": "edit", "id": "nope", "text": "x"},
                          {"op": "add", "page": "Inbox", "text": "still alive"}, {"op": "list", "page": "Inbox"}])
    for i in range(5): assert isinstance(o[i].get("error"), str), f"request {i} should be an error, got {o[i]}"
    assert "id" in o[5] and [x["text"] for x in o[6]["blocks"]] == ["still alive"]

def routes_share_one_collection(t):
    a = t.app.call("cli", t.d, "add", page="Inbox", text="from cli")["id"]
    o = t.app.serve(t.d, [{"op": "add", "page": "Inbox", "text": "from serve"}, {"op": "list", "page": "Inbox"}])
    assert [x["id"] for x in o[1]["blocks"]] == [a, o[0]["id"]]
    assert "error" not in t.app.call("cli", t.d, "edit", id=o[0]["id"], text="edited by cli")
    assert t.app.serve(t.d, [{"op": "list", "page": "Inbox"}])[0]["blocks"][1]["text"] == "edited by cli"

def serve_sees_other_writers(t):
    s = Live(t.app, t.d)
    try:
        a = s.ask({"op": "add", "page": "Inbox", "text": "via serve"})["id"]
        b = t.app.call("cli", t.d, "add", page="Inbox", text="via cli")["id"]
        assert [x["id"] for x in s.ask({"op": "list", "page": "Inbox"})["blocks"]] == [a, b]
        c = s.ask({"op": "add", "page": "Inbox", "text": "again"})["id"]
        assert len({a, b, c}) == 3, f"an id was reused: {[a, b, c]}"
        assert [x["id"] for x in t.app.call("cli", t.d, "list", page="Inbox")["blocks"]] == [a, b, c]
    finally:
        s.close()

# ---- step 3: page names --------------------------------------------------------------------
def page_names_fold(t):
    a, b, c = t.add("Inbox", "a"), t.add(" inbox ", "b"), t.add("INBOX", "c"); t.add("Other", "o")
    for name in ("Inbox", "inbox", "  iNBOX  "): assert t.ids(name) == [a, b, c], f"list {name!r}"
    assert t.pages() == ["Inbox", "Other"]

def page_first_spelling(t):
    t.add("  reading List ", "x"); t.add("READING LIST", "y")
    assert t.pages() == ["reading List"]

def empty_page_rejected(t):
    t.err("add", page="", text="x"); t.err("add", page="   ", text="x")
    assert t.pages() == []

# ---- step 4: tasks -------------------------------------------------------------------------
def mark_sets_state(t):
    a, b = t.add("Inbox", "a"), t.add("Inbox", "b")
    states = lambda: [x["state"] for x in t.ls("Inbox")]
    assert states() == ["none", "none"]
    r = t.ok("mark", id=b, state="todo")
    assert (r["id"], r["state"]) == (b, "todo") and states() == ["none", "todo"]
    t.ok("mark", id=b, state="doing"); t.ok("edit", id=b, text="b2")
    assert (t.texts("Inbox")[1], states()[1]) == ("b2", "doing")
    t.err("mark", id=b, state="finished"); t.err("mark", id=a + "-nope", state="todo")
    assert states() == ["none", "doing"]

def tasks_listing(t):
    w1, h1, w2, h2, w3 = (t.add("Work", "w1"), t.add("Home", "h1"), t.add("Work", "w2"),
                          t.add("home", "h2"), t.add("Work", "w3"))
    for i, s in ((w3, "done"), (h2, "todo"), (w1, "todo"), (h1, "doing")): t.ok("mark", id=i, state=s)
    assert t.tasks() == [(h1, "Home", "h1", "doing"), (h2, "Home", "h2", "todo"),
                         (w1, "Work", "w1", "todo"), (w3, "Work", "w3", "done")]
    assert [x[0] for x in t.tasks(state="todo")] == [h2, w1]
    t.ok("mark", id=w1, state="none")
    assert [x[0] for x in t.tasks()] == [h1, h2, w3]

# ---- step 5: undo --------------------------------------------------------------------------
def undo_each_kind(t):
    a, b, c = t.add("Inbox", "a"), t.add("Inbox", "b"), t.add("Inbox", "c")
    t.ok("mark", id=b, state="todo")
    before = t.snap("Inbox")
    for op, f in (("add", dict(page="Inbox", text="d")), ("edit", dict(id=a, text="A")),
                  ("mark", dict(id=b, state="done")), ("delete", dict(id=b))):
        t.ok(op, **f)
        assert t.snap("Inbox") != before
        assert t.ok("undo")["undone"] == op
        assert t.snap("Inbox") == before, f"undoing {op} did not restore the page"

def undo_walks_back(t):
    a, b = t.add("Inbox", "a"), t.add("Other", "b")
    t.ok("edit", id=a, text="a2"); t.ok("delete", id=b)
    assert [t.ok("undo")["undone"] for _ in range(4)] == ["delete", "edit", "add", "add"]
    assert t.pages() == []
    t.err("undo")
    t.add("Inbox", "c")
    assert t.texts("Inbox") == ["c"]

def undo_reaches_other_route(t):
    other = "cli" if t.surface == "serve" else "serve"
    a = t.add("Inbox", "a")
    t.ok("edit", id=a, text="changed")
    assert t.app.call(other, t.d, "undo").get("undone") == "edit"
    assert t.texts("Inbox") == ["a"]

# ---- step 6: nesting -----------------------------------------------------------------------
def outline_order(t):
    a, b = t.add("Inbox", "a"), t.add("Inbox", "b")
    a1, a2 = t.add("Inbox", "a1", parent=a), t.add("inbox", "a2", parent=a)
    a1x, c = t.add("Inbox", "a1x", parent=a1), t.add("Inbox", "c")
    assert [(x["id"], x["depth"]) for x in t.ls("Inbox")] == [(a, 0), (a1, 1), (a1x, 2), (a2, 1), (b, 0), (c, 0)]

def parent_must_be_on_page(t):
    a, o = t.add("Inbox", "a"), t.add("Other", "o")
    t.err("add", page="Inbox", text="x", parent=a + "-nope"); t.err("add", page="Inbox", text="x", parent=o)
    assert t.ids("Inbox") == [a] and t.ids("Other") == [o]

def delete_takes_subtree(t):
    a, b = t.add("Inbox", "a"), t.add("Inbox", "b")
    a1, a2 = t.add("Inbox", "a1", parent=a), t.add("Inbox", "a2", parent=a)
    a1x = t.add("Inbox", "a1x", parent=a1)
    t.ok("mark", id=a1x, state="done")
    before = t.snap("Inbox")
    t.ok("delete", id=a)
    assert t.ids("Inbox") == [b] and t.tasks() == []
    assert t.ok("undo")["undone"] == "delete"
    assert t.snap("Inbox") == before, "undoing the delete did not restore the subtree"
    t.ok("delete", id=a1)
    assert t.ids("Inbox") == [a, a2, b]
    t.err("edit", id=a1x, text="x")

def tasks_follow_outline(t):
    a, b = t.add("Work", "a"), t.add("Work", "b")
    a1 = t.add("Work", "a1", parent=a)
    t.ok("mark", id=b, state="todo"); t.ok("mark", id=a1, state="doing")
    assert [x[0] for x in t.tasks()] == [a1, b]


# (step it arrives at, check, "both" routes | "serve" only)
CHECKS = [
    (0, add_and_list, "both"), (0, pages_sorted, "both"), (0, empty_text_rejected, "both"),
    (0, text_stored_exactly, "both"), (0, dirs_independent, "both"),
    (1, edit_keeps_place, "both"), (1, delete_removes, "both"), (1, unknown_id_rejected, "both"),
    (1, ids_never_reused, "both"),
    (2, serve_session, "serve"), (2, serve_survives_bad_requests, "serve"),
    (2, routes_share_one_collection, "serve"), (2, serve_sees_other_writers, "serve"),
    (3, page_names_fold, "both"), (3, page_first_spelling, "both"), (3, empty_page_rejected, "both"),
    (4, mark_sets_state, "both"), (4, tasks_listing, "both"),
    (5, undo_each_kind, "both"), (5, undo_walks_back, "both"), (5, undo_reaches_other_route, "both"),
    (6, outline_order, "both"), (6, parent_must_be_on_page, "both"), (6, delete_takes_subtree, "both"),
    (6, tasks_follow_outline, "both"),
]


def old_data_still_loads(old, new, k, root):
    """A collection written by the previous step's code must load under this step's code.
    Returns None when the previous code could not write the collection (nothing to compare)."""
    d = Path(root) / "legacy" / "notes"
    cli = lambda app, op, **f: app.call("cli", d, op, **f)
    try:
        ids = {n: cli(old, "add", page=p, text=n)["id"] for n, p in (("w1", "Work"), ("h1", "Home"), ("w2", "Work"))}
        w1_text = "w1"
        if k - 1 >= 1:
            w1_text = "w1 edited"
            cli(old, "edit", id=ids["w1"], text=w1_text)
            cli(old, "delete", id=cli(old, "add", page="Work", text="gone")["id"])
        if k - 1 >= 4: cli(old, "mark", id=ids["w2"], state="todo")
        if k - 1 >= 5: cli(old, "add", page="Home", text="undone"); cli(old, "undo")
        if k == 3: ids["w3"] = cli(old, "add", page="work", text="w3")["id"]      # a second page until step 3
        view = lambda app: [[(b["id"], b["text"], b.get("state")) for b in cli(app, "list", page=p)["blocks"]] for p in ("Work", "Home")]
        was, was_pages = view(old), cli(old, "pages")["pages"]
        assert was[0][0][:2] == (ids["w1"], w1_text) and len(was[0]) == 2 and len(was[1]) == 1
    except Exception:
        return None
    now = view(new)
    if k == 3:
        assert sorted(x[0] for x in now[0]) == sorted([ids["w1"], ids["w2"], ids["w3"]]), f"merged page lost blocks: {now[0]}"
        assert [p.lower() for p in cli(new, "pages")["pages"]] == ["home", "work"]
    else:
        fill = lambda rows: [[(i, x, s or "none") for i, x, s in r] for r in rows] if k == 4 else rows
        assert now == fill(was), f"old collection reads differently: {now} != {was}"
        assert cli(new, "pages")["pages"] == was_pages
    new_id = cli(new, "add", page="Work", text="after upgrade")["id"]
    assert new_id not in ids.values(), "an id was reused after the upgrade"
    if k >= 5:
        assert cli(new, "undo").get("undone") == "add"
        assert view(new) == now, "undo after upgrade changed old blocks"
    if k == 6:
        assert all(b["depth"] == 0 for b in cli(new, "list", page="Work")["blocks"])
    return True


def run_suite(code, k, prev_code=None, only=None):
    """Every check that applies at step k. -> {"new": [passed, total], "old": [passed, total], "failed": [...]}
    'new' = behaviour this step's ticket asked for; 'old' = behaviour from earlier tickets."""
    app, jobs = App(code), []
    with tempfile.TemporaryDirectory() as root:
        for step, fn, kind in CHECKS:
            if step > k: continue
            for surface in (["serve"] if kind == "serve" else ["cli", "serve"] if k >= 2 else ["cli"]):
                arrived = max(step, 2) if surface == "serve" else step
                jobs.append((f"{fn.__name__}[{surface}]", "new" if arrived == k else "old",
                             lambda fn=fn, surface=surface, i=len(jobs): fn(T(app, surface, Path(root) / str(i)))))
        if only: jobs = [j for j in jobs if j[0].startswith(only)]
        elif prev_code is not None:
            jobs.append(("old_data_still_loads", "new", lambda: old_data_still_loads(App(prev_code), app, k, root)))

        def run(job):
            name, group, thunk = job
            try: return name, group, None if thunk() is not None or name != "old_data_still_loads" else "skip"
            except Exception as e: return name, group, f"{type(e).__name__}: {str(e)[:200]}"
        with ThreadPoolExecutor(8) as pool: done = list(pool.map(run, jobs))
    out = {"new": [0, 0], "old": [0, 0], "failed": []}
    for name, group, problem in done:
        if problem == "skip": continue
        out[group][1] += 1
        if problem is None: out[group][0] += 1
        else: out["failed"].append(f"{name}: {problem}")
    return out
