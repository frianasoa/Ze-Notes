/**
 * A table's sections in the exports.
 *
 * What is exported is what is shown. In sections, their titles become one cell over all the columns. With
 * the tab "All", the papers are exported by section too: the page has each paper once, with the sections it
 * is in, and `arrange` makes the rows from that. With another tab, its papers alone, as a plain table.
 */
import ZPrefs from "../ZPrefs";
import { places, TITLE_CLASS } from "./plan";
import type { Place } from "./plan";

/** Whether a row is a section's title: in the exports, one cell over all the columns. */
export const isTitleRow = (row: Element): boolean => row.classList.contains(TITLE_CLASS);

/** The sections a tab "All" is made of, as `Table.tsx` writes them on the table; none otherwise. */
function tabsOf(table: HTMLTableElement): Array<{ key: string; name: string }> {
  try {
    const tabs: unknown = JSON.parse(table.dataset["tabs"] ?? "[]");
    return Array.isArray(tabs) ? tabs : [];
  } catch {
    return [];
  }
}

export const isByTab = (table: HTMLTableElement): boolean => tabsOf(table).length > 0;

function titleRow(table: HTMLTableElement, name: string): HTMLTableRowElement {
  const row = table.ownerDocument.createElement("tr");
  const cell = table.ownerDocument.createElement("td");
  row.className = TITLE_CLASS;
  row.dataset["name"] = name;
  cell.colSpan = Math.max(1, table.tHead?.rows[0]?.cells.length ?? 1);
  cell.style.fontWeight = "bold";
  cell.textContent = name;
  row.append(cell);
  return row;
}

/** The table to export, by section when it is shown so. `withAll` puts all the papers first, for the tab "All". */
export function arrange(table: HTMLTableElement, withAll = false): HTMLTableElement {
  const tabs = tabsOf(table);
  if (tabs.length === 0 && !table.querySelector(`tr.${TITLE_CLASS}`)) return table;
  const copy = table.cloneNode(true) as HTMLTableElement;
  delete copy.dataset["tabs"];
  const body = copy.tBodies[0]!;
  const rows = Array.from(body.rows) as HTMLTableRowElement[];
  if (tabs.length === 0) {
    for (const row of rows.filter(isTitleRow)) row.replaceWith(titleRow(copy, row.dataset["name"] ?? ""));
    return copy;
  }
  const part = (name: string, own: HTMLTableRowElement[]): Node[] => [
    titleRow(copy, name),
    ...own.map((row) => row.cloneNode(true)),
  ];
  const shown = rows.filter((row) => row.style.display !== "none");
  body.replaceChildren(
    ...(withAll ? part("All", shown) : []),
    ...tabs.flatMap(({ key, name }) =>
      part(
        name,
        shown.filter((row) => (row.dataset["sections"] ?? "").split(" ").includes(key)),
      ),
    ),
  );
  return copy;
}

/** A table for each section, with the header of the whole; `null` for a table without sections. */
export function split(table: HTMLTableElement): Array<{ name: string; table: HTMLTableElement }> | null {
  const parts: Array<{ name: string; table: HTMLTableElement }> = [];
  for (const row of Array.from(table.tBodies[0]?.rows ?? []) as HTMLTableRowElement[]) {
    if (isTitleRow(row)) {
      const own = table.cloneNode(true) as HTMLTableElement;
      own.tBodies[0]!.replaceChildren();
      parts.push({ name: row.textContent?.trim() ?? "", table: own });
    } else {
      parts[parts.length - 1]?.table.tBodies[0]!.append(row.cloneNode(true));
    }
  }
  return parts.length > 0 ? parts : null;
}

/** Where the zip's documents go (`plan.ts`), from the rows of the arranged table. */
export const placesOf = (rows: HTMLTableRowElement[]): Place[] =>
  places(
    rows.map((row) =>
      isTitleRow(row) ? { section: row.textContent?.trim() ?? "" } : { id: row.cells[0]?.dataset["itemid"] },
    ),
    String(ZPrefs.get("subcollections-zip-folders", false)).toLowerCase() === "true",
  );
