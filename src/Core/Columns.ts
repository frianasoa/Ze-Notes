/**
 * The columns of a table for which nothing was chosen yet: those hidden, and the order of the others. A choice stored,
 * an empty one included, is read as it is. The order is stored once a table is shown, and new columns go at its end.
 */
import { hasnotes } from "./ColumnNames";
import Data from "./Data";
import TableList from "./TableList";
import TablePrefs from "./TablePrefs";

/** Zotero's own fields that are internal, or said by another column: the source has the year. */
const HIDDEN = ["id", "itemid", "itemtype", "key", "zpaths", "NoTags", "date", "bookTitle", "publisher"];

/** Then the themes. The first column stays in place when the table is scrolled. */
const ORDER = ["source", "title", "journal"];

const defaults = new Map<string, string[]>();

const Columns = {
  /** Takes note of what a table holds: a column with the person's own notes in it is not hidden for its name. */
  remember(collectionid: string, rows: Record<string, any>[]) {
    defaults.set(
      String(collectionid),
      HIDDEN.filter((column) => !rows.some((row) => hasnotes(row[column]))),
    );
  },

  /** The hidden columns: those chosen, else the default ones. None when what is stored is damaged. */
  async hidden(collectionid: string): Promise<string[]> {
    const stored = await TableList.get(collectionid, "hide-key");
    if (stored !== undefined) return (stored ?? []) as string[];
    const id = String(collectionid);
    // Asked for by a program before the table was opened
    if (!defaults.has(id) && /^\d+$/.test(id)) this.remember(id, await Data.items({ collection: { id: Number(id) } }));
    return [...(defaults.get(id) ?? HIDDEN)];
  },

  /** The order of the columns: the one chosen, else the default one, unless columns were chosen without it. */
  async order(collectionid: string): Promise<string[]> {
    const stored = await TableList.get(collectionid, "column-sort-key");
    if (stored !== undefined) return (stored ?? []) as string[];
    return (await TableList.get(collectionid, "hide-key")) === undefined ? [...ORDER] : [];
  },

  /**
   * The order to show a table in, `rows` being in the order shown. Stored, with new columns at its end: they would move
   * when a note is added otherwise, as they follow the papers. A list that cannot be read stays as it is.
   */
  async settle(collectionid: string, rows: Record<string, any>[]): Promise<string[]> {
    const order = await this.order(collectionid);
    const added = [...new Set(rows.flatMap(Object.keys))].filter((column) => !order.includes(column));
    if (added.length === 0) return order;
    const isDamaged = (await TableList.get(collectionid, "column-sort-key")) === null;
    if (isDamaged || order.some((column) => typeof column !== "string")) return order;
    const whole = [...order, ...added];
    try {
      await TablePrefs.set(collectionid, "column-sort-key", JSON.stringify(whole));
    } catch (e: any) {
      // The table opens all the same
      Zotero.logError(e);
    }
    return whole;
  },

  /** To call before hidden columns are stored: the first choice of columns keeps the order they are seen in. */
  async keeporder(collectionid: string) {
    if ((await TableList.get(collectionid, "column-sort-key")) !== undefined) return;
    const order = await this.order(collectionid);
    if (order.length > 0) await TablePrefs.set(collectionid, "column-sort-key", JSON.stringify(order));
  },
};

export default Columns;
