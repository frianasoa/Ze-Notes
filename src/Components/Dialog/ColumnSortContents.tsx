import React, { useState, useEffect, useRef } from "react";
import Columns from "../../Core/Columns";
import TablePrefs from "../../Core/TablePrefs";
import ChatInfo from "../Chat/ChatInfo";
import { useTableWindow } from "../DataContext";
import useColumnReorder from "./useColumnReorder";
import useTableChanges from "./useTableChanges";
import {
  FaAnglesDown,
  FaAnglesUp,
  FaAngleUp,
  FaAngleDown,
  FaEye,
  FaEraser,
  FaFill,
  FaFont,
  FaEyeSlash,
} from "react-icons/fa6";

interface ColumnSortContentsProps {
  item: zty.ContextMenuData;
  celldata: Record<string, any>;
  buttons: any;
}

const KEYS = ["hide-key", "column-sort-key", "column-bgcolor", "column-fgcolor"];

const ColumnSortContents: React.FC<ColumnSortContentsProps> = ({ item, celldata, buttons }) => {
  const change = useTableChanges(celldata.collectionid, KEYS, "columns");
  // In the stored order without being in this window, such as a tag no paper has any more: they stay, at the end.
  const otherOrder = useRef<string[]>([]);
  const storeOrder = (newColumns: zty.SortColumn[]) =>
    TablePrefs.set(
      celldata.collectionid,
      "column-sort-key",
      JSON.stringify([...newColumns.map((elt) => elt.value).filter(Boolean), ...otherOrder.current]),
    );
  const save = (newColumns: zty.SortColumn[]) => change(() => storeOrder(newColumns));

  const { columns, setColumns, dragIndex, handleMove, onDragStart, onDragOver, onDrop } = useColumnReorder(save);
  const { document: page } = useTableWindow();
  const [reload, setReload] = useState<boolean>(true);
  const colorInputRef = useRef<HTMLInputElement | null>(null);
  // Hidden columns that this window was not given: they stay hidden.
  const otherHidden = useRef<string[]>([]);

  // The color picker input lives outside the React tree; make sure it does
  // not outlive the dialog.
  useEffect(() => {
    return () => {
      colorInputRef.current?.remove();
      colorInputRef.current = null;
    };
  }, []);

  useEffect(() => {
    (async () => {
      // Load hidden columns
      let hiddenColumns: string[] = [];
      try {
        hiddenColumns = await Columns.hidden(celldata.collectionid);
      } catch (e) {
        console.error("Error parsing hidden columns:", e);
      }

      // Load saved column order
      let savedColumns: string[] = [];
      try {
        savedColumns = await Columns.order(celldata.collectionid);
      } catch (e) {
        console.error("Error parsing saved columns:", e);
      }

      // Load saved background colors
      let savedColors: Record<string, string> = {};
      try {
        const colors = await TablePrefs.get(celldata.collectionid, "column-bgcolor", "{}");
        savedColors = JSON.parse(colors) ?? {};
      } catch (e) {
        console.error("Error parsing saved colors:", e);
      }

      // Load saved text colors
      let savedTextColors: Record<string, string> = {};
      try {
        const textColors = await TablePrefs.get(celldata.collectionid, "column-fgcolor", "{}");
        savedTextColors = JSON.parse(textColors) ?? {};
      } catch (e) {
        console.error("Error parsing text colors:", e);
      }

      // Get headers
      const headers: string[] = item?.data?.headers || [];
      const isTwin = (v: string) => hiddenColumns.includes(v) && (item?.data?.twins ?? []).includes(v);
      const isLeftOut = (v: string) => isTwin(v) || (headers.length > 0 && !headers.includes(v));

      // Merge saved info into columns
      const listed = savedColumns.filter((col) => !isLeftOut(col));
      const savedColumnsWithObjects = listed.map((col) => ({
        value: col,
        hidden: hiddenColumns.includes(col),
        bgcolor: savedColors[col] || "",
        textcolor: savedTextColors[col] || "",
      }));

      // Add missing headers
      const missing = headers
        .filter((v) => !savedColumns.includes(v) && !isLeftOut(v))
        .map((v) => ({
          value: v,
          hidden: hiddenColumns.includes(v),
          bgcolor: savedColors[v] || "",
          textcolor: savedTextColors[v] || "",
        }));

      const given = [...savedColumnsWithObjects, ...missing];
      const isElsewhere = (v: string) => !given.some(({ value }) => value === v);
      otherHidden.current = hiddenColumns.filter(isElsewhere);
      otherOrder.current = savedColumns.filter(isElsewhere);
      setColumns(given);
    })();
  }, [item, celldata.collectionid, reload]);

  // Shown once stored; else what is stored is read again.
  const showChange = (newColumns: zty.SortColumn[], work: () => Promise<unknown>) =>
    change(work).then((stored) => (stored ? setColumns(newColumns) : setReload((value) => !value)));

  // Hide / Show
  const toggleHidden = (index: number) => {
    const newColumns = [...columns];
    newColumns[index].hidden = !newColumns[index].hidden;

    const hiddenList = [...newColumns.filter((col) => col.hidden).map((col) => col.value), ...otherHidden.current];

    void showChange(newColumns, () =>
      Promise.all([
        storeOrder(newColumns),
        TablePrefs.set(celldata.collectionid, "hide-key", JSON.stringify(hiddenList)),
      ]),
    );
  };

  // Color handling (background or text)
  const resetColor = (index: number) => {
    const newColumns = [...columns];
    newColumns[index].bgcolor = "";
    newColumns[index].textcolor = "";

    void showChange(newColumns, () =>
      Promise.all([
        TablePrefs.set(
          celldata.collectionid,
          "column-bgcolor",
          JSON.stringify(Object.fromEntries(newColumns.filter((c) => c.bgcolor).map((c) => [c.value, c.bgcolor]))),
        ),
        TablePrefs.set(
          celldata.collectionid,
          "column-fgcolor",
          JSON.stringify(Object.fromEntries(newColumns.filter((c) => c.textcolor).map((c) => [c.value, c.textcolor]))),
        ),
      ]),
    );
  };

  const handleColor = (type: string, index: number) => {
    colorInputRef.current?.remove();
    const colorInput = page.createElement("input");
    colorInput.type = "color";
    colorInput.style.position = "absolute";
    colorInput.style.left = "-9999px";

    colorInput.value = type === "text" ? columns[index].textcolor || "#000000" : columns[index].bgcolor || "#ffffff";

    colorInput.addEventListener("input", (e: any) => {
      const newColor = e.target.value;
      const newColumns = [...columns];

      if (type === "text") {
        newColumns[index].textcolor = newColor;

        const colors = Object.fromEntries(newColumns.filter((c) => c.textcolor).map((c) => [c.value, c.textcolor]));
        void showChange(newColumns, () =>
          TablePrefs.set(celldata.collectionid, "column-fgcolor", JSON.stringify(colors)),
        );
      } else {
        newColumns[index].bgcolor = newColor;

        const colors = Object.fromEntries(newColumns.filter((c) => c.bgcolor).map((c) => [c.value, c.bgcolor]));
        void showChange(newColumns, () =>
          TablePrefs.set(celldata.collectionid, "column-bgcolor", JSON.stringify(colors)),
        );
      }
    });

    colorInputRef.current = colorInput;
    page.body.appendChild(colorInput);
    colorInput.click();
    colorInput.addEventListener("blur", () => {
      colorInput.remove();
      if (colorInputRef.current === colorInput) {
        colorInputRef.current = null;
      }
    });
  };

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
        {columns.map((column: any, index: number) => (
          <div
            key={index}
            draggable
            onDragStart={(e) => onDragStart(e, index)}
            onDragOver={onDragOver}
            onDrop={(e) => onDrop(e, index)}
            style={{
              display: "table-row",
              padding: "0.5em",
              borderBottom: "1px solid #ccc",
              backgroundColor: dragIndex === index ? "#f0f0f0" : "transparent",
              cursor: "move",
            }}
          >
            {/* Column Name */}
            <span
              style={{
                display: "table-cell",
                padding: "0 1em",
                borderBottom: "1px solid #ccc",
                backgroundColor: column.bgcolor || "transparent",
                color: column.textcolor || "inherit",
              }}
            >
              {item?.data?.nameof?.(column.value) ?? column.value}
            </span>

            {/* Hide/Show */}
            <span
              style={{
                display: "table-cell",
                padding: "0 1em",
                borderBottom: "1px solid #ccc",
              }}
            >
              <button onClick={() => toggleHidden(index)}>
                {column.hidden ? (
                  <FaEyeSlash title="Click to show column" style={{ color: "red" }} />
                ) : (
                  <FaEye title="Click to hide column" />
                )}
              </button>
            </span>

            {/* Move + Color */}
            <span
              style={{
                display: "table-cell",
                padding: "0 1em",
                borderBottom: "1px solid #ccc",
              }}
            >
              <button onClick={() => handleMove("moveToStart", index)} title="Move to start">
                <FaAnglesUp />
              </button>
              <button onClick={() => handleMove("moveUp", index)} title="Move up">
                <FaAngleUp />
              </button>
              <button onClick={() => handleMove("moveDown", index)} title="Move down">
                <FaAngleDown />
              </button>
              <button onClick={() => handleMove("moveToEnd", index)} title="Move to end">
                <FaAnglesDown />
              </button>

              {/* Background Color */}
              <button
                onClick={() => handleColor("background", index)}
                title="Background color"
                style={{
                  backgroundColor: column.bgcolor || "#fff",
                }}
              >
                <FaFill />
              </button>

              {/* Text Color */}
              <button
                onClick={() => handleColor("text", index)}
                title="Text color"
                style={{
                  color: column.textcolor || "#000",
                }}
              >
                <FaFont />
              </button>

              <button onClick={() => resetColor(index)} title="Reset colors">
                <FaEraser />
              </button>
            </span>
          </div>
        ))}
      </div>

      {/* Footer Buttons */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        {buttons.map((btn: any, index: number) => (
          <button
            key={index}
            onClick={() => void change(btn.action).then(() => setReload((value) => !value))}
            style={btn.apart ? { marginRight: "auto" } : undefined}
          >
            {btn.label}
          </button>
        ))}
        <ChatInfo text="The table shows your changes when this window is closed." />
      </div>
    </div>
  );
};

export default ColumnSortContents;
