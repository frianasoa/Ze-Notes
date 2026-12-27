import React, { useMemo, useState } from "react";
import { FaArrowsRotate, FaCircleInfo, FaRegCopy, FaRegNoteSticky } from "react-icons/fa6";
import Chat from "../../Core/Chat";
import type { ChatTable, Piece } from "../../Core/Chat/context";
import type { Contents, Message } from "../../Core/Chat/store";
import Utils from "../../Core/Utils";
import ChatDetails from "./ChatDetails";
import ChatSaveNote from "./ChatSaveNote";
import { copy } from "./save";
import type { From } from "./save";
import { showinTable, showinZotero } from "./show";
import type { TableChat } from "./state";
import { byline, nameOf, tocopy, tonote } from "./written";
import styles from "./Chat.module.css";

type ChatAnswerProps = {
  chat: TableChat;
  contents: Contents;
  question: Message;
  answer: Message;
  /** What the numbers of the chat point to. */
  sources: Map<number, Piece>;
  table: ChatTable | null;
  from: From;
  /** Undefined while no question can be asked. */
  onAskAgain?: () => void;
};

/** The one paper a question was about, by its name and key; none when there are several, or none. */
function paperOf({ choice, data }: Message, contents: Contents, table: ChatTable | null): Piece | null {
  const pieces = table ? Chat.preview(null, table, "", choice).pieces : (contents.data[data]?.pieces ?? []);
  const keys = new Set(pieces.map(({ itemKey }) => itemKey).filter(Boolean));
  return keys.size === 1 ? (pieces.find(({ itemKey }) => itemKey) ?? null) : null;
}

/** The answer as the page shows it: a source can be reached by keyboard, and tells its name. */
const linked = (html: string, sources: Map<number, Piece>): string =>
  html.replace(/<a data-source="(\d+)">/g, (_, number) => {
    const piece = sources.get(Number(number));
    const name = Utils.toxhtml(piece ? nameOf(piece) : "").replace(/"/g, "&quot;");
    return `<a role="button" tabindex="0" title="${name}" data-source="${number}">`;
  });

/** An answer, or why there is none, with what can be done with it. */
const ChatAnswer: React.FC<ChatAnswerProps> = ({
  chat,
  contents,
  question,
  answer,
  sources,
  table,
  from,
  onAskAgain,
}) => {
  const [opened, setOpened] = useState<"" | "details" | "note">("");
  const [isCopied, setIsCopied] = useState(false);
  /** A source that the table does not show. */
  const [away, setAway] = useState<Piece | null>(null);
  const { text, error, state } = answer;
  const html = useMemo(() => Chat.tohtml(text, sources), [text, sources]);
  const shown = useMemo(() => ({ __html: linked(html, sources) }), [html, sources]);
  const name = Chat.ainame(answer.ai);

  if (state === "waiting") {
    return (
      <div className={styles.answer} role="status">
        <span className={styles.waiting} /> Waiting for {name}… You can go on working, or close this tab.
      </div>
    );
  }

  const follow = (event: React.MouseEvent | React.KeyboardEvent) => {
    const link = (event.target as Element).closest("a");
    if (!link) return;
    event.preventDefault();
    const piece = sources.get(Number(link.getAttribute("data-source")));
    const url = link.getAttribute("href");
    if (url) Zotero.launchURL(url);
    else if (piece) setAway(piece.itemKey && showinTable(chat, piece) ? null : piece);
  };

  const paper = opened === "note" ? paperOf(question, contents, table) : null;
  const actions = [
    ...(text
      ? [
          {
            label: isCopied ? "Copied" : "Copy",
            icon: FaRegCopy,
            title: "Copy the answer, with its sources",
            onClick: () => {
              copy(tocopy(text, html, sources));
              setIsCopied(true);
            },
          },
          {
            label: "Save as note",
            icon: FaRegNoteSticky,
            title: "Keep the answer in Zotero, as a note of the paper or of the collection",
            onClick: () => setOpened(opened === "note" ? "" : "note"),
          },
        ]
      : []),
    {
      label: "Ask again",
      icon: FaArrowsRotate,
      title: "Ask the same question once more, of the AI chosen below. This answer stays.",
      onClick: onAskAgain,
    },
    {
      label: "",
      icon: FaCircleInfo,
      title: "The AI, the model, the date and what was sent",
      onClick: () => setOpened(opened === "details" ? "" : "details"),
    },
  ];

  return (
    <div className={styles.answer}>
      <div className={styles.quiet} title={byline(name, answer)}>
        {name}
      </div>
      {text && (
        <div
          className={styles.text}
          onClick={follow}
          onKeyDown={(event) => event.key === "Enter" && follow(event)}
          dangerouslySetInnerHTML={shown}
        />
      )}
      {error && <p className={styles.warning}>{error}</p>}
      {away && (
        <p className={styles.warning} role="status">
          {nameOf(away)} {away.itemKey ? "is hidden, or no longer in the table." : "has no place in the table."}{" "}
          {away.itemKey && (
            <button type="button" className={styles.link} onClick={() => showinZotero(away.libraryID, away.itemKey)}>
              Show in Zotero
            </button>
          )}
        </p>
      )}
      <div className={styles.actions}>
        {actions.map(({ label, icon: Icon, title, onClick }) => (
          <button
            key={title}
            type="button"
            className={styles.action}
            title={title}
            aria-label={label || title}
            disabled={!onClick}
            onClick={onClick}
          >
            <Icon /> {label}
          </button>
        ))}
      </div>
      {opened === "note" && (
        <ChatSaveNote
          chat={chat}
          from={from}
          itemKey={paper?.itemKey ?? ""}
          paper={paper?.source ?? ""}
          html={tonote(question.text, html, sources, byline(name, answer), Chat.linkof)}
          onClose={() => setOpened("")}
        />
      )}
      {opened === "details" && <ChatDetails answer={answer} sent={contents.data[question.data] ?? null} />}
    </div>
  );
};

export default ChatAnswer;
