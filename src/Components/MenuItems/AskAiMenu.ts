import type { Label } from "../../Core/Chat/context";
import type { Target } from "../Chat/choosing";
import { selectedText } from "../Chat/selection";
import type { TableChat } from "../Chat/state";
import MenuUtils from "./MenuUtils";
import type { IconType } from "react-icons";
import {
  FaHighlighter,
  FaNoteSticky,
  FaRegComments,
  FaRegSquare,
  FaTableCells,
  FaTableColumns,
  FaTableList,
  FaTextWidth,
} from "react-icons/fa6";

type ContextEvent = React.MouseEvent<HTMLElement, MouseEvent>;

/** "This table", or the subcollection whose tab is open. */
const tableLabel = (chat: TableChat): string => {
  const { sections, tab } = chat.seen();
  return tab ? `This tab: ${sections.find(({ key }) => key === tab)?.name}` : "This table";
};

const entry = (chat: TableChat, label: string, icon: IconType, labels: Label[]) => ({
  label,
  icon,
  onClick: () => chat.ask(labels),
});

/** "Ask AI": what was right-clicked is added to what the chat is about, and the panel opens. */
const AskAiMenu = {
  /** On a cell: itself, its paper, its column and the table, and the words selected. */
  cell(context: any, dataset: zty.CellData, event: ContextEvent) {
    const chat: TableChat | undefined = context.chat;
    if (!chat) return;
    const { column } = dataset;
    const itemid = String(dataset.itemid);
    const targets: [string, string, IconType, Target][] = [
      ["askcell", "This cell", FaRegSquare, { kind: "cell", itemid, column }],
      ["askpaper", "This row", FaTableList, { kind: "paper", itemid }],
      ["askcolumn", "This column", FaTableColumns, { kind: "column", column }],
      ["asktable", tableLabel(chat), FaTableCells, { kind: "table" }],
    ];
    const entries = targets.flatMap(([key, label, icon, target]) => {
      // An empty cell has nothing to ask about
      const labels = chat.labels(target);
      return labels.length > 0 ? [{ key, ...entry(chat, label, icon, labels) }] : [];
    });
    const selected = selectedText(chat);
    if (selected) entries.push({ key: "asktext", ...entry(chat, "This text", FaTextWidth, [selected.label]) });
    MenuUtils.insertitems(context.MenuItems.main, context.MenuItems.resetkeys, event, [
      { label: "Ask AI", icon: FaRegComments, keys: "askai" },
      ...entries.map(({ key, ...one }) => ({ ...one, keys: `askai/submenu/${key}` })),
    ]);
  },

  /** On a note or highlight in a cell, by its key. */
  inside(context: any, event: ContextEvent, kind: "note" | "highlight", key: string) {
    const chat: TableChat | undefined = context.chat;
    const cell = event.currentTarget?.closest<HTMLElement>("td[data-itemid]");
    const [paper] = chat && cell ? chat.labels({ kind: "paper", itemid: cell.dataset.itemid ?? "" }) : [];
    if (!chat || !key || paper?.kind !== "paper") return;
    const isnote = kind === "note";
    const labels: Label[] = [{ kind, itemKey: paper.itemKey, key }];
    MenuUtils.insertitems(context.MenuItems.main, context.MenuItems.resetkeys, event, [
      {
        ...entry(chat, isnote ? "This note" : "This highlight", isnote ? FaNoteSticky : FaHighlighter, labels),
        keys: `askai/submenu/ask${kind}`,
      },
    ]);
  },

  /** On a title: its column, or those of its namespace, and the table. */
  header(chat: TableChat, { column, namespace }: DOMStringMap): zty.ContextMenuData {
    if (column === undefined || column === "__no_column_selected__") return {};
    const columns = chat.labels({ kind: namespace === undefined ? "column" : "namespace", column });
    const name = namespace === undefined ? "This column" : `The columns of ${namespace}`;
    return {
      label: "Ask AI",
      state: "active",
      icon: FaRegComments,
      submenu: {
        ...(columns.length > 0 ? { askcolumn: entry(chat, name, FaTableColumns, columns) } : {}),
        asktable: entry(chat, tableLabel(chat), FaTableCells, chat.labels({ kind: "table" })),
      },
    };
  },
};

export default AskAiMenu;
