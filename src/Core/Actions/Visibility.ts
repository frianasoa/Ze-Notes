import Columns from "../Columns";
import TableList from "../TableList";
import TablePrefs from "../TablePrefs";
import Prefs from "../Prefs";
import Reload from "./Reload";

/** What each list of a table holds, as said to the person. */
const NAMES = {
  "hide-key": "hidden columns",
  "row-hide-key": "hidden rows",
  "column-sort-key": "order of the columns",
};

let last: Promise<void> = Promise.resolve();

/** One change after the other: each reads the list that the one before it has stored. */
function inturn(change: () => Promise<void>): Promise<void> {
  const done = last.then(change);
  last = done.catch(() => {});
  return done;
}

/** What a list is when nothing is stored for it. */
async function start(collectionid: string, key: keyof typeof NAMES): Promise<any[]> {
  if (key === "hide-key") return Columns.hidden(collectionid);
  return key === "column-sort-key" ? Columns.order(collectionid) : [];
}

/** Changes a list of a table, then draws the table again. A damaged list is replaced by a new one only after a yes. */
function changelist(collectionid: string, key: keyof typeof NAMES, change: (list: any[]) => any[]) {
  return inturn(async () => {
    const window_ = Zotero.getMainWindow();
    const name = NAMES[key];
    try {
      const list = await TableList.get(collectionid, key);
      const question = `The ${name} stored for this table cannot be read.\n\nStart a new list? It replaces the old one.`;
      if (list === null && !window_.confirm(question)) return;
      const changed = change(list ?? (list === undefined ? await start(collectionid, key) : []));
      if (key === "hide-key") await Columns.keeporder(collectionid);
      await TablePrefs.set(collectionid, key, JSON.stringify(changed));
    } catch (e: any) {
      Zotero.logError(e);
      window_.alert(`The ${name} could not be changed.\n\n${e?.message || e}`);
      return;
    }
    Reload.reload();
  });
}

/** The list with `value` once, or without it. */
const withvalue = (list: any[], value: any) => [...new Set([...list, value])];
const without = (list: any[], value: any) => [...new Set(list.filter((other) => other !== value))];

/**
 * Replaces the hidden columns of a table, or goes back to the default ones when `columns` is null. A choice already
 * stored is replaced only after a yes, and left alone when `isdone` says that it does this already. A stored `[]` is a
 * choice too: all columns shown.
 */
function replacehidden(
  collectionid: string,
  columns: string[] | null,
  question: string,
  isdone: (hidden: unknown[]) => boolean,
) {
  return inturn(async () => {
    const window_ = Zotero.getMainWindow();
    try {
      const hidden = await TableList.get(collectionid, "hide-key");
      if (hidden === undefined && !columns) return;
      if (hidden && isdone(hidden)) return;
      const replaces = "This replaces your choice of hidden columns.";
      if (hidden !== undefined && !window_.confirm(`${question}\n\n${replaces}`)) return;
      if (!columns) return await TablePrefs.remove(collectionid, "hide-key");
      await Columns.keeporder(collectionid);
      await TablePrefs.set(collectionid, "hide-key", JSON.stringify(columns));
    } catch (e: any) {
      Zotero.logError(e);
      window_.alert(`The columns could not be changed.\n\n${e?.message || e}`);
    }
  });
}

const Visibility = {
  hidecolumn(item: zty.ContextMenuData, celldata: zty.CellData) {
    return changelist(celldata.collectionid, "hide-key", (list) => withvalue(list, celldata.column));
  },

  hiderow(item: zty.ContextMenuData, celldata: zty.CellData) {
    return changelist(celldata.collectionid, "row-hide-key", (list) => withvalue(list, celldata.itemid));
  },

  showrow(item: zty.ContextMenuData, celldata: zty.CellData) {
    return changelist(celldata.collectionid, "row-hide-key", (list) => without(list, String(item.data.itemid)));
  },

  showcolumn(item: zty.ContextMenuData, celldata: zty.CellData) {
    return changelist(celldata.collectionid, "hide-key", (list) => without(list, item.data.column));
  },

  showallcolumns(collectionid: string) {
    return replacehidden(collectionid, [], "Show all columns?", (hidden) => hidden.length === 0);
  },

  defaultcolumns(collectionid: string) {
    return replacehidden(collectionid, null, "Go back to the default columns?", () => false);
  },

  hideallcolumns(collectionid: string, columns: string[]) {
    return replacehidden(collectionid, columns, "Hide all columns?", (hidden) =>
      columns.every((column) => hidden.includes(column)),
    );
  },

  /**
   * Puts a column in front of another, or after the one it is just in front of. `shown` are the columns in the order they
   * are seen: those that the stored order does not have come after it.
   */
  movecolumn(target: string, source: string, collectionid: string, shown: string[] = []) {
    return changelist(collectionid, "column-sort-key", (skeys) => {
      const order = [...new Set([...skeys, ...shown])];
      const seen = shown.length > 0 ? shown : order;
      const isJustBefore = seen.includes(source) && seen.indexOf(target) === seen.indexOf(source) + 1;
      const others = order.filter((column) => column !== source);
      const place = others.indexOf(target);
      // At the end when the other column is not known
      others.splice(place === -1 ? others.length : place + (isJustBefore ? 1 : 0), 0, source);
      return others;
    });
  },

  async resetwidths(item: zty.ContextMenuData, celldata: zty.CellData) {
    const window_ = Zotero.getMainWindow();
    const prefix = "column-width/" + celldata.collectionid + "/";
    try {
      // `search` is a loose match: the widths of other tables are left out here.
      const keys = Object.keys(await Prefs.search(prefix)).filter((key) => key.startsWith(prefix));
      if (keys.length > 0 && !window_.confirm("Reset the column widths of this table?")) return;
      for (const key of keys) {
        await Prefs.remove(key);
      }
      Reload.reload();
    } catch (e: any) {
      Zotero.logError(e);
      window_.alert(`The column widths could not be reset.\n\n${e?.message || e}`);
    }
  },
};

export default Visibility;
