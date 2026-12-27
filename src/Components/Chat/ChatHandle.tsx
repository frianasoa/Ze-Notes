import React, { useContext, useSyncExternalStore } from "react";
import Shortcut from "../../Core/Shortcut";
import DataContext from "../DataContext";
import type { How, Target } from "./choosing";
import styles from "./Chat.module.css";

type ChatHandleProps = {
  target: Target;
  /** What it takes, said to who does not see it. */
  name: string;
};

const never = () => () => {};
const HOW = `${Shortcut.key()} + click: one more, or one less. Shift + click: all between.`;

/**
 * Takes a part of the table to ask an AI about it: a strip at the left of a paper and in the corner, a + in a cell. That
 * of a title is seen only when reached by keyboard, as the title itself can be clicked. Drawn while the panel is open.
 */
const ChatHandle: React.FC<ChatHandleProps> = ({ target, name }) => {
  const chat = useContext(DataContext)?.chat;
  const status = useSyncExternalStore(chat?.subscribe ?? never, () => chat?.status(target) ?? "");
  if (!chat || !status) return null;

  const take = (event: React.MouseEvent | React.KeyboardEvent) =>
    chat.take(target, { more: event.ctrlKey || event.metaKey, between: event.shiftKey });

  const handleKey = (event: React.KeyboardEvent) => {
    if (event.key !== " " && event.key !== "Enter") return;
    // Here and not by the click a button makes of it, which Ctrl and Shift can prevent
    event.preventDefault();
    if (event.type === "keydown" && !event.repeat) take(event);
  };

  const look = { table: styles.strip, paper: styles.strip, cell: styles.plus }[target.kind as string] ?? styles.title;
  return (
    <button
      type="button"
      className={`no-export ${look}`}
      aria-label={name}
      aria-pressed={status === "chosen"}
      title={`${name}. ${HOW}`}
      onClick={take}
      onKeyDown={handleKey}
      onKeyUp={handleKey}
    />
  );
};

export default ChatHandle;
