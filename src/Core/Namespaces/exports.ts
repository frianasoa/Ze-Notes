/**
 * The row of namespace titles in the exports. See `index.ts` for how the table has it.
 *
 * Excel and Word have cells over several columns: `spans` says which. Markdown, and the zip of one
 * document a paper, have one title a column: `flatten` puts the namespace in it.
 */
import ZPrefs from "../ZPrefs";

const CELL = "zn-namespace";

const rowOf = (table: HTMLTableElement): HTMLTableRowElement | null => {
  const first = table.rows[0];
  return first?.cells[0]?.classList.contains(CELL) ? first : null;
};

/** Of the row of titles: where each starts, and how many columns it is over. None without that row. */
export function spans(table: HTMLTableElement): Array<{ start: number; columns: number }> {
  const list: Array<{ start: number; columns: number }> = [];
  Array.from(rowOf(table)?.cells ?? []).forEach((cell, i) => {
    if (cell!.classList.contains("zn-first")) list.push({ start: i, columns: 1 });
    else list[list.length - 1]!.columns++;
  });
  return list;
}

/** The same table with one header row, "Study1: analysis"; itself when it has one already. */
export function flatten(table: HTMLTableElement): HTMLTableElement {
  if (!rowOf(table)) return table;
  const flat = table.cloneNode(true) as HTMLTableElement;
  const titles = flat.rows[0]!;
  const names = Array.from(titles.cells).map((cell) => cell!.textContent?.trim() ?? "");
  for (const { start, columns } of spans(table)) {
    if (!names[start]) continue;
    for (let i = start; i < start + columns; i++) {
      const cell = flat.rows[1]!.cells[i]!;
      cell.dataset["namespace"] = names[start]!;
      cell.dataset["title"] = cell.textContent?.trim() ?? "";
      cell.textContent = `${names[start]}: ${cell.dataset["title"]}`;
    }
  }
  titles.remove();
  return flat;
}

export interface Heading {
  text: string;
  level: "h1" | "h2";
}

/**
 * What stands above each column of a paper's own document (the zip), from the row `flatten` made: the
 * column's title. When the person asks for it, the namespace once with its columns under it; not
 * otherwise, since programs read these documents by their first headings.
 */
export function headings(row: HTMLTableRowElement | undefined): Heading[][] {
  const nested = String(ZPrefs.get("namespaces-zip-headings", false)).toLowerCase() === "true";
  let last = "";
  return Array.from(row?.cells ?? []).map((cell) => {
    const { namespace = "", title = "" } = (cell as HTMLElement).dataset as Record<string, string | undefined>;
    if (!nested || !namespace) {
      last = "";
      return [{ text: cell!.textContent?.trim() ?? "", level: "h1" }];
    }
    const above: Heading[] = namespace === last ? [] : [{ text: namespace, level: "h1" }];
    last = namespace;
    return [...above, { text: title, level: "h2" }];
  });
}
