/**
 * Reading passes sent to a batch API, kept until their answers are read.
 *
 * Instead of asking part by part, the batch window can read the ticked papers and send their parts
 * as batches to Claude, OpenAI or Gemini (`batchapi.ts`), at half the price, the answers coming
 * within the day. Two ways, both offered (the user's request, 2026-10-28):
 *
 * - **one batch per paper**: each paper is sent as soon as it has been read, and its answers are
 *   read as soon as its own batch has ended, so papers finish one by one;
 * - **one batch for all**: every paper is read first, then sent at once; the answers are given
 *   when the whole batch has ended, so they all come together.
 *
 * Either way, one sending is kept as one job in Ze-Notes' own database, under
 * `reading-claude-batch/<job id>` (the name it had when Claude was the only one), with its provider
 * and the batch (or batches) it made, so neither a closed window nor a restarted Zotero loses it.
 * Any batch window shows the jobs still kept, asks how far each batch has got, and once one has
 * ended reads its papers again and checks their answers as a direct pass would (`pass.ts`): every
 * pass is kept beside the paper's others. A job is forgotten once all its papers are read.
 *
 * Several jobs, from several collections and providers, run side by side. Two things keep them
 * apart: a job's record is only changed one change at a time, and answers are read one batch at a
 * time, so two batches ending together, even with a paper in common, never both write that paper's
 * passes at once.
 *
 * A paper that cannot be read now (its PDF does not open, a part cut off cannot be asked again) stays
 * in its job, with what was asked meanwhile, until the person tries again (`notRead`).
 *
 * A part is known in a batch as `p<attachment id>_<first page>_<last page>`: the pages read
 * again give the same parts (`chunks`), and so find their answers.
 */
import Prefs from "../Prefs";
import { directAi } from "./ai";
import { withReader } from "./background";
import { apikeyOf, batchApiFor, batchError } from "./batchapi";
import type { BatchAnswer, BatchApi, BatchState } from "./batchapi";
import { NothingRead, Unfinished, partKey, passFor } from "./pass";
import type { PassChoice } from "./pass";
import { chunks, systemPrompt, userMessage } from "./prompt";
import { readPages } from "./text";

export type { BatchState } from "./batchapi";

/** One batch per paper, or one for all. */
export type SendMode = "paper" | "together";
export const asSendMode = (value: unknown): SendMode => (value === "together" ? "together" : "paper");

export interface JobPaper {
  itemID: number;
  attachmentID: number;
  label: string;
  /** How many parts were sent. */
  parts: number;
  /** The batch its parts went in. */
  batchId: string;
  /** Its answers read and its pass kept (or found impossible), so a second look skips it. */
  done?: boolean;
  /** Halves of parts cut off, asked directly while the paper is not done: their answers, by `partKey`. */
  asked?: Record<string, string>;
}

/** A paper whose answers could not be read when they were looked at. */
export interface NotRead {
  label: string;
  why: string;
  /** Some of its answers are there: a pass can be made without the others. */
  partly: boolean;
}

/** What to do about the papers that could not be read: try them again, or make their pass without what is missing. */
export type Again = "again" | "without";

export interface BatchJob {
  version: 1;
  /** Ze-Notes' id for this sending. */
  id: string;
  /** The provider sent to, as `ai.ts` names it; absent on jobs kept when Claude was the only one. */
  provider?: string;
  /** "OpenAI (gpt-5)", as the form showed it. */
  ai?: string;
  mode: SendMode;
  /** When it was sent, ISO. */
  created: string;
  /** The collection or selection it was sent from, "Literature Matrix". */
  title: string;
  model: string;
  choice: PassChoice;
  papers: JobPaper[];
  /** Each batch it made, by Claude's id. */
  batches: Record<string, BatchState>;
}

const PREFIX = "reading-claude-batch/";

/** A job's batch API; Claude for the jobs kept before there were others. */
function apiOf(provider: string | undefined): BatchApi {
  const api = batchApiFor(provider ?? "claude");
  if (!api) throw new Error(`${provider} has no batch API here.`);
  return api;
}

const customID = (attachmentID: number, part: { first: number; last: number }): string =>
  `p${attachmentID}_${part.first}_${part.last}`;

