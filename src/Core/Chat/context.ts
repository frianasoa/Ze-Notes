/**
 * What of a table is sent to an AI with a question: from the table's data, not from what is drawn on the screen.
 *
 * Each cell's note, highlight or field is a piece with a number, for the AI to cite, and with what it points to. A
 * number is given once in a chat: what was sent already keeps its own and is not sent again, what is new or was
 * changed in Zotero since gets the next ones. All is worked out from a `ChatTable`; only `loadtable` reads Zotero
 * and Ze-Notes' settings, and `keyOf` the key of a note, which the rows do not have.
 */
import Columns from "../Columns";
import Crypto from "../Crypto";
import Data from "../Data";
import PromptFormat from "../Exporter/PromptFormat";
import { plain, weight } from "../Mcp/text";
import Namespaces from "../Namespaces";
import { names } from "../Namespaces/names";
import { groupsOf, isEmptyRow, isShown } from "../Namespaces/split";
import Prefs from "../Prefs";
import Sections from "../Sections";
import type { Grouping } from "../Sections";
import TableList from "../TableList";
import TablePrefs from "../TablePrefs";
import Utils from "../Utils";
import type { SentData } from "./store";

type Row = Record<string, any>;

/** A table as it is seen: its rows, and what is hidden of them. */
export interface ChatTable {
  libraryID: number;
  /** Those of `Data.items`. */
  rows: Row[];
  /** The order of the columns; those not in it come after. */
  order: string[];
  hiddencolumns: string[];
  /** The items' ids. */
  hiddenrows: string[];
  hiddennamespaces: string[];
  /** The namespaces in use. */
  namespaces: string[];
  /** As stored: "all", "withtags" or "withouttags"; null for papers with something in them. */
  filter: string | null;
  /** The subcollections, when they are in sections or tabs. */
  grouping: Grouping | null;
  /** What was chosen in "AI data settings". */
  settings: Record<string, string>;
}

/** One thing a question is about, by names and keys: sorting, moving or reloading the table does not change it. */
export type Label =
  /** `tab`: the key of the subcollection's tab that is open; without it, all the papers. */
  | { kind: "table"; tab?: string }
  | { kind: "column"; column: string }
  | { kind: "paper"; itemKey: string }
  | { kind: "cell"; itemKey: string; column: string }
  | { kind: "note"; itemKey: string; key: string }
  | { kind: "highlight"; itemKey: string; key: string }
  /** Words selected by the person, with where they are when it is known. */
  | { kind: "text"; text: string; itemKey?: string; column?: string; key?: string };

/** What the person chose to ask about. */
export interface Choice {
  labels: Label[];
  /** Of the papers and columns chosen, only the cells where they cross. */
  crossing?: boolean;
  /** With the earlier AI answers saved as notes. */
  aianswers?: boolean;
  /** With the papers and columns hidden in the table. */
  hidden?: boolean;
}

export interface Piece {
  number: number;
  kind: "field" | "note" | "highlight" | "text";
  libraryID: number;
  itemKey: string;
  column: string;
  /** Of the note or highlight; "" for a field. */
  key: string;
  /** "Rakoto (2021)" */
  source: string;
  /** Tells whether it was changed since it was sent. */
  mark: string;
}

/** What goes with a question. */
export interface Gathered extends SentData {
  /** The numbers the question is about, those sent before included. */
  numbers: number[];
  /** The earlier AI answers left out: to be said to the person. */
  aianswers: number;
  /** What was chosen and is no longer in the table: to be said too. */
  missing: string[];
}

/** Zotero's internal fields. They are sent only when a tag has their name, for its notes and highlights. */
const INTERNAL = ["id", "itemid", "key", "zpaths", "NoTags"];
/** How the "Prompt on ..." menus keep an answer: by a tag, under an invented paper, or in a part of a note. */
const AI_COLUMNS = ["[AI row notes]", "[AI table notes]"];
const AI_PAPER = "[Ai column notes]";
const AI_PART = "AI output on ";
const IMAGE = "(image, not sent)";

