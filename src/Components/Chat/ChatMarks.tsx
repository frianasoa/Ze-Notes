import React from "react";
import { useTableWindow } from "../DataContext";
import { useChatState } from "./ChatHooks";
import { idOfRow, keyOfRow } from "./choosing";
import { marks } from "./marks";
import type { TableChat } from "./state";

type ChatMarksProps = {
  chat: TableChat;
};

/** The place the panel takes, that of the strips at the left of the papers, and the colour of what is chosen. */
const ChatMarks: React.FC<ChatMarksProps> = ({ chat }) => {
  const { open, choice, width } = useChatState(chat);
  const win = useTableWindow();
  if (!open) return null;
  const seen = chat.seen();

  /** Of a note or highlight, by its key and that of its paper. */
  const idOf = (key: string): number | undefined => {
    const label = choice.labels.find((one) => "key" in one && one.key === key);
    const itemKey = label && "itemKey" in label ? label.itemKey : "";
    const row = seen.rows.find((one) => keyOfRow(one) === itemKey);
    const paper: any = row && Zotero.Items.get(Number(idOfRow(row)));
    return (paper && (Zotero.Items.getByLibraryAndKey(paper.libraryID, key) as any)?.id) || undefined;
  };

  const first = ["thead > tr > th", "tbody > tr > td"].map((cell) => `table.main-table > ${cell}:first-child`);
  return (
    <style>
      {`
        body { padding-right: ${Math.min(width, Math.round(win.innerWidth * 0.8))}px; }
        table.main-table > thead > tr > th, table.main-table > tbody > tr.zn-section > td { cursor: pointer; }
        ${first.join(", ")} { padding-left: 1.6em !important; }
        ${marks(choice, seen, idOf)}
      `}
    </style>
  );
};

export default ChatMarks;
