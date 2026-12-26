/**
 * The settings used before, per selection and anywhere — AI zone.
 *
 * Every Read (or Send, for a Claude batch) records the settings it ran with, in Ze-Notes' own
 * database (`../Prefs.ts`):
 *
 * - for the selection it ran on, under `reading-history/<scope>`: a collection, several collections
 *   together, a selection of items, or a PDF. A window opens with the settings last used for its
 *   selection, and lists the others to use again;
 * - for several collections together, for each of those collections too, so each can later be run
 *   on its own with the same settings;
 * - anywhere, under `reading-history-global`, offered in every window when asked for (a tick box:
 *   shown always, it could be mistaken for this selection's own).
 *
 * The same settings used again are not listed twice: the earlier entry moves to the top. Pinned
 * settings, offered in every window, are the named sets of `presets.ts`. The user's request,
 * 2026-10-28.
 */
import Prefs from "../Prefs";
import type { Thinking } from "./claude";
import type { SendMode } from "./jobs";
import type { CommentOptions } from "./prompt";

/** A set of settings as the form has them: what a history entry and a pinned set both hold. */
export interface UsedSettings {
  aiId: string;
  /** "Claude (claude-opus-5-5)". */
  ai: string;
  columns: string[];
  instruction: string;
  comment: CommentOptions;
  thinking?: Thinking;
  /** The batch window's Claude Batch API choices. */
  batchApi?: boolean;
  batchSend?: SendMode;
}

export interface HistoryEntry extends UsedSettings {
  /** When last used, ISO. */
  used: string;
  /** Where: "Literature Matrix", "3 selected items", a PDF's title. */
  where: string;
}

const HERE = (scope: string): string => `reading-history/${scope}`;
const GLOBAL = "reading-history-global";
const MAX_HERE = 20;
const MAX_GLOBAL = 40;

/** The settings alone, in a fixed order, to tell two entries apart. */
function settingsKey(s: UsedSettings): string {
  return JSON.stringify([
    s.aiId,
    s.ai,
    s.columns,
    s.instruction,
    [s.comment?.language, Boolean(s.comment?.paraphrase), Boolean(s.comment?.translation)],
    s.thinking ?? "default",
    Boolean(s.batchApi),
    s.batchApi ? (s.batchSend ?? "paper") : null,
  ]);
}

async function read(key: string): Promise<HistoryEntry[]> {
  try {
    const raw = await Prefs.get(key);
    const list: unknown = raw ? JSON.parse(String(raw)) : [];
    return Array.isArray(list) ? (list as HistoryEntry[]).filter((e) => Array.isArray(e?.columns)) : [];
  } catch {
    return [];
  }
}

/** Changes to the lists, one at a time, so two windows recording at once both count. */
let last: Promise<unknown> = Promise.resolve();
function serial(task: () => Promise<void>): Promise<void> {
  const run = last.then(task, task);
  last = run.catch(() => undefined);
  return run;
}

async function add(key: string, entry: HistoryEntry, max: number): Promise<void> {
  const k = settingsKey(entry);
  const list = (await read(key)).filter((e) => settingsKey(e) !== k);
  await Prefs.set(key, JSON.stringify([entry, ...list].slice(0, max)));
}

/** Records settings just used, for each of `scopes` and anywhere. */
export function recordUse(scopes: string[], where: string, settings: UsedSettings): Promise<void> {
  const entry: HistoryEntry = { ...settings, used: new Date().toISOString(), where };
  return serial(async () => {
    for (const scope of new Set(scopes)) await add(HERE(scope), entry, MAX_HERE);
    await add(GLOBAL, entry, MAX_GLOBAL);
  });
}

/** The settings used for a selection, newest first. */
export const historyOf = (scope: string): Promise<HistoryEntry[]> => read(HERE(scope));

/** The settings used anywhere, newest first. */
export const globalHistory = (): Promise<HistoryEntry[]> => read(GLOBAL);

/** Gives columns another name in every list; entries that are then the same are listed once. */
export function renameHistory(change: (column: string) => string): Promise<void> {
  return serial(async () => {
    for (const key of Object.keys(await Prefs.search("reading-history"))) {
      if (key !== GLOBAL && !key.startsWith(HERE(""))) continue;
      const list = await read(key);
      if (!list.some((e) => e.columns.some((c) => change(c) !== c))) continue;
      const renamed = list.map((e) => ({ ...e, columns: [...new Set(e.columns.map(change))] }));
      const keys = renamed.map(settingsKey);
      await Prefs.set(key, JSON.stringify(renamed.filter((_, i) => keys.indexOf(keys[i]!) === i)));
    }
  });
}

/** Forgets one entry of a selection's list, or of the list of anywhere when `scope` is null. */
export function forget(scope: string | null, entry: UsedSettings): Promise<void> {
  const key = scope === null ? GLOBAL : HERE(scope);
  const k = settingsKey(entry);
  return serial(async () => {
    await Prefs.set(key, JSON.stringify((await read(key)).filter((e) => settingsKey(e) !== k)));
  });
}
