/**
 * Whether a PDF is numbered as its reference says: an advance copy or a manuscript often is not. Pure.
 *
 * It speaks only when sure. The numbers are looked for on the pages themselves, as the labels a reader gives
 * can be no more than its own count: one that goes up by one from page to page is the page's number.
 */

/** What this rule reads of a page: a part of `ReadPage`. */
export interface NumberedPage {
  pageIndex: number;
  label: string;
  text: string;
}

type Range = [first: number, last: number];

/**
 * The pages a reference gives: "458-462", "458-62", "12-15, 20". `null` when they are not plainly that: an
 * article's number, a book's number of pages, "S12-S20", "xii-xx".
 */
export function rangesOf(pages: string): Range[] | null {
  const parts = pages
    .replace(/^\s*pp?\.?\s*/i, "")
    .split(/\s*(?:[,;&]|\band\b|\bet\b)\s*/i)
    .filter(Boolean);
  const ranges: Range[] = [];
  let spans = 0;
  for (const part of parts) {
    const m = /^(\d{1,6})(?:\s*[-\u2010-\u2015]+\s*(\d{1,6}))?$/.exec(part.trim());
    if (!m) return null;
    const first = m[1]!;
    const end = m[2] ?? first;
    // "458-62" is 458 to 462.
    const last = first.slice(0, Math.max(first.length - end.length, 0)) + end;
    if (Number(last) < Number(first)) return null;
    if (m[2]) spans += 1;
    ranges.push([Number(first), Number(last)]);
  }
  // A number alone may be an article's, or how many pages there are.
  return spans > 0 ? ranges : null;
}

/** The numbers a page may be numbered by: alone on a line, or at an end of its first or last line. */
export function candidates(text: string): Set<number> {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const alone = lines.map((line) => /^[^\p{L}\d]*(\d{1,5})[^\p{L}\d]*$/u.exec(line)?.[1]);
  const ends = [lines[0], lines.at(-1)].flatMap((line = "") => [
    /^(\d{1,5})\s/.exec(line)?.[1],
    /\s(\d{1,5})$/.exec(line)?.[1],
  ]);
  return new Set([...alone, ...ends].filter((n) => n !== undefined).map(Number));
}

/**
 * How the pages are numbered when it is not as the reference says, first and last; else `null`, also when
 * the PDF does not tell.
 */
export function printedOutside(recorded: string, pages: NumberedPage[]): Range | null {
  const ranges = rangesOf(recorded);
  if (!ranges) return null;
  const meets = ([from, to]: Range): boolean => ranges.some(([first, last]) => from <= last && to >= first);
  if (pages.some(({ label }) => /^\d+$/.test(label) && meets([Number(label), Number(label)]))) return null;

  // Each number votes for what it would make the PDF's first page.
  const votes = new Map<number, number>();
  for (const { pageIndex, text } of pages) {
    for (const n of candidates(text)) votes.set(n - pageIndex, (votes.get(n - pageIndex) ?? 0) + 1);
  }
  const numbering = (start: number): Range => [Math.max(start, 1), start + pages.length - 1];
  const seen = [...votes].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
  // Two pages numbered as the reference says are enough to be silent; half of them are needed to speak.
  if (seen.some(([start]) => meets(numbering(start)))) return null;
  const best = seen[0];
  return best && best[1] >= pages.length / 2 ? numbering(best[0]) : null;
}

/** What a program is told, or nothing. */
export function warningOf(recorded: string, pages: NumberedPage[]): string {
  const printed = printedOutside(recorded, pages);
  return printed
    ? `Warning: the pages of this PDF are numbered ${printed[0]} to ${printed[1]}, but the reference gives pages ${recorded.trim()}. It may be an advance copy or a manuscript, or the reference may be wrong: check page numbers against the published version before citing one.`
    : "";
}
