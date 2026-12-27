/**
 * One paper's reading pass, start to finish.
 *
 * Read the PDF's pages from its reader, ask the AI part by part, check every quote on the page,
 * and add the pass to the PDF's passes (`store.ts`) before anything is shown, so a closed window
 * or a stopped batch loses nothing, and an earlier pass is never replaced. The settings it ran
 * with, the prompt word for word included, go with it. A pass in which every request failed (a
 * rejected API key) is not kept: there is nothing in it but the error, which is shown instead.
 * The reading window (`index.ts`) runs it for the PDF on screen; the batch window (`batch.ts`)
 * runs it for each paper ticked.
 */
import type { ReadingAi } from "./ai";
import type { BatchAnswer } from "./batchapi";
import type { Thinking } from "./claude";
import { CHUNK_CHARS, MAX_PER_CHUNK, chunks, systemPrompt } from "./prompt";
import type { Chunk, CommentOptions } from "./prompt";
import { runPass } from "./propose";
import { addOrHold, addRun } from "./store";
import type { KeptRun } from "./store";
import { readPages } from "./text";
import type { ReadPage } from "./text";

export interface PassChoice {
  instruction: string;
  columns: string[];
  comment: CommentOptions;
  /** Claude only (`claude.ts`); the other AIs ignore it. */
  thinking: Thinking;
}

/**
 * The answers of a batch (`jobs.ts`) by the pages each part covered (`partKey`), and the batch's
 * id. A part that was sent but has no answer there failed with the batch (`why`); a half of a part
 * cut off was never sent, and is asked directly, at full price. `canAsk` comes before the first of
 * these: when it throws, nothing is asked or kept, and the answers can be read again later.
 *
 * When a half cannot be asked, or a part has no answer and the batch does not say why, no pass is made
 * either (`Unfinished`), unless the person said to do `without` them.
 */
export interface Batched {
  id: string;
  answers: Map<string, BatchAnswer>;
  why?: string;
  canAsk(): Promise<void>;
  /** The halves already asked, by `partKey`: paid for, so not asked again. */
  asked: Map<string, string>;
  /** Stores a half's answer, as soon as it is there. */
  keep(key: string, answer: string): Promise<void>;
  /** Nothing more is asked: the pass is made of what there is. */
  without: boolean;
}

/** Every request failed, for good: there is nothing to keep, and nothing to read later. */
export class NothingRead extends Error {}

/** Some of a batch's answers are missing, and may be had later: no pass was made. */
export class Unfinished extends Error {}

/** The key a part's answer is kept under in a batch: the pages it covered. */
export const partKey = (part: { first: number; last: number }): string => `${part.first}-${part.last}`;

/**
 * The parts a batch was sent. The same pages give the same parts; when the PDF or its page labels
 * changed since, the answers say which pages they are for, and are not lost.
 */
function partsSent(pages: ReadPage[], answers: Batched["answers"]): Chunk[] {
  const now = chunks(pages);
  const known = new Set(now.map(partKey));
  if ([...answers.keys()].every((key) => known.has(key))) return now;
  const inside = (part: { first: number; last: number }): ReadPage[] =>
    pages.filter((p) => p.pageIndex >= part.first && p.pageIndex <= part.last);
  const answered = [...answers.keys()].map((key) => {
    const [first, last] = key.split("-").map(Number) as [number, number];
    return { first, last, text: chunks(inside({ first, last }), Infinity)[0]?.text ?? "" };
  });
  const covered = new Set(answered.flatMap((part) => inside(part).map((p) => p.pageIndex)));
  const rest = now.flatMap((part) => chunks(inside(part).filter((p) => !covered.has(p.pageIndex))));
  return [...answered, ...rest].sort((a, b) => a.first - b.first);
}

export async function passFor(
  reader: any,
  ai: ReadingAi,
  choice: PassChoice,
  onProgress: (message: string) => void,
  batched?: Batched,
): Promise<KeptRun> {
  const attachment = reader._item;
  const pages = await readPages(reader, (done, total) => onProgress(`Reading page ${done} of ${total}…`));
  if (!pages.some((p) => p.text.trim())) {
    throw new Error("This PDF has no text to read (a scan without OCR?).");
  }
  const thinking = ai.claude ? choice.thinking : undefined;
  const direct = (system: string, user: string): Promise<string> => ai.ask(system, user, { thinking });
  /** What `canAsk` said, once it has been asked. */
  const allowed: Array<Promise<void>> = [];
  const parts = batched ? partsSent(pages, batched.answers) : undefined;
  const sent = new Set(parts?.map(partKey));
  /** Why some answers are missing that may be had later. */
  const unfinished: string[] = [];
  /** A part's answer in the batch, or that of a half of one, asked before or now. */
  async function answerOf(batch: Batched, system: string, user: string, key: string): Promise<string> {
    const answer = batch.answers.get(key);
    if (answer?.ok) return answer.text;
    if (answer) throw new Error(answer.why);
    if (sent.has(key)) {
      if (!batch.why) unfinished.push("The batch gave no answer for some pages, and no reason.");
      throw new Error(batch.why ?? "the batch gave no answer for these pages");
    }
    const before = batch.asked.get(key);
    if (before !== undefined) return before;
    if (batch.without) throw new Error("the answer was cut off, and could not be asked again");
    if (allowed.length === 0) allowed.push(batch.canAsk());
    await allowed[0];
    let text: string;
    try {
      text = await direct(system, user);
    } catch (e) {
      const why = String((e as Error)?.message ?? e).replace(/\.?$/, ".");
      unfinished.push(`An answer was cut off, and asking again failed: ${why}`);
      throw e;
    }
    await batch.keep(key, text);
    return text;
  }
  const result = await runPass({
    pages,
    ...(parts ? { parts } : {}),
    ask: batched ? (system, user, part) => answerOf(batched, system, user, partKey(part)) : direct,
    instruction: choice.instruction,
    columns: choice.columns,
    comment: choice.comment,
    onProgress: (done, total) =>
      onProgress(
        batched ? `Checking the answers: part ${done} of ${total}…` : `Asking the AI: part ${done} of ${total}…`,
      ),
  });
  // `runPass` lists what a part throws as a problem; this one leaves the whole paper for later.
  await allowed[0];
  if (unfinished.length > 0 && !batched?.without) throw new Unfinished(unfinished[0]);
  if (result.found.length === 0 && result.missing.length === 0 && result.problems.length > 0) {
    throw new NothingRead(`The AI could not be asked: ${result.problems[0]}`);
  }
  const date = new Date().toISOString();
  const aiName = `${ai.label} (${ai.detail})`;
  const run: KeptRun = {
    version: 2,
    id: date,
    date,
    ai: aiName,
    instruction: choice.instruction,
    columns: choice.columns,
    settings: {
      ai: aiName,
      aiId: ai.id,
      instruction: choice.instruction,
      columns: choice.columns,
      comment: choice.comment,
      ...(thinking ? { thinking } : {}),
      ...(batched ? { batchId: batched.id } : {}),
      systemPrompt: systemPrompt(choice.columns, choice.comment),
      chunkChars: CHUNK_CHARS,
      maxPerChunk: MAX_PER_CHUNK,
    },
    items: result.found.map((found) => ({ found, column: found.column, comment: found.comment, checked: true })),
    missing: result.missing,
    problems: result.problems,
  };
  // The answers of a batch can be read again: without its pass stored, the paper waits in its job.
  await (batched ? addRun : addOrHold)(attachment.libraryID, attachment.key, run);
  return run;
}
