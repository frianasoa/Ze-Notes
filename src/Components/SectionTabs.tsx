import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { FaAngleLeft, FaAngleRight } from "react-icons/fa6";
import Data from "../Core/Data";
import Sections from "../Core/Sections";
import styles from "./SectionTabs.module.css";

type SectionTabsProps = {
  parts: Array<{ key: string; name: string; rows: Array<Record<string, any>> }>;
  /** How many papers are shown in all */
  total: number;
  /** The key of the tab open; "" for "All" */
  active: string;
  onSelect: (key: string) => void;
  tableRef: React.RefObject<HTMLTableElement | null>;
};

/** How far a line of the wheel goes, in pixels: a notch is about a tab. */
const LINE = 20;

const viewOf = (element: HTMLElement) => element.ownerDocument.defaultView as Window & typeof globalThis;

/** Whether the tabs have too little room, and which end of them is seen. */
function useRoom(listRef: React.RefObject<HTMLDivElement | null>, tabs: string, header: HTMLElement | null) {
  const [room, setRoom] = useState({ isShort: false, isFirst: true, isLast: true });

  useEffect(() => {
    const list = listRef.current;
    const strip = list?.parentElement;
    if (!list || !strip) return;
    const measure = () => {
      const { scrollLeft, scrollWidth, clientWidth } = list;
      const now = {
        // Of the whole strip: the arrows take some of it, and must not be the reason why they are there
        isShort: scrollWidth > strip.clientWidth,
        isFirst: scrollLeft < 1,
        isLast: scrollLeft + clientWidth > scrollWidth - 2,
      };
      setRoom((before) => (JSON.stringify(before) === JSON.stringify(now) ? before : now));
    };
    const observer = new (viewOf(list).ResizeObserver)(measure);
    observer.observe(strip);
    observer.observe(list);
    list.addEventListener("scroll", measure);
    measure();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", measure);
    };
  }, [listRef, tabs, header]);

  return room;
}

/** A tab for each subcollection, under the page's title so that they stay in sight. */
const SectionTabs: React.FC<SectionTabsProps> = ({ parts, total, active, onSelect, tableRef }) => {
  const [header, setHeader] = useState<HTMLElement | null>(null);

  useEffect(() => {
    // The table's own page: another one may be open in another tab of Zotero
    setHeader(tableRef.current?.ownerDocument.querySelector("header") ?? null);
  }, []);

  // Whole, when there are more tabs than the window has room for
  const listRef = useRef<HTMLDivElement>(null);
  const room = useRoom(
    listRef,
    JSON.stringify([total, active, parts.map(({ name, rows }) => [name, rows.filter(Data.ispaper).length])]),
    header,
  );
  useEffect(() => {
    const open = listRef.current?.querySelector('[aria-selected="true"]');
    open?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [header, active, room.isShort]);

  if (!header) return null;

  const tabs = [{ key: "", name: "All", count: total }].concat(
    parts.map(({ key, name, rows }) => ({ key, name, count: rows.filter(Data.ispaper).length })),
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

  /** The wheel of a mouse goes along the tabs: there is nothing above or below them. */
  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.deltaX) return;
    // `deltaMode`: a touchpad counts in pixels (0), a mouse in lines (1) or pages (2)
    const list = event.currentTarget;
    const unit = event.deltaMode === 1 ? LINE : event.deltaMode === 2 ? list.clientWidth : 1;
    list.scrollLeft += event.deltaY * unit;
  };

  /** Goes along by most of what is seen, so that a tab stays in sight. */
  const move = (way: 1 | -1) => {
    const list = listRef.current;
    if (!list) return;
    const isStill = viewOf(list).matchMedia("(prefers-reduced-motion: reduce)")?.matches;
    list.scrollBy({ left: way * list.clientWidth * 0.8, behavior: isStill ? "auto" : "smooth" });
  };
  // Left out of the keyboard's way: the arrow keys do it
  const arrow = (way: 1 | -1, title: string, Icon: React.ElementType, isEnd: boolean) =>
    room.isShort && (
      <button
        type="button"
        className={styles.arrow}
        title={title}
        aria-label={title}
        tabIndex={-1}
        disabled={isEnd}
        onClick={() => move(way)}
      >
        <Icon />
      </button>
    );

  return ReactDOM.createPortal(
    <div className={styles.strip}>
      {arrow(-1, "Tabs before", FaAngleLeft, room.isFirst)}
      <div
        className={styles.tabs}
        role="tablist"
        aria-label="Subcollections"
        ref={listRef}
        onKeyDown={handleKeyDown}
        onWheel={handleWheel}
      >
        {tabs.map(({ key, name, count }, index) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={key === active}
            tabIndex={key === active ? 0 : -1}
            className={styles.tab}
            style={{ "--tab-colour": key ? Sections.colourOf(index - 1) : "128, 128, 128" } as React.CSSProperties}
            title={name}
            data-tabkey={key}
            onClick={() => onSelect(key)}
          >
            <span className={styles.name}>{name}</span> <span className={styles.count}>{count || ""}</span>
          </button>
        ))}
      </div>
      {arrow(1, "Tabs after", FaAngleRight, room.isLast)}
    </div>,
    header,
  );
};

export default SectionTabs;
