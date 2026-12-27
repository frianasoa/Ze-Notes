import React, { useState } from "react";
import { FaTableCells, FaXmark } from "react-icons/fa6";
import Chat from "../../Core/Chat";
import type { Preview } from "../../Core/Chat/ask";
import type { ChatTable, Choice, Label } from "../../Core/Chat/context";
import ColumnNames from "../../Core/ColumnNames";
import Shortcut from "../../Core/Shortcut";
import ChatInfo from "./ChatInfo";
import { canCross, markOf } from "./choosing";
import type { TableChat } from "./state";
import styles from "./Chat.module.css";

type ChatLabelsProps = {
  chat: TableChat;
  choice: Choice;
  /** Null while it is read. */
  table: ChatTable | null;
  /** Of what would be sent; null when it is not known yet. */
  sent: Preview | null;
};

/** How many labels are named; the others are counted. */
const SHOWN = 8;
/** In tokens: many AIs take more, but it is slow and costs. */
const LONG = 100000;

const count = (number: number): string => number.toLocaleString("en");

const SENT =
  "Sent with the question: the details, notes and highlights of what is chosen, as they are in Zotero now, what was " +
  "said before in this chat, and Ze Notes' instructions. Pictures are not sent. To leave out parts of notes and comments: right-click in the " +
  'table, "AI data settings". Tokens are what the services count; this is an estimate. Afterwards, the (i) under an ' +
  "answer shows exactly what was sent.";
const CHOOSING =
  "Click in the table to choose: a column's title, a subcollection's title, the strip at the left of a paper, the + of " +
  `a cell, the corner for the whole table. ${Shortcut.key()} + click: one more, or one less. Shift + click: all between. Esc: ` +
  "nothing. Or select words. By keyboard: Tab, then Space.";

const nameOf = (label: Label, choice: Choice, table: ChatTable | null): string =>
  table
    ? Chat.describe(label, table, choice.hidden, (column) => ColumnNames.of(column, table.rows)).name
    : "column" in label
      ? (label.column ?? "…")
      : "…";

/** What the question is about, what is left out of it, and its size. */
const ChatLabels: React.FC<ChatLabelsProps> = ({ chat, choice, table, sent }) => {
  const [showsall, setShowsall] = useState(false);
  const { labels } = choice;
  const change = (more: Partial<Choice>) => chat.set({ choice: { ...choice, ...more } });
  const shown = showsall ? labels : labels.slice(0, SHOWN);
  const more = labels.length - shown.length;
  const [whole] = chat.labels({ kind: "table" });
  // Cells, notes, highlights and words chosen one by one are sent, hidden or not
  const canhide = labels.some(({ kind }) => ["table", "column", "paper"].includes(kind));
  const option = (name: "crossing" | "hidden" | "aianswers", text: string, title: string) => (
    <label title={title}>
      <input
        type="checkbox"
        checked={Boolean(choice[name])}
        onChange={(event) => change({ [name]: event.target.checked })}
      />{" "}
      {text}
    </label>
  );
  const leftout = choice.aianswers || !sent ? 0 : sent.aianswers;

  return (
    <div className={styles.labels}>
      <div className={styles.chips} role="group" aria-label="What the question is about">
        {labels.length === 0 && <span className={styles.quiet}>Nothing of the table is chosen.</span>}
        {shown.map((label) => {
          const name = nameOf(label, choice, table);
          return (
            <span key={markOf(label)} className={styles.chip} title={name}>
              <span className={styles.name}>{name}</span>
              <button type="button" aria-label={`Remove ${name}`} title="Remove" onClick={() => chat.remove(label)}>
                <FaXmark />
              </button>
            </span>
          );
        })}
        {labels.length > SHOWN && (
          <button type="button" className={styles.link} onClick={() => setShowsall(!showsall)}>
            {showsall ? "Fewer" : `And ${count(more)} more`}
          </button>
        )}
        {labels.length > 1 && (
          <button type="button" className={styles.link} onClick={() => chat.clear()}>
            Remove all
          </button>
        )}
        {labels.length === 0 && table && (
          <button type="button" className={styles.button} onClick={() => chat.choose([whole])}>
            <FaTableCells /> {Chat.describe(whole, table, choice.hidden).name.replace(/^Table/, "Whole table")}
          </button>
        )}
        <ChatInfo text={CHOOSING} />
      </div>

      {canCross(labels) &&
        option(
          "crossing",
          "Only where they cross",
          "Of the papers and columns chosen, only the cells that are in both.",
        )}
      {canhide &&
        option("hidden", "With hidden papers and columns", "Also what is hidden or filtered out in the table.")}
      {(choice.aianswers || leftout > 0) &&
        option(
          "aianswers",
          `With earlier AI answers${leftout > 0 ? ` (${count(leftout)} left out)` : ""}`,
          "Answers of an AI that were saved as notes: another AI could take them for your own words.",
        )}

      {sent && sent.missing.length > 0 && <p className={styles.warning}>Not sent: {sent.missing.join("; ")}.</p>}
      {labels.length > 0 && sent && sent.numbers.length === 0 && (
        <p className={styles.warning}>No text in what is chosen: only the question is sent.</p>
      )}
      {sent && sent.size.tokens > LONG && (
        <p className={styles.warning}>Very long: some AIs refuse it, and it can cost a lot.</p>
      )}
      {labels.length > 0 && (
        <p className={styles.quiet}>
          {sent ? `To be sent: about ${count(sent.size.tokens)} tokens ` : "Reading the table… "}
          <ChatInfo text={SENT} />
        </p>
      )}
    </div>
  );
};

export default ChatLabels;
