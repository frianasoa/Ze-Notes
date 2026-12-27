/**
 * The reading pass for many papers (see `../Extensions.ts`).
 *
 * Right-click a collection, or a selection of items, and choose "Ze-Notes: Reading pass…". A
 * window lists the papers with a tick box each; the ticked ones are read one after another, each
 * in a background reader tab (`background.ts`), with the same pass as a single paper (`pass.ts`).
 * Nothing is saved to Zotero here: each run is kept per PDF, and "Review" opens the paper with its
 * reading window, where the proposals are looked over and saved. Decided with the user,
 * 2026-10-26: a window of its own (the Ze-Notes table is not changed), review first, one by one.
 */
import Config from "../../Config";
import SettingsPage, { MY_AIS } from "../SettingsPage";
import Garbage from "../Garbage";
import Prefs from "../Prefs";
import { createXULElement } from "../../globals";
import { checkUsable, readingAis, whyAbsent } from "./ai";
import type { NotUsable, ReadingAis } from "./ai";
import { showReader, withReader } from "./background";
import { defaultChoice, layout, namespaceForm, passChoiceOf, rememberChoice, usedSettings } from "./choice";
import { showTab } from "./host";
import type { FormChoice } from "./choice";
import { forget, globalHistory, historyOf, recordUse } from "./history";
import type { HistoryEntry, UsedSettings } from "./history";
import { BATCH_HOURS } from "./batchapi";
import { asSendMode, cancelJob, checkJob, discardJob, listJobs, notRead, submitJob } from "./jobs";
import type { Again, BatchJob, NotRead } from "./jobs";
import { passFor } from "./pass";
import { deletePreset, listPresets, savePreset } from "./presets";
import type { Preset } from "./presets";
import { isSaved, loadRuns } from "./store";

/** One paper in the list. */
export interface PaperRow {
  itemID: number;
  /** "Blokker et al. (2023)". */
  label: string;
  title: string;
  /** The PDF read, or null when the item has none. */
  attachmentID: number | null;
  /** The PDF's page count, to judge the time and the cost before reading; null when unknown. */
  pages?: number | null;
  /** Its word count, from Zotero's full-text cache; null when Zotero has not indexed it. */
  words?: number | null;
  why?: string;
  /** Its latest reading pass, if any, and how many passes it has in all. */
  last?: { date: string; found: number; saved: number; ai: string; passes: number };
}

