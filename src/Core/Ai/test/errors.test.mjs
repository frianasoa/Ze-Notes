// When an AI service gives no answer: what is said, that no key is in it, and that "Loading" ends.
//   node --test src/Core/Ai/test/errors.test.mjs
// Zotero and `fetch` are stood in for; the keys are invented.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const KEY = "trial-0123456789-invented";
const NO_CONNECTION = "NetworkError when attempting to fetch resource.";
let said;
let states;
let kept;
let asked;
let keys;
let answer;
let preparing;

globalThis.Zotero = {
  getMainWindow: () => ({ alert: (text) => void said.push(text) }),
  log: () => {},
  logError: () => {},
};
globalThis.window = { alert: (text) => void said.push(text) };
globalThis.fetch = async (url, options) => {
  asked.push(url);
  return answer(url, options);
};
globalThis.__trial = {
  key: (name) => keys[name] ?? "",
  prepare: () => preparing(),
  keep: async (contents) => void kept.push(contents),
};

const stubs = {
  "../ZPrefs": `export default { get: (_, d = "") => d, getb: async (name) => globalThis.__trial.key(name) };`,
  "../Exporter/PromptFormat": `export default { data: async () => globalThis.__trial.prepare() };`,
  "../Ai/AiNotes": `export default { create: (_, __, contents) => globalThis.__trial.keep(contents) };`,
  "../Ai/CustomAI": `import Request from "../Request"; export default {
    params: async () => ({ apikey: globalThis.__trial.key("custom") }),
    prompt: () => Request.send("https://custom.invalid/", {}),
  };`,
  "./Reload": `export default { reload() {} };`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as AiPrompt } from "../Actions/AiPrompt";
      export { default as OpenAI } from "./OpenAI";
      export { default as Gemini } from "./Gemini";
      export { default as DeepSeek } from "./DeepSeek";
      export { default as Claude } from "./Claude";
      export { messageOf } from "./errors";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const resolveDir = fileURLToPath(new URL("..", import.meta.url));
        b.onResolve({ filter: /^\.\.?\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path], resolveDir }));
      },
    },
  ],
});
const { AiPrompt, OpenAI, Gemini, DeepSeek, Claude, messageOf } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const gives = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
const refuses = (message) => gives(400, { error: { message } });
const item = (data = {}) => ({
  data: {
    target: "cell",
    context: { setLoadingMessage() {}, setIsLoading: (busy) => void states.push(busy) },
    ...data,
  },
});
const cell = { collectionid: "1", target: { closest: () => ({}) } };
/** Asks, and waits also for what is not awaited by the action itself. */
async function ask(provider, celldata = cell) {
  await AiPrompt.runstandard(provider, item(), celldata);
  await new Promise((r) => setTimeout(r, 10));
  return said.splice(0);
}

beforeEach(() => {
  said = [];
  states = [];
  kept = [];
  asked = [];
  keys = { "openai-api-key": KEY, "gemini-api-key": KEY, "deepseek-api-key": KEY, "claude-api-key": KEY, custom: KEY };
  answer = refuses("You exceeded your current quota.");
  preparing = () => ({ Findings: "Some notes" });
});

test("each service's refusal is told with its name, and Loading ends", async () => {
  for (const [provider, name] of [
    [OpenAI, "OpenAI"],
    [Gemini, "Gemini"],
    [DeepSeek, "DeepSeek"],
    [Claude, "Claude"],
  ]) {
    assert.deepEqual(await ask(provider), [`${name} gave no answer:\n\nYou exceeded your current quota.`]);
    assert.deepEqual(states.splice(0), [true, false]);
  }
  assert.deepEqual(kept, []);
});

test("no connection is said in plain words", async () => {
  answer = async () => {
    throw new TypeError(NO_CONNECTION);
  };
  assert.deepEqual(await ask(Gemini), ["Gemini could not be reached. Check the connection, then try again."]);
  assert.equal(states.at(-1), false);
});

test("a missing key is said as such", async () => {
  keys = {};
  answer = refuses("You didn't provide an API key.");
  assert.deepEqual(await ask(OpenAI), ["There is no key for OpenAI. Add one in Zotero: Settings, Ze Notes."]);
  assert.equal(states.at(-1), false);
});