const line = (text: string): string => text.replace(/\s+/g, " ").trim();
const fieldOf = (row: Row, name: string): string => line(plain(String(row[name]?.[0]?.text ?? "")));
const keyOfRow = (row: Row): string => String(row["key"]?.[0]?.text ?? "");
const idOfRow = (row: Row): string => String(row["id"]?.[0]?.text ?? "");

/** A paper as it is cited; a file or a note by itself has no author, and is called by its title. */
export function sourceOf(row: Row): string {
  const source = fieldOf(row, "source");
  return !source || source.startsWith("(") ? fieldOf(row, "title") || "Untitled" : source;
}

/** The key of a cell's note or highlight. */
function keyOf(entry: any): string {
  if (entry.type === "annotation") return String(entry.annotationkey ?? "");
  return entry.type === "note" ? String((Zotero.Items.get(entry.noteid) as any)?.key ?? "") : "";
}

/** The columns with something to send, in the order of the table. */
function columnsOf({ rows, order, namespaces }: ChatTable): string[] {
  const place = (column: string): number => (order.includes(column) ? order.indexOf(column) : order.length);
  const columns = [...new Set(rows.flatMap(Object.keys))].sort((a, b) => place(a) - place(b));
  return groupsOf(columns, namespaces).flatMap((group) => group.columns);
}

const isshowncolumn = (column: string, { hiddencolumns, namespaces, hiddennamespaces }: ChatTable): boolean =>
  !hiddencolumns.includes(column) && isShown(column, namespaces, hiddennamespaces);

/** Whether a paper is seen in the table, as `Components/Table.tsx` says it. */
function isshownrow(row: Row, { filter, hiddenrows, namespaces, hiddennamespaces }: ChatTable): boolean {
  if (hiddenrows.map(String).includes(idOfRow(row))) return false;
  if (filter === "all") return true;
  return isEmptyRow(row, namespaces, hiddennamespaces) === (filter === "withouttags");
}

/** The papers of the whole table, or of one of its tabs; none when there is no such tab. */
function rowsOf(table: ChatTable, tab = ""): Row[] {
  const rows = Sections.once(table.rows);
  if (!tab) return rows;
  return (table.grouping && Sections.parts(rows, table.grouping).find((part) => part.key === tab)?.rows) || [];
}

/** Whether a row was made by an AI answer: the invented paper of "Prompt on column", or a note by itself. */
function isairow(row: Row): boolean {
  const title = fieldOf(row, "title");
  if (title === AI_PAPER || title.startsWith(`[[${AI_PART}`)) return true;
  return Data.typeOf(row) === "note" && AI_COLUMNS.some((column) => column in row);
}

/** The text of a note or comment, by its titled parts; `ai` when one of them is an AI answer, left out or not. */
function partsOf(contents: string, { settings }: ChatTable, withai: boolean): { text: string; ai: boolean } {
  const chosen = PromptFormat.haschosenparts(settings);
  const lines: string[] = [];
  let ai = false;
  const parts = Utils.splitcomment(Utils.removeHiddenText(contents).replace(/<img\b[^>]*>/gi, IMAGE));
  for (const [name, part] of Object.entries(parts)) {
    const title = line(plain(name));
    const text = plain(part);
    if (!text) continue;
    if (title.startsWith(AI_PART)) {
      ai = true;
      if (!withai) continue;
    } else if (chosen && title && settings[`display-data-${title}`] !== "true") continue;
    lines.push(title ? `${title}: ${text}` : text);
  }
  return { text: lines.join("\n"), ai };
}

type Found = Omit<Piece, "number" | "mark"> & { page?: string; text: string; ai: boolean };