export interface BatchController {
  title: string;
  defaults: FormChoice;
  /** The namespaces offered for the columns (`choice.ts`). */
  namespaces: string[] | null;
  inNamespace(column: string, namespace: string): string;
  /** Which folds were open, kept between openings. */
  layout: typeof layout;
  papers(): Promise<PaperRow[]>;
  /** A paper's page and word counts, its PDF indexed by Zotero first when it was not; null without a PDF. */
  count(itemID: number): Promise<{ pages: number | null; words: number | null } | null>;
  /** The papers ticked when this collection (or selection) was last open here; null the first time. */
  ticked(): Promise<number[] | null>;
  rememberTicked(itemIDs: number[]): Promise<void>;
  providers(): Promise<{
    usable: Array<{ id: string; label: string; detail: string; claude: boolean; batch: boolean }>;
    notUsable: NotUsable[];
  }>;
  /** Why an AI chosen before is not among them, by its id, for the person. */
  whyAbsent(id: string): string;
  openSettings(): void;
  /**
   * Reads the papers one by one. `onPaper` is told as each starts and ends; `shouldStop` is asked
   * between papers, so Stop lets the paper in hand finish rather than throwing its cost away. An
   * AI that can no longer be used stops the rest in the same way, with the reason.
   *
   * With an AI that has a batch API (Claude, OpenAI, Gemini) and `batchApi`, the papers are read and sent as batches instead (`jobs.ts`), one per
   * paper or one for all (`batchSend`); each paper sent is told with `waiting`, and the job returned.
   */
  run(
    choice: FormChoice,
    itemIDs: number[],
    hooks: {
      onProgress(itemID: number, message: string): void;
      onPaper(itemID: number, outcome: { ok: boolean; message: string; row?: PaperRow; waiting?: boolean }): void;
      shouldStop(): boolean;
    },
  ): Promise<BatchJob | null>;
  /** The hours after which each service gives up what it has not answered, by the AI's id. */
  batchHours: Record<string, number>;
  /** The batches still waiting to be read, from any collection. */
  jobs(): Promise<BatchJob[]>;
  /** The papers of a batch whose answers could not be read, and why. */
  notRead(job: BatchJob): NotRead[];
  /**
   * Asks how far a batch has got, and reads its answers once it has ended; null when done with. `again` tries the
   * papers of `notRead` too, or makes their pass "without" what is missing.
   */
  checkJob(
    id: string,
    hooks: {
      onProgress(itemID: number, message: string): void;
      onPaper(itemID: number, outcome: { ok: boolean; message: string; row?: PaperRow; waiting?: boolean }): void;
    },
    again?: Again,
  ): Promise<BatchJob | null>;
  cancelJob(id: string): Promise<BatchJob | null>;
  /** Null once forgotten; else it is kept, and why it could not be cancelled. `anyway` forgets it all the same. */
  discardJob(id: string, anyway?: boolean): Promise<string | null>;
  review(itemID: number): Promise<void>;
  /** The pinned settings, offered in every Reading pass window. */
  presets(): Promise<Preset[]>;
  savePreset(preset: Omit<Preset, "saved">): Promise<Preset>;
  deletePreset(name: string): Promise<void>;
  /** The settings used before: for this selection (newest first), and anywhere. */
  history(): Promise<{ here: HistoryEntry[]; anywhere: HistoryEntry[] }>;
  /** Forgets one entry, of this selection's list or of the list of anywhere. */
  forgetHistory(entry: UsedSettings, anywhere: boolean): Promise<void>;
}

function labelOf(item: any): string {
  const creator = String(item.firstCreator || "").trim();
  const year = String(item.getField?.("date", true, true) || "").slice(0, 4);
  return [creator, year && `(${year})`].filter(Boolean).join(" ") || String(item.getDisplayTitle?.() || "Item");
}

/**
 * A PDF's page count: from Zotero's full-text index when it has indexed the file (no reading
 * needed), else from the PDF worker extracting a single page, which reports the total as well.
 */
async function pageCountOf(attachmentID: number): Promise<number | null> {
  try {
    const fulltext = (Zotero as any).Fulltext ?? (Zotero as any).FullText;
    const row = await fulltext?.getPages?.(attachmentID);
    const total = Number(row?.total);
    if (total > 0) return total;
  } catch {
    // Not indexed; ask the worker below.
  }
  try {
    const result = await (Zotero as any).PDFWorker.getFullText(attachmentID, 1);
    const total = Number(result?.totalPages);
    if (total > 0) return total;
  } catch {
    // A PDF the worker cannot open shows no count; reading it will say why.
  }
  return null;
}

/**
 * A PDF's word count, from the text Zotero extracted when it indexed the file (its full-text cache,
 * a plain text file beside the PDF), so no PDF is opened to count. Words are what is separated by
 * spaces, which undercounts Japanese and Chinese; it is a guide to the size, not a measure.
 */
async function wordCountOf(attachment: any): Promise<number | null> {
  try {
    const fulltext = (Zotero as any).Fulltext ?? (Zotero as any).FullText;
    const file = fulltext?.getItemCacheFile?.(attachment);
    if (!file?.exists?.()) return null;
    const text: string = await (Zotero as any).File.getContentsAsync(file);
    const words = text.split(/\s+/).filter(Boolean).length;
    return words > 0 ? words : null;
  } catch {
    return null;
  }
}

/**
 * The words of a PDF Zotero has not indexed yet: Zotero is asked to index it now (what it does by
 * itself when a file is added, and what its full-text search uses), and the words are read from
 * that index. When Zotero still keeps no text for it, the PDF worker extracts the text to count.
 */