/** Runs tasks one after another, each starting when the one before has ended, failed or not. */
function queue(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = last.then(task, task);
    last = run.catch(() => undefined);
    return run;
  };
}
/** Every change to a job's record, so two never overwrite each other. */
const records = queue();
/** Every reading of a batch's answers, so two never write one paper's passes at once. */
const reading = queue();

/** Jobs still being sent from a window now: not forgotten while papers may still be added. */
const sending = new Set<string>();
/** Batches whose answers are being read now. */
const collecting = new Set<string>();
/**
 * The papers that could not be read since Zotero started, by batch and PDF. They are tried again when the person says
 * so, not every minute: it may cost, and opens the PDF.
 */
const left = new Map<string, NotRead>();
const leftKey = (paper: JobPaper): string => `${paper.batchId}/${paper.attachmentID}`;

/** The papers of a job that could not be read, and why. */
export const notRead = (job: BatchJob): NotRead[] =>
  job.papers.flatMap((paper) => (paper.done ? [] : (left.get(leftKey(paper)) ?? [])));

/** How long to wait before trying once more to note down what was sent. */
const RETRY_MS = 2000;

const messageOf = (e: unknown): string => String((e as Error)?.message ?? e);

/** A job as kept; one kept before batches were listed has its one batch under its own id. */
function readJob(raw: unknown): BatchJob | null {
  const job = raw as BatchJob & { status?: BatchState["status"]; counts?: BatchState["counts"] };
  if (!job || job.version !== 1 || !Array.isArray(job.papers)) return null;
  if (!job.batches) {
    job.batches = { [job.id]: { status: job.status ?? "in_progress", counts: job.counts! } };
    job.mode = "together";
    job.provider = "claude";
    for (const paper of job.papers) paper.batchId ??= job.id;
    delete job.status;
    delete job.counts;
  }
  return job;
}

/** Null when it is not kept (any more); throws when the database cannot be read. */
async function load(id: string): Promise<BatchJob | null> {
  const raw = await Prefs.get(PREFIX + id);
  try {
    return raw ? readJob(JSON.parse(String(raw))) : null;
  } catch {
    return null;
  }
}

async function save(job: BatchJob): Promise<void> {
  await Prefs.set(PREFIX + job.id, JSON.stringify(job));
}

/** Changes a job's record, kept; null when it is no longer kept. */
function update(id: string, change: (job: BatchJob) => void): Promise<BatchJob | null> {
  return records(async () => {
    const job = await load(id);
    if (!job) return null;
    change(job);
    await save(job);
    return job;
  });
}

/** Every job still kept, oldest first. */
export async function listJobs(): Promise<BatchJob[]> {
  const found: Record<string, string> = await Prefs.search(PREFIX);
  const out: BatchJob[] = [];
  for (const [key, raw] of Object.entries(found)) {
    // `Prefs.search` matches anywhere in the key; only keys that start with the prefix are ours.
    if (!key.startsWith(PREFIX)) continue;
    try {
      const job = readJob(JSON.parse(String(raw)));
      if (job) out.push(job);
    } catch {
      // One that will not read is left out; the others are still shown.
    }
  }
  return out.sort((a, b) => a.created.localeCompare(b.created));
}

/**
 * Reads the papers and sends their parts to Claude: each paper as soon as it is read (`paper`), or
 * all at once at the end (`together`). Stop is asked between papers: with one batch for all nothing
 * is sent then; with one per paper, the papers sent stay sent. Null when nothing was sent.
 */
