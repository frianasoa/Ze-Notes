/**
 * The pages' numbers as they are printed, when the labels a reader gives are not those. Pure.
 *
 * Zotero's reader guesses its labels from the first pages, and when it cannot, takes those stored in the PDF
 * or counts from 1. An archive's cover sheet in front then makes every one of them wrong by one, one way or
 * the other. Here a number printed on at least half of the pages, going up by one from page to page, is
 * believed instead. When the PDF does not tell, the reader's labels stay.
 */
import { candidates, rangesOf } from "../Mcp/printed";
import type { NumberedPage } from "../Mcp/printed";

/** The pages the reference gives, "83-114"; `""` for a PDF on its own. */
export function recordedPages(attachment: any): string {
  return String(attachment?.parentItem?.getField?.("pages") || "");
}

/** How far before the first number printed, or after the last, a page still is given one: a title page often has none. */
const UNNUMBERED = 2;

/** The number the PDF's first page would have, and the pages that say so. */
interface Numbering {
  start: number;
  on: Set<number>;
}

/** The numbering to believe. `isRecorded` says whether the reference gives a number; `null` when it gives no range. */
function numberingOf(pages: NumberedPage[], isRecorded: ((n: number) => boolean) | null): Numbering | null {
  const votes = new Map<number, Set<number>>();
  for (const { pageIndex, text } of pages) {
    for (const n of candidates(text)) {
      const start = n - pageIndex;
      votes.set(start, (votes.get(start) ?? new Set()).add(pageIndex));
    }
  }
  const clear = [...votes]
    .map(([start, on]) => ({ start, on }))
    .filter(({ on }) => on.size >= 2 && on.size >= pages.length / 2);
  // Without a range to go by, only a reader that did no more than count is put right.
  if (!isRecorded && pages.some((p) => p.label !== String(p.pageIndex + 1))) return null;
  // A download may be numbered twice, by the journal and by itself: the reference tells which is the journal's.
  const weigh = ({ start, on }: Numbering): number =>
    isRecorded ? [...on].filter((i) => isRecorded(start + i)).length : on.size;
  const [best, next] = clear.map((n) => ({ n, weight: weigh(n) })).sort((a, b) => b.weight - a.weight);
  if (!best || best.weight * 2 < best.n.on.size || best.weight === next?.weight) return null;
  return best.n;
}

/**
 * The pages, each with its printed number as its label where that is sure, and `isPrinted` then. `recorded` is
 * what the reference gives for its pages ("83-114"), or `""`.
 */
export function printedLabels<T extends NumberedPage>(
  pages: T[],
  recorded: string,
): Array<T & { isPrinted?: boolean }> {
  const ranges = rangesOf(recorded);
  const isRecorded = ranges && ((n: number): boolean => ranges.some(([first, last]) => n >= first && n <= last));
  const numbering = numberingOf(pages, isRecorded);
  if (!numbering) return pages;
  const { start, on } = numbering;
  const first = Math.min(...on);
  const last = Math.max(...on);

  const isNumbered = ({ pageIndex: i, label, text }: T): boolean => {
    if (i >= first && i <= last) return true;
    const isNear = i >= first - UNNUMBERED && i <= last + UNNUMBERED;
    const says = /^\d+$/.test(label) && candidates(text).has(Number(label));
    return isNear && !says && start + i >= 1 && (!isRecorded || isRecorded(start + i));
  };
  const numbers = new Set(pages.filter(isNumbered).map((p) => String(start + p.pageIndex)));
  return pages.map((page) => {
    if (isNumbered(page)) return { ...page, label: String(start + page.pageIndex), isPrinted: true };
    // A cover sheet called by the number of another page; "-" is how Zotero calls a page without one.
    return numbers.has(page.label) ? { ...page, label: "-" } : page;
  });
}
