import React from "react";
import ReactDOM from "react-dom/client";
import Table from "./Table";
import Columns from "../Core/Columns";
import TableList from "../Core/TableList";
import ZPrefs from "../Core/ZPrefs";
import Namespaces from "../Core/Namespaces";
import Sections from "../Core/Sections";

type NotesType = {
  show(win: Window, data: any, collectionID: string, collectionName: string, libraryID: string): void;
  sortdata(data: Record<string, any>[], tablesortkey: any[]): any;
};

/** A value of a table without its formatting: `3` stays a number. */
const plain = (value: any) =>
  typeof value === "number"
    ? value
    : String(value)
        .replace(/<[^>]*>/g, "")
        .trim();

/** As Zotero sorts: whatever the case and the accents. Nothing comes before something. */
const compare = (a: string | number, b: string | number): number =>
  typeof a === "number" && typeof b === "number" ? a - b : Zotero.localeCompare(String(a), String(b));

/** The exports and the prompts read the global `window` and `document`: those of the table being used. */
function makecurrent(win: Window) {
  globalThis.window = win as Window & typeof globalThis;
  globalThis.document = win.document as Document & typeof globalThis;
}

const Notes: NotesType = {
  sortdata(data: Record<string, any>[], tablesortkey: any[]): Record<string, any>[] {
    return [...data].sort((a, b) => {
      for (const { value, reversed } of tablesortkey) {
        const extractValue = (item: any) => {
          if (Array.isArray(item) && item.length > 0) {
            return item[0]?.text ?? item[0]?.key ?? item[0]?.value ?? item[0]?.id ?? "";
          }
          return item ?? ""; // Use the raw value otherwise
        };
        const order = compare(plain(extractValue(a[value])), plain(extractValue(b[value])));
        if (order !== 0) return reversed ? -order : order;
      }
      return 0; // If all keys are equal, maintain order
    });
  },

  async show(win: Window, data: any, collectionID: string, collectionName: string, libraryID: string) {
    const container = win?.document?.getElementById("main-contents");
    // A damaged list must not keep the table from opening. It stays stored until the person starts a new one.
    const list = async (key: string) => ((await TableList.get(collectionID, key)) ?? []) as any[];
    Columns.remember(collectionID, data);
    const rows = this.sortdata(data, await list("table-sort-key"));
    const sortkeys = await Columns.settle(collectionID, rows);
    const hidekeys = await Columns.hidden(collectionID);
    const rowhidekeys = await list("row-hide-key");
    const hidenamespaces = await Namespaces.hidden(collectionID);
    const grouping = await Sections.of(String(collectionID));

    if (container) {
      const root = ReactDOM.createRoot(container);
      const bgColor = String(ZPrefs.get("notes-bg-color", "#ffffff"));
      if (bgColor) win.document.body.style.backgroundColor = bgColor;
      makecurrent(win);
      for (const type of ["pointerdown", "contextmenu", "keydown"])
        win.addEventListener(type, () => makecurrent(win), true);

      await root.render(
        <div className="main-table-container">
          <Table
            win={win}
            data={rows}
            sortkeys={sortkeys}
            hidekeys={hidekeys}
            rowhidekeys={rowhidekeys}
            hidenamespaces={hidenamespaces}
            grouping={grouping}
            collectionid={collectionID}
            collectionname={collectionName}
            libraryid={libraryID}
          />
        </div>,
      );
    }
  },
};

export default Notes;
