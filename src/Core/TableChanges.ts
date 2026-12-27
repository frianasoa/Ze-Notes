/**
 * Tells an open table that what it shows has changed in Zotero: a highlight, a note or a tag, a paper added or removed.
 * What the papers hold is compared with what the table was given: a PDF only opened is saved by Zotero too.
 */
import AiLibrary from "./AiLibrary";
import Data from "./Data";

/** Zotero tells of a change several times, and of many at once during a sync. In milliseconds. */
const PAUSE = 400;

const isLibrary = (tableid: string) => /^(library|group)-/.test(tableid);
const idOf = (row: Record<string, any>) => Number(row.id[0].text);

/** The paper that a note, a file or a highlight belongs to. */
function paperOf(id: number): any {
  let item: any = Zotero.Items.get(id);
  while (item?.parentItemID) item = Zotero.Items.get(item.parentItemID);
  return item;
}

/** Whether papers were added to the table's place, or left it. */
function isListChanged(tableid: string, libraryid: number, shown: Set<number>, touched: any[]): boolean {
  if (isLibrary(tableid)) {
    return touched.some((paper) => {
      if (paper.libraryID !== libraryid || AiLibrary.isRecord(paper)) return false;
      return shown.has(paper.id) === Boolean(paper.deleted);
    });
  }
  const now = new Set(Data.collectionitems(Number(tableid), new Set<number>()).map((item) => item.id));
  return now.size !== shown.size || [...now].some((id) => !shown.has(id));
}

const TableChanges = {
  /** Calls `tell` once, at the first change that the table, made of `rows`, does not show. Gives what stops waiting. */
  watch(tableid: string, libraryid: number, rows: Record<string, any>[], tell: () => void): () => void {
    const shown = new Map(rows.map((row) => [idOf(row), row]));
    const touched = new Set<number>();
    let isErased = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer: string | null = null;

    const stop = () => {
      clearTimeout(timer);
      if (observer) Zotero.Notifier.unregisterObserver(observer);
      observer = null;
    };

    const isChanged = async (ids: number[], all: boolean): Promise<boolean> => {
      const papers = [...new Set(ids.map(paperOf).filter(Boolean))];
      if (isListChanged(tableid, libraryid, new Set(shown.keys()), papers)) return true;
      // Of something erased, Zotero does not say which paper it was in
      for (const id of all ? shown.keys() : papers.map((paper) => paper.id)) {
        const item: any = shown.has(id) && Zotero.Items.get(id);
        if (item && JSON.stringify(await Data.format(item)) !== JSON.stringify(shown.get(id))) return true;
      }
      return false;
    };

    const compare = () => {
      const ids = [...touched];
      const all = isErased;
      touched.clear();
      isErased = false;
      isChanged(ids, all).then(
        (changed) => {
          if (!changed || !observer) return;
          stop();
          tell();
        },
        (e) => Zotero.logError(e),
      );
    };

    const notify = (event: string, type: string, ids: (string | number)[]) => {
      if (!["add", "modify", "trash", "delete", "remove"].includes(event)) return;
      if (type === "item") {
        for (const id of ids) touched.add(Number(id));
        if (event === "delete") isErased = true;
      }
      clearTimeout(timer);
      timer = setTimeout(compare, PAUSE);
    };
    observer = Zotero.Notifier.registerObserver(
      { notify } as any,
      ["item", "collection", "collection-item"],
      "zenotes-table",
    );
    return stop;
  },
};

export default TableChanges;
