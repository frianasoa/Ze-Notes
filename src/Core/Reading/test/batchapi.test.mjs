// The three batch APIs, against a stand-in for the network: what is sent, and how answers are read.
//   node --test src/Core/Reading/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Ze-Notes' settings stood in for: every API key is "KEY", no maximum of tokens is set.
const stubs = {
  ZPrefs: "export default { get: (key, fallback) => fallback, getb: async () => 'KEY' };",
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../batchapi.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  logLevel: "silent",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/ZPrefs$/ }, () => ({ path: "ZPrefs", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({ contents: stubs[args.path], loader: "js" }));
      },
    },
  ],
});
const { batchApiFor, BATCH_HOURS } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** A stand-in for `fetch`: each call is kept, and answered by the first route its URL matches. */
function network(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, ...init });
    const route = routes.find(([match]) => url.includes(match));
    if (!route) return new Response(JSON.stringify({ error: { message: `no route for ${url}` } }), { status: 404 });
    const body = typeof route[1] === "function" ? route[1](url, init) : route[1];
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
  };
  return calls;
}

const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join("\n");
const chat = (text) => ({ choices: [{ message: { content: text } }] });

test("DeepSeek and Custom AIs have no batch API", () => {
  assert.equal(batchApiFor("deepseek"), null);
  assert.equal(batchApiFor("custom:x"), null);
});

test("OpenAI: the requests go up as a file, then a batch is made of it for chat completions", async () => {
  const api = batchApiFor("openai");
  const calls = network([
    ["/v1/files", { id: "file-in" }],
    ["/v1/batches", { id: "batch_1", status: "validating", request_counts: { total: 0, completed: 0, failed: 0 } }],
  ]);
  const body = api.body("gpt-5", "system", "user", "deep");
  assert.equal(body.model, "gpt-5");
  assert.equal(body.thinking, undefined, "thinking is Claude's alone");
  const made = await api.create("gpt-5", [{ key: "p1_0_3", body }]);
  assert.equal(made.id, "batch_1");
  assert.equal(made.status, "in_progress");

  const upload = calls[0];
  assert.equal(upload.headers.Authorization, "Bearer KEY");
  assert.equal(upload.body.get("purpose"), "batch");
  const line = JSON.parse(await upload.body.get("file").text());
  assert.deepEqual(
    { custom_id: line.custom_id, method: line.method, url: line.url },
    { custom_id: "p1_0_3", method: "POST", url: "/v1/chat/completions" },
  );
  const created = JSON.parse(calls[1].body);
  assert.deepEqual(created, { input_file_id: "file-in", endpoint: "/v1/chat/completions", completion_window: "24h" });
});

test("OpenAI: an ended batch's output and error files become answers", async () => {
  const api = batchApiFor("openai");
  network([
    [
      "/v1/batches/batch_1",
      {
        id: "batch_1",
        status: "completed",
        output_file_id: "file-out",
        error_file_id: "file-err",
        request_counts: { total: 3, completed: 1, failed: 2 },
      },
    ],
    ["/v1/files/file-out/content", jsonl([{ custom_id: "p1_0_3", response: { status_code: 200, body: chat("[]") } }])],
    [
      "/v1/files/file-err/content",
      jsonl([
        { custom_id: "p1_4_6", response: { status_code: 400, body: { error: { message: "too long" } } } },
        { custom_id: "p1_7_9", response: null, error: { code: "batch_expired", message: "expired" } },
      ]),
    ],
  ]);
  const { handle, ...state } = await api.check("batch_1");
  assert.equal(state.status, "ended");
  assert.deepEqual(state.counts, { processing: 0, succeeded: 1, errored: 2, canceled: 0, expired: 0 });
  const { answers, why } = await api.answers("batch_1", handle, state);
  assert.deepEqual(answers.get("p1_0_3"), { ok: true, text: "[]" });
  assert.deepEqual(answers.get("p1_4_6"), { ok: false, why: "too long" });
  assert.equal(answers.get("p1_7_9").ok, false);
  assert.match(answers.get("p1_7_9").why, /expired/);
  assert.equal(why, undefined);
});

test("OpenAI: a batch that failed says why for every request", async () => {
  const api = batchApiFor("openai");
  network([]);
  const handle = { status: "failed", errors: { data: [{ message: "invalid model" }] }, request_counts: { total: 2 } };
  const { answers, why } = await api.answers("b", handle, {});
  assert.equal(answers.size, 0);
  assert.match(why, /invalid model/);
});

