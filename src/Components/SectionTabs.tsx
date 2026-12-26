import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom";
import Sections from "../Core/Sections";
import styles from "./SectionTabs.module.css";

type SectionTabsProps = {
  parts: Array<{ key: string; name: string; rows: unknown[] }>;
  /** How many papers are shown in all */
  total: number;
  /** The key of the tab open; "" for "All" */
  active: string;
  onSelect: (key: string) => void;
  tableRef: React.RefObject<HTMLTableElement | null>;
};

/** A tab for each subcollection, under the page's title so that they stay in sight. */
const SectionTabs: React.FC<SectionTabsProps> = ({ parts, total, active, onSelect, tableRef }) => {
  const [header, setHeader] = useState<HTMLElement | null>(null);

  useEffect(() => {
    // The table's own page: another one may be open in another tab of Zotero
    setHeader(tableRef.current?.ownerDocument.querySelector("header") ?? null);
  }, []);

  if (!header) return null;

  const tabs = [{ key: "", name: "All", count: total }].concat(
    parts.map(({ key, name, rows }) => ({ key, name, count: rows.length })),
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const at = tabs.findIndex((tab) => tab.key === active);
    const next = (at + step + tabs.length) % tabs.length;
    onSelect(tabs[next].key);
    (event.currentTarget.children[next] as HTMLElement).focus();
  };

  return ReactDOM.createPortal(
    <div className={styles.tabs} role="tablist" aria-label="Subcollections" onKeyDown={handleKeyDown}>
      {tabs.map(({ key, name, count }, index) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={key === active}
          tabIndex={key === active ? 0 : -1}
          className={styles.tab}
          style={{
            borderBottomColor: key === active ? `rgb(${key ? Sections.colourOf(index - 1) : "128, 128, 128"})` : "",
          }}
          title={name}
          onClick={() => onSelect(key)}
        >
          <span className={styles.name}>{name}</span> <span className={styles.count}>{count}</span>
        </button>
      ))}
    </div>,
    header,
  );
};

export default SectionTabs;
