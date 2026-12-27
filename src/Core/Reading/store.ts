/**
 * Every reading pass of each PDF, kept so any of them can be opened again.
 *
 * A run costs the person time and API credit, and its proposals stay worth having: to save more
 * later, to delete a highlight, to add a deleted one back, to change a comment. And passes with
 * different aims sit side by side on one PDF (the gaps today, the method tomorrow). So each PDF
 * keeps all of its passes, newest last, in Ze-Notes' own database (`../Prefs.ts`, the table that
 * also holds the Custom AI presets), under `reading-pass/<libraryID>/<attachmentKey>`.
 *
 * When Zotero merges two PDFs, the passes of the one put in the trash show with the one kept, as its
 * highlights do (`replaced.ts`); the first change to them moves them under the kept one's key.
 *
 * Each pass carries the settings it ran with, the full prompt included, so what produced a
 * highlight can always be shown.
 *
 * Whether a proposal is saved is not stored but asked of Zotero when a pass is opened: its
 * highlight has the key the pass gave it, so one deleted in Zotero since reads as unsaved, and one
 * saved from another window reads as saved.
 *
 * A pass that cannot be stored is held until Zotero closes (`addOrHold`): it shows with the others, and is
 * stored with the next change to them.
 *
 * What is stored and cannot be read is never written over: it is first set aside, as it is, under
 * `reading-pass-damaged/<libraryID>/<attachmentKey>/<date>`, and the person is told.
 */
import Prefs from "../Prefs";
import type { Thinking } from "./claude";
import type { CommentOptions, Proposal } from "./prompt";
import type { Found } from "./propose";
import { replacedKeys } from "./replaced";
import { turns } from "./turns";

export interface KeptItem {
  found: Found;
  column: string;
  comment: string;
  checked: boolean;
  /** Saved at least once: a key Zotero has seen is not used again after a deletion. */
  savedOnce?: boolean;
}

/** What a pass ran with: shown on request, for transparency. */
export interface PassSettings {
  ai: string;
  /** The AI's id (`ai.ts`), so "Use these settings" picks the same one; absent on early passes. */
  aiId?: string;
  instruction: string;
  columns: string[];
  /** What the comments held besides the summary, and their language; absent on early passes. */
  comment?: CommentOptions;
  /** Claude only: the level of thinking asked for; absent for the other AIs and on early passes. */
  thinking?: Thinking;
  /** Claude only: the Message Batches API batch it was answered in, when it was. */
  batchId?: string;
  /** The system prompt sent with every part, word for word. */
  systemPrompt: string;
  /** How the paper was cut into requests, and how many passages each could propose. */
  chunkChars: number;
  maxPerChunk: number;
}

export interface KeptRun {
  version: 2;
  /** Unique within the PDF: the date it was made, with a key after it when it came through MCP. */
  id: string;
  date: string;
  /** "DeepSeek (deepseek-chat)": which AI made it. */
  ai: string;
  instruction: string;
  columns: string[];
  settings: PassSettings;
  items: KeptItem[];
  missing: Proposal[];
  problems: string[];
}

interface KeptFile {
  version: 2;
  runs: KeptRun[];
}

const PREFIX = "reading-pass/";
const DAMAGED = "reading-pass-damaged/";
const keyOf = (libraryID: number, attachmentKey: string): string => `${PREFIX}${libraryID}/${attachmentKey}`;

/**
 * One pass as written on 2026-10-26 before passes were listed (`version: 1`, one per PDF), made
 * into a pass of today's shape so it is not lost: its settings are what it recorded, and the
 * prompt it did not record is said to be unknown.
 */
function fromVersion1(v: Record<string, unknown>): KeptRun | null {
  if (v["version"] !== 1 || !Array.isArray(v["items"]) || !Array.isArray(v["columns"])) return null;
  const date = String(v["date"] ?? new Date(0).toISOString());
  const columns = v["columns"] as string[];
  return {
    version: 2,
    id: date,
    date,
    ai: String(v["ai"] ?? ""),
    instruction: String(v["instruction"] ?? ""),
    columns,
    settings: {
      ai: String(v["ai"] ?? ""),
      instruction: String(v["instruction"] ?? ""),
      columns,
      systemPrompt: "(not recorded: this pass was made before passes kept their prompt)",
      chunkChars: 0,
      maxPerChunk: 0,
    },
    items: v["items"] as KeptItem[],
    missing: (v["missing"] as Proposal[]) ?? [],
    problems: (v["problems"] as string[]) ?? [],
  };
}

