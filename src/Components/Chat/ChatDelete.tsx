import React from "react";
import styles from "./Chat.module.css";

type ChatDeleteProps = {
  name: string;
  /** How many of its answers are items in "Ze-Notes AI". */
  items: number;
  onDelete: (withitems: boolean) => void;
  onCancel: () => void;
};

/** Asks before a chat is deleted, and what to do with its items in Zotero when it has some. */
const ChatDelete: React.FC<ChatDeleteProps> = ({ name, items, onDelete, onCancel }) => {
  const its = items === 1 ? "its item" : `its ${items} items`;
  return (
    <div className={styles.form} role="alertdialog" aria-label={`Delete the chat “${name}”?`}>
      <span>
        Delete this chat? It can no longer be opened. The notes saved from it stay.
        {items > 0 && ` What about ${its} in “Ze-Notes AI”?`}
      </span>
      {items > 0 && (
        <button type="button" className={styles.button} onClick={() => onDelete(true)}>
          Delete, and move {its} to the trash
        </button>
      )}
      <button type="button" className={styles.button} onClick={() => onDelete(false)}>
        {items > 0 ? `Delete, but keep ${its}` : "Delete"}
      </button>
      <button type="button" className={styles.link} autoFocus onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
};

export default ChatDelete;
