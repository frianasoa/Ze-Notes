import { useEffect, useRef } from "react";
import TablePrefs from "../../Core/TablePrefs";
import { useTableWindow } from "../DataContext";

/**
 * What a window of the table stores: one change after the other. When the window is closed, the table is loaded again
 * if what is stored under `keys` is not what it was, once the last change is stored. The page going away with its tab
 * does not come here.
 */
export default function useTableChanges(collectionid: string, keys: string[], name: string) {
  const win = useTableWindow();
  const last = useRef<Promise<unknown>>(Promise.resolve());

  /** Whether it is stored. If not, the person is told. */
  const change = (work: () => Promise<unknown>): Promise<boolean> => {
    const done = last.current.then(work).then(
      () => true,
      (e: any) => {
        Zotero.logError(e);
        Zotero.getMainWindow().alert(`The ${name} could not be changed.\n\n${e?.message || e}`);
        return false;
      },
    );
    last.current = done;
    return done;
  };

  // Mount-only: from the opening of the window to its closing.
  useEffect(() => {
    const read = async () =>
      JSON.stringify(await Promise.all(keys.map((key) => TablePrefs.get(collectionid, key, null))));
    const before = read().catch((e) => Zotero.logError(e));
    last.current = before;
    return () => {
      last.current
        .then(async () => {
          if ((await read()) !== (await before)) win.location.reload();
        })
        .catch((e) => Zotero.logError(e));
    };
  }, []);

  return change;
}
