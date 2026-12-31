/**
 * The tools that put highlights in another column: some of a paper's, or a whole column under another name.
 *
 * Only what a program sent through MCP, where it still is in the column it was sent to: a highlight the
 * person made, took from a reading pass of theirs or put in another column since is theirs to move. And
 * only with "Highlight without review" on, as moves are not reviewed. A highlight's tag is its column, so
 * one tag goes and one comes; its words, place, comment and other tags stay (`editAnnotation`). The pass that holds
 * it follows, or its window would show the old column and a proposal saved later would bring it back.
 */
import { editAnnotation } from "../Annotate";
import { names as namespaces } from "../Namespaces/names";
import { cut } from "../Namespaces/split";
import { hostIsOpen } from "../Reading/host";
import { COLOURS } from "../Reading/propose";
import { isSaved, loadRuns, updateRun } from "../Reading/store";
import type { KeptItem, KeptRun } from "../Reading/store";
import type { InTurn } from "../Reading/turns";
import { COLLECTION, isObject, PAPER, plural, schema, text } from "./args";
import type { Args } from "./args";
import * as Library from "./library";
import { McpPrefs } from "./prefs";
import { THROUGH_MCP } from "./proposals";
import { ToolError } from "./protocol";
import type { Tool } from "./protocol";

const MAX_MOVES = 60;
const MAX_NAME = 160;

interface Change {
  from: string;
  to: string;
}

const tagsOf = (annotation: any): string[] => annotation.getTags().map((t: any) => t.tag);
export const isSent = (run: KeptRun): boolean => run.ai.endsWith(THROUGH_MCP);

/** Reads a list of changes; `more` reads what else each entry has. */
function listOf<T>(raw: unknown, name: string, more: (entry: Args) => T): Array<T & Change> {
  if (!Array.isArray(raw) || raw.length === 0) throw new ToolError(`${name} must be a list with at least one entry.`);
  if (raw.length > MAX_MOVES) throw new ToolError(`At most ${MAX_MOVES} ${name} at a time.`);
  return raw.map((entry: unknown, i) => {
    if (!isObject(entry)) throw new ToolError(`${name}, entry ${i + 1}: not an object.`);
    try {
      const change = { from: text(entry, "from", MAX_NAME, true), to: text(entry, "to", MAX_NAME, true) };
      if (change.from === change.to) throw new ToolError("from and to are the same column.");
      return { ...more(entry), ...change };
    } catch (error) {
      throw new ToolError(`${name}, entry ${i + 1}: ${(error as Error).message}`);
    }
  });
}

/** `what` names the change: "moving them". */
export function mayChange(what: string): void {
  if (McpPrefs.autoAccept()) return;
  throw new ToolError(
    `The researcher reviews highlights, so ${what} is theirs too: tell them what to change. They can let AI programs do it in Zotero: Settings, Ze Notes, AI programs (MCP), Highlight without review.`,
  );
}

/** An open window holds its passes, and would write the old column back. */
export function windowIsClosed(): void {
  if (!hostIsOpen()) return;
  throw new ToolError("The Reading pass window is open: ask the researcher to close it, then send this again.");
}

/** The colour a pass gives a column, as its window does: one it does not have takes the next. */
function colourIn(columns: string[], column: string): string {
  const at = columns.indexOf(column);
  return COLOURS[(at < 0 ? columns.length : at) % COLOURS.length]!;
}

/** Swaps the tag, and the colour that went with it: one the person chose stays. Says why when it cannot. */
async function swap(
  attachment: any,
  annotation: any,
  { from, to }: Change,
  colours: { old: string; now: string },
): Promise<string> {
  const isColumns = String(annotation.annotationColor).toLowerCase() === colours.old;
  const result = await editAnnotation(attachment.libraryID, attachment.key, annotation.key, {
    ...(isColumns ? { color: colours.now } : {}),
    fromTag: from,
    toTag: to,
  });
  return result.ok ? "" : result.message;
}

/** Keeps the passes changed; says so when one cannot be kept, the highlights being changed already. */
export async function keep(attachment: any, runs: Iterable<KeptRun>): Promise<string> {
  try {
    for (const run of runs) await updateRun(attachment.libraryID, attachment.key, run);
    return "";
  } catch (e) {
    return ` A reading pass could not be brought up to date (${String((e as Error)?.message ?? e)}): its window may show what was there before.`;
  }
}