async function indexAndCount(attachment: any): Promise<number | null> {
  try {
    const fulltext = (Zotero as any).Fulltext ?? (Zotero as any).FullText;
    await fulltext?.indexItems?.([attachment.id], { ignoreErrors: true });
  } catch {
    // Not indexed; the worker below.
  }
  const words = await wordCountOf(attachment);
  if (words) return words;
  try {
    const result = await (Zotero as any).PDFWorker.getFullText(attachment.id, null);
    const n = String(result?.text ?? "")
      .split(/\s+/)
      .filter(Boolean).length;
    return n > 0 ? n : null;
  } catch {
    return null;
  }
}

async function rowFor(item: any): Promise<PaperRow> {
  const row: PaperRow = {
    itemID: item.id,
    label: labelOf(item),
    title: String(item.getField?.("title") || ""),
    attachmentID: null,
  };
  const attachment: any = await item.getBestAttachment?.();
  if (!attachment || !attachment.isPDFAttachment?.()) {
    row.why = "no PDF";
    return row;
  }
  if (!(await attachment.fileExists())) {
    row.why = "PDF file not on this computer";
    return row;
  }
  row.attachmentID = attachment.id;
  row.pages = await pageCountOf(attachment.id);
  row.words = await wordCountOf(attachment);
  const runs = await loadRuns(attachment.libraryID, attachment.key);
  const run = runs[runs.length - 1];
  if (run) {
    row.last = {
      date: run.date,
      found: run.items.length,
      saved: run.items.filter((i) => isSaved(attachment.libraryID, i.found)).length,
      ai: run.ai,
      passes: runs.length,
    };
  }
  return row;
}

/** Opens the single-paper reading window on a reader; given by `index.ts`, which owns it. */
type OpenReading = (reader: any) => void;
let openReading: OpenReading = () => undefined;

/**
 * Which papers were ticked, kept per collection (or per selection of items) in Ze-Notes' own
 * database, under `reading-batch/<scope>`, by item key: opening the same collection again finds
 * the same papers ticked. The user's request, 2026-10-26.
 */
const tickedKey = (scope: string): string => `reading-batch/${scope}`;

/**
 * `scope` names the selection, for its ticks and its settings; `inherit` the selections that also
 * keep the settings used here: each collection of several opened together, so each can be run on
 * its own with them later.
 */
