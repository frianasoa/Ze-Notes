import TablePrefs from "./TablePrefs";

/** The lists stored for a table: its hidden columns, its hidden rows, the order of its columns. */
const TableList = {
  /** `undefined` when nothing is stored, `null` when what is stored is damaged. An empty list is a choice stored. */
  async get(collectionid: string, key: string): Promise<unknown[] | null | undefined> {
    const stored = await TablePrefs.get(collectionid, key, null);
    if (stored === null) return undefined;
    try {
      const list = JSON.parse(stored);
      return Array.isArray(list) ? list : null;
    } catch {
      return null;
    }
  },
};

export default TableList;
