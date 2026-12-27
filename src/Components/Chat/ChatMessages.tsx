import React, { useEffect, useMemo, useRef } from "react";
import Chat from "../../Core/Chat";
import type { ChatTable } from "../../Core/Chat/context";
import type { Contents } from "../../Core/Chat/store";
import ChatAnswer from "./ChatAnswer";
import type { From } from "./save";
import type { TableChat } from "./state";
import { aboutOf } from "./written";
import styles from "./Chat.module.css";

type ChatMessagesProps = {
  chat: TableChat;
  contents: Contents;
  table: ChatTable | null;
  from: From;
  /** Undefined while no question can be asked. */
  onAskAgain?: (position: number) => void;
};

/** The questions of a chat, each with what it was about and its answers. */
const ChatMessages: React.FC<ChatMessagesProps> = ({ chat, contents, table, from, onAskAgain }) => {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const sources = useMemo(() => Chat.sources(contents), [contents]);
  const { messages } = contents;
  const questions = messages.filter(({ role }) => role === "question");
  const newest = messages[messages.length - 1];

  // From the beginning of the last question: an answer is read from its top
  useEffect(() => {
    if (box.current && last.current) box.current.scrollTop = last.current.offsetTop - box.current.offsetTop;
  }, [contents.chat.id, messages.length, newest?.state]);

  return (
    <div ref={box} className={styles.messages} aria-live="polite">
      {questions.map((question, index) => {
        const { id, position, text, data } = question;
        const about = aboutOf(contents.data[data]);
        const answers = messages.filter((other) => other.role === "answer" && other.position === position);
        const again = onAskAgain && (() => onAskAgain(position));
        return (
          <div key={id} ref={index === questions.length - 1 ? last : undefined}>
            <div className={styles.question}>
              {about && <div className={styles.about}>{about}</div>}
              {text}
            </div>
            {answers.map((answer) => (
              <ChatAnswer
                key={answer.id}
                chat={chat}
                contents={contents}
                question={question}
                answer={answer}
                sources={sources}
                table={table}
                from={from}
                onAskAgain={again}
              />
            ))}
            {answers.length === 0 && (
              <p className={styles.warning}>
                Not answered.{" "}
                <button type="button" className={styles.link} disabled={!again} onClick={again}>
                  Ask again
                </button>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default ChatMessages;
