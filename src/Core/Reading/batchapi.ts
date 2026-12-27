/**
 * The batch APIs the reading pass can send to.
 *
 * Three of Ze-Notes' providers take a batch of requests, answered within the day at half the
 * price, each in its own shape (the user's request, 2026-10-28):
 *
 * - **Claude**: the Message Batches API. Requests go in the body; the answers, once the batch has
 *   ended, are a file of lines at `results_url`. Most batches end within the hour, all within 24
 *   hours; answers are kept 29 days.
 * - **OpenAI**: the Batch API. Requests go in a file uploaded first (`/v1/files`, purpose `batch`),
 *   then a batch is made of it for `/v1/chat/completions`; the answers are an output file and an
 *   error file. Within 24 hours; files kept 30 days.
 * - **Gemini**: Batch Mode. Requests go in the body (`batchGenerateContent`, under 20 MB) and the
 *   answers come back in the batch itself. Aimed at 24 hours, expired after 48; kept 6 weeks.
 *
 * The hours are in `BATCH_HOURS`, for the messages too.
 *
 * DeepSeek's API has no batch endpoint, and a Custom AI's is unknown: neither is offered.
 *
 * Each batch API says the same few things here: what one request is, how a batch is made, how far
 * it has got (with what is needed to read its answers once ended), its answers by key, and how to
 * cancel it. `jobs.ts` keeps the batches and reads their answers into passes.
 */
import { messageOf } from "../Ai/errors";
import Providers from "../Ai/Providers";
import ZPrefs from "../ZPrefs";
import { messageParams } from "./claude";
import type { Thinking } from "./claude";

/** One request's outcome: the answer's text, or why there is none. */
export type BatchAnswer = { ok: true; text: string } | { ok: false; why: string };

export interface BatchCounts {
  processing: number;
  succeeded: number;
  errored: number;
  canceled: number;
  expired: number;
}

/** A batch as last seen, in the same words for every provider. */
export interface BatchState {
  status: "in_progress" | "canceling" | "ended";
  counts: BatchCounts;
  /** Gemini only: the keys in the order sent, should its answers not repeat them. */
  keys?: string[];
}

/** A batch as just seen, with what its provider needs to read its answers. */
export interface BatchCheck extends BatchState {
  handle: unknown;
}

export interface BatchAnswers {
  answers: Map<string, BatchAnswer>;
  /** Why a request has no answer at all, when the batch says (failed, expired, canceled). */
  why?: string;
}

export interface BatchApi {
  /** "Claude's Batch API". */
  label: string;
  /** Most characters of text one batch takes, well inside the provider's limit. */
  maxChars: number;
  /** Most requests one batch takes. */
  maxRequests: number;
  /** One request's body. Thinking is read by Claude only. */
  body(model: string, system: string, user: string, thinking: Thinking): unknown;
  create(model: string, requests: Array<{ key: string; body: unknown }>): Promise<{ id: string } & BatchState>;
  check(id: string): Promise<BatchCheck>;
  answers(id: string, handle: unknown, state: BatchState): Promise<BatchAnswers>;
  cancel(id: string): Promise<BatchState>;
}

/** The hours after which each service gives up what it has not answered, by provider. */
export const BATCH_HOURS = { claude: 24, openai: 24, gemini: 48 };

const config = (id: string): zty.AiProviderConfig => Providers.configs[id]!;

/** A provider's API key; throws, in words for the person, when there is none. */
export async function apikeyOf(id: string): Promise<string> {
  const apikey = await Providers.apikey(config(id));
  if (!apikey) throw new Error(`${config(id).label} has no API key in Ze-Notes' settings.`);
  return apikey;
}

/** A batch API's refusal, with its HTTP status. */
class Refused extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * A failure about a batch, in words for the person when the provider answered that it does not know it. That does not
 * make the batch lost: another account's key gives the same answer.
 */
export function batchError(label: string, e: unknown): unknown {
  if (!(e instanceof Refused) || (e.status !== 404 && e.status !== 410)) return e;
  return new Error(
    `${label} does not know this batch. It may have been sent with another account's key, or no longer be kept there.`,
  );
}

