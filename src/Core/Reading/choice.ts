/**
 * The reading form's choices, as both windows read and remember them — AI zone.
 *
 * What the person last chose (the AI, the columns, what to look for, the writing language and
 * whether comments add a paraphrase or a translation) is remembered in Ze-Notes' preferences and
 * offered again, in either window. The writing language starts as Ze-Notes' own translation
 * language (`translation-language`), so a person who set one is not asked twice.
 */
import { isOn, names, tick, ticked } from "../Namespaces/names";
import { inNamespace } from "../Namespaces/split";
import ZPrefs from "../ZPrefs";
import Languages from "../Translation/Languages";
import { asThinking } from "./claude";
import type { Thinking } from "./claude";
import { asSendMode } from "./jobs";
import type { SendMode } from "./jobs";
import { DEFAULT_COLUMNS, DEFAULT_INSTRUCTION, parseColumns } from "./prompt";
import type { PassChoice } from "./pass";
import type { ReadingAi } from "./ai";
import type { UsedSettings } from "./history";

export interface FormChoice {
  provider: string;
  instruction: string;
  /** As typed: comma-separated. */
  columns: string;
  /** The namespace chosen for them, in `columns` already; a new one is ticked in the settings when it is used. */
  namespace?: string;
  language: string;
  paraphrase: boolean;
  translation: boolean;
  /** Claude only: how much it thinks before answering (`claude.ts`). */
  thinking: Thinking;
  /** Batch window only, for an AI with a batch API (`batchapi.ts`): send batches instead of asking. */
  batchApi?: boolean;
  /** With the Batch API: one batch per paper, its answers read as it ends, or one for all. */
  batchSend?: SendMode;
}

/**
 * How the reading window opens: kept in front of Zotero while Zotero stays usable, or on its own.
 * Modal was tried and dropped (2026-10-26): with Zotero blocked, "Go to" could not move the PDF
 * until the window closed.
 */
export type WindowMode = "front" | "normal";

const flag = (key: string): boolean => String(ZPrefs.get(key, "false")) === "true";

export function defaultChoice(): FormChoice {
  const iso = String(ZPrefs.get("translation-language", "en") || "en");
  return {
    provider: String(ZPrefs.get("reading-provider", "")),
    instruction: String(ZPrefs.get("reading-instruction", DEFAULT_INSTRUCTION)),
    columns: String(ZPrefs.get("reading-columns", DEFAULT_COLUMNS.join(", "))),
    language: String(ZPrefs.get("reading-language", "") || Languages.getlabel(iso) || "English"),
    paraphrase: flag("reading-paraphrase"),
    translation: flag("reading-translation"),
    thinking: asThinking(ZPrefs.get("reading-thinking", "default")),
    batchApi: flag("reading-batch-api"),
    batchSend: asSendMode(ZPrefs.get("reading-batch-send", "paper")),
  };
}

/** The namespaces to choose from, `null` when the table is not grouped by them, and how one is put before a column. */
export const namespaceForm = () => ({
  // A name with a comma cannot be typed in a list cut at commas.
  namespaces: isOn() ? ticked().filter((n) => !n.includes(",")) : null,
  inNamespace: (column: string, namespace: string): string => inNamespace(column, namespace, names()),
});

export function rememberChoice(choice: FormChoice): void {
  if (choice.namespace && isOn() && !ticked().includes(choice.namespace)) tick(choice.namespace, true);
  ZPrefs.set("reading-provider", choice.provider);
  ZPrefs.set("reading-instruction", choice.instruction);
  ZPrefs.set("reading-columns", choice.columns);
  ZPrefs.set("reading-language", choice.language);
  ZPrefs.set("reading-paraphrase", String(choice.paraphrase));
  ZPrefs.set("reading-translation", String(choice.translation));
  ZPrefs.set("reading-thinking", asThinking(choice.thinking));
  // The single-paper window has no batch choice, and leaves the batch window's as it was.
  if (typeof choice.batchApi === "boolean") ZPrefs.set("reading-batch-api", String(choice.batchApi));
  if (choice.batchSend) ZPrefs.set("reading-batch-send", asSendMode(choice.batchSend));
}

/** The form's choice as a pass takes it: columns parsed, the defaults standing in for nothing typed. */
export function passChoiceOf(choice: FormChoice): PassChoice {
  const columns = parseColumns(choice.columns);
  return {
    instruction: choice.instruction.trim() || DEFAULT_INSTRUCTION,
    columns: columns.length ? columns : [...DEFAULT_COLUMNS],
    comment: {
      language: choice.language.trim() || "English",
      paraphrase: Boolean(choice.paraphrase),
      translation: Boolean(choice.translation),
    },
    thinking: asThinking(choice.thinking),
  };
}

export function windowMode(): WindowMode {
  // "modal", once the default, now reads as "front": the nearest that lets "Go to" work.
  return String(ZPrefs.get("reading-window", "front")) === "normal" ? "normal" : "front";
}

export function setWindowMode(mode: WindowMode): void {
  ZPrefs.set("reading-window", mode);
}

/** Where the window was and how big, so it opens there again. */
export interface Geometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function savedGeometry(): Geometry | null {
  try {
    const g: unknown = JSON.parse(String(ZPrefs.get("reading-geometry", "") || "null"));
    if (typeof g !== "object" || g === null) return null;
    const { x, y, w, h } = g as Record<string, unknown>;
    if (![x, y, w, h].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    // A window too small to use is not put back; the default size is.
    if ((w as number) < 400 || (h as number) < 300) return null;
    return { x: x as number, y: y as number, w: w as number, h: h as number };
  } catch {
    return null;
  }
}

export function saveGeometry(g: Geometry): void {
  ZPrefs.set("reading-geometry", JSON.stringify(g));
}

/**
 * The windows' layout state (which folds are open), by name: `null` when never set, so the page's
 * own rule (the settings open while a PDF has no pass yet) decides the first time.
 */
export const layout = {
  get(key: string): boolean | null {
    const v = String(ZPrefs.get(`reading-ui.${key}`, ""));
    return v === "true" ? true : v === "false" ? false : null;
  },
  set(key: string, open: boolean): void {
    ZPrefs.set(`reading-ui.${key}`, String(open));
  },
};

/**
 * The form's choice as the history keeps it (`history.ts`): the AI by id and by name, and Claude's
 * own settings only when the AI is Claude, the batch ones only from the batch window.
 */
export function usedSettings(choice: FormChoice, ai: ReadingAi, batchWindow: boolean): UsedSettings {
  const pass = passChoiceOf(choice);
  return {
    aiId: ai.id,
    ai: `${ai.label} (${ai.detail})`,
    columns: pass.columns,
    instruction: pass.instruction,
    comment: pass.comment,
    ...(ai.claude ? { thinking: pass.thinking } : {}),
    ...(ai.batch && batchWindow
      ? { batchApi: Boolean(choice.batchApi), ...(choice.batchApi ? { batchSend: asSendMode(choice.batchSend) } : {}) }
      : {}),
  };
}
