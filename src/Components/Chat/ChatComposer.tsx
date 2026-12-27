import React, { useEffect, useRef, useState } from "react";
import { FaPaperPlane } from "react-icons/fa6";
import Actions from "../../Core/Actions";
import type { Preview } from "../../Core/Chat/ask";
import type { ChatTable } from "../../Core/Chat/context";
import type { ReadingAis } from "../../Core/Reading/ai";
import { useChatState } from "./ChatHooks";
import ChatInfo from "./ChatInfo";
import ChatLabels from "./ChatLabels";
import { readyquestions } from "./questions";
import type { TableChat } from "./state";
import styles from "./Chat.module.css";

type ChatComposerProps = {
  chat: TableChat;
  table: ChatTable | null;
  sent: Preview | null;
  /** Null until they are known. */
  ais: ReadingAis | null;
  /** The id of the one that will answer; "" when there is none. */
  ai: string;
  isBusy: boolean;
  /** `stored` is called once the question is kept in the chat. */
  onAsk: (question: string, stored: () => void) => void;
};

/** How much of a ready question its entry shows. */
const SHOWN = 70;

const short = (text: string): string => (text.length > SHOWN ? `${text.slice(0, SHOWN).trimEnd()}…` : text);

/** The question: what it is about, its words, and the AI it is for. */
const ChatComposer: React.FC<ChatComposerProps> = ({ chat, table, sent, ais, ai, isBusy, onAsk }) => {
  const { choice, focus } = useChatState(chat);
  const [question, setQuestion] = useState(chat.draft);
  const [ready, setReady] = useState<string[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    readyquestions().then(setReady, (e) => Zotero.logError(e));
  }, []);
  // Not when the page is loaded again with the panel open: the person was in the table
  useEffect(() => {
    if (focus > 0) field.current?.focus();
  }, [focus]);

  const type = (text: string) => {
    setQuestion(text);
    chat.keepdraft(text);
  };
  const canAsk = question.trim() !== "" && ai !== "" && !isBusy;
  const ask = () => {
    // What was typed since is another question
    if (canAsk) onAsk(question, () => chat.draft() === question && type(""));
  };

  const notready = ais?.notUsable.map(({ label, why }) => `${label}: ${why}`).join("; ") ?? "";
  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        ask();
      }}
    >
      <ChatLabels chat={chat} choice={choice} table={table} sent={sent} />
      <textarea
        ref={field}
        rows={3}
        value={question}
        placeholder="Your question"
        title="Enter: ask. Shift + Enter: new line."
        aria-label="Your question"
        onInput={(event) => type(event.currentTarget.value)}
        onKeyDown={(event) => {
          // While a word is composed, as in Japanese, Enter only accepts it
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          ask();
        }}
      />
      {ready.length > 0 && (
        <select
          value=""
          aria-label="Ready questions"
          title="The prompts written in the settings. Your own words stay."
          onChange={(event) => type([question.trimEnd(), event.target.value].filter(Boolean).join("\n"))}
        >
          <option value="">Ready questions…</option>
          {ready.map((text) => (
            <option key={text} value={text}>
              {short(text)}
            </option>
          ))}
        </select>
      )}
      {ais && ais.usable.length === 0 ? (
        <p className={styles.warning}>
          No AI is ready yet ({notready}).{" "}
          <button type="button" className={styles.link} onClick={() => Actions.openaisettings()}>
            Open the settings
          </button>
        </p>
      ) : (
        <div className={styles.row}>
          <select
            value={ai}
            aria-label="The AI that answers"
            title="The AI that answers"
            onChange={(event) => chat.set({ ai: event.target.value })}
          >
            {ais?.usable.map(({ id, label, detail }) => (
              <option key={id} value={id}>
                {label} ({detail})
              </option>
            ))}
          </select>
          {notready && <ChatInfo text={`Not ready, as set in Ze Notes' settings: ${notready}.`} />}
          <button type="submit" className={styles.ask} disabled={!canAsk}>
            <FaPaperPlane /> Ask
          </button>
        </div>
      )}
    </form>
  );
};

export default ChatComposer;