async function highlightsMove(args: Args, inTurn: InTurn): Promise<string> {
  const paper = await Library.paperOf(text(args, "paper", 40, true));
  const moves = listOf(args["moves"], "moves", (entry) => ({ highlight: text(entry, "highlight", 40, true) }));
  mayChange("moving them");
  const attachment = await Library.pdfOrRefuse(paper);
  return inTurn(Library.refOf(attachment), async () => {
    windowIsClosed();
    const runs = (await loadRuns(attachment.libraryID, attachment.key)).filter(isSent);
    const changed = new Map<string, KeptRun>();
    const lines: string[] = [];
    let moved = 0;

    /** Moves one, or says why not. */
    const moveOne = async ({ highlight, from, to }: (typeof moves)[number]): Promise<string> => {
      const annotation = attachment.getAnnotations().find((a: any) => a.key === highlight);
      if (!annotation) return "this paper has no highlight with that key; highlights_read gives them";
      const at = runs.findIndex((r) => r.items.some((i) => i.found.key === highlight));
      const run = runs[at];
      if (!run) return "it is the researcher's own, theirs to move";
      const tags = tagsOf(annotation);
      if (!tags.includes(from)) return `it is not in ${from} but in ${tags.join(", ") || "no column"}`;
      const isIt = (i: KeptItem): boolean => i.found.key === highlight;
      if (run.items.find(isIt)!.column !== from)
        return "the researcher has changed its columns, so it is theirs to move";
      const colours = { old: colourIn(run.columns, from), now: colourIn(run.columns, to) };
      const why = await swap(attachment, annotation, { from, to }, colours);
      if (why) return why;
      runs[at] = { ...run, items: run.items.map((i) => (isIt(i) ? { ...i, column: to } : i)) };
      changed.set(run.id, runs[at]!);
      return "";
    };

    for (const move of moves) {
      const why = await moveOne(move);
      if (!why) moved += 1;
      lines.push(`${lines.length + 1}. ${why ? `Not moved: ${why}.` : `Moved from ${move.from} to ${move.to}.`}`);
    }
    const kept = await keep(attachment, changed.values());
    return `${plural(moved, "highlight")} moved.${kept}\n${lines.join("\n")}`;
  });
}

/** What renaming did on one PDF, or would do. */
interface Tally {
  moved: number;
  /** The person's own, or changed by them since. */
  left: number;
  problems: string[];
}

async function renameOn(attachment: any, change: Change, isTrial: boolean): Promise<Tally> {
  const { from, to } = change;
  const tally: Tally = { moved: 0, left: 0, problems: [] };
  const annotations: any[] = attachment.getAnnotations();
  const inColumn = new Map(annotations.filter((a) => tagsOf(a).includes(from)).map((a) => [a.key, a]));
  const changed: KeptRun[] = [];
  for (const run of (await loadRuns(attachment.libraryID, attachment.key)).filter(isSent)) {
    if (!run.items.some((i) => i.column === from)) continue;
    const rename = (columns: string[]): string[] => [...new Set(columns.map((c) => (c === from ? to : c)))];
    const columns = rename(run.columns);
    const colours = { old: colourIn(run.columns, from), now: colourIn(columns, to) };
    const items: KeptItem[] = [];
    for (const item of run.items) {
      const annotation = inColumn.get(item.found.key);
      // One not in the PDF follows too: saved later, it would bring the old column back.
      let follows = item.column === from && (Boolean(annotation) || !isSaved(attachment.libraryID, item.found));
      if (follows && annotation) {
        const why = isTrial ? "" : await swap(attachment, annotation, change, colours);
        if (why) {
          follows = false;
          tally.problems.push(why);
        } else tally.moved += 1;
        inColumn.delete(item.found.key);
      }
      items.push(follows ? { ...item, column: to } : item);
    }
    changed.push({ ...run, columns, settings: { ...run.settings, columns: rename(run.settings.columns) }, items });
  }
  tally.left = inColumn.size;
  if (!isTrial) {
    const kept = await keep(attachment, changed);
    if (kept) tally.problems.push(kept.trim().replace(/\.$/, ""));
  }
  return tally;
}

