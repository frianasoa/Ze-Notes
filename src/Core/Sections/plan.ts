/**
 * A table's papers put under the subcollection they are in. Pure.
 *
 * A paper in two subcollections is under both. One that is in none is in a part of its own, the last.
 */

/** A first-level subcollection, with what is in the subcollections inside it. */
export interface Section {
  /** Its collection's key; `REST` for the papers in none. */
  key: string;
  name: string;
  /** Its items' ids. */
  items: Set<number>;
}

export interface Part<Row> {
  key: string;
  name: string;
  rows: Row[];
}

export const REST = "none";
/** The class of a title's row. */
export const TITLE_CLASS = "zn-section";

/** The sections with something in them, in their order, each with its rows in the order given. */
export function partsOf<Row>(
  rows: Row[],
  sections: Section[],
  restName: string,
  idOf: (row: Row) => number,
): Part<Row>[] {
  const parts = sections.map(({ key, name, items }) => ({ key, name, rows: rows.filter((r) => items.has(idOf(r))) }));
  const rest = rows.filter((row) => !sections.some(({ items }) => items.has(idOf(row))));
  return [...parts, { key: REST, name: restName, rows: rest }].filter((part) => part.rows.length > 0);
}

/** One row a paper: the first of each. */
export function once<Row>(rows: Row[], idOf: (row: Row) => number): Row[] {
  const seen = new Set<number>();
  return rows.filter((row) => !seen.has(idOf(row)) && seen.add(idOf(row)));
}

/** Names Excel takes for sheets: at most 31 characters, some signs refused, no two alike whatever the case. */
export function sheetNames(names: string[]): string[] {
  const max = 31;
  const used = new Set<string>();
  return names.map((name) => {
    // "History" is kept by Excel for itself
    const clean = name
      .replace(/[\\/?*[\]:]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^'+|'+$/g, "")
      .trim();
    const base = !clean ? "Sheet" : /^history$/i.test(clean) ? `${clean} 1` : clean;
    let sheet = base.slice(0, max).trim();
    for (let n = 2; used.has(sheet.toLowerCase()); n++) {
      const end = ` (${n})`;
      sheet = base.slice(0, max - end.length).trim() + end;
    }
    used.add(sheet.toLowerCase());
    return sheet;
  });
}

/** Of a paper's document in the zip: the row it is made from, and the folders it goes in (`""` for none). */
export interface Place {
  row: number;
  folders: string[];
}

/**
 * Where the documents of the zip go, from the table's rows: a title (`section`) before the papers of each
 * section. A paper gets one document, whatever the number of sections it is in; with `folders`, a copy in
 * each one's folder. Without any title, a document for each row.
 */
export function places(rows: Array<{ section?: string; id?: string }>, folders: boolean): Place[] {
  if (!rows.some((row) => row.section !== undefined)) return rows.map((_, row) => ({ row, folders: [""] }));
  const byId = new Map<string, Place>();
  let section = "";
  rows.forEach(({ section: title, id }, row) => {
    if (title !== undefined) {
      section = title;
      return;
    }
    // Without an id nothing says it is the same paper
    const key = id ?? `row ${row}`;
    const place = byId.get(key) ?? { row, folders: [] };
    if (folders) place.folders.push(section);
    else place.folders = [""];
    byId.set(key, place);
  });
  return [...byId.values()];
}