function isRun(value: unknown): value is KeptRun {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return v["version"] === 2 && typeof v["id"] === "string" && Array.isArray(v["items"]);
}

/** The passes in what is stored, and whether that is all there is in it: a damaged one is left out. */
function read(raw: unknown): { runs: KeptRun[]; whole: boolean } {
  if (!raw) return { runs: [], whole: true };
  try {
    const d = JSON.parse(String(raw)) as Record<string, unknown>;
    if (d["version"] === 2 && Array.isArray(d["runs"])) {
      const runs = (d["runs"] as unknown[]).filter(isRun);
      return { runs, whole: runs.length === d["runs"].length };
    }
    const old = fromVersion1(d);
    return old ? { runs: [old], whole: true } : { runs: [], whole: false };
  } catch {
    // Passes that will not read are no passes; the window starts empty.
    return { runs: [], whole: false };
  }
}

/** The passes that could not be stored, by the key they go under. */
const held = new Map<string, KeptRun[]>();

/** By id: of two with the same, the later in the list is the one that counts. */
const oneOfEach = (runs: KeptRun[]): KeptRun[] => [...new Map(runs.map((run) => [run.id, run])).values()];

/** The passes kept under this PDF's own key, and those held. Throws when the database cannot be read. */
async function ownRuns(libraryID: number, attachmentKey: string): Promise<KeptRun[]> {
  const key = keyOf(libraryID, attachmentKey);
  return oneOfEach([...read(await Prefs.get(key)).runs, ...(held.get(key) ?? [])]);
}

/** Before what is stored under a key is written over or removed: keeps it elsewhere when it cannot all be read. */
async function setAside(key: string): Promise<void> {
  const raw = await Prefs.get(key);
  if (read(raw).whole) return;
  const aside = `${DAMAGED}${key.slice(PREFIX.length)}/${new Date().toISOString()}`;
  await Prefs.set(aside, String(raw));
  const win = Zotero.getMainWindow();
  const message =
    "Some earlier reading passes of a PDF could not be read: what is stored is damaged. It is not deleted, but kept " +
    `in Ze-Notes' database as "${aside}". The highlights saved in Zotero are still there.`;
  // Not at once: a batch being read would wait for the answer.
  win?.setTimeout(() => win.alert(message), 0);
}