/** A request to a batch API, its error said in the provider's words. */
async function call(
  label: string,
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: string | FormData },
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { method: init.method ?? "GET", headers: init.headers, body: init.body });
  } catch (e) {
    throw new Error(messageOf(label, e));
  }
  if (!res.ok) {
    let why = `${res.status} ${res.statusText}`;
    try {
      const data: any = await res.json();
      why = data?.error?.message || why;
    } catch {
      // The status says enough.
    }
    throw new Refused(`${label}: ${why}`, res.status);
  }
  return res;
}

const json = async (res: Response): Promise<any> => (await res.json()) as unknown;

/** The lines of a JSONL file, each parsed; a line that will not parse is left out. */
function lines(text: string): any[] {
  const out: any[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // Left out.
    }
  }
  return out;
}

/** An answer's text through the provider's own `format`, or why it could not be read. */
function formatted(id: string, data: unknown): BatchAnswer {
  try {
    const texts: string[] = config(id).format(data);
    return { ok: true, text: texts.join("\n") };
  } catch (e) {
    return { ok: false, why: String((e as Error)?.message ?? e) };
  }
}

const maxTokenOf = (id: string): number => {
  const pref = config(id).maxtokenpref;
  return pref ? parseInt(String(ZPrefs.get(pref, "0"))) || 0 : 0;
};

// --- Claude -------------------------------------------------------------------------------------

const CLAUDE_BATCHES = "https://api.anthropic.com/v1/messages/batches";

const claudeState = (b: any): BatchState => ({ status: b.processing_status, counts: b.request_counts });

const claude: BatchApi = {
  label: "Claude's Batch API",
  // Anthropic's limit is 256 MB and 100,000 requests a batch.
  maxChars: 150_000_000,
  maxRequests: 100_000,
  body: (model, system, user, thinking) => messageParams(model, system, user, thinking),
  async create(_model, requests) {
    const headers = config("claude").headers(await apikeyOf("claude"));
    const body = JSON.stringify({ requests: requests.map((r) => ({ custom_id: r.key, params: r.body })) });
    const b = await json(await call(this.label, CLAUDE_BATCHES, { method: "POST", headers, body }));
    return { id: b.id, ...claudeState(b) };
  },
  async check(id) {
    const headers = config("claude").headers(await apikeyOf("claude"));
    const b = await json(await call(this.label, `${CLAUDE_BATCHES}/${encodeURIComponent(id)}`, { headers }));
    return { ...claudeState(b), handle: b };
  },
  async answers(_id, handle: any) {
    if (!handle?.results_url) throw new Error("Claude's Batch API gave no results for this batch.");
    const headers = config("claude").headers(await apikeyOf("claude"));
    const text = await (await call(this.label, handle.results_url, { headers })).text();
    const answers = new Map<string, BatchAnswer>();
    for (const row of lines(text)) {
      const result = row?.result ?? {};
      if (result.type === "succeeded") answers.set(row.custom_id, formatted("claude", result.message));
      else if (result.type === "errored") {
        answers.set(row.custom_id, {
          ok: false,
          why: String(result.error?.error?.message ?? result.error?.message ?? "error"),
        });
      } else if (result.type === "expired") {
        answers.set(row.custom_id, {
          ok: false,
          why: `not answered within ${BATCH_HOURS.claude} hours (expired, not billed)`,
        });
      } else if (result.type === "canceled") {
        answers.set(row.custom_id, { ok: false, why: "canceled before it was answered (not billed)" });
      }
    }
    return { answers };
  },
  async cancel(id) {
    const headers = config("claude").headers(await apikeyOf("claude"));
    const url = `${CLAUDE_BATCHES}/${encodeURIComponent(id)}/cancel`;
    return claudeState(await json(await call(this.label, url, { method: "POST", headers })));
  },
};

// --- OpenAI -------------------------------------------------------------------------------------

const OPENAI = "https://api.openai.com/v1";

function openaiState(b: any): BatchState {
  const total = Number(b.request_counts?.total ?? 0);
  const done = Number(b.request_counts?.completed ?? 0);
  const failed = Number(b.request_counts?.failed ?? 0);
  const rest = Math.max(0, total - done - failed);
  const status: BatchState["status"] = ["validating", "in_progress", "finalizing"].includes(b.status)
    ? "in_progress"
    : b.status === "cancelling"
      ? "canceling"
      : "ended";
  return {
    status,
    counts: {
      processing: status === "ended" ? 0 : rest,
      succeeded: done,
      errored: failed + (b.status === "failed" ? rest : 0),
      canceled: b.status === "cancelled" ? rest : 0,
      expired: b.status === "expired" ? rest : 0,
    },
  };
}