test("a page of HTML in place of an answer is told", async () => {
  answer = async () => ({ ok: false, status: 502, json: async () => JSON.parse("<html>Bad gateway</html>") });
  const [message] = await ask(DeepSeek);
  assert.match(message, /^The answer of DeepSeek could not be read:\n\n/);
  assert.equal(states.at(-1), false);
});

test("an answer without text is told, and no empty note is made", async () => {
  for (const [provider, body] of [
    [Gemini, { promptFeedback: { blockReason: "SAFETY" } }],
    [Claude, { content: [], stop_reason: "refusal" }],
    [OpenAI, { choices: [{ message: { content: null, refusal: "No." } }] }],
  ]) {
    answer = gives(200, body);
    const [message] = await ask(provider);
    assert.match(message, /gave no answer:\n\nThe answer was empty\. The service may have refused the prompt\.$/);
  }
  assert.deepEqual(kept, []);
  assert.equal(states.at(-1), false);
});

test("a failure while preparing is told, nothing is asked, and Loading ends", async () => {
  preparing = () => {
    throw "Invalid element";
  };
  assert.deepEqual(await ask(OpenAI), ["The prompt could not be prepared:\n\nInvalid element"]);
  assert.deepEqual(states, [true, false]);

  const lost = { ...cell, target: { closest: () => { throw new Error("The cell is gone."); } } }; // prettier-ignore
  assert.deepEqual(await ask(OpenAI, lost), ["The prompt could not be prepared:\n\nThe cell is gone."]);
  assert.equal(states.at(-1), false);
  assert.deepEqual(asked, []);
});

test("an answer is kept, and nothing is said", async () => {
  answer = gives(200, { choices: [{ message: { content: "An answer." } }] });
  assert.deepEqual(await ask(OpenAI), []);
  assert.equal(kept.length, 1);
  assert.match(kept[0], /An answer\./);
  assert.deepEqual(states, [true, false]);
});

test("a Custom AI's error is told with its name and without its key", async () => {
  answer = refuses(`The key ${KEY} is not known.`);
  await AiPrompt.runcustom(item({ key: "custom-ai-settings/My model" }), cell);
  await AiPrompt.runcustom(item({ key: "custom-ai" }), cell);
  assert.deepEqual(said, [
    "My model gave no answer:\n\nThe key (key hidden) is not known.",
    "Custom AI gave no answer:\n\nThe key (key hidden) is not known.",
  ]);
});

test("whatever is thrown gives a readable message", () => {
  const nothing = "X gave no answer, and no reason.";
  for (const [error, message] of [
    ["Too long.", "X gave no answer:\n\nToo long."],
    [new Error("Too long."), "X gave no answer:\n\nToo long."],
    [{ error: { message: "Too long." } }, "X gave no answer:\n\nToo long."],
    [{ detail: [{ msg: "Too long." }] }, 'X gave no answer:\n\n{"msg":"Too long."}'],
    [{ code: 42 }, 'X gave no answer:\n\n{"code":42}'],
    ['"Too long."', "X gave no answer:\n\nToo long."],
    ["<html><body><h1>Bad gateway</h1></body></html>", "X gave no answer:\n\nBad gateway"],
    [undefined, nothing],
    [null, nothing],
    ["", nothing],
    [{}, nothing],
    ["{}", nothing],
    ["[object Object]", nothing],
    [new Error(""), nothing],
  ]) {
    assert.equal(messageOf("X", error), message);
  }
  assert.ok(messageOf("X", "word ".repeat(2000)).length < 540);
});

test("no key is shown, whole or in part", () => {
  for (const text of [
    "Incorrect API key provided: sk-abcd****************wxyz.",
    "Your api key: ****wxyz is invalid",
    "https://example.invalid/v1?key=wxyz-1234&alt=json failed",
    "Sent Bearer wxyz.1234",
    "AIzaSywxyz1234 is not valid",
    `${"a ".repeat(248)}${"wxyz".repeat(6)}`,
  ]) {
    const message = messageOf("X", text, "wxyz".repeat(6));
    assert.doesNotMatch(message, /wxyz/);
    assert.match(message, /\(key/);
  }
  assert.match(messageOf("X", "The risk-averse task-force refused."), /risk-averse task-force/);
});
