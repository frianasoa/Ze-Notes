import React from "react";
import { FaCircleInfo } from "react-icons/fa6";
import styles from "./Chat.module.css";

type ChatInfoProps = {
  text: string;
};

/** An (i) with its explanation. */
const ChatInfo: React.FC<ChatInfoProps> = ({ text }) => (
  <span className={styles.info} role="img" aria-label={text} title={text}>
    <FaCircleInfo />
  </span>
);

export default ChatInfo;