const openai: BatchApi = {
  label: "OpenAI's Batch API",
  // OpenAI's limit is a 200 MB file and 50,000 requests a batch.
  maxChars: 120_000_000,
  maxRequests: 50_000,
  body: (model, system, user) =>
    config("openai").payload({ model, system, usercontents: [user], maxtoken: maxTokenOf("openai") }),
  async create(_model, requests) {
    const auth = { Authorization: `Bearer ${await apikeyOf("openai")}` };
    // The requests go in a file first, one line each, all for chat completions.
    const file = requests
      .map((r) => JSON.stringify({ custom_id: r.key, method: "POST", url: "/v1/chat/completions", body: r.body }))
      .join("\n");
    const form = new FormData();
    form.append("purpose", "batch");
    form.append("file", new Blob([file], { type: "application/jsonl" }), "ze-notes-reading-pass.jsonl");
    const uploaded = await json(
      await call(this.label, `${OPENAI}/files`, { method: "POST", headers: auth, body: form }),
    );
    const b = await json(
      await call(this.label, `${OPENAI}/batches`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({
          input_file_id: uploaded.id,
          endpoint: "/v1/chat/completions",
          completion_window: `${BATCH_HOURS.openai}h`,
        }),
      }),
    );
    return { id: b.id, ...openaiState(b) };
  },
  async check(id) {
    const headers = { Authorization: `Bearer ${await apikeyOf("openai")}` };
    const b = await json(await call(this.label, `${OPENAI}/batches/${encodeURIComponent(id)}`, { headers }));
    return { ...openaiState(b), handle: b };
  },
  async answers(_id, handle: any) {
    const headers = { Authorization: `Bearer ${await apikeyOf("openai")}` };
    const answers = new Map<string, BatchAnswer>();
    for (const fileID of [handle?.output_file_id, handle?.error_file_id]) {
      if (!fileID) continue;
      const url = `${OPENAI}/files/${encodeURIComponent(fileID)}/content`;
      for (const row of lines(await (await call(this.label, url, { headers })).text())) {
        const response = row?.response;
        if (response?.status_code === 200 && response.body) {
          answers.set(row.custom_id, formatted("openai", response.body));
        } else if (row?.error?.code === "batch_expired") {
          answers.set(row.custom_id, { ok: false, why: `not answered within ${BATCH_HOURS.openai} hours (expired)` });
        } else {
          const why = row?.error?.message ?? response?.body?.error?.message ?? `HTTP ${response?.status_code ?? "?"}`;
          answers.set(row.custom_id, { ok: false, why: String(why) });
        }
      }
    }
    const why =
      handle?.status === "failed"
        ? `the batch failed: ${handle?.errors?.data?.[0]?.message ?? "no reason given"}`
        : handle?.status === "expired"
          ? `not answered within ${BATCH_HOURS.openai} hours (expired)`
          : handle?.status === "cancelled"
            ? "canceled before it was answered"
            : undefined;
    return { answers, ...(why ? { why } : {}) };
  },
  async cancel(id) {
    const headers = { Authorization: `Bearer ${await apikeyOf("openai")}` };
    const url = `${OPENAI}/batches/${encodeURIComponent(id)}/cancel`;
    return openaiState(await json(await call(this.label, url, { method: "POST", headers })));
  },
};

// --- Gemini -------------------------------------------------------------------------------------

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";

/** Gemini's model as its API names it: `models/…`. */
const geminiModel = (model: string): string => (model.startsWith("models/") ? model : `models/${model}`);

/**
 * A batch as Gemini gives it: an operation whose batch is in `metadata` (or `response`), its state
 * `BATCH_STATE_…` (the guide also shows `JOB_STATE_…`); both are read.
 */
function geminiBatch(op: any): any {
  return op?.metadata?.state ? op.metadata : op?.response?.state ? op.response : op;
}

