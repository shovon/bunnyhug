import { readFileSync, writeFileSync, renameSync } from "node:fs";

const NOTES_FILE = "notes.json";
const MAX_LENGTH = 500;

type NoteText = string & { readonly __brand: "NoteText" };
type Note = { readonly text: NoteText; readonly createdAt: string };

type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

// The only place the note rule lives: non-empty, at most 500 characters.
export function parseNoteText(input: string): ParseResult<NoteText> {
  const text = input.trim();
  if (text.length === 0) return { ok: false, error: "Note must not be empty." };
  const length = [...text].length; // count code points, not UTF-16 units
  if (length > MAX_LENGTH) {
    return { ok: false, error: `Note must be at most ${MAX_LENGTH} characters (got ${length}).` };
  }
  return { ok: true, value: text as NoteText };
}

function loadNotes(path: string): Note[] {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error(`${path} is not a JSON array.`);
  return data.map((item, i) => {
    const parsed = typeof item?.text === "string" ? parseNoteText(item.text) : null;
    if (!parsed?.ok || typeof item.createdAt !== "string") {
      throw new Error(`${path}: invalid note at index ${i}.`);
    }
    return { text: parsed.value, createdAt: item.createdAt };
  });
}

function saveNotes(path: string, notes: readonly Note[]): void {
  // Write to a temp file then rename, so a crash never leaves a truncated file.
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(notes, null, 2) + "\n");
  renameSync(tmp, path);
}

function main(argv: readonly string[]): number {
  const [command, ...rest] = argv;
  switch (command) {
    case "add": {
      const parsed = parseNoteText(rest.join(" "));
      if (!parsed.ok) {
        console.error(parsed.error);
        return 1;
      }
      const notes = loadNotes(NOTES_FILE);
      saveNotes(NOTES_FILE, [...notes, { text: parsed.value, createdAt: new Date().toISOString() }]);
      console.log(`Added note #${notes.length + 1}.`);
      return 0;
    }
    case "list": {
      const notes = loadNotes(NOTES_FILE);
      if (notes.length === 0) console.log("No notes.");
      notes.forEach((n, i) => console.log(`${i + 1}. ${n.text}`));
      return 0;
    }
    default:
      console.error("Usage: node notes.ts add <text> | node notes.ts list");
      return 1;
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
