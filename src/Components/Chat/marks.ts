/**
 * The colour of what is chosen in the table, as rules for the page rather than in each cell: the cells are not drawn
 * again at each click. Pure.
 */
import type { Choice, Label } from "../../Core/Chat/context";
import { idOfRow, keyOfRow } from "./choosing";
import type { Seen } from "./choosing";

const COLOUR = "rgba(8, 116, 236, 0.18)";
/** Of the table itself, not of a table in a note. */
const BODY = "table.main-table > tbody";
const HEAD = "table.main-table > thead > tr > th";

/** A name as a CSS text. */
const quoted = (name: string): string => JSON.stringify(name);

const has = <Kind extends Label["kind"]>(kind: Kind, { labels }: Choice) =>
  labels.filter((label): label is Extract<Label, { kind: Kind }> => label.kind === kind);

/** The rows of the whole table, or of one of its subcollections. */
function rowsIn(tab: string | undefined, { sections }: Seen): string[] {
  if (!tab) return ["tr"];
  const index = sections.findIndex(({ key }) => key === tab);
  return [`tr[data-sections~=${quoted(tab)}]`, ...(index < 0 ? [] : [`tr[data-section="${index}"]`])];
}

/** The rules for a choice. `idOf` gives the id of a note or highlight by its key, or nothing when it is gone. */
export function marks(choice: Choice, seen: Seen, idOf: (key: string) => number | undefined): string {
  const ids = new Map(seen.rows.map((row) => [keyOfRow(row), idOfRow(row)]));
  const cellsOf = (itemKey: string): string => `td[data-itemid=${quoted(ids.get(itemKey) ?? "")}]`;
  const columns = has("column", choice).map(({ column }) => `[data-column=${quoted(column)}]`);
  const rows = [
    ...has("paper", choice).map(({ itemKey }) => `tr > ${cellsOf(itemKey)}`),
    ...has("table", choice).flatMap(({ tab }) => rowsIn(tab, seen).map((row) => `${row} > td[data-itemid]`)),
  ];
  const cells = choice.crossing
    ? rows.flatMap((row) => columns.map((column) => row + column))
    : [...rows, ...columns.map((column) => `tr > td${column}`)];
  cells.push(
    ...has("cell", choice).map(({ itemKey, column }) => `tr > ${cellsOf(itemKey)}[data-column=${quoted(column)}]`),
  );
  const titles = columns.map((column) => `${HEAD}${column}:not([data-namespace])`);
  const inside = [
    ...has("note", choice).map(({ key }) => ["noteid", idOf(key)]),
    ...has("highlight", choice).map(({ key }) => ["annotationid", idOf(key)]),
  ].flatMap(([name, id]) => (id ? [`${BODY} [data-${name}="${id}"]`] : []));

  const all = [...cells.map((cell) => `${BODY} > ${cell}`), ...titles, ...inside];
  if (all.length === 0) return "";
  const outline = inside.length > 0 ? `${inside.join(",\n")} { outline: 2px solid rgb(8, 116, 236); }` : "";
  // Over the cell's own colour, which can be the column's or the namespace's, and under its text
  return `${all.join(",\n")} { box-shadow: inset 0 0 0 100vmax ${COLOUR}; }\n${outline}`;
}