async function columnsRename(args: Args, inTurn: InTurn): Promise<string> {
  const collection = await Library.collectionOf(text(args, "collection", 40, true));
  const columns = listOf(args["columns"], "columns", () => ({}));
  const olds = new Set(columns.map((c) => c.from));
  if (olds.size < columns.length) throw new ToolError("columns: the same column is there twice.");
  // Else one highlight could go through both, depending on the order.
  const both = columns.find((c) => olds.has(c.to));
  if (both) throw new ToolError(`columns: ${both.to} is renamed and is a new name too. Do it in two calls.`);
  mayChange("moving them");
  const isTrial = args["only_check"] === true;
  const totals = columns.map(() => ({ moved: 0, left: 0, papers: 0 }));
  const problems = new Set<string>();
  for (const paper of Library.papersOf(collection)) {
    const pdf = await Library.pdfOf(paper);
    if ("why" in pdf) continue;
    await inTurn(Library.refOf(pdf.attachment), async () => {
      windowIsClosed();
      for (const [i, change] of columns.entries()) {
        const { moved, left, problems: found } = await renameOn(pdf.attachment, change, isTrial);
        totals[i]!.moved += moved;
        totals[i]!.left += left;
        if (moved) totals[i]!.papers += 1;
        found.forEach((p) => problems.add(p));
      }
    });
  }
  const done = isTrial ? "would move" : "moved";
  const lines = columns.map(({ from, to }, i) => {
    const { moved, left, papers } = totals[i]!;
    const own = left ? ` ${left} left in ${from}: the researcher's own, or changed by them.` : "";
    return `- ${from} to ${to}: ${plural(moved, "highlight")} ${done}, in ${plural(papers, "paper")}.${own}`;
  });
  const fresh = [...new Set(columns.map((c) => cut(c.to)?.namespace ?? ""))].filter(
    (name) => name && !namespaces().includes(name),
  );
  return [
    isTrial ? "Checked only, nothing was changed." : "",
    ...lines,
    problems.size ? `Problems: ${[...problems].join("; ")}.` : "",
    "Notes stay in their columns.",
    fresh.length
      ? `Not among the researcher's namespaces so far: ${fresh.join(", ")}. If they are meant as namespaces, the researcher ticks them in Ze-Notes' settings to have the columns grouped.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const TO =
  "Its new column, the whole name with any namespace, such as Study1:Results. Prefer one that table_read shows.";

export const movingTools = (inTurn: InTurn): Tool[] => [
  {
    name: "highlights_move",
    title: "Move highlights to another column",
    description:
      "Moves highlights of a paper from one table column to another, at once, when the researcher lets passages be highlighted without review. Only those sent through highlights_propose and still in their column: the researcher's own stay. The words, the summary and the other tags do not change. The answer says what became of each. For a whole column, use columns_rename.",
    inputSchema: schema(
      {
        paper: PAPER,
        moves: {
          type: "array",
          minItems: 1,
          maxItems: MAX_MOVES,
          items: schema(
            {
              highlight: {
                type: "string",
                description: "The highlight's key, as highlights_read gives it in brackets.",
              },
              from: { type: "string", description: "The column it is in, exactly as highlights_read gives it." },
              to: { type: "string", description: TO },
            },
            ["highlight", "from", "to"],
          ),
        },
      },
      ["paper", "moves"],
    ),
    readOnly: false,
    run: (args) => highlightsMove(args, inTurn),
  },
  {
    name: "columns_rename",
    title: "Rename columns",
    description:
      "Gives columns another name in all the papers of a collection and of those inside it, for example to put them in a namespace (Results to Study1:Results). At once, when the researcher lets passages be highlighted without review, and only when they asked for it. Moves the highlights sent through highlights_propose; the researcher's own and all notes stay in the old column, and the answer counts those highlights. Use only_check first and tell the researcher what would change.",
    inputSchema: schema(
      {
        collection: COLLECTION,
        columns: {
          type: "array",
          minItems: 1,
          maxItems: MAX_MOVES,
          items: schema(
            {
              from: { type: "string", description: "The column's name now, exactly as table_read gives it." },
              to: { type: "string", description: TO },
            },
            ["from", "to"],
          ),
        },
        only_check: { type: "boolean", description: "True to count what would move, without changing anything." },
      },
      ["collection", "columns"],
    ),
    readOnly: false,
    run: (args) => columnsRename(args, inTurn),
  },
];
