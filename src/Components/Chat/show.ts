import { flushSync } from "react-dom";
import ZoteroLinks from "../../Core/ZoteroLinks";
import { idOfRow, keyOfRow } from "./choosing";
import type { Place, TableChat } from "./state";

/** The frame is drawn over what is inside: a quote has a colour of its own, which hides the background of its cell. */
const FLASH = {
  boxShadow: "inset 0 0 0 100vmax rgba(241, 152, 55, 0.45)",
  outline: "4px solid rgb(8, 116, 236)",
  outlineOffset: "-4px",
};
const PLAIN = { boxShadow: "none", outline: "4px solid rgba(8, 116, 236, 0)", outlineOffset: "-4px" };

/** The cell of a place, or its note or highlight in it; nothing when it is not on the screen. */
function find({ win }: TableChat, itemid: string, { column, key }: Place): HTMLElement | null {
  const all = Array.from(win.document.querySelectorAll(".main-table td.target-element")) as HTMLElement[];
  const cells = all.filter((cell) => cell.dataset.itemid === itemid && cell.getClientRects().length > 0);
  const cell = column ? cells.find((one) => one.dataset.column === column) : cells[0];
  if (!cell) return null;
  const libraryID = key && (Zotero.Items.get(Number(itemid)) as any)?.libraryID;
  const id = libraryID && (Zotero.Items.getByLibraryAndKey(libraryID, key) as any)?.id;
  return (
    (id && (cell.querySelector(`[data-annotationid="${id}"], [data-noteid="${id}"]`) as HTMLElement | null)) || cell
  );
}

/** Brings a place of the table in sight, from another tab of the table too. False when the table does not show it. */
export function showinTable(chat: TableChat, place: Place): boolean {
  const { rows, tab, selectTab } = chat.seen();
  const row = rows.find((other) => keyOfRow(other) === place.itemKey);
  if (!row) return false;
  let found = find(chat, idOfRow(row), place);
  if (!found && tab && selectTab) {
    flushSync(() => selectTab(""));
    found = find(chat, idOfRow(row), place);
  }
  if (!found) return false;
  reveal(chat, found);
  return true;
}

/** Scrolls to a part of the table, and frames it for a moment. */
function reveal({ win }: TableChat, found: HTMLElement): void {
  // What is higher than the screen is shown from its beginning, under the titles
  const high = found.getBoundingClientRect().height > win.innerHeight * 0.6;
  found.style.scrollMarginTop = "calc(var(--titles-height, 0px) + 0.5em)";
  found.scrollIntoView({ block: high ? "start" : "center", inline: "center" });
  found.animate?.([FLASH, { ...FLASH, offset: 0.7 }, PLAIN], 3000);
}

/** A note or a highlight, in the first column that shows it. */
function findpart({ win }: TableChat, id: number): HTMLElement | undefined {
  const parts = win.document.querySelectorAll(
    `.main-table [data-annotationid="${id}"], .main-table [data-noteid="${id}"]`,
  );
  return (Array.from(parts) as HTMLElement[]).find((part) => part.getClientRects().length > 0);
}

/** Shows in the table what a link into Zotero leads to. False when the table does not show it. */
function showitem(chat: TableChat, item: any): boolean {
  if (item.isRegularItem()) return showinTable(chat, { itemKey: item.key, column: "", key: "" });
  const { tab, selectTab } = chat.seen();
  let found = findpart(chat, item.id);
  if (!found && tab && selectTab) {
    flushSync(() => selectTab(""));
    found = findpart(chat, item.id);
    if (!found) flushSync(() => selectTab(tab));
  }
  if (found) reveal(chat, found);
  return Boolean(found);
}

/** Follows a link of a note into Zotero: in the table when the settings say so and it is there, else in Zotero. */
export function followlink(chat: TableChat | undefined, url: string): void {
  const item = ZoteroLinks.itemof(url);
  if (chat && item && ZoteroLinks.intable() && showitem(chat, item)) return;
  const win = Zotero.getMainWindow();
  if (item === null) win.alert("What this link leads to is no longer in Zotero, or is in the trash.");
  else win.ZoteroPane.loadURI(url);
}

/** The same in Zotero's own list. */
export function showinZotero(libraryID: number, itemKey: string): void {
  const item: any = Zotero.Items.getByLibraryAndKey(libraryID, itemKey);
  if (item) Zotero.getMainWindow().ZoteroPane.selectItems([item.id]);
}
