import React, { useContext, useCallback } from "react";
import Prefs from "../Core/Prefs";
import DataContext from "./DataContext";

type ColumnResizerProps = {
  item: Record<string, any>;
};

let previousX = 0;
let currentX = 0;
let currentElementWidth = 0;
/** From the border to where it was taken, so that it does not jump under the pointer. */
let grabbedAt = 0;

/** In pixels, of the place where the border can be taken: inside its cell, as the next cell covers what is outside. */
const GRAB_WIDTH = 8;

const resizeColumn = (td: HTMLTableCellElement, width: number) => {
  const columnIndex = td.cellIndex;
  const columnname = td.dataset.column;
  const rows = (td.closest("table") as HTMLTableElement)?.rows;
  for (const row of rows!) {
    const cell = (row as HTMLTableRowElement).cells[columnIndex] as HTMLTableCellElement;
    cell.style.width = `${width}px`;
  }
  currentElementWidth = width;
};

const handleMouseMove = (event: any) => {
  currentX = event.clientX;
  event.preventDefault();
};

/** A border let go over a title changes the widths only: the title would take it for a column to move. */
const handleDrop = (event: DragEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

const handleDragStart = (event: React.DragEvent<HTMLDivElement>) => {
  const window = event.view;
  const document = window.document;
  const cell = event.currentTarget.closest("td, th");
  currentX = event.clientX;
  grabbedAt = cell ? currentX - cell.getBoundingClientRect().right : 0;
  document.addEventListener("dragover", handleMouseMove);
  document.addEventListener("drop", handleDrop, true);
};

const handleDrag = (event: React.DragEvent<HTMLDivElement>) => {
  const cursor = event.target as HTMLDivElement;
  let target;
  const allcolumns = false;
  const td = cursor.closest("td") as HTMLTableCellElement;
  const th = cursor.closest("th") as HTMLTableCellElement;

  if (td) {
    target = td;
  } else if (th) {
    target = th;
  }

  if (target) {
    const currentWidth = target.style.width ? parseInt(target.style.width, 10) : target.offsetWidth;
    const delta = currentX - grabbedAt - target.getBoundingClientRect().right;
    // The title sets the width of the column: that of a cell, whose padding is not the same, would make it jump
    const title = (target.closest("table") as HTMLTableElement | null)?.tHead?.lastElementChild?.children[
      target.cellIndex
    ] as HTMLElement | undefined;
    const sized = title ?? target;
    const shownWidth = sized.ownerDocument.defaultView?.getComputedStyle(sized)?.width ?? "";
    const currentCellWidth = parseInt(sized.style.width || shownWidth, 10);
    const width = currentCellWidth + delta;
    resizeColumn(target, width);
    previousX = currentX;
  }
};

const handleDragEnd = (event: React.DragEvent<HTMLDivElement>, context: any) => {
  const cursor = event.target as HTMLDivElement;
  const td = cursor.closest("td") as HTMLTableCellElement;
  const th = cursor.closest("th") as HTMLTableCellElement;
  const target = th ? th : td;

  const window = event.view;
  const document = window.document;
  document.removeEventListener("dragover", handleMouseMove);
  document.removeEventListener("drop", handleDrop, true);

  if (currentElementWidth > 0) {
    const key = "column-width/" + context?.collectionid + "/" + target.dataset.column;
    Prefs.set(key, String(currentElementWidth));
  }

  if (th) {
    const altkey = "column-width/" + context?.collectionid + "/" + th.dataset.altcolumn;
    Prefs.set(altkey, String(currentElementWidth));
  }
  context.initColumnWidths();
};

const ColumnResizer: React.FC<ColumnResizerProps> = ({ item }) => {
  const context = useContext(DataContext);

  const dragEndHandler = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      handleDragEnd(event, context);
    },
    [context],
  );

  return (
    <div
      className="no-export"
      style={{
        position: "absolute",
        // Without it, it starts under the padding, and covers the top of the cell below
        top: 0,
        // On the line itself too
        right: "-1px",
        width: `${GRAB_WIDTH}px`,
        height: "100%",
        cursor: "col-resize",
        backgroundColor: "transparent",
      }}
      title={item.title}
      draggable
      onDragStart={(event) => handleDragStart(event)}
      onDragEnd={(event) => dragEndHandler(event)}
      onDrag={(event) => handleDrag(event)}
    >
      &nbsp;
    </div>
  );
};

export default React.memo(ColumnResizer);