/** What a cell holds; nothing for what has no text. `withai` tells for which notes and highlights AI parts are kept. */
function readcell(row: Row, column: string, table: ChatTable, withai: (key: string) => boolean): Found[] {
  const cell = row[column];
  const entries: any[] = Array.isArray(cell) ? cell : [{ type: "native-field", text: cell }];
  return entries.flatMap((entry): Found[] => {
    const key = keyOf(entry);
    const place = { libraryID: table.libraryID, itemKey: keyOfRow(row), column, key, source: sourceOf(row) };
    if (entry.type === "native-field") {
      if (INTERNAL.includes(column)) return [];
      return [{ ...place, kind: "field", text: line(plain(String(entry.text ?? ""))), ai: false }];
    }
    if (entry.type === "note") {
      return [{ ...place, kind: "note", ...partsOf(String(entry.text ?? ""), table, withai(key)) }];
    }
    if (entry.type !== "annotation") return [];
    const comment = partsOf(String(entry.comment ?? ""), table, withai(key));
    const words = line(plain(String(entry.text ?? "")));
    const quote = words && table.settings.displayquote !== "false" ? `“${words}”` : "";
    // An area or a drawing has neither
    const text = [quote, comment.text].filter(Boolean).join("\n") || (words || entry.comment ? "" : IMAGE);
    return [{ ...place, kind: "highlight", page: line(String(entry.pagelabel ?? "")), text, ai: comment.ai }];
  });
}

const has = <Kind extends Label["kind"]>(kind: Kind, labels: Label[]) =>
  labels.filter((label): label is Extract<Label, { kind: Kind }> => label.kind === kind);

const cellkey = (itemKey: string, column: string): string => `${itemKey}/${column}`;

