import React, { useEffect, useMemo } from "react";
import ReactDOM from "react-dom";
import { FaRegComments } from "react-icons/fa6";
import Menu from "../ContextMenu/Menu";
import { useTableWindow } from "../DataContext";
import { useChatState } from "./ChatHooks";
import ChatMarks from "./ChatMarks";
import ChatPanel from "./ChatPanel";
import ChatSelection from "./ChatSelection";
import type { Target } from "./choosing";
import type { TableChat } from "./state";
import styles from "./Chat.module.css";

type TablePanelProps = {
  chat: TableChat;
  /** A dialog of the table is open: Escape is for it. */
  hasDialog: boolean;
  collectionid: string;
  collectionname: string;
  libraryid: string;
};

/** What a click on a title of the table takes; nothing elsewhere: a click in a cell is for its text and its links. */
function targetOf(element: Element | null): Target | null {
  // The handles take by themselves; a column is resized by its edge
  if (!element?.closest || element.closest(".no-export")) return null;
  const title = element.closest<HTMLElement>(".main-table th[data-column]");
  if (title) {
    const { column = "", namespace } = title.dataset;
    return { kind: namespace === undefined ? "column" : "namespace", column };
  }
  const section = element.closest<HTMLElement>(".main-table tr.zn-section");
  return section ? { kind: "section", index: Number(section.dataset.section) } : null;
}

const isTyping = (element: Element | null): boolean => /^(input|textarea|select)$/i.test(element?.tagName ?? "");

/** "Ask AI" beside a table: its button, its panel, and choosing in the table while the panel is open. */
const TablePanel: React.FC<TablePanelProps> = ({ chat, hasDialog, collectionid, collectionname, libraryid }) => {
  const win = useTableWindow();
  const { open } = useChatState(chat);
  const from = useMemo(() => ({ collectionid: String(collectionid), libraryid }), [collectionid, libraryid]);

  useEffect(() => {
    if (!open) return;
    const page = win.document;
    /** A title that was dragged gives no click. */
    const click = (event: MouseEvent) => {
      const target = event.button === 0 ? targetOf(event.target as Element) : null;
      if (target) chat.take(target, { more: event.ctrlKey || event.metaKey, between: event.shiftKey });
    };
    /** Shift + click selects all the words between, too. */
    const press = (event: MouseEvent) => {
      if (event.shiftKey && targetOf(event.target as Element)) event.preventDefault();
    };
    page.addEventListener("click", click);
    page.addEventListener("mousedown", press);
    return () => {
      page.removeEventListener("click", click);
      page.removeEventListener("mousedown", press);
    };
  }, [chat, open, win]);

  useEffect(() => {
    if (!open || hasDialog) return;
    const page = win.document;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isTyping(event.target as Element)) chat.clear();
    };
    page.addEventListener("keydown", key);
    return () => page.removeEventListener("keydown", key);
  }, [chat, open, hasDialog, win]);

  const tabMenu = useMemo<Record<string, zty.ContextMenuData>>(
    () => ({
      ask: {
        label: "Ask AI about this subcollection",
        icon: FaRegComments,
        onClick: (_, { tabkey }) => chat.ask([tabkey ? { kind: "table", tab: tabkey } : { kind: "table" }]),
      },
    }),
    [chat],
  );

  return (
    <>
      <ChatMarks chat={chat} />
      {open && <ChatSelection chat={chat} />}
      <Menu items={tabMenu} handleClick={() => {}} targetSelector="[data-tabkey]" />
      {ReactDOM.createPortal(
        open ? (
          <ChatPanel chat={chat} from={from} name={collectionname} />
        ) : (
          <button
            type="button"
            className={styles.opener}
            title="Ask an AI about this table, or a part of it"
            onClick={() => chat.ask([])}
          >
            <FaRegComments /> Ask AI
          </button>
        ),
        win.document.body,
      )}
    </>
  );
};

export default TablePanel;
