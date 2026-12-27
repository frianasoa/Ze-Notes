import React, { useState, useEffect } from "react";
import Columns from "../../Core/Columns";
import Namespaces from "../../Core/Namespaces";
import TableList from "../../Core/TableList";
import TablePrefs from "../../Core/TablePrefs";
import ChatInfo from "../Chat/ChatInfo";
import { canbesorted, sortedby } from "./sorting";
import useTableChanges from "./useTableChanges";

import { FaAngleUp, FaAngleDown, FaXmark } from "react-icons/fa6";

interface TableSortContentsProps {
  item: zty.ContextMenuData;
  celldata: zty.CellData;
  buttons: any;
}

const KEY = "table-sort-key";
const INFO =
  "Papers alike in the first column are sorted by the second, and so on. " +
  "The table is sorted when this window is closed.";
const DAMAGED = "The sorting stored for this table cannot be read.\n\nStart a new one? It replaces the old one.";

const TableSortContents: React.FC<TableSortContentsProps> = ({ item, celldata, buttons }) => {
  const collectionid = String(celldata.collectionid);
  const change = useTableChanges(collectionid, [KEY], "sorting");
  // Nothing is offered before what is stored is read.
  const [loaded, setLoaded] = useState(false);
  const [damaged, setDamaged] = useState(false);
  const [columns, setColumns] = useState<zty.SortColumn[]>([]);
  const [visible, setVisible] = useState<string[]>([]);
  // Hidden: a table can be sorted by the date without showing it.
  const [others, setOthers] = useState<string[]>([]);

  const load = async () => {
    try {
      const stored = await TableList.get(collectionid, KEY);
      const hidden = await Columns.hidden(collectionid);
      const order = await Columns.order(collectionid);
      const hiddennamespaces = await Namespaces.hidden(collectionid);

      const headers: string[] = item?.data?.headers || [];
      const place = (column: string) => (order.includes(column) ? order.indexOf(column) : order.length);
      const shown = Namespaces.arrange(
        headers.filter((column) => !hidden.includes(column)).sort((a, b) => place(a) - place(b)),
        hiddennamespaces,
      );
      const sorted = sortedby(stored ?? []);
      setDamaged(stored === null);
      setColumns(sorted);
      setVisible(shown);
      const twins: string[] = item?.data?.twins ?? [];
      const offered = headers.filter((column) => !twins.includes(column));
      const all = new Set([...offered, ...sorted.map(({ value }) => value)]);
      setOthers([...all].filter((column) => !shown.includes(column)).sort());
      setLoaded(true);
    } catch (e: any) {
      Zotero.logError(e);
      Zotero.getMainWindow().alert(`The sorting could not be read.\n\n${e?.message || e}`);
    }
  };

  useEffect(() => {
    void load();
  }, [item, collectionid]);

  const save = async (newColumns: zty.SortColumn[]) => {
    if (damaged && !Zotero.getMainWindow().confirm(DAMAGED)) return;
    setDamaged(false);
    setColumns(newColumns);
    const stored = await change(() => TablePrefs.set(collectionid, KEY, JSON.stringify(newColumns)));
    if (!stored) await load();
  };

  const replace = (index: number, more: Partial<zty.SortColumn>) =>
    save(columns.map((column, i) => (i === index ? { ...column, ...more } : column)));

  const swap = (index: number, other: number) => {
    const newColumns = [...columns];
    [newColumns[index], newColumns[other]] = [columns[other]!, columns[index]!];
    return save(newColumns);
  };

  /** The columns to choose from: not those used on another line. */
  const free = [...visible, ...others].filter((column) => !columns.some(({ value }) => value === column));
  const nameof = (column: string): string => item?.data?.nameof?.(column) ?? column;
  const options = (list: string[]) =>
    list.map((column) => (
      <option key={column} value={column}>
        {visible.includes(column) ? nameof(column) : `${nameof(column)} (not shown)`}
      </option>
    ));
  const label = (index: number) => (index === 0 ? "Sort by" : "Then by");
  const line = { display: "flex", alignItems: "center", gap: "0.5em", padding: "0.2em 0" };
  const first = { width: "4.5em", flexShrink: 0 };
  const choice = { width: "16em", minWidth: 0 };

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: "1em",
      }}
    >
      <div style={{ flex: "1", border: "0", overflowY: "auto" }}>
        {columns.map((column, index) => (
          <div key={index} style={line}>
            <span style={first}>{label(index)}</span>
            <select
              aria-label={label(index)}
              style={choice}
              value={column.value}
              onChange={(e) => void replace(index, { value: e.target.value })}
            >
              {options([...visible, ...others].filter((one) => one === column.value || free.includes(one)))}
            </select>
            <select
              aria-label="Order"
              value={column.reversed ? "descending" : "ascending"}
              onChange={(e) => void replace(index, { reversed: e.target.value === "descending" })}
            >
              <option value="ascending">Ascending</option>
              <option value="descending">Descending</option>
            </select>
            <button title="Move up" disabled={index === 0} onClick={() => void swap(index, index - 1)}>
              <FaAngleUp />
            </button>
            <button
              title="Move down"
              disabled={index === columns.length - 1}
              onClick={() => void swap(index, index + 1)}
            >
              <FaAngleDown />
            </button>
            <button title="Remove" onClick={() => void save(columns.filter((_, i) => i !== index))}>
              <FaXmark />
            </button>
          </div>
        ))}
        {loaded && free.length > 0 && canbesorted(columns) && (
          <div style={line}>
            <span style={first}>{label(columns.length)}</span>
            <select
              aria-label={label(columns.length)}
              style={choice}
              value=""
              onChange={(e) => void save([...columns, { value: e.target.value, reversed: false }])}
            >
              <option value="">{columns.length === 0 ? "No sort" : "Choose a column"}</option>
              {options(free)}
            </select>
          </div>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <button
          disabled={!loaded || (columns.length === 0 && !damaged)}
          onClick={() => void save([])}
          style={{ marginRight: "auto" }}
        >
          No sort
        </button>
        <ChatInfo text={INFO} />
        {buttons.map((btn: any, index: number) => (
          <button key={index} onClick={btn.action}>
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default TableSortContents;
