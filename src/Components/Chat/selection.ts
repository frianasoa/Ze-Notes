import type { Label } from "../../Core/Chat/context";
import { idOfRow, keyOfRow } from "./choosing";
import type { TableChat } from "./state";

/** The key of the note or highlight with this id. */
export function keyOfItem(id: string | number | undefined): string {
  return id ? String((Zotero.Items.get(Number(id)) as any)?.key ?? "") : "";
}

/** The words selected in the table, with where they are; nothing when none are. */
export function selectedText(chat: TableChat): { label: Label; range: Range } | null {
  const selection = chat.win.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const text = selection.toString().trim();
  const range = selection.getRangeAt(0);
  const from = range.commonAncestorContainer;
  const element = (from.nodeType === 1 ? from : from.parentElement) as Element | null;
  if (!text || !element?.closest(".main-table")) return null;
  // Not the cell of a table in a note
  const cell = element.closest<HTMLElement>("td[data-itemid]");
  if (!cell) return { label: { kind: "text", text }, range };
  const row = chat.seen().rows.find((other) => idOfRow(other) === cell.dataset.itemid);
  const inside = element.closest<HTMLElement>("[data-noteid], [data-annotationid]");
  const key = keyOfItem(inside?.dataset.noteid ?? inside?.dataset.annotationid);
  const place = { itemKey: row ? keyOfRow(row) : "", column: cell.dataset.column ?? "", key };
  return { label: { kind: "text", text, ...place }, range };
}