/** As `loadRuns`, but throws when the database cannot be read: the list is then not to be written back. */
async function allRuns(libraryID: number, attachmentKey: string): Promise<KeptRun[]> {
  const own = await ownRuns(libraryID, attachmentKey);
  const replaced = replacedKeys(libraryID, attachmentKey);
  const merged = (await Promise.all(replaced.map((key) => ownRuns(libraryID, key)))).flat();
  if (merged.length === 0) return own;
  // By id, the PDF's own last: a pass moved here already is the one that carries the later edits.
  const byId = new Map([...merged, ...own].map((run) => [run.id, run]));
  return [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Every pass of this PDF and of those merged into it, oldest first; none when it has never been read. */
export async function loadRuns(libraryID: number, attachmentKey: string): Promise<KeptRun[]> {
  try {
    return await allRuns(libraryID, attachmentKey);
  } catch {
    // Passes that cannot be read are not shown; the window has those held, if any.
    return held.get(keyOf(libraryID, attachmentKey)) ?? [];
  }
}

const inTurn = turns();

/**
 * Changes a PDF's passes, bringing in those of the PDFs merged into it. One change at a time, over
 * all PDFs since one change can touch several, so none is written over another.
 */
function changeRuns(libraryID: number, attachmentKey: string, change: (runs: KeptRun[]) => KeptRun[]): Promise<void> {
  const key = keyOf(libraryID, attachmentKey);
  return inTurn("passes", async () => {
    const moved: string[] = [];
    for (const replaced of replacedKeys(libraryID, attachmentKey)) {
      if ((await ownRuns(libraryID, replaced)).length > 0) moved.push(keyOf(libraryID, replaced));
    }
    const file: KeptFile = { version: 2, runs: change(await allRuns(libraryID, attachmentKey)) };
    for (const changed of [key, ...moved]) await setAside(changed);
    await Prefs.set(key, JSON.stringify(file));
    held.delete(key);
    // Only once they are safe under the new key.
    for (const old of moved) {
      await Prefs.remove(old);
      held.delete(old);
    }
  });
}

/** Adds a pass, newest last. */
export async function addRun(libraryID: number, attachmentKey: string, run: KeptRun): Promise<void> {
  await changeRuns(libraryID, attachmentKey, (runs) => [...runs.filter((r) => r.id !== run.id), run]);
}

/**
 * Adds a pass that was paid for and cannot be had again: when it cannot be stored it is held, and the person is told.
 * Not for what can be read again later, such as a batch's answers.
 */
export async function addOrHold(libraryID: number, attachmentKey: string, run: KeptRun): Promise<void> {
  try {
    await addRun(libraryID, attachmentKey, run);
  } catch (e) {
    const key = keyOf(libraryID, attachmentKey);
    const said = held.size > 0;
    held.set(key, oneOfEach([...(held.get(key) ?? []), run]));
    // Once, not for each paper of a long list.
    if (said) return;
    const why = String((e as Error)?.message ?? e);
    const win = Zotero.getMainWindow();
    const message = `Reading passes cannot be stored now (${why}).\n\nThey are kept until Zotero closes: save their highlights before.`;
    // Not at once: the papers still to be read would wait for the answer.
    win?.setTimeout(() => win.alert(message), 0);
  }
}

/** Forgets one pass. Highlights it saved stay in Zotero; that is the caller's to decide. */
export async function removeRun(libraryID: number, attachmentKey: string, id: string): Promise<void> {
  await changeRuns(libraryID, attachmentKey, (runs) => runs.filter((r) => r.id !== id));
}

/** Replaces one pass, by its id, with its edits. */
export async function updateRun(libraryID: number, attachmentKey: string, run: KeptRun): Promise<void> {
  await changeRuns(libraryID, attachmentKey, (runs) => runs.map((r) => (r.id === run.id ? run : r)));
}

/** Gives columns another name in every pass of every PDF; what the AI was asked stays as it was sent. */
export function renamePasses(change: (column: string) => string): Promise<void> {
  const list = (columns: string[]): string[] => [...new Set(columns.map(change))];
  return inTurn("passes", async () => {
    for (const key of Object.keys(await Prefs.search(PREFIX))) {
      const [, libraryID, attachmentKey] = /^reading-pass\/(\d+)\/(\w+)$/.exec(key) ?? [];
      if (!libraryID || !attachmentKey) continue;
      const runs = await ownRuns(Number(libraryID), attachmentKey);
      const renamed = runs.map((run) => ({
        ...run,
        columns: list(run.columns),
        settings: { ...run.settings, columns: list(run.settings.columns) },
        items: run.items.map((item) => ({
          ...item,
          column: change(item.column),
          found: { ...item.found, column: change(item.found.column) },
        })),
        missing: run.missing.map((m) => ({ ...m, column: change(m.column) })),
      }));
      if (JSON.stringify(renamed) === JSON.stringify(runs)) continue;
      const file: KeptFile = { version: 2, runs: renamed };
      await setAside(key);
      await Prefs.set(key, JSON.stringify(file));
      held.delete(key);
    }
  });
}

/** Whether the highlight a proposal was given its key for exists in Zotero now. */
export function isSaved(libraryID: number, found: Found): boolean {
  const item: any = Zotero.Items.getByLibraryAndKey(libraryID, found.key);
  return Boolean(item && !item.deleted && item.isAnnotation?.());
}
