// Reference implementation of all seven tickets. It exists only to prove the hidden checks are
// satisfiable (seq.py --selftest); agents never see it and no arm is compared against it.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

type State = "none" | "todo" | "doing" | "done";
type Block = { id: string; page: string; name: string; text: string; state: State; parent: string | null };
type Change =
  | { op: "add"; block: Block }
  | { op: "edit"; id: string; text: string }
  | { op: "delete"; id: string }
  | { op: "mark"; id: string; state: State }
  | { op: "undo" };
type Req = Record<string, unknown>;

const STATES = ["none", "todo", "doing", "done"];
const key = (page: string) => page.trim().toLowerCase();

function load(dir: string): Change[] {
  const file = join(dir, "log.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

// The log is append-only; an "undo" record cancels the latest change still standing.
function standing(log: Change[]): Change[] {
  const out: Change[] = [];
  for (const c of log) c.op === "undo" ? out.pop() : out.push(c);
  return out;
}

function fold(changes: Change[]): Block[] {
  let blocks: Block[] = [];
  for (const c of changes) {
    if (c.op === "add") blocks.push({ ...c.block });
    else if (c.op === "edit") blocks.find((b) => b.id === c.id)!.text = c.text;
    else if (c.op === "mark") blocks.find((b) => b.id === c.id)!.state = c.state;
    else if (c.op === "delete") {
      const gone = new Set([c.id]);
      for (const b of blocks) if (b.parent && gone.has(b.parent)) gone.add(b.id); // parents precede children
      blocks = blocks.filter((b) => !gone.has(b.id));
    }
  }
  return blocks;
}

function outline(blocks: Block[], page: string) {
  const out: { id: string; text: string; state: State; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const b of blocks) {
      if (b.page !== page || b.parent !== parent) continue;
      out.push({ id: b.id, text: b.text, state: b.state, depth });
      walk(b.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// Display name of each page that has blocks: the spelling of its oldest add on record.
function pageNames(log: Change[], blocks: Block[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const c of log) if (c.op === "add" && !names.has(c.block.page)) names.set(c.block.page, c.block.name);
  const live = new Set(blocks.map((b) => b.page));
  return new Map([...names].filter(([k]) => live.has(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function str(req: Req, field: string): string {
  const v = req[field];
  if (typeof v !== "string") throw new Error(`${field} must be a string`);
  return v;
}
function text(req: Req): string {
  const t = str(req, "text");
  if (!t.trim()) throw new Error("text must not be empty");
  return t;
}

function handle(dir: string, req: Req): unknown {
  const log = load(dir);
  const changes = standing(log);
  const blocks = fold(changes);
  const find = (id: string) => {
    const b = blocks.find((x) => x.id === id);
    if (!b) throw new Error(`no block ${id}`);
    return b;
  };
  const write = (c: Change) => {
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, "log.jsonl"), JSON.stringify(c) + "\n");
  };
  switch (req.op) {
    case "add": {
      const name = str(req, "page").trim();
      if (!name) throw new Error("page must not be empty");
      const parent = req.parent === undefined ? null : str(req, "parent");
      if (parent !== null && find(parent).page !== key(name)) throw new Error("parent is on another page");
      const id = `b${log.filter((c) => c.op === "add").length + 1}`;
      write({ op: "add", block: { id, page: key(name), name, text: text(req), state: "none", parent } });
      return { id };
    }
    case "list": {
      const page = key(str(req, "page"));
      if (!page) throw new Error("page must not be empty");
      return { blocks: outline(blocks, page) };
    }
    case "pages":
      return { pages: [...pageNames(log, blocks).values()] };
    case "edit": {
      const b = find(str(req, "id"));
      write({ op: "edit", id: b.id, text: text(req) });
      return { id: b.id };
    }
    case "delete": {
      const b = find(str(req, "id"));
      write({ op: "delete", id: b.id });
      return { id: b.id };
    }
    case "mark": {
      const b = find(str(req, "id"));
      const state = str(req, "state");
      if (!STATES.includes(state)) throw new Error(`unknown state ${state}`);
      write({ op: "mark", id: b.id, state: state as State });
      return { id: b.id, state };
    }
    case "tasks": {
      const only = req.state === undefined ? null : str(req, "state");
      if (only !== null && !STATES.includes(only)) throw new Error(`unknown state ${only}`);
      const tasks = [];
      for (const [page, name] of pageNames(log, blocks))
        for (const b of outline(blocks, page))
          if (b.state !== "none" && (only === null || b.state === only))
            tasks.push({ id: b.id, page: name, text: b.text, state: b.state });
      return { tasks };
    }
    case "undo": {
      const last = changes.at(-1);
      if (!last) throw new Error("nothing to undo");
      write({ op: "undo" });
      return { undone: last.op };
    }
    default:
      throw new Error(`unknown op ${String(req.op)}`);
  }
}

function fromArgv(argv: string[]): Req {
  const [op, ...rest] = argv;
  const at = rest.indexOf("--parent");
  const parent = at >= 0 ? rest.splice(at, 2)[1] : undefined;
  const fields: Record<string, string[]> = {
    add: ["page", "text"], list: ["page"], pages: [], edit: ["id", "text"], delete: ["id"],
    mark: ["id", "state"], tasks: ["state"], undo: [],
  };
  const req: Req = { op };
  (fields[op] ?? []).forEach((f, i) => { if (rest[i] !== undefined) req[f] = rest[i]; });
  if (parent !== undefined) req.parent = parent;
  return req;
}

function answer(dir: string, make: () => Req): { out: unknown; ok: boolean } {
  try {
    return { out: handle(dir, make()), ok: true };
  } catch (e) {
    return { out: { error: e instanceof Error ? e.message : String(e) }, ok: false };
  }
}

const args = process.argv.slice(2);
if (args[0] !== "--dir" || !args[1] || !args[2]) {
  console.log(JSON.stringify({ error: "usage: notes.ts --dir <path> <command> ..." }));
  process.exit(1);
}
const dir = args[1];
if (args[2] === "serve") {
  for await (const line of createInterface({ input: process.stdin }))
    if (line.trim())
      console.log(JSON.stringify(answer(dir, () => {
        const req = JSON.parse(line);
        if (typeof req !== "object" || req === null || Array.isArray(req)) throw new Error("request must be an object");
        return req;
      }).out));
} else {
  mkdirSync(dir, { recursive: true });
  const { out, ok } = answer(dir, () => fromArgv(args.slice(2)));
  console.log(JSON.stringify(out));
  process.exitCode = ok ? 0 : 1;
}