function controllerFor(title: string, scope: string, inherit: string[], items: any[]): BatchController {
  /** The AIs as the window shows them. */
  let ais: ReadingAis | null = null;
  const byID = new Map(items.map((i) => [i.id as number, i]));
  const byKey = new Map(items.map((i) => [`${i.libraryID}/${i.key}`, i.id as number]));

  return {
    title,
    defaults: defaultChoice(),
    ...namespaceForm(),
    layout,
    async papers() {
      const rows: PaperRow[] = [];
      for (const item of items) rows.push(await rowFor(item));
      return rows;
    },
    async count(itemID) {
      const attachment: any = await byID.get(itemID)?.getBestAttachment?.();
      if (!attachment?.isPDFAttachment?.() || !(await attachment.fileExists())) return null;
      const words = (await wordCountOf(attachment)) ?? (await indexAndCount(attachment));
      return { pages: await pageCountOf(attachment.id), words };
    },
    async ticked() {
      try {
        const raw = await Prefs.get(tickedKey(scope));
        if (!raw) return null;
        const keys: unknown = JSON.parse(String(raw));
        if (!Array.isArray(keys)) return null;
        return keys.map((k) => byKey.get(String(k))).filter((id): id is number => typeof id === "number");
      } catch {
        return null;
      }
    },
    async rememberTicked(itemIDs) {
      const keys = itemIDs
        .map((id) => byID.get(id))
        .filter(Boolean)
        .map((item) => `${item.libraryID}/${item.key}`);
      await Prefs.set(tickedKey(scope), JSON.stringify(keys));
    },
    async providers() {
      const found = await readingAis();
      ais = found;
      return {
        usable: found.usable.map(({ id, label, detail, claude, batch }) => ({
          id,
          label,
          detail,
          claude: Boolean(claude),
          batch: Boolean(batch),
        })),
        notUsable: found.notUsable,
      };
    },
    whyAbsent: (id) => (ais ? whyAbsent(ais, id) : ""),
    openSettings() {
      SettingsPage.open(MY_AIS);
    },
    async run(choice, itemIDs, hooks) {
      const ai = ais?.usable.find((a) => a.id === choice.provider);
      if (!ai) throw new Error("Choose an AI first.");
      await checkUsable(ai.id);
      rememberChoice(choice);
      await recordUse([scope, ...inherit], title, usedSettings(choice, ai, true));
      const passChoice = passChoiceOf(choice);

      if (ai.batch && choice.batchApi) {
        const papers: Array<{ itemID: number; attachmentID: number; label: string }> = [];
        for (const itemID of itemIDs) {
          const item = byID.get(itemID);
          if (!item) continue;
          const row = await rowFor(item);
          if (row.attachmentID) papers.push({ itemID, attachmentID: row.attachmentID, label: row.label });
          else hooks.onPaper(itemID, { ok: false, message: row.why ?? "no PDF", row });
        }
        return submitJob({
          title,
          provider: ai.id,
          ai: `${ai.label} (${ai.detail})`,
          model: ai.model ?? ai.detail,
          choice: passChoice,
          mode: asSendMode(choice.batchSend),
          papers,
          onProgress: hooks.onProgress,
          onSent: (itemID) =>
            hooks.onPaper(itemID, {
              ok: true,
              waiting: true,
              message: "Sent, waiting for the answers",
            }),
          onSkipped: (itemID, why) => hooks.onPaper(itemID, { ok: false, message: why }),
          shouldStop: hooks.shouldStop,
          checkAi: () => checkUsable(ai.id),
        });
      }

      for (const itemID of itemIDs) {
        if (hooks.shouldStop()) break;
        const item = byID.get(itemID);
        if (!item) continue;
        await checkUsable(ai.id);
        const row = await rowFor(item);
        if (!row.attachmentID) {
          hooks.onPaper(itemID, { ok: false, message: row.why ?? "no PDF", row });
          continue;
        }
        try {
          hooks.onProgress(itemID, "Opening the PDF…");
          const run = await withReader(row.attachmentID, (reader) =>
            passFor(reader, ai, passChoice, (m) => hooks.onProgress(itemID, m)),
          );
          const missing = run.missing.length ? `, ${run.missing.length} not in the PDF` : "";
          const problems = run.problems.length ? ` (${run.problems.length} part(s) could not be read)` : "";
          hooks.onPaper(itemID, {
            ok: true,
            message: `${run.items.length} found${missing}${problems}`,
            row: await rowFor(item),
          });
        } catch (e) {
          hooks.onPaper(itemID, { ok: false, message: String((e as Error)?.message ?? e) });
        }
      }
      return null;
    },
    batchHours: BATCH_HOURS,
    jobs: listJobs,
    notRead,
    checkJob(id, hooks, again) {
      const { onProgress } = hooks;
      const onPaper: typeof hooks.onPaper = async (itemID, outcome) => {
        // A paper of another collection's batch has no row here; the outcome is told all the same.
        const item = byID.get(itemID) ?? (Zotero.Items.get(itemID) as any);
        const row = item ? await rowFor(item).catch(() => undefined) : undefined;
        hooks.onPaper(itemID, { ...outcome, row });
      };
      return checkJob(id, { onProgress, onPaper }, again);
    },
    cancelJob,
    discardJob,
    async review(itemID) {
      const item = byID.get(itemID);
      const row = item ? await rowFor(item) : null;
      if (!row?.attachmentID) return;
      const reader = await showReader(row.attachmentID);
      // The single-paper window opens on the run just kept, ready to review and save.
      openReading(reader);
    },
    presets: listPresets,
    savePreset,
    deletePreset,
    async history() {
      return { here: await historyOf(scope), anywhere: await globalHistory() };
    },
    forgetHistory: (entry, anywhere) => forget(anywhere ? null : scope, entry),
  };
}

