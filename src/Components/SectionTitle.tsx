import ChatHandle from "./Chat/ChatHandle";
import React from "react";
import Sections from "../Core/Sections";
import { TITLE_CLASS } from "../Core/Sections/plan";
import styles from "./Table.module.css";

type SectionTitleProps = {
  name: string;
  count: number;
  /** Its place among the sections, for its colour */
  index: number;
  columns: string[];
};

/**
 * The line above the papers of a subcollection. It has a cell for each column, the name in the first: resizing
 * counts cells, and the first column is the one that stays in sight when scrolling sideways.
 */
const SectionTitle: React.FC<SectionTitleProps> = ({ name, count, index, columns }) => {
  const colour = `rgba(${Sections.colourOf(index)}, 0.22)`;
  return (
    <tr className={`${styles.tr} ${TITLE_CLASS}`} data-name={name} data-section={index}>
      {columns.map((column, i) => (
        <td key={column} style={{ backgroundImage: `linear-gradient(${colour}, ${colour})` }}>
          {i === 0 && (
            <>
              {name} <span style={{ opacity: 0.6, fontWeight: "normal" }}>{count || ""}</span>
              <ChatHandle target={{ kind: "section", index }} name={`Choose the papers of ${name}`} />
            </>
          )}
        </td>
      ))}
    </tr>
  );
};

export default SectionTitle;