export async function submitJob(options: {
  title: string;
  /** The provider, as `ai.ts` names it, and its name and model as shown. */
  provider: string;
  ai: string;
  model: string;
  choice: PassChoice;
  mode: SendMode;
  papers: Array<{ itemID: number; attachmentID: number; label: string }>;
  onProgress(itemID: number, message: string): void;
  /** A paper sent, with how many parts. */
  onSent(itemID: number, parts: number): void;
  /** A paper left out, and why. */
  onSkipped(itemID: number, why: string): void;
  shouldStop(): boolean;
  /** Asked before each paper: throws, with the reason, when the AI can no longer be used. */
  checkAi(): Promise<void>;
}): Promise<BatchJob | null> {
  const { choice, model, mode } = options;
  const api = apiOf(options.provider);
  const system = systemPrompt(choice.columns, choice.comment);
  const id = `zn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let job: BatchJob | null = null;
  // With one batch for all, what is gathered before sending.
  const gathered: Array<{
    paper: Omit<JobPaper, "batchId">;
    requests: Array<{ key: string; body: unknown }>;
  }> = [];
  let chars = 0;
  /** What was sent and is not in the job's record yet. */
  const unkept: { papers: JobPaper[]; batches: BatchJob["batches"] } = { papers: [], batches: {} };

  /** Adds to the job's record what was sent and is not in it yet: the job is kept from its first batch on. */
  async function note(): Promise<void> {
    await records(async () => {
      const now: BatchJob = (await load(id)) ?? {
        version: 1,
        id,
        provider: options.provider,
        ai: options.ai,
        mode,
        created: new Date().toISOString(),
        title: options.title,
        model,
        choice,
        papers: [],
        batches: {},
      };
      now.papers.push(...unkept.papers);
      Object.assign(now.batches, unkept.batches);
      await save(now);
      job = now;
    });
    unkept.papers = [];
    unkept.batches = {};
  }

  /** Sends one batch and adds its papers to the job. */
  async function send(group: typeof gathered): Promise<void> {
    const requests = group.flatMap((g) => g.requests);
    if (requests.length > api.maxRequests) {
      throw new Error(
        `These papers make more requests than one batch takes (${api.maxRequests}). Send one batch per paper.`,
      );
    }
    const made = await api.create(model, requests);
    const { id: batchId, ...state } = made;
    const papers = group.map((g) => ({ ...g.paper, batchId }));
    unkept.papers.push(...papers);
    unkept.batches[batchId] = state;
    try {
      await note();
    } catch (e) {
      // Sent all the same: it is kept with the next paper sent, or at the end.
      throw new Error(`Sent to ${api.label}, but Ze-Notes could not note it down (batch ${batchId}): ${messageOf(e)}`);
    }
    for (const p of papers) options.onSent(p.itemID, p.parts);
  }

  sending.add(id);
  /** Why the one batch for all is not noted down. */
  let lost: unknown;
  try {
    for (const paper of options.papers) {
      if (options.shouldStop()) break;
      await options.checkAi();
      let entry: (typeof gathered)[number];
      try {
        options.onProgress(paper.itemID, "Opening the PDF…");
        const pages = await withReader(paper.attachmentID, (reader) =>
          readPages(reader, (done, total) => options.onProgress(paper.itemID, `Reading page ${done} of ${total}…`)),
        );
        if (!pages.some((p) => p.text.trim())) {
          options.onSkipped(paper.itemID, "This PDF has no text to read (a scan without OCR?).");
          continue;
        }
        const parts = chunks(pages);
        const requests = parts.map((part) => {
          const user = userMessage(choice.instruction, choice.columns, part);
          chars += user.length + system.length;
          return { key: customID(paper.attachmentID, part), body: api.body(model, system, user, choice.thinking) };
        });
        entry = { paper: { ...paper, parts: parts.length }, requests };
      } catch (e) {
        options.onSkipped(paper.itemID, String((e as Error)?.message ?? e));
        continue;
      }
      if (mode === "paper") {
        options.onProgress(paper.itemID, `Sending it to ${api.label}…`);
        try {
          await send([entry]);
        } catch (e) {
          options.onSkipped(paper.itemID, String((e as Error)?.message ?? e));
        }
      } else {
        gathered.push(entry);
      }
    }
    if (mode === "together" && gathered.length > 0 && !options.shouldStop()) {
      if (chars > api.maxChars) {
        throw new Error(
          `These papers are too long for one batch of ${api.label}. Tick fewer papers, or send one batch per paper.`,
        );
      }
      try {
        await send(gathered);
      } catch (e) {
        if (unkept.papers.length === 0) throw e;
        lost = e;
      }
    }
  } finally {
    if (unkept.papers.length > 0) {
      // Without its record a batch goes on, is billed, and its answers are never read.
      await Zotero.Promise.delay(RETRY_MS);
      try {
        await note();
        lost = undefined;
      } catch {
        // Said already, with the batch's id.
      }
    }
    sending.delete(id);
  }
  if (lost) throw lost;
  return job;
}

/**
 * Asks the provider how far each of a job's batches has got, and reads the answers of each that has
 * ended. Returns the job as it stands, or null once all its papers are read and it is forgotten. A batch
 * that cannot be checked does not hold back the others: its reason is thrown at the end. With `again`,
 * the papers that could not be read before are tried too; with "without", only those that have some answers.
 */
export async function checkJob(
  id: string,
  hooks: {
    onProgress(itemID: number, message: string): void;
    /** `waiting` when the paper is left for later, its answers not read. */
    onPaper(itemID: number, outcome: { ok: boolean; message: string; waiting?: boolean }): void | Promise<void>;
  },
  again?: Again,
): Promise<BatchJob | null> {
  const job = await load(id);
  if (!job) return null;
  const api = apiOf(job.provider);
  const open = [...new Set(job.papers.filter((p) => toRead(p, again)).map((p) => p.batchId))];
  const failures: unknown[] = [];
  for (const batchId of open) {
    if (collecting.has(batchId)) continue;
    try {
      const { handle, ...state } = await api.check(batchId);
      await update(id, (j) => {
        // Gemini's keys, kept from the sending, stay.
        j.batches[batchId] = { ...j.batches[batchId], ...state };
      });
      if (state.status === "ended") await reading(() => collect(id, batchId, handle, hooks, again));
    } catch (e) {
      failures.push(batchError(api.label, e));
    }
  }
  if (failures.length > 0) throw failures[0];
  return records(async () => {
    const now = await load(id);
    if (!now) return null;
    if (now.papers.every((p) => p.done) && !sending.has(id)) {
      await Prefs.remove(PREFIX + id);
      return null;
    }
    return now;
  });
}

/** Whether a paper's answers are to be read now. */
function toRead(paper: JobPaper, again: Again | undefined): boolean {
  if (paper.done) return false;
  const before = left.get(leftKey(paper));
  if (again === "without") return Boolean(before?.partly);
  return !before || again === "again";
}

/** A part cut off could not be asked again, for want of a key, before anything was: the paper is left for later. */
class AskLater extends Error {}

/** Reads one ended batch's answers into its papers' passes. */
async function collect(
  id: string,
  batchId: string,
  handle: unknown,
  hooks: {
    onProgress(itemID: number, message: string): void;
    onPaper(itemID: number, outcome: { ok: boolean; message: string; waiting?: boolean }): void | Promise<void>;
  },
  again: Again | undefined,
): Promise<void> {
  // A window closed meanwhile does not stop the reading.
  const progress = (itemID: number, message: string): void => {
    try {
      hooks.onProgress(itemID, message);
    } catch {
      // Nobody to tell.
    }
  };
  const tell: typeof hooks.onPaper = async (itemID, outcome) => {
    try {
      await hooks.onPaper(itemID, outcome);
    } catch {
      // Nobody to tell.
    }
  };
  collecting.add(batchId);
  try {
    const job = await load(id);
    // Another window may have read them while this one waited its turn.
    const todo = job?.papers.filter((p) => p.batchId === batchId && toRead(p, again)) ?? [];
    if (!job || todo.length === 0) return;
    const api = apiOf(job.provider);
    const { answers: all, why } = await api.answers(batchId, handle, job.batches[batchId]!);
    // Parts cut off are asked again in halves, directly, with the model (and thinking) the batch had.
    const ai = directAi(job.provider ?? "claude", job.model);
    for (const paper of todo) {
      const answers = new Map<string, BatchAnswer>();
      const prefix = `p${paper.attachmentID}_`;
      for (const [cid, answer] of all) {
        if (!cid.startsWith(prefix)) continue;
        const [first, last] = cid.slice(prefix.length).split("_").map(Number);
        answers.set(partKey({ first: first!, last: last! }), answer);
      }
      const change = (what: (kept: JobPaper) => void): Promise<BatchJob | null> =>
        update(id, (j) => {
          const kept = j.papers.find((p) => p.batchId === batchId && p.attachmentID === paper.attachmentID);
          if (kept) what(kept);
        });
      let outcome: { ok: boolean; message: string };
      try {
        progress(paper.itemID, "Opening the PDF…");
        const run = await withReader(paper.attachmentID, (reader) =>
          passFor(reader, ai, job.choice, (m) => progress(paper.itemID, m), {
            id: batchId,
            answers,
            ...(why ? { why } : {}),
            asked: new Map(Object.entries(paper.asked ?? {})),
            async keep(key, answer) {
              try {
                await change((kept) => (kept.asked = { ...kept.asked, [key]: answer }));
              } catch {
                // It goes into the pass now; only a second try would ask for it again.
              }
            },
            without: again === "without",
            async canAsk() {
              try {
                await apikeyOf(ai.id);
              } catch (e) {
                throw new AskLater(messageOf(e));
              }
            },
          }),
        );
        const missing = run.missing.length ? `, ${run.missing.length} not in the PDF` : "";
        const problems = run.problems.length ? ` (${run.problems.length} part(s) could not be read)` : "";
        outcome = { ok: true, message: `${run.items.length} found${missing}${problems}` };
      } catch (e) {
        if (e instanceof AskLater) {
          const message = `Not read yet: an answer was cut off and has to be asked again. ${e.message}`;
          await tell(paper.itemID, { ok: false, waiting: true, message });
          continue;
        }
        if (!(e instanceof NothingRead)) {
          const why = messageOf(e);
          const partly = e instanceof Unfinished && [...answers.values()].some((answer) => answer.ok);
          left.set(leftKey(paper), { label: paper.label, why, partly });
          const message = `Not read yet: ${why}`;
          await tell(paper.itemID, { ok: false, waiting: true, message });
          continue;
        }
        outcome = { ok: false, message: messageOf(e) };
      }
      left.delete(leftKey(paper));
      await change((kept) => {
        kept.done = true;
        delete kept.asked;
      });
      await tell(paper.itemID, outcome);
    }
  } finally {
    collecting.delete(batchId);
  }
}

/** Stops the parts not answered yet in each of a job's batches; those answered are billed and still read. */
export async function cancelJob(id: string): Promise<BatchJob | null> {
  const job = await load(id);
  if (!job) return null;
  const api = apiOf(job.provider);
  const failures: unknown[] = [];
  for (const [batchId, state] of Object.entries(job.batches)) {
    if (state.status !== "in_progress") continue;
    try {
      const now = await api.cancel(batchId);
      await update(id, (j) => {
        j.batches[batchId] = { ...j.batches[batchId], ...now };
      });
    } catch (e) {
      failures.push(batchError(api.label, e));
    }
  }
  if (failures.length > 0) throw failures[0];
  return load(id);
}

/**
 * Cancels a batch to be forgotten: its state then. Throws when it may still be running, or be known to another
 * account.
 */
async function cancelled(api: BatchApi, batchId: string): Promise<BatchState> {
  try {
    return await api.cancel(batchId);
  } catch (refused) {
    const unknown = batchError(api.label, refused);
    if (unknown !== refused) throw unknown;
    // Refused because it has ended, or was cancelled already? Each provider says so in its own way: its state tells.
    try {
      const { status, counts } = await api.check(batchId);
      if (status !== "in_progress") return { status, counts };
    } catch (e) {
      const why = batchError(api.label, e);
      if (why !== e) throw why;
    }
    throw refused;
  }
}

/**
 * Forgets a job without reading its answers, cancelling its batches still running first. Null once it is forgotten.
 * When a batch could not be cancelled, it may go on and be billed: the job is kept, and the reason returned, for the
 * person to decide; with `anyway` it is forgotten without cancelling.
 */
export async function discardJob(id: string, anyway = false): Promise<string | null> {
  const job = await load(id);
  if (!job) return null;
  if (sending.has(id)) throw new Error("It is still being sent; stop the sending first.");
  if (Object.keys(job.batches).some((b) => collecting.has(b))) {
    throw new Error("Its answers are being read now; wait for them to finish.");
  }
  const running = anyway ? [] : Object.entries(job.batches).filter(([, state]) => state.status !== "ended");
  const refusals: string[] = [];
  for (const [batchId] of running) {
    try {
      const now = await cancelled(apiOf(job.provider), batchId);
      await update(id, (j) => {
        j.batches[batchId] = { ...j.batches[batchId], ...now };
      });
    } catch (e) {
      refusals.push(messageOf(e));
    }
  }
  if (refusals.length > 0) {
    const what = running.length === 1 ? "The batch" : `${refusals.length} of the ${running.length} batches`;
    return `${what} could not be canceled: ${refusals[0]}`;
  }
  await records(() => Prefs.remove(PREFIX + id));
  for (const paper of job.papers) left.delete(leftKey(paper));
  return null;
}