/** The pieces chosen, each once, in the order of the table; the words selected come last. */
function find(table: ChatTable, choice: Choice): { found: Found[]; aianswers: number } {
  const { labels, crossing, aianswers, hidden } = choice;
  const papers = new Set(has("paper", labels).map(({ itemKey }) => itemKey));
  const columns = new Set(has("column", labels).map(({ column }) => column));
  const cells = new Set(has("cell", labels).map(({ itemKey, column }) => cellkey(itemKey, column)));
  const intable = new Set(has("table", labels).flatMap(({ tab }) => rowsOf(table, tab)));
  // Chosen one by one: an AI answer among them is meant to be sent, and it is in one column only
  const alone = new Set([...has("note", labels), ...has("highlight", labels)].map(({ key }) => key));
  const iscrossing = crossing && columns.size > 0 && (papers.size > 0 || intable.size > 0);

  const found: Found[] = [];
  const allcolumns = columnsOf(table);
  let leftout = 0;
  for (const row of rowsOf(table)) {
    const itemKey = keyOfRow(row);
    const showsrow = hidden || isshownrow(row, table);
    const ispaper = papers.has(itemKey);
    for (const column of allcolumns) {
      if (!(column in row)) continue;
      const showscolumn = hidden || isshowncolumn(column, table);
      const iscolumn = columns.has(column);
      const isoftable = intable.has(row) && showsrow;
      // What was chosen by itself stays so when it is hidden; what comes with it does not.
      const ischosen =
        cells.has(cellkey(itemKey, column)) ||
        (iscrossing
          ? iscolumn && (ispaper || isoftable)
          : (ispaper && showscolumn) || (iscolumn && showsrow) || (isoftable && showscolumn));
      if (!ischosen && alone.size === 0) continue;
      const isai = AI_COLUMNS.includes(column) || isairow(row);
      for (const piece of readcell(row, column, table, (key) => Boolean(aianswers) || alone.has(key))) {
        const isalone = piece.key !== "" && alone.delete(piece.key);
        if (!isalone && !ischosen) continue;
        const without = !isalone && !aianswers;
        if (without && (isai || piece.ai)) leftout++;
        if (piece.text && !(without && isai)) found.push(piece);
      }
    }
  }

  for (const { text, itemKey = "", column = "", key = "" } of has("text", labels)) {
    const row = table.rows.find((other) => itemKey && keyOfRow(other) === itemKey);
    const place = { libraryID: table.libraryID, itemKey, column, key, source: row ? sourceOf(row) : "" };
    if (text.trim()) found.push({ ...place, kind: "text", text: text.trim(), ai: false });
  }
  return { found, aianswers: leftout };
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What a label is called: "Table: 12 of 30 papers", "Rakoto (2021) · Method (hidden)". `missing`: it is not there. */
export function describe(
  label: Label,
  table: ChatTable,
  hidden = false,
  /** On the screen, a field can have another name than the one sent. */
  nameof = (column: string): string => column,
): { name: string; missing: boolean } {
  if (label.kind === "table") {
    const rows = rowsOf(table, label.tab);
    const seen = hidden ? rows : rows.filter((row) => isshownrow(row, table));
    const tab = label.tab && (table.grouping?.sections.find(({ key }) => key === label.tab)?.name ?? "");
    const title = label.tab ? `Table, ${tab || table.grouping?.restName || "a subcollection"}` : "Table";
    const [some, total] = [seen, rows].map((list) => list.filter(Data.ispaper).length);
    const papers = some === total ? plural(some, "paper") : `${some} of ${plural(total, "paper")}`;
    // Those that are in the collection itself, without a paper
    const notes = seen.length > some ? `, ${plural(seen.length - some, "note")}` : "";
    return { name: `${title}: ${papers}${notes}`, missing: Boolean(label.tab) && rows.length === 0 };
  }
  const named = (name: string, missing: boolean, ishidden = false) => ({
    name: name + (missing ? " (no longer in the table)" : ishidden ? " (hidden)" : ""),
    missing,
  });
  if (label.kind === "column") {
    const { column } = label;
    return named(`Column: ${nameof(column)}`, !table.rows.some((row) => column in row), !isshowncolumn(column, table));
  }
  if (label.kind === "text") {
    const words = line(label.text);
    return named(`“${words.length > 40 ? `${words.slice(0, 40).trimEnd()}…` : words}”`, false);
  }
  const row = table.rows.find((other) => keyOfRow(other) === label.itemKey);
  if (!row) return named(label.kind === "cell" ? `A paper · ${nameof(label.column)}` : `A ${label.kind}`, true);
  const source = sourceOf(row);
  const ishidden = !isshownrow(row, table);
  if (label.kind === "paper") return named(source, false, ishidden);
  if (label.kind === "cell") {
    const { column } = label;
    return named(`${source} · ${nameof(column)}`, !(column in row), ishidden || !isshowncolumn(column, table));
  }
  const entries = Object.values(row).flatMap((cell) => (Array.isArray(cell) ? cell : []));
  const entry = entries.find((other) => keyOf(other) === label.key);
  const page = entry?.type === "annotation" && entry.pagelabel ? `, p. ${line(String(entry.pagelabel))}` : "";
  return named(`${label.kind === "note" ? "Note" : "Highlight"}, ${source}${page}`, !entry, ishidden);
}

/** "[1]-[4], [7]" */
function ranges(numbers: number[]): string {
  const runs: number[][] = [];
  for (const number of [...numbers].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === number - 1) last.push(number);
    else runs.push([number]);
  }
  return runs.map((run) => (run.length === 1 ? `[${run[0]}]` : `[${run[0]}]-[${run[run.length - 1]}]`)).join(", ");
}

/** What it points to: two pieces that differ only by their text have the same. */
const targetOf = ({ kind, itemKey, column, key }: Pick<Piece, "kind" | "itemKey" | "column" | "key">): string =>
  [kind, itemKey, column, key].join("\n");

/** Numbers stand at the beginning of a line, and nothing of a piece's own text does. */
const lastnumber = (texts: string[]): number =>
  texts.reduce((last, text) => {
    for (const [, number] of text.matchAll(/^\[(\d+)\] /gm)) last = Math.max(last, Number(number));
    return last;
  }, 0);

