/**
 * The tool that corrects the page numbers of highlights already in a PDF, where they are not those printed.
 *
 * Only what a program sent through MCP and nobody has given another number since, only to a number printed on the
 * pages (`../Reading/labels.ts`), never to a guess of the reader's, and only with "Highlight without review" on.
 * Zotero numbers a highlight made by hand after the one before it, so a wrong number spreads: the person's own
 * that have one are listed, and theirs to correct. The pass that holds a highlight follows, as in `moving.ts`.
 */
import { editAnnotation } from "../Annotate";
import { isSaved, loadRuns } from "../Reading/store";
import type { KeptItem, KeptRun } from "../Reading/store";
import type { InTurn } from "../Reading/turns";
import { PAPER, plural, schema, text } from "./args";
import type { Args } from "./args";
import * as Library from "./library";
import { isSent, keep, mayChange, windowIsClosed } from "./moving";
import { ToolError } from "./protocol";
import type { Tool } from "./protocol";

/** The page a highlight is on, counted from 0; `-1` when Zotero does not say. */
function pageIndexOf(annotation: any): number {
  try {
    return Number(JSON.parse(annotation.annotationPosition).pageIndex);
  } catch {
    return -1;
  }
}

async function labelsCorrect(args: Args, inTurn: InTurn): Promise<string> {
  const paper = await Library.paperOf(text(args, "paper", 40, true));
  mayChange("correcting their page numbers");
  const isTrial = args["only_check"] === true;
  const attachment = await Library.pdfOrRefuse(paper);
  const pages = await Library.pagesOf(attachment);
  const printed = new Map(pages.filter((p) => p.isPrinted).map((p) => [p.pageIndex, p.label]));
  if (printed.size === 0) {
    throw new ToolError(
      "The numbers printed on this PDF's pages cannot be told for sure, so nothing was changed. The researcher can correct one in Zotero: right-click the highlight, Edit Page Number.",
    );
  }
  return inTurn(Library.refOf(attachment), async () => {
    windowIsClosed();
    /** Those not dealt with yet; what is left at the end is the person's. */
    const annotations = new Map<string, any>(attachment.getAnnotations().map((a: any) => [a.key, a]));
    const changed: KeptRun[] = [];
    const lines: string[] = [];
    const problems = new Set<string>();
    let right = 0;

    /** The proposal with its page's number, once its highlight has it. */
    const correct = async (item: KeptItem): Promise<KeptItem> => {
      const { key, located, pageLabel } = item.found;
      const label = printed.get(located.pageIndex);
      if (label === undefined) return item;
      const follows = pageLabel === label ? item : { ...item, found: { ...item.found, pageLabel: label } };
      const annotation = annotations.get(key);
      // One not in the PDF follows too: saved later, it would bring the wrong number.
      if (!annotation) return isSaved(attachment.libraryID, item.found) ? item : follows;
      const now = String(annotation.annotationPageLabel ?? "");
      if (now !== label && now !== pageLabel) return item;
      annotations.delete(key);
      if (now === label) {
        right += 1;
        return follows;
      }
      if (!isTrial) {
        const result = await editAnnotation(attachment.libraryID, attachment.key, key, { pageLabel: label });
        if (!result.ok) {
          problems.add(result.message);
          return item;
        }
      }
      lines.push(`- [${key}] on page ${located.pageIndex + 1}: p. ${now || "?"} to p. ${label}`);
      return follows;
    };

    for (const run of (await loadRuns(attachment.libraryID, attachment.key)).filter(isSent)) {
      const items: KeptItem[] = [];
      for (const item of run.items) items.push(await correct(item));
      if (items.some((item, i) => item !== run.items[i])) changed.push({ ...run, items });
    }
    const kept = isTrial ? "" : await keep(attachment, changed);
    const others = [...annotations.values()].flatMap((a) => {
      const label = printed.get(pageIndexOf(a));
      const now = String(a.annotationPageLabel ?? "");
      return label === undefined || label === now ? [] : [`[${a.key}] p. ${now || "?"} (printed ${label})`];
    });
    return [
      isTrial ? "Checked only, nothing was changed." : "",
      `${plural(lines.length, "highlight")} ${isTrial ? "would be corrected" : "corrected"}, ${right} right already.${kept}`,
      ...lines,
      problems.size ? `Problems: ${[...problems].join("; ")}.` : "",
      others.length
        ? `Not changed, being the researcher's own or changed by them, though the page has another number: ${others.join(", ")}.`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  });
}

export const labellingTools = (inTurn: InTurn): Tool[] => [
  {
    name: "labels_correct",
    title: "Correct highlights' page numbers",
    description:
      "Gives the highlights of a paper the page numbers printed on its pages, where they have others, at once, when the researcher lets passages be highlighted without review. Only those sent through highlights_propose: the researcher's own stay, and the answer lists those that differ. Nothing else changes. Refused when the pages do not show their numbers clearly. Use only_check first and tell the researcher what would change.",
    inputSchema: schema(
      {
        paper: PAPER,
        only_check: { type: "boolean", description: "True to list what would change, without changing anything." },
      },
      ["paper"],
    ),
    readOnly: false,
    run: (args) => labelsCorrect(args, inTurn),
  },
];
