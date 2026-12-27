import {
  Document,
  Packer,
  Table,
  TableCell,
  TableRow,
  TextRun,
  ImageRun,
  Paragraph,
  IImageOptions,
  PageOrientation,
  WidthType,
} from "docx";
import Html2Docx from "./Html2Docx";
import HtmlElements from "./HtmlElements";
import { spans } from "../Namespaces/exports";
import { isTitleRow, split } from "../Sections/exports";
import { layout, Layout, MARGIN, PAPER, widest } from "./widths";

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

const Docx = {
  blockElements: HtmlElements.blockElements,

  inlineElements: HtmlElements.inlineElements,

  /** `byTab`: a table for each section, under its name, rather than their titles in one table. */
  async start(table: HTMLTableElement, byTab = false): Promise<Blob> {
    const parts = byTab ? split(table) : null;
    const children: (Paragraph | Table)[] = [];
    // The same widths in all the tables of a file
    const place = layout(this.pictured(table));
    if (parts) {
      for (const part of parts) {
        children.push(new Paragraph({ text: part.name, heading: Html2Docx.headingMap["h1"] as any }));
        children.push(await this.table(part.table, place));
        children.push(new Paragraph({}));
      }
    } else {
      children.push(await this.table(table, place));
    }

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { ...PAPER, orientation: place.sideways ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
              margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
            },
          },
          children,
        },
      ],
    });

    const docxBuffer = await Packer.toBlob(doc);
    return new Blob([docxBuffer], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  },

  /** For each column, whether it has a picture. */
  pictured(table: HTMLTableElement): boolean[] {
    const columns: boolean[] = [];
    for (const row of Array.from(table.rows) as HTMLTableRowElement[]) {
      if (isTitleRow(row)) continue;
      Array.from(row.cells).forEach((cell, i) => {
        columns[i] ||= !!cell!.querySelector("img:not(.group-icon)");
      });
    }
    return columns;
  },

  async table(table: HTMLTableElement, { columns }: Layout): Promise<Table> {
    const rows = Array.from(table.rows) as HTMLTableRowElement[];
    const groups = spans(table);
    const width = (start: number, count: number) => ({
      size: columns.slice(start, start + count).reduce((sum, one) => sum + one, 0),
      type: WidthType.DXA,
    });
    const docRows = await Promise.all(
      rows.map(async (row, index) => {
        // The namespaces' titles, each over the columns of its own
        const over = index === 0 && groups.length > 0 ? groups : null;
        const istitles = index < (groups.length > 0 ? 2 : 1);
        const cells = over ? over.map(({ start }) => row.cells[start]) : Array.from(row.cells);
        const docCells = await Promise.all(
          cells.map(
            async (cell, i) =>
              new TableCell({
                ...(over ? { columnSpan: over[i].columns } : {}),
                ...(isTitleRow(row) ? { columnSpan: (cell as HTMLTableCellElement).colSpan } : {}),
                width: over
                  ? width(over[i].start, over[i].columns)
                  : width(i, isTitleRow(row) ? (cell as HTMLTableCellElement).colSpan : 1),
                children: istitles
                  ? [new Paragraph({ children: [new TextRun({ text: cell!.textContent?.trim() ?? "", bold: true })] })]
                  : await Html2Docx.parse(cell as HTMLTableCellElement, undefined, widest(columns[i] ?? 0)),
              }),
          ),
        );
        // The titles come again at the top of each page, and a paper is not cut in two when a page can hold it
        return new TableRow({ children: docCells, tableHeader: istitles, cantSplit: true });
      }),
    );

    return new Table({ rows: docRows, columnWidths: columns, width: width(0, columns.length) });
  },

  /**
  async parse(cell: HTMLTableCellElement): Promise<TableCell> {
    // const children = await Docx.parseChildren(cell);
    const children = await Docx.parseHtml(cell);
    return new TableCell({ children });
  },
  
  async render(element: HTMLElement)
  {
    const data = await parseHtml(element);
    
  }
  
  async parseHtml(element: HTMLElement) {
    const children: any[] = [];
    const tag = element?.tagName?.toLowerCase();
    for(const child of element.childNodes) {
      if(child?.nodeType === TEXT_NODE) {
        children.push({
          text: child?.textContent?.trim(),
        });
      } else if(child && child?.nodeType === ELEMENT_NODE) {
        children.push(Docx.parseHtml(child as HTMLElement));
      }
    }
    return {
      tag: tag,
      children: Docx.regroup(children),
    };
  },
  
  regroup(children: any[])
  {
    let merged = [];
    let inlineGroup = [];

    for (let child of children) {
      if (Docx.inlineElements.has(child.tag) || typeof child.text !== "undefined") {
        inlineGroup.push(child);
      } else {
        if (inlineGroup.length > 0) {
          merged.push({ tag: "div", children: inlineGroup});
          inlineGroup = [];
        }
        merged.push(child);
      }
    }
    if (inlineGroup.length > 0) {
      merged.push({ tag: "div", children: inlineGroup });
    }
    return merged;
  },
  
  async parseChildren(element: HTMLElement): Promise<Paragraph[]> {
    const paragraphs: any[] = [];
    let currentParagraph: Paragraph | null = null;

    for (const child of element.childNodes) {
      let children = [];
      if(child?.nodeType === TEXT_NODE) {
        const text = child?.textContent?.trim();
        if (text) {
          if (currentParagraph) {
            // currentParagraph.root.push(new TextRun(text));
          } else {
            currentParagraph = new Paragraph({ children: [new TextRun(text)] });
            paragraphs.push(currentParagraph);
          }
        }
      }
      else if (child?.nodeType === ELEMENT_NODE) {
        const el = child as HTMLElement;
        const tagName = el.tagName.toLowerCase();

        if (tagName === "a") {
          const text = el.textContent?.trim() || "";
          const url = el.getAttribute("href") || "";
          children = [
            new TextRun({ text, style: "Hyperlink" }),
            new TextRun({ text: ` (${url})`, italics: true, color: "0000FF" }),
          ]
          
          paragraphs.push(
            new Paragraph({
              children: children,
            })
          );
        } 
        else if (tagName === "img") {
          const imageRun = await Docx.processImage(el);
          children = [imageRun];
          paragraphs.push(new Paragraph({ children: children }));
        }
        else if (tagName === "fieldset" || tagName === "div") {
          // Recursively process fieldset or div contents
          const childParagraphs = await Docx.parseChildren(el);
          paragraphs.push(...childParagraphs);
        } 
        else {
          // Default handling for other elements
          const childParagraphs = await Docx.parseChildren(el);
          paragraphs.push(...childParagraphs);
        }
      }
    }
    return paragraphs.length > 0 ? paragraphs : [new Paragraph("")]; // Ensure at least one paragraph
  },

  async processImage(el: HTMLElement): Promise<ImageRun | TextRun> {
    const src = el.getAttribute("src") || "";
    const altText = el.getAttribute("alt") || "Image";

    if(!src) return new TextRun(``);
    
    if(src.toLowerCase().endsWith(".svg")) {
      return new TextRun(`${src}`);
    }
    
    try{
      const response = await fetch(src);
      const blob = await response.blob();
      const arrayBuffer = await blob.arrayBuffer();
      return new ImageRun({
        data: arrayBuffer,
        transformation: { width: 100, height: 100 },
      } as IImageOptions);
    } catch (error) {
      return new TextRun(``);
    }
  },
  */
};

export default Docx;