test("Gemini: the requests go inline with their keys, to the model's batchGenerateContent", async () => {
  const api = batchApiFor("gemini");
  const calls = network([
    [":batchGenerateContent", { name: "batches/42", metadata: { state: "BATCH_STATE_PENDING" } }],
  ]);
  const body = api.body("models/gemini-3-flash", "system", "user", "default");
  const made = await api.create("gemini-3-flash", [
    { key: "p1_0_3", body },
    { key: "p1_4_6", body },
  ]);
  assert.equal(made.id, "batches/42");
  assert.equal(made.status, "in_progress");
  assert.deepEqual(made.keys, ["p1_0_3", "p1_4_6"]);
  assert.match(calls[0].url, /\/v1beta\/models\/gemini-3-flash:batchGenerateContent$/);
  assert.equal(calls[0].headers["x-goog-api-key"], "KEY");
  const sent = JSON.parse(calls[0].body).batch.input_config.requests.requests;
  assert.deepEqual(
    sent.map((r) => r.metadata.key),
    ["p1_0_3", "p1_4_6"],
  );
  assert.ok(sent[0].request.contents, "each request is a generateContent body");
});

const gemAnswer = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });

test("Gemini: an ended batch's inline answers are read by key", async () => {
  const api = batchApiFor("gemini");
  network([
    [
      "/v1beta/batches/42",
      {
        name: "batches/42",
        done: true,
        metadata: {
          state: "BATCH_STATE_SUCCEEDED",
          batchStats: { requestCount: "2", successfulRequestCount: "1", failedRequestCount: "1" },
        },
        response: {
          inlinedResponses: {
            inlinedResponses: [
              { metadata: { key: "p1_4_6" }, error: { message: "blocked" } },
              { metadata: { key: "p1_0_3" }, response: gemAnswer("[]") },
            ],
          },
        },
      },
    ],
  ]);
  const { handle, ...state } = await api.check("batches/42");
  assert.equal(state.status, "ended");
  assert.equal(state.counts.succeeded, 1);
  assert.equal(state.counts.errored, 1);
  const { answers } = await api.answers("batches/42", handle, { ...state, keys: ["p1_0_3", "p1_4_6"] });
  assert.deepEqual(answers.get("p1_0_3"), { ok: true, text: "[]" });
  assert.deepEqual(answers.get("p1_4_6"), { ok: false, why: "blocked" });
});

test("Gemini: answers that do not repeat their keys are taken in the order sent", async () => {
  const api = batchApiFor("gemini");
  network([]);
  const op = {
    done: true,
    metadata: { state: "JOB_STATE_SUCCEEDED" },
    dest: { inlinedResponses: [{ response: gemAnswer("first") }, { response: gemAnswer("second") }] },
  };
  const { answers } = await api.answers("batches/42", op, { keys: ["a", "b"] });
  assert.equal(answers.get("a").text, "first");
  assert.equal(answers.get("b").text, "second");
});

test("Claude: the results file's lines become answers", async () => {
  const api = batchApiFor("claude");
  network([
    [
      "results",
      jsonl([
        { custom_id: "p1_0_3", result: { type: "succeeded", message: { content: [{ type: "text", text: "[]" }] } } },
        { custom_id: "p1_4_6", result: { type: "expired" } },
      ]),
    ],
  ]);
  const { answers } = await api.answers(
    "b",
    { results_url: "https://api.anthropic.com/v1/messages/batches/b/results" },
    {},
  );
  assert.deepEqual(answers.get("p1_0_3"), { ok: true, text: "[]" });
  assert.equal(answers.get("p1_4_6").ok, false);
});

test("each service's own limit is said when a batch has expired", async () => {
  assert.deepEqual(BATCH_HOURS, { claude: 24, openai: 24, gemini: 48 });
  network([["results", jsonl([{ custom_id: "p1_0_3", result: { type: "expired" } }])]]);
  const expired = {
    claude: { results_url: "https://trial.invalid/results" },
    openai: { status: "expired" },
    gemini: { done: true, metadata: { state: "BATCH_STATE_EXPIRED" } },
  };
  for (const [id, handle] of Object.entries(expired)) {
    const { answers, why } = await batchApiFor(id).answers("b", handle, {});
    assert.ok((why ?? answers.get("p1_0_3").why).startsWith(`not answered within ${BATCH_HOURS[id]} hours`));
  }
});