function geminiState(op: any): BatchState {
  const b = geminiBatch(op);
  const state = String(b?.state ?? "").replace(/^(BATCH|JOB)_STATE_/, "");
  const stats = b?.batchStats ?? {};
  const total = Number(stats.requestCount ?? 0);
  const ok = Number(stats.successfulRequestCount ?? 0);
  const failed = Number(stats.failedRequestCount ?? 0);
  const pending = Number(stats.pendingRequestCount ?? Math.max(0, total - ok - failed));
  const ended = op?.done === true || ["SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED"].includes(state);
  return {
    status: ended ? "ended" : "in_progress",
    counts: {
      processing: ended ? 0 : pending,
      succeeded: ok,
      errored: failed + (state === "FAILED" ? pending : 0),
      canceled: state === "CANCELLED" ? pending : 0,
      expired: state === "EXPIRED" ? pending : 0,
    },
  };
}

/** Where an ended batch's inline answers are: the reference and the guide place them differently. */
function geminiInlined(op: any): any[] | null {
  const places = [
    op?.response?.inlinedResponses?.inlinedResponses,
    op?.response?.output?.inlinedResponses?.inlinedResponses,
    op?.metadata?.output?.inlinedResponses?.inlinedResponses,
    op?.output?.inlinedResponses?.inlinedResponses,
    op?.dest?.inlinedResponses,
    op?.response?.inlinedResponses,
  ];
  return (places.find((p) => Array.isArray(p)) as any[] | undefined) ?? null;
}

const gemini: BatchApi = {
  label: "Gemini's Batch Mode",
  // Gemini takes inline requests up to 20 MB a batch.
  maxChars: 15_000_000,
  maxRequests: 50_000,
  body: (model, system, user) => config("gemini").payload({ model, system, usercontents: [user], maxtoken: 0 }),
  async create(model, requests) {
    const headers = { "x-goog-api-key": await apikeyOf("gemini"), "Content-Type": "application/json" };
    const body = JSON.stringify({
      batch: {
        display_name: "Ze-Notes reading pass",
        input_config: { requests: { requests: requests.map((r) => ({ request: r.body, metadata: { key: r.key } })) } },
      },
    });
    const url = `${GEMINI}/${geminiModel(model)}:batchGenerateContent`;
    const op = await json(await call(this.label, url, { method: "POST", headers, body }));
    const id = String(op?.name ?? geminiBatch(op)?.name ?? "");
    if (!id) throw new Error("Gemini's Batch Mode did not name the batch it made.");
    return { id, ...geminiState(op), keys: requests.map((r) => r.key) };
  },
  async check(id) {
    const headers = { "x-goog-api-key": await apikeyOf("gemini") };
    const op = await json(await call(this.label, `${GEMINI}/${id}`, { headers }));
    return { ...geminiState(op), handle: op };
  },
  async answers(_id, op: any, state) {
    const answers = new Map<string, BatchAnswer>();
    let entries = geminiInlined(op);
    if (!entries) {
      // Answers too large to come inline are in a file of lines instead.
      const file = op?.response?.responsesFile ?? geminiBatch(op)?.output?.responsesFile;
      if (file) {
        const headers = { "x-goog-api-key": await apikeyOf("gemini") };
        const url = `https://generativelanguage.googleapis.com/download/v1beta/${file}:download?alt=media`;
        entries = lines(await (await call(this.label, url, { headers })).text());
      }
    }
    (entries ?? []).forEach((entry: any, i: number) => {
      // Each answer says its key; failing that, answers are in the order the requests were sent.
      const key = entry?.metadata?.key ?? entry?.key ?? state.keys?.[i];
      if (!key) return;
      if (entry?.response) answers.set(key, formatted("gemini", entry.response));
      else answers.set(key, { ok: false, why: String(entry?.error?.message ?? "no answer") });
    });
    const s = String(geminiBatch(op)?.state ?? "").replace(/^(BATCH|JOB)_STATE_/, "");
    const why =
      s === "FAILED"
        ? `the batch failed: ${op?.error?.message ?? "no reason given"}`
        : s === "EXPIRED"
          ? `not answered within ${BATCH_HOURS.gemini} hours (expired)`
          : s === "CANCELLED"
            ? "canceled before it was answered"
            : undefined;
    return { answers, ...(why ? { why } : {}) };
  },
  async cancel(id) {
    const headers = { "x-goog-api-key": await apikeyOf("gemini") };
    await call(this.label, `${GEMINI}/${id}:cancel`, { method: "POST", headers });
    return this.check(id);
  },
};

const APIS: Record<string, BatchApi> = { claude, openai, gemini };

/** The batch API of a provider (`ai.ts`'s id), or null when it has none here. */
export const batchApiFor = (providerID: string): BatchApi | null => APIS[providerID] ?? null;
