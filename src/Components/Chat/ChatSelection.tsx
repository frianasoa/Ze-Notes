import React, { useEffect, useState } from "react";
import { FaRegComments } from "react-icons/fa6";
import type { Label } from "../../Core/Chat/context";
import { useTableWindow } from "../DataContext";
import { selectedText } from "./selection";
import type { TableChat } from "./state";
import styles from "./Chat.module.css";

type ChatSelectionProps = {
  chat: TableChat;
};

/** "Ask about this text", under the words selected in the table. */
const ChatSelection: React.FC<ChatSelectionProps> = ({ chat }) => {
  const win = useTableWindow();
  const [found, setFound] = useState<{ label: Label; left: number; top: number } | null>(null);

  useEffect(() => {
    const page = win.document;
    const look = () => {
      const selected = selectedText(chat);
      if (!selected) return setFound(null);
      const { left, bottom } = selected.range.getBoundingClientRect();
      const top = Math.max(0, Math.min(bottom + 4, win.innerHeight - 40));
      setFound({ label: selected.label, left: Math.max(4, left), top });
    };
    /** Once the button is let go: the selection changes at each move of the mouse until then. */
    const end = () => void win.setTimeout(look, 0);
    const change = () => {
      if (win.getSelection()?.isCollapsed) setFound(null);
    };
    const away = () => setFound(null);
    page.addEventListener("mouseup", end);
    page.addEventListener("keyup", end);
    page.addEventListener("selectionchange", change);
    page.addEventListener("scroll", away, true);
    return () => {
      page.removeEventListener("mouseup", end);
      page.removeEventListener("keyup", end);
      page.removeEventListener("selectionchange", change);
      page.removeEventListener("scroll", away, true);
    };
  }, [chat, win]);

  if (!found) return null;
  return (
    <button
      type="button"
      className={styles.selection}
      style={{ left: found.left, top: found.top }}
      // Else the words are no longer selected when it is clicked
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        chat.ask([found.label]);
        win.getSelection()?.removeAllRanges();
        setFound(null);
      }}
    >
      <FaRegComments /> Ask about this text
    </button>
  );
};

export default ChatSelection;
