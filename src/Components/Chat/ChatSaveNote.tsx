import React, { useId, useState } from "react";
import { reasonOf } from "../../Core/Ai/errors";
import Format from "../../Core/Format";
import { NATIVE_FIELDS } from "../../Core/Namespaces/split";
import { canHold, placeName, savenote } from "./save";
import type { From } from "./save";
import type { TableChat } from "./state";
import styles from "./Chat.module.css";

type ChatSaveNoteProps = {
  chat: TableChat;
  from: From;
  /** The key of the paper it is about, or "" when it is about several, or none. */
  itemKey: string;
  /** Its name, "Rakoto (2021)". */
  paper: string;
  html: string;
  onClose: () => void;
};

/** So that the answers of AIs do not mix by themselves with the person's themes. */
const TAG = "AI";

/** Asks in which column an answer is to be kept, then keeps it as a new note. */
const ChatSaveNote: React.FC<ChatSaveNoteProps> = ({ chat, from, itemKey, paper, html, onClose }) => {
  const list = useId();
  const [tag, setTag] = useState(TAG);
  /** The key of the note, once there is one. */
  const [saved, setSaved] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const isofpaper = itemKey !== "" && canHold(from, itemKey);
  const untagged = Format.untaggedlabel();
  const columns = [...new Set(chat.seen().rows.flatMap(Object.keys))].filter(
    (column) => !NATIVE_FIELDS.has(column) && column !== untagged,
  );

  const save = async () => {
    setIsSaving(true);
    setProblem("");
    try {
      setSaved((await savenote(html, from, isofpaper ? itemKey : "", tag)).key);
    } catch (e) {
      Zotero.logError(e as Error);
      setProblem(`The note could not be saved. The answer is still here.\n\n${reasonOf(e)}`);
    }
    setIsSaving(false);
  };

  /** The table shows it once it is loaded again; the panel comes back as it is. */
  const show = () => {
    chat.set({ show: { itemKey: isofpaper ? itemKey : saved, column: tag.trim() || untagged, key: saved } });
    chat.win.location.reload();
  };

  if (saved) {
    return (
      <p className={styles.form} role="status">
        <span>Saved as a note {isofpaper ? `of ${paper}` : `in “${placeName(from)}”`}.</span>
        <button type="button" className={styles.link} onClick={show}>
          Show in the table
        </button>
      </p>
    );
  }
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label title="A note is shown in the column of its tag. Choose one there is, or type a new one.">
        Tag{" "}
        <input
          type="text"
          list={list}
          value={tag}
          placeholder={untagged}
          onInput={(event) => setTag(event.currentTarget.value)}
        />
      </label>
      <datalist id={list}>
        {columns.map((column) => (
          <option key={column} value={column} />
        ))}
      </datalist>
      <button type="submit" className={styles.button} disabled={isSaving}>
        {isofpaper ? `Save as a note of ${paper}` : `Save as a note in “${placeName(from)}”`}
      </button>
      <button type="button" className={styles.link} onClick={onClose}>
        Cancel
      </button>
      {problem && <p className={styles.warning}>{problem}</p>}
    </form>
  );
};

export default ChatSaveNote;
