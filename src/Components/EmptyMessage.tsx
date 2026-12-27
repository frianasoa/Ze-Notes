import React from "react";
import styles from "./EmptyMessage.module.css";

type EmptyMessageProps = {
  /** No paper at all, papers with neither notes nor highlights, papers all hidden, or all by the filter alone */
  reason: "empty" | "bare" | "hidden" | "filtered";
  /** What the table is of: "7" for a collection, "library-1" or "group-4" for a library */
  collectionid: string;
};

/** Said when the table shows no paper: why, and what to do. */
const EmptyMessage: React.FC<EmptyMessageProps> = ({ reason, collectionid }) => {
  const place = /^(library|group)-/.test(collectionid) ? "library" : "collection";
  const messages = {
    empty: `Nothing here yet: add papers to this ${place}, then click "Reload" above.`,
    bare: `No notes or highlights to show yet: to see the papers, click "Filter" above, then "Show all".`,
    hidden: `All the papers here are hidden: to see them, click "Filter" above, or right-click here and choose "Show rows".`,
    filtered: `All the papers here are hidden: to see them, click "Filter" above.`,
  };
  return <p className={styles.message}>{messages[reason]}</p>;
};

export default EmptyMessage;
