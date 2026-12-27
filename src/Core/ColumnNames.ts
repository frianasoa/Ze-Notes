/**
 * The names of Zotero's own fields as the person reads them: "Book title", not "bookTitle". On the screen and in Word,
 * in all the exports, or nowhere, as chosen in the settings. A column is known everywhere else by its own name: in what is
 * stored, on the page (`data-column`), by the programs and by the AIs.
 */
import ZPrefs from "./ZPrefs";

const NAMES: Record<string, string> = {
  source: "Source",
  title: "Title",
  journal: "Journal",
  date: "Date",
  publisher: "Publisher",
  bookTitle: "Book title",
  itemtype: "Type",
  key: "Zotero key",
  zpaths: "Attachments",
  NoTags: "No notes",
  id: "Zotero number",
};

/** The same number as `id`: not offered beside it. */
const TWIN = "itemid";

/** Whether a cell has notes or highlights: a tag named as one of Zotero's fields puts them in its column. */
export function hasnotes(cell: any): boolean {
  return Array.isArray(cell) && cell.some((entry) => ["annotation", "note", "empty"].includes(entry?.type));
}

type Rows = Record<string, any>[];

/** Of a table's rows, the fields to be renamed. The rows are the same until the table is loaded again. */
const renamed = new WeakMap<Rows, Set<string>>();

/** Not one with the person's own notes in it, which a tag of theirs names, nor one whose new name is a tag of theirs. */
function fieldsOf(rows: Rows): Set<string> {
  let fields = renamed.get(rows);
  if (!fields) {
    const columns = new Set(rows.flatMap((row) => Object.keys(row)));
    fields = new Set(
      [...Object.keys(NAMES), TWIN].filter(
        (field) => !columns.has(NAMES[field] ?? "") && !rows.some((row) => hasnotes(row[field])),
      ),
    );
    renamed.set(rows, fields);
  }
  return fields;
}

const ColumnNames = {
  arereadable: (): boolean => ZPrefs.get("column-names") !== "internal",

  areexported: (): boolean => ZPrefs.get("column-names") === "exports",

  /** What a column of these rows is called on the screen. */
  of(column: string, rows: Rows): string {
    const name = Object.hasOwn(NAMES, column) ? NAMES[column] : undefined;
    return name && ColumnNames.arereadable() && fieldsOf(rows).has(column) ? name : column;
  },

  /** The columns that say again what another one does: left out of the lists while they are hidden. */
  twins: (rows: Rows): string[] => (ColumnNames.arereadable() && fieldsOf(rows).has(TWIN) ? [TWIN] : []),

  /** In a table about to be exported, the titles as the person wants them there. `asseen`: as on the screen, for a reader. */
  toexport(table: HTMLTableElement, asseen = false) {
    const isexported = asseen || ColumnNames.areexported();
    for (const name of Array.from(table.querySelectorAll("[data-exported]")) as HTMLElement[]) {
      // Not in a note, which can have a table of its own
      if (name.closest("table") !== table || !name.closest("thead")) continue;
      name.replaceWith((isexported ? name.textContent : name.dataset["exported"]) ?? "");
    }
  },
};

export default ColumnNames;
