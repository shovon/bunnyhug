import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MAX_LENGTH = 500;
// Keep notes.json next to this script, wherever the command is run from.
const DATA_FILE = join(dirname(resolve(process.argv[1] ?? '.')), 'notes.json');

interface Note {
  id: number;
  text: string;
  createdAt: string;
}

function loadNotes(): Note[] {
  if (!existsSync(DATA_FILE)) return [];
  const parsed: unknown = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
  if (!Array.isArray(parsed)) {
    throw new Error(`${DATA_FILE} does not contain a JSON array`);
  }
  return parsed as Note[];
}

function saveNotes(notes: Note[]): void {
  writeFileSync(DATA_FILE, JSON.stringify(notes, null, 2) + '\n', 'utf8');
}

function validateNoteText(raw: string): string {
  const text = raw.trim();
  if (text.length === 0) {
    throw new Error('note must not be empty');
  }
  const length = Array.from(text).length; // count characters, not UTF-16 code units
  if (length > MAX_LENGTH) {
    throw new Error(`note must be at most ${MAX_LENGTH} characters (got ${length})`);
  }
  return text;
}

function main(args: string[]): void {
  const [command, ...rest] = args;

  switch (command) {
    case 'add': {
      const text = validateNoteText(rest.join(' '));
      const notes = loadNotes();
      const id = notes.reduce((max, note) => Math.max(max, note.id), 0) + 1;
      notes.push({ id, text, createdAt: new Date().toISOString() });
      saveNotes(notes);
      console.log(`Added note ${id}.`);
      return;
    }
    case 'list': {
      const notes = loadNotes();
      if (notes.length === 0) {
        console.log('No notes.');
        return;
      }
      for (const note of notes) {
        console.log(`${note.id}. ${note.text}`);
      }
      return;
    }
    default:
      console.error('Usage: node notes.ts add <text> | node notes.ts list');
      process.exitCode = 1;
  }
}

try {
  main(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
