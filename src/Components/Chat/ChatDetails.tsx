import React from "react";
import Chat from "../../Core/Chat";
import type { Message, SentData } from "../../Core/Chat/store";
import { dateOf } from "./written";
import styles from "./Chat.module.css";

type ChatDetailsProps = {
  answer: Message;
  /** Null when what was sent cannot be read. */
  sent: SentData | null;
};

/** Of an answer: who gave it and when, and what was sent for it, word for word. */
const ChatDetails: React.FC<ChatDetailsProps> = ({ answer, sent }) => {
  const { tokens } = answer;
  const count = (number: number): string => number.toLocaleString("en");
  const rows = {
    AI: Chat.ainame(answer.ai),
    Model: answer.model || "not said",
    Date: dateOf(answer),
    Tokens: tokens ? `${count(tokens.sent)} sent, ${count(tokens.received)} received` : "not said",
  };
  return (
    <div className={styles.details}>
      <dl>
        {Object.entries(rows).map(([name, value]) => (
          <React.Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      <strong>Sent with this question</strong>
      <p className={styles.quiet}>What was said and sent before in this chat went with it again.</p>
      <pre>{sent ? sent.text : "This can no longer be read."}</pre>
      <details>
        <summary>Ze Notes' instructions to the AI</summary>
        <pre>{answer.system}</pre>
      </details>
    </div>
  );
};

export default ChatDetails;
