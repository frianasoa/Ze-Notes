/**
 * Choosing in the table what to ask about, as in a spreadsheet. Pure, but for the names of the namespaces.
 *
 * What is chosen is a list of labels, by the papers' keys and the columns' names: sorting, moving or loading the table
 * again does not change it.
 */
import type { Choice, Label } from "../../Core/Chat/context";
import { names } from "../../Core/Namespaces/names";
import { split } from "../../Core/Namespaces/split";

type Row = Record<string, any>;

/** What is clicked, by what the cells of the table carry. */
export type Target =
  | { kind: "table" }
  | { kind: "column"; column: string }
  /** All the columns of the namespace this one is in. */
  | { kind: "namespace"; column: string }
  /** `index`: its place among the sections. */
  | { kind: "section"; index: number }
  | { kind: "paper"; itemid: string }
  | { kind: "cell"; itemid: string; column: string };

/** What the table shows now, in its order. */
export interface Seen {
  /** All its papers, also those hidden. */
  rows: Row[];
  shown: Row[];
  columns: string[];
  /** The subcollections, in sections or tabs. */
  sections: { key: string; name: string }[];
  /** The key of the tab open; "" for all. */
  tab: string;
  selectTab?: (key: string) => void;
}

/** With Ctrl: one more, or one less. With Shift: all between the last one and this one. */
export interface How {
  more?: boolean;
  between?: boolean;
}

export const NOTHING_SEEN: Seen = { rows: [], shown: [], columns: [], sections: [], tab: "" };

export const keyOfRow = (row: Row): string => String(row["key"]?.[0]?.text ?? "");
export const idOfRow = (row: Row): string => String(row["id"]?.[0]?.text ?? "");

/** Two labels with the same one are of the same thing. */
export function markOf(label: Label): string {
  const { kind, tab, column, itemKey, key, text } = label as Record<string, string | undefined>;
  return JSON.stringify([kind, tab ?? "", column ?? "", itemKey ?? "", key ?? "", text ?? ""]);
}

const rowOf = (seen: Seen, itemid: string): Row | undefined => seen.rows.find((row) => idOfRow(row) === itemid);

/** What a click on `target` takes; nothing where there is nothing, such as in an empty cell. */
export function labelsOf(target: Target, seen: Seen): Label[] {
  switch (target.kind) {
    case "table":
      return [seen.tab ? { kind: "table", tab: seen.tab } : { kind: "table" }];
    case "column":
      return seen.columns.includes(target.column) ? [{ kind: "column", column: target.column }] : [];
    case "namespace": {
      const { namespace } = split(target.column, names());
      if (!namespace) return [];
      const columns = seen.columns.filter((column) => split(column, names()).namespace === namespace);
      return columns.map((column) => ({ kind: "column", column }));
    }
    case "section": {
      const section = seen.sections[target.index];
      return section ? [{ kind: "table", tab: section.key }] : [];
    }
    case "paper": {
      const row = rowOf(seen, target.itemid);
      return row ? [{ kind: "paper", itemKey: keyOfRow(row) }] : [];
    }
    case "cell": {
      const row = rowOf(seen, target.itemid);
      return row && target.column in row ? [{ kind: "cell", itemKey: keyOfRow(row), column: target.column }] : [];
    }
  }
}

/** The part of a list from one to the other, whichever comes first; null when one of them is not in it. */
function between<T>(list: T[], one: T, other: T): T[] | null {
  const places = [list.indexOf(one), list.indexOf(other)].sort((a, b) => a - b);
  return places[0] < 0 ? null : list.slice(places[0], places[1] + 1);
}

/** All from one label to the other, as the table shows them; null when there is nothing between them. */
function rangeOf(from: Label, to: Label, seen: Seen): Label[] | null {
  const keys = seen.shown.map(keyOfRow);
  if (from.kind === "paper" && to.kind === "paper") {
    return between(keys, from.itemKey, to.itemKey)?.map((itemKey) => ({ kind: "paper", itemKey })) ?? null;
  }
  if (from.kind === "column" && to.kind === "column") {
    return between(seen.columns, from.column, to.column)?.map((column) => ({ kind: "column", column })) ?? null;
  }
  if (from.kind === "cell" && to.kind === "cell") {
    const papers = between(keys, from.itemKey, to.itemKey);
    const columns = between(seen.columns, from.column, to.column);
    if (!papers || !columns) return null;
    const rows = seen.shown.filter((row) => papers.includes(keyOfRow(row)));
    return rows.flatMap((row) =>
      columns
        .filter((column) => column in row)
        .map((column): Label => ({ kind: "cell", itemKey: keyOfRow(row), column })),
    );
  }
  return null;
}

/** The labels with these too, each once. */
export function withLabels(labels: Label[], more: Label[]): Label[] {
  const all = new Map([...labels, ...more].map((label) => [markOf(label), label]));
  return [...all.values()];
}

export function withoutLabels(labels: Label[], less: Label[]): Label[] {
  const marks = new Set(less.map(markOf));
  return labels.filter((label) => !marks.has(markOf(label)));
}

/** What is chosen after a click that takes `taken`. `last` is what was taken before it, for Shift. */
export function chosen(labels: Label[], taken: Label[], how: How, last: Label | null, seen: Seen): Label[] {
  if (taken.length === 0) return labels;
  if (how.between) return withLabels(labels, (last && rangeOf(last, taken[taken.length - 1], seen)) || taken);
  if (!how.more) return taken;
  const marks = new Set(labels.map(markOf));
  const isall = taken.every((label) => marks.has(markOf(label)));
  return isall ? withoutLabels(labels, taken) : withLabels(labels, taken);
}

/** Whether papers and columns are chosen together, so that "Only where they cross" has a meaning. */
export const canCross = (labels: Label[]): boolean =>
  labels.some(({ kind }) => kind === "column") && labels.some(({ kind }) => kind === "paper" || kind === "table");

/** The choice with other labels. "Only where they cross" goes with what crossed. */
export function choiceWith(choice: Choice, labels: Label[]): Choice {
  const { crossing, ...others } = choice;
  return { ...others, labels, ...(crossing && canCross(labels) ? { crossing } : {}) };
}
