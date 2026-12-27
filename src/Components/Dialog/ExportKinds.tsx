import React from "react";
import { FaFileExcel, FaFileLines, FaFileWord, FaFileZipper, FaGlobe } from "react-icons/fa6";
import ChatInfo from "../Chat/ChatInfo";
import { KINDS } from "../../Core/Exporter/kinds";
import styles from "./ExportKinds.module.css";

const ICONS: Record<string, React.ElementType> = {
  docx: FaFileWord,
  xlsx: FaFileExcel,
  html: FaGlobe,
  zip: FaFileZipper,
  xls: FaFileExcel,
  md: FaFileLines,
};

const HELP =
  "Word and Web page keep the pictures. Excel keeps the text only. " +
  "One Word file per paper: a zip with a file for each paper of the table.";

type ExportKindsProps = {
  chosen: string;
  onChoose: (ending: string) => void;
};

/** What the table is saved as: asked here, before the save window. */
const ExportKinds: React.FC<ExportKindsProps> = ({ chosen, onChoose }) => (
  <fieldset>
    <legend>
      Kind of file <ChatInfo text={HELP} />
    </legend>
    <div className={styles.kinds}>
      {KINDS.map(({ ending, name }) => (
        <label key={ending} className={`${styles.kind} ${ending === chosen ? styles.chosen : ""}`}>
          <input
            type="radio"
            name="export-kind"
            value={ending}
            checked={ending === chosen}
            onChange={() => onChoose(ending)}
          />
          {React.createElement(ICONS[ending])}
          {name}
        </label>
      ))}
    </div>
  </fieldset>
);

export default ExportKinds;
