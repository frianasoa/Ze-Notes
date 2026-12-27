import ExcelJS from "exceljs";
import HtmlElements from "./HtmlElements";
import { spans } from "../Namespaces/exports";
import { isTitleRow, split } from "../Sections/exports";
import { sheetNames } from "../Sections/plan";

/** Excel says that a file is damaged when a cell has more signs than this. */
const LONGEST = 32767;
const CUT = "\n[Cut: Excel allows no more in a cell]";

const Xlsx = {
  blockElements: HtmlElements.blockElements,

  inlineElements: HtmlElements.inlineElements,

  superBlockElements: new Set(["div", "p", "fieldset"]),

  /** `byTab`: a sheet for each section, rather than their titles in one. */
  async start(table: HTMLTableElement, byTab = false) {
    const workbook = new ExcelJS.Workbook();
    const parts = byTab ? split(table) : null;
    if (parts) {
      const names = sheetNames(parts.map(({ name }) => name));
      parts.forEach((part, i) => this.fill(workbook.addWorksheet(names[i]), part.table));
    } else {
      this.fill(workbook.addWorksheet("Sheet1"), table);
    }

    const blob = await workbook.xlsx.writeBuffer();
    return new Blob([blob], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  },

  fill(worksheet: ExcelJS.Worksheet, table: HTMLTableElement) {
    const rows = Array.from(table.rows);
    rows.forEach((row, rowIndex) => {
      const cells = Array.from((row as HTMLTableRowElement).cells);
      cells.forEach((cell, colIndex) => {
        const text = HtmlElements.isMarkedField(cell as HTMLElement)
          ? cell?.textContent?.trim() || ""
          : this.render(cell as HTMLTableCellElement);
        worksheet.getCell(rowIndex + 1, colIndex + 1).value = this.fitting(text);
      });
      if (isTitleRow(row as HTMLTableRowElement)) {
        worksheet.getRow(rowIndex + 1).font = { bold: true };
        const columns = (cells[0] as HTMLTableCellElement).colSpan;
        if (columns > 1) worksheet.mergeCells(rowIndex + 1, 1, rowIndex + 1, columns);
      }
    });

    for (const { start, columns } of spans(table)) {
      if (columns > 1) worksheet.mergeCells(1, start + 1, 1, start + columns);
    }
  },

  fitting(text: string): string {
    return text.length > LONGEST ? text.slice(0, LONGEST - CUT.length) + CUT : text;
  },

  render(cell: HTMLElement): string {
    const TEXT_NODE = 3;
    const ELEMENT_NODE = 1;

    // Explicitly filter out nulls and ensure types are ChildNode
    const children: ChildNode[] = Array.from(cell.childNodes).filter((child): child is ChildNode => child !== null);

    return children
      .map((child) => {
        if (child.nodeType === TEXT_NODE) {
          // Handle text nodes: trim and return the text
          return child.textContent?.trim() || "";
        }

        if (child.nodeType === ELEMENT_NODE) {
          const element = child as HTMLElement;

          // Recursively render child elements
          const renderedContent = this.render(element);

          if (this.blockElements.has(element.tagName.toLowerCase())) {
            let extrabreak = "";
            if (this.superBlockElements.has(element.tagName.toLowerCase())) {
              extrabreak = "\n";
            }
            return `${renderedContent}\n${extrabreak}`;
          }

          if (this.inlineElements.has(element.tagName.toLowerCase())) {
            // Inline elements: Add a space after their content
            return `${renderedContent} `;
          }

          // Fallback for other elements: Treat as inline
          return `${renderedContent} `;
        }

        // Ignore other node types (e.g., comments)
        return "";
      })
      .join("")
      .trim();
  },
};

export default Xlsx;
