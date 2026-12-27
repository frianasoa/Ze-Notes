/** The kinds of files a table can be saved as, in the order of the export window. */
export type FileKind = {
  ending: string;
  /** In the export window. */
  name: string;
  /** In the list "Save as type" of the save window. */
  filter: [string, string];
};

export const KINDS: FileKind[] = [
  { ending: "docx", name: "Word", filter: ["Microsoft Word", "*.docx"] },
  { ending: "xlsx", name: "Excel", filter: ["Microsoft Excel Workbook", "*.xlsx"] },
  { ending: "html", name: "Web page", filter: ["HTML/XHTML", "*.html *.xhtml"] },
  { ending: "zip", name: "One Word file per paper", filter: ["Word Documents (Flat, ZIP)", "*.zip"] },
  { ending: "xls", name: "Excel 97-2003", filter: ["Microsoft Excel 97-2003 Workbook", "*.xls"] },
  { ending: "md", name: "Markdown", filter: ["Markdown", "*.md"] },
];

/** All of them, the one chosen first: the save window opens on it. */
export function chosenfirst(ending?: string): FileKind[] {
  const chosen = KINDS.find((kind) => kind.ending === ending) ?? KINDS[0];
  return [chosen, ...KINDS.filter((kind) => kind !== chosen)];
}
