/**
 * An outside AI's quotes made into a reading pass.
 *
 * The program has read the paper and gives quotes, each with a column and a comment. What happens
 * next is the reading pass's own rule, through its own code: each quote is looked for word for word
 * on the page (`../Reading/locate.ts`), and one that is not there is kept apart and can never be
 * saved. The rest becomes a pass like any other (`../Reading/store.ts`), which the person reviews
 * in the Reading pass window, or has had saved at once (`accept.ts`). Nothing here makes a highlight.
 *
 * Pages in, pass out, so it is tested alone (`test/proposals.test.mjs`).
 */
import { fold, locate } from "../Reading/locate";
import { composeComment } from "../Reading/prompt";
import type { Proposal } from "../Reading/prompt";
import type { Part } from "./parts";
import { newKey, sortIndexOf } from "../Reading/propose";
import type { KeptItem, KeptRun } from "../Reading/store";
import type { ReadPage } from "../Reading/text";

/** One quote as the program gives it. */
export interface Passage {
  quote: string;
  column: string;
  summary: string;
  paraphrase: string;
  translation: string;
  /** Other parts of the note, under names the researcher asked for (`parts.ts`). */
  parts?: Part[];
  /** Where the program read it, 1 for the PDF's first page: looked at first, never trusted. */
  page: number | null;
}

/** What became of one quote, told back to the program in its own order. */
export type Outcome =
  | { status: "found" | "highlighted" | "deleted" | "repeated"; page: number; label: string }
  | { status: "missing"; why: string };

export interface Checked {
  items: KeptItem[];
  missing: Proposal[];
  outcomes: Outcome[];
}

/** Why a quote was not found, with the one cause that can be named: it runs over a page break. */
function whyMissing(quote: string, pages: ReadPage[]): string {
  const needle = fold(quote);
  if (needle.length < 12) return "too short to look for: give at least a whole phrase";
  for (let i = 0; i + 1 < pages.length; i++) {
    if ((fold(pages[i]!.text) + fold(pages[i + 1]!.text)).includes(needle)) {
      return `runs from page ${i + 1} on to page ${i + 2}: give each page's words as a quote of its own`;
    }
  }
  return "not in the PDF word for word: copy it exactly from paper_read, leaving nothing out";
}

/**
 * Looks for each quote. `highlighted` holds the text of the highlights the PDF has already; a quote
 * with the same words is not proposed again. Nor is one in `deleted`, the highlights of earlier
 * passes the person has deleted since: taken out once, it must not come back by itself.
 */
export function check(passages: Passage[], pages: ReadPage[], highlighted: string[], deleted: string[] = []): Checked {
  const already = new Set(highlighted.map(fold).filter(Boolean));
  const unwanted = new Set(deleted.map(fold).filter(Boolean));
  const seen = new Set<string>();
  const out: Checked = { items: [], missing: [], outcomes: [] };
  for (const passage of passages) {
    const proposal: Proposal = {
      quote: passage.quote,
      column: passage.column,
      comment: composeComment(passage, passage.parts),
    };
    const near = pages.filter((p) => p.pageIndex === (passage.page ?? 0) - 1);
    const located = locate(passage.quote, near) ?? locate(passage.quote, pages);
    if (!located) {
      out.missing.push(proposal);
      out.outcomes.push({ status: "missing", why: whyMissing(passage.quote, pages) });
      continue;
    }
    const page = pages.find((p) => p.pageIndex === located.pageIndex);
    const place = { page: located.pageIndex + 1, label: page?.label ?? String(located.pageIndex + 1) };
    const where = `${located.pageIndex}:${located.offset}`;
    if (already.has(fold(located.text))) {
      out.outcomes.push({ status: "highlighted", ...place });
      continue;
    }
    if (unwanted.has(fold(located.text))) {
      out.outcomes.push({ status: "deleted", ...place });
      continue;
    }
    if (seen.has(where)) {
      out.outcomes.push({ status: "repeated", ...place });
      continue;
    }
    seen.add(where);
    out.items.push({
      found: {
        ...proposal,
        key: newKey(),
        located,
        pageLabel: place.label,
        sortIndex: sortIndexOf(located, page?.viewBox ?? [0, 0, 0, 0]),
      },
      column: proposal.column,
      comment: proposal.comment,
      checked: true,
    });
    out.outcomes.push({ status: "found", ...place });
  }
  // In the paper's order, as a reading pass lists them.
  out.items.sort(
    (a, b) => a.found.located.pageIndex - b.found.located.pageIndex || a.found.located.offset - b.found.located.offset,
  );
  return out;
}

/** After the name of the AI, on every pass that came from an outside program. */
export const THROUGH_MCP = " (through MCP)";

/** The pass the person will find in the Reading pass window. `ai` is what the program calls itself. */
export function toRun(
  checked: Checked,
  options: { ai: string; instruction: string; language: string; passages: Passage[]; now?: Date },
): KeptRun {
  const date = (options.now ?? new Date()).toISOString();
  const ai = `${options.ai}${THROUGH_MCP}`;
  const { instruction } = options;
  const columns = [...new Set(options.passages.map((p) => p.column).filter(Boolean))];
  return {
    version: 2,
    // Two passes may arrive within the same millisecond.
    id: `${date} ${newKey()}`,
    date,
    ai,
    instruction,
    columns,
    settings: {
      ai,
      instruction,
      columns,
      comment: {
        language: options.language,
        paraphrase: options.passages.some((p) => p.paraphrase !== ""),
        translation: options.passages.some((p) => p.translation !== ""),
      },
      systemPrompt: "(none: an outside program read the paper and sent these passages through MCP)",
      chunkChars: 0,
      maxPerChunk: 0,
    },
    items: checked.items,
    missing: checked.missing,
    problems: [],
  };
}
