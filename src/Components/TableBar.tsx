import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FaArrowDownAZ,
  FaArrowsRotate,
  FaCheck,
  FaFileExport,
  FaFilter,
  FaGear,
  FaTableColumns,
} from "react-icons/fa6";
import Actions from "../Core/Actions";
import HeaderMenu from "./MenuItems/HeaderMenu";
import styles from "./TableBar.module.css";

/** The entries of the titles' menu that are here too. */
export type TableEntries = Record<"columnsort" | "tablesort" | "exportas", zty.ContextMenuData>;

type TableBarProps = {
  win: Window;
  collectionid: string;
  /** Which papers are shown, of `HeaderMenu`'s filters */
  filter: string;
  /** Made at the click: the export needs the table as it is then */
  entries: () => TableEntries;
  /** Whether there is no paper: nothing to arrange or to export */
  isempty: boolean;
  /** Whether something changed in Zotero that the table does not show yet */
  ischanged: boolean;
};

type ButtonProps = React.ComponentProps<"button"> & { "data-changed"?: boolean };

const FILTERS = Object.values(HeaderMenu.data.datafilter.submenu);

/** What is most used of the titles' menu, at the left of the page's title. Its words are left out in a narrow window. */
const TableBar: React.FC<TableBarProps> = ({ win, collectionid, filter, entries, isempty, ischanged }) => {
  const [isOpen, setIsOpen] = useState(false);
  const filterRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: Event) => {
      if (!filterRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      filterRef.current?.querySelector("button")?.focus();
    };
    const page = win.document;
    page.addEventListener("mousedown", handleOutside, true);
    page.addEventListener("focusin", handleOutside, true);
    page.addEventListener("keydown", handleKey, true);
    return () => {
      page.removeEventListener("mousedown", handleOutside, true);
      page.removeEventListener("focusin", handleOutside, true);
      page.removeEventListener("keydown", handleKey, true);
    };
  }, [isOpen, win]);

  const place = win.document.getElementById("table-bar");
  if (!place) return null;

  const run = (entry: zty.ContextMenuData) => entry.onClick?.(entry, { collectionid });

  const button = (label: string, title: string, Icon: React.ElementType, more: ButtonProps) => (
    <button type="button" className={styles.button} title={title} aria-label={label} {...more}>
      <Icon />
      <span className={styles.label}>{label}</span>
    </button>
  );

  return createPortal(
    <>
      <span className={styles.bar} role="group" aria-label="Table" data-words={isempty}>
        {button("Columns", "Show, hide, order and colour the columns", FaTableColumns, {
          disabled: isempty,
          onClick: () => run(entries().columnsort),
        })}
        <span className={styles.filter} ref={filterRef}>
          {button("Filter", "Choose which papers are shown", FaFilter, {
            "aria-haspopup": "menu",
            "aria-expanded": isOpen,
            onClick: () => setIsOpen(!isOpen),
          })}
          {isOpen && (
            <span className={styles.menu} role="menu" aria-label="Filter">
              {FILTERS.map((entry) => {
                const isChosen = entry.data.filter === filter;
                return (
                  <button
                    key={entry.label}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isChosen}
                    onClick={() => {
                      setIsOpen(false);
                      if (!isChosen) run(entry);
                    }}
                  >
                    <FaCheck style={{ visibility: isChosen ? "visible" : "hidden" }} />
                    {entry.label}
                  </button>
                );
              })}
            </span>
          )}
        </span>
        {button("Sort", "Sort the papers", FaArrowDownAZ, {
          disabled: isempty,
          onClick: () => run(entries().tablesort),
        })}
        {button("Export", "Save the table as a file", FaFileExport, {
          disabled: isempty,
          onClick: () => run(entries().exportas),
        })}
        {button("Reload", ischanged ? "Something changed in Zotero: show it" : "Load the table again", FaArrowsRotate, {
          "data-changed": ischanged,
          onClick: () => win.location.reload(),
        })}
        {button("Settings", "Open the settings of Ze-Notes", FaGear, {
          onClick: () => run({ label: "Settings", onClick: Actions.opensettings }),
        })}
      </span>
      <span className={styles.apart} />
    </>,
    place,
  );
};

export default TableBar;
