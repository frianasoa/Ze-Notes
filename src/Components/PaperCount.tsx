import React from "react";
import { createPortal } from "react-dom";
import styles from "./PaperCount.module.css";

type PaperCountProps = {
  win: Window;
  shown: number;
  total: number;
  /** Notes without a paper that are hidden: they are no papers, and a click shows them too */
  notes: number;
  /** Whether those hidden are shown for now */
  all: boolean;
  onClick: () => void;
};

/** "9 of 12 papers", beside the page's title, when some are hidden. A click shows them until the next one: nothing is stored. */
const PaperCount: React.FC<PaperCountProps> = ({ win, shown, total, notes, all, onClick }) => {
  const place = win.document.getElementById("paper-count");
  if (!place || (shown === total && notes === 0 && !all)) return null;
  const papers = total === 1 ? "paper" : "papers";
  const some = shown < total ? `${shown} of ${total} ${papers}` : `${notes} ${notes === 1 ? "note" : "notes"} hidden`;
  return createPortal(
    <button
      type="button"
      className={styles.count}
      aria-pressed={all}
      title={all ? "Hide them again" : "Show all, those without notes or hidden too"}
      onClick={onClick}
    >
      {!all ? some : total > 0 ? `All ${total} ${papers}` : "All notes"}
    </button>,
    place,
  );
};

export default PaperCount;