/**
 * Opens a batch as a tab of the one Reading pass window (`host.ts`); the same collection, or the
 * same selection, brings its tab forward instead of opening a second. False when there was no
 * paper to list.
 */
function openBatch(title: string, scope: string, items: any[], inherit: string[] = []): boolean {
  const regular = items.filter((i) => i?.isRegularItem?.());
  if (regular.length === 0) return false;
  showTab({
    id: `batch:${scope}`,
    kind: "batch",
    title: `Papers: ${title}`,
    controller: controllerFor(title, scope, inherit, regular),
  });
  return true;
}

/**
 * The papers of the collections selected in the library, each paper once. Zotero 11 selects
 * several collections and removed `getSelectedCollection()` (it throws); Zotero 7 has only that.
 * False when none is selected.
 */
export function forCollection(win: any): boolean {
  const pane = win.ZoteroPane;
  const collections: any[] =
    typeof pane?.getSelectedCollections === "function"
      ? pane.getSelectedCollections()
      : [pane?.getSelectedCollection?.()].filter(Boolean);
  if (collections.length === 0) return false;
  const items = new Map<number, any>();
  for (const collection of collections) {
    for (const item of collection.getChildItems(false)) items.set(item.id, item);
  }
  const scope = `collections:${collections
    .map((c) => `${c.libraryID}/${c.key}`)
    .sort()
    .join(",")}`;
  // Opened together, the collections each keep the settings used, to be run on their own later.
  const inherit = collections.length > 1 ? collections.map((c) => `collections:${c.libraryID}/${c.key}`) : [];
  return openBatch(collections.map((c) => String(c.name)).join(", "), scope, [...items.values()], inherit);
}

/**
 * The papers selected in the items list; an attachment or note stands for its parent. False when
 * nothing that is a paper is selected.
 */
export function forSelection(win: any): boolean {
  const selected: any[] = win.ZoteroPane?.getSelectedItems?.() ?? [];
  const items = new Map<number, any>();
  for (const item of selected) {
    const paper = item.isRegularItem?.() ? item : item.parentItem;
    if (paper?.isRegularItem?.()) items.set(paper.id, paper);
  }
  const n = items.size;
  // The same items selected again find their ticks again; a different selection starts afresh.
  const scope = `items:${[...items.values()]
    .map((i) => `${i.libraryID}/${i.key}`)
    .sort()
    .join(",")}`;
  return openBatch(`${n} selected item${n === 1 ? "" : "s"}`, scope, [...items.values()]);
}

const MENU_IDS = { collection: `${Config.slug}-reading-collection`, items: `${Config.slug}-reading-items` };

/** Its sign is black or white by itself, for the theme it is seen in. */
const ICON = "chrome://zenotes/content/icons/menu-reading.svg";

/**
 * Adds the two menu entries to every main window. Ze-Notes' own menus are not changed. The entry
 * says "Reading pass…" without "Ze-Notes": its icon, Ze-Notes' の, says whose it is.
 */
export function addBatchMenus(open: OpenReading): void {
  openReading = open;
  for (const win of Zotero.getMainWindows?.() ?? []) {
    const doc = (win as any).document;
    const entries: Array<[string, string, (w: any) => void]> = [
      ["zotero-collectionmenu", MENU_IDS.collection, forCollection],
      ["zotero-itemmenu", MENU_IDS.items, forSelection],
    ];
    for (const [popupID, id, command] of entries) {
      const popup = doc?.getElementById(popupID);
      if (!popup || doc.getElementById(id)) continue;
      const menuitem = createXULElement(doc, "menuitem");
      menuitem.id = id;
      menuitem.setAttribute("label", "Reading pass…");
      menuitem.className = "menuitem-iconic";
      menuitem.setAttribute("image", ICON);
      menuitem.addEventListener("command", () => command(win));
      Garbage.collect(menuitem);
      popup.appendChild(menuitem);
    }
  }
}

export function removeBatchMenus(): void {
  for (const win of Zotero.getMainWindows?.() ?? []) {
    for (const id of Object.values(MENU_IDS)) (win as any).document?.getElementById(id)?.remove();
  }
}
