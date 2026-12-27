import { useState, useEffect, useCallback } from "react";
import Actions from "../Core/Actions";
import Prefs from "../Core/Prefs";
import TableChanges from "../Core/TableChanges";
import TablePrefs from "../Core/TablePrefs";
import { onpagegone } from "./pagegone";

/** How long scrolling pauses before the position is stored, in milliseconds. */
const SCROLL_PAUSE = 300;

// Hooks extracted from Table.tsx; each owns one self-contained concern.

/** Whether something changed in Zotero that the table does not show yet. `rows` stay the same until it is loaded again. */
export function useChanges(win: Window, collectionid: string, libraryid: string, rows: Record<string, any>[]) {
  const [isChanged, setIsChanged] = useState(false);
  useEffect(() => {
    const stop = TableChanges.watch(String(collectionid), Number(libraryid), rows, () => setIsChanged(true));
    // React is not told of a page that is closed
    const forget = onpagegone(win, stop);
    return () => {
      forget();
      stop();
    };
  }, [win, collectionid, libraryid, rows]);
  return isChanged;
}

/** Column drag & drop reordering of the columns `shown` (persists through Actions.movecolumn). */
export function useColumnDrag(collectionid: string, shown: string[]) {
  const [draggedColumn, setDraggedColumn] = useState<string | null>(null);

  const handleDragStart = (header: string) => {
    setDraggedColumn(header);
  };

  const handleDragOver = (e: React.DragEvent<HTMLTableHeaderCellElement>) => {
    e.preventDefault();
  };

  const handleDrop = (targetHeader: string) => {
    if (draggedColumn && draggedColumn !== targetHeader) {
      Actions.movecolumn(targetHeader, draggedColumn, collectionid, shown);
    }
  };

  return { handleDragStart, handleDragOver, handleDrop };
}

/** In pixels: under it, a column whose width was not chosen is hard to read. */
const LEAST_COLUMN_WIDTH = 160;

/** Column width persistence: loads saved widths into the header cells. */
export function useColumnWidths(collectionid: string, tableRef: React.RefObject<HTMLTableElement | null>) {
  const [currentColumnWidth, setCurrentColumnWidth] = useState("200");
  /** Of the whole table, in pixels: the widths chosen, and the least one for the other columns. */
  const [leastWidth, setLeastWidth] = useState(0);

  const initColumnWidths = useCallback(() => {
    const key = "column-width/" + collectionid;
    const allckey = "column-width/" + collectionid + "/-all-columns-";
    Prefs.search(key).then((pref) => {
      let globalColumnWidth = 0;
      if (Object.keys(pref).includes(allckey)) {
        globalColumnWidth = parseInt(pref[allckey]);
      }

      const cells = Array.from(tableRef?.current?.querySelectorAll("th") ?? []) as HTMLTableCellElement[];
      for (const cell of cells) {
        const k = key + "/" + cell.dataset?.column;
        if (Object.keys(pref).includes(k)) {
          const width = pref[k];
          cell.style.width = `${width}px`;
        } else if (globalColumnWidth > 0) {
          cell.style.width = `${globalColumnWidth}px`;
        }
      }
      // The last row of titles has one for each column
      const titles = cells.filter((cell) => cell.parentElement === tableRef?.current?.tHead?.lastElementChild);
      const widths = titles.map((cell) => parseInt(cell.style.width) || LEAST_COLUMN_WIDTH);
      setLeastWidth(widths.reduce((sum, width) => sum + width, 0));
    });
  }, [collectionid, tableRef]);

  useEffect(() => {
    const key = "column-width/" + collectionid + "/-all-columns-";
    Prefs.get(key, "").then((value) => {
      setCurrentColumnWidth(value);
    });
  }, []);

  useEffect(() => {
    initColumnWidths();
  }, []);

  return { currentColumnWidth, leastWidth, initColumnWidths };
}

/**
 * The height of the column titles, for what stays in sight just under them: `--titles-height`, beside the table as
 * what is on it is exported.
 */
export function useTitlesHeight(win: Window, tableRef: React.RefObject<HTMLTableElement | null>) {
  useEffect(() => {
    const table = tableRef.current;
    const place = table?.parentElement;
    if (!table?.tHead || !place) return;
    const measure = () => place.style.setProperty("--titles-height", `${table.tHead?.offsetHeight ?? 0}px`);
    const observer = new (win as Window & typeof globalThis).ResizeObserver(measure);
    observer.observe(table.tHead);
    measure();
    return () => observer.disconnect();
  });
}

/** Restores and persists the table scroll position. */
export function useScrollPersistence(collectionid: string, tableRef: React.RefObject<HTMLTableElement | null>) {
  useEffect(() => {
    const xkey = "scroll-x/" + collectionid;
    const ykey = "scroll-y/" + collectionid;
    let closed = false;
    let stop = () => {};

    (async () => {
      const x = parseInt(await Prefs.get(xkey, "0"));
      const y = parseInt(await Prefs.get(ykey, "0"));
      const div = tableRef?.current?.closest("main");
      if (closed || !div) return;
      const page = div.ownerDocument.defaultView;

      let timer: ReturnType<typeof setTimeout> | undefined;
      let position = { left: x, top: y };
      const store = () => {
        if (timer === undefined) return;
        clearTimeout(timer);
        timer = undefined;
        Promise.all([Prefs.set(xkey, String(position.left)), Prefs.set(ykey, String(position.top))]).catch((e) =>
          Zotero.logError(e),
        );
      };
      const handleScroll = () => {
        position = { left: div.scrollLeft, top: div.scrollTop };
        clearTimeout(timer);
        timer = setTimeout(store, SCROLL_PAUSE);
      };

      div.scrollTo(x, y);
      div.addEventListener("scroll", handleScroll);
      const forget = page ? onpagegone(page, store) : () => {};
      stop = () => {
        div.removeEventListener("scroll", handleScroll);
        forget();
        store();
      };
    })().catch((e) => Zotero.logError(e));

    return () => {
      closed = true;
      stop();
    };
  }, []);
}

/** Loads the saved row filter (all / with tags / without tags). */
export function useTableFilter(collectionid: string) {
  const [filter, setFilter] = useState("");

  useEffect(() => {
    TablePrefs.get(collectionid, "data-filter").then((filterValue) => {
      setFilter(filterValue);
    });
  }, []);

  return { filter };
}