/** What to send with a question about `choice`, after what the chat has `sent` already. */
export function gather(table: ChatTable, choice: Choice, sent: SentData[] = []): Gathered {
  const { found, aianswers } = find(table, choice);
  const before = sent.flatMap(({ pieces }) => pieces);
  const numberOf = new Map(before.map(({ mark, number }) => [mark, number]));
  const replaced = new Map(before.map((piece) => [targetOf(piece), piece.number]));
  // Two papers can be cited the same way: their titles tell them apart
  const cited = new Map<string, number>();
  for (const row of rowsOf(table)) cited.set(sourceOf(row), (cited.get(sourceOf(row)) ?? 0) + 1);
  const titles = new Map(table.rows.map((row) => [keyOfRow(row), fieldOf(row, "title")]));

  // From the texts: they can be read even where the list of pieces is damaged
  let next = lastnumber(sent.map(({ text }) => text)) + 1;
  const numbers: number[] = [];
  const pieces: Piece[] = [];
  const lines: string[] = [];
  for (const { page, text, kind, libraryID, itemKey, column, key, source } of found) {
    const place = { kind, libraryID, itemKey, column, key, source };
    const mark = Crypto.SHA256(`${targetOf(place)}\n${text}`);
    const known = numberOf.get(mark);
    if (known !== undefined) {
      if (!numbers.includes(known)) numbers.push(known);
      continue;
    }
    const number = next++;
    numberOf.set(mark, number);
    numbers.push(number);
    pieces.push({ number, ...place, mark });
    const title = titles.get(itemKey);
    const paper = title && title !== source && (cited.get(source) ?? 0) > 1 ? `${source}, “${title}”` : source;
    const what = {
      field: "",
      note: "note",
      highlight: page ? `highlight, p. ${page}` : "highlight",
      text: "words chosen",
    };
    const older = kind === "text" ? undefined : replaced.get(targetOf(place));
    const heading = [paper, line(column), what[kind]].filter(Boolean).join(" · ");
    lines.push(`[${number}] ${older ? `(changed since [${older}]) ` : ""}${heading}: ${text.split("\n").join("\n  ")}`);
  }

  const labels = choice.labels.map((label) => describe(label, table, choice.hidden));
  const about = labels.length > 0 ? labels.map(({ name }) => line(name)).join("; ") : "nothing chosen in the table";
  const crossing = choice.crossing ? ", only where the papers and columns cross" : "";
  const where = numbers.length > 0 ? `, that is ${ranges(numbers)}` : "";
  // A text could else end the material before its time
  const material = lines.join("\n").replace(/<(?=\s*\/?\s*material\b)/gi, "‹");
  return {
    text: `${material ? `<material>\n${material}\n</material>\n\n` : ""}About: ${about}${crossing}${where}.`,
    pieces,
    numbers,
    aianswers,
    missing: labels.filter(({ missing }) => missing).map(({ name }) => name),
  };
}

/** The size of what is sent. The tokens are an estimate: each service counts its own way. */
export const sizeOf = (text: string): { characters: number; tokens: number } => ({
  characters: text.length,
  tokens: weight(text),
});

/** A table by its ID, as it is now in Zotero. */
export async function loadtable(collectionid: string, libraryID: number): Promise<ChatTable> {
  const id = String(collectionid);
  // Whole libraries, a group's too, are read by their ID; the name only tells that it is one.
  const from = /^\d+$/.test(id) ? { collection: { id: Number(id) } } : { library: { id: libraryID, name: id } };
  const rows: Row[] = await Data.items(from);
  Columns.remember(id, rows);
  return {
    libraryID,
    rows,
    order: await Columns.order(id),
    hiddencolumns: await Columns.hidden(id),
    hiddenrows: ((await TableList.get(id, "row-hide-key")) ?? []).map(String),
    hiddennamespaces: await Namespaces.hidden(id),
    namespaces: names(),
    filter: await TablePrefs.get(id, "data-filter"),
    grouping: await Sections.of(id),
    settings: PromptFormat.choices(await Prefs.get(`data-settings-fields/${id}`, null)),
  };
}
