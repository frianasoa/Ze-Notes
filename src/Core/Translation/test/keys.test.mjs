// A key that cannot be saved never costs the one saved before.
//   node --test src/Core/Translation/test/keys.test.mjs
// The settings' own code (prefs.js) with the two services; `fetch` and the settings window are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { outputFiles } = await build({
  stdin: {
    contents: `export { default as DeepL } from "./DeepL"; export { default as Google } from "./Google";`,
    resolveDir: here(".."),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /ZPrefs$/ }, () => ({ path: "ZPrefs", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export default {};" }));
      },
    },
  ],
});
const Translation = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const source = await readFile(here("../../../../app/chrome/content/xhtml/preferences/prefs.js"), "utf8");

const answers = (status, body) => async () => new Response(JSON.stringify(body), { status });
const offline = async () => {
  throw new TypeError("NetworkError when attempting to fetch resource.");
};
const portal = async () => new Response("<html>Sign in to the network</html>");
const usage = (count) => answers(200, { character_count: count, character_limit: 500000 });
const refusal = (code, message) => answers(code, { error: { code, message } });
const KEYS = { DeepL: "deepl-api-key", Google: "google-translate-api-key" };

let saved;
let said;
let marked;
beforeEach(() => {
  saved = new Map();
  said = [];
  marked = [];
});

/** The settings with one field, and what the person types in it. */
async function field(key, type = "password") {
  const elt = { type, dataset: { key }, value: "", checked: false };
  elt.addEventListener = (_, listener) => (elt.on = listener);
  const ZPrefs = {
    get: (k) => saved.get(k) ?? "",
    set: (k, v) => void saved.set(k, v),
    setb: async (k, v) => void saved.set(k, v),
    clear: (k) => void saved.delete(k),
  };
  // As in Zotero, the script finds what it puts on the window by name.
  const window = vm.createContext({
    document: { querySelectorAll: () => [elt] },
    Zotero: { AppBase: { Engine: { Core: { ZPrefs, Translation } } } },
    alert: (message) => void said.push(message),
  });
  window.window = window;
  vm.runInContext(source, window);
  const pane = window.ZeNotes_Preferences;
  pane.validated = (element) => void marked.push(element.dataset.key);
  await pane.initactions();
  const change = () => elt.on({ currentTarget: elt });
  const put = (value) => {
    elt.value = value;
    return change();
  };
  return { elt, change, put };
}

test("each service tells a wrong key, no answer and a limit apart", async () => {
  const cases = [
    ["DeepL", usage(3), "valid"],
    ["DeepL", usage(500000), "limit"],
    ["DeepL", answers(456, { message: "Quota exceeded" }), "limit"],
    ["DeepL", answers(403, {}), "refused"],
    ["DeepL", async () => new Response("", { status: 403 }), "refused"],
    ["DeepL", answers(429, {}), "unreachable"],
    ["DeepL", answers(503, {}), "unreachable"],
    ["DeepL", answers(200, {}), "unreachable"],
    ["DeepL", portal, "unreachable"],
    ["DeepL", offline, "unreachable"],
    ["Google", answers(200, { data: { translations: [{ translatedText: "Hello" }] } }), "valid"],
    ["Google", refusal(400, "API key not valid. Please pass a valid API key."), "refused"],
    ["Google", refusal(403, "Requests from this client are blocked."), "refused"],
    ["Google", refusal(403, "Daily Limit Exceeded"), "limit"],
    ["Google", refusal(403, "User Rate Limit Exceeded"), "limit"],
    ["Google", refusal(429, "Quota exceeded for quota metric"), "limit"],
    ["Google", refusal(500, "Internal error"), "unreachable"],
    ["Google", portal, "unreachable"],
    ["Google", offline, "unreachable"],
  ];
  for (const [name, answer, state] of cases) {
    globalThis.fetch = answer;
    assert.equal(await Translation[name].checkkey("a-key"), state, `${name}: ${state}`);
  }
  // One that no request can carry is a wrong key, not a lost connection.
  globalThis.fetch = () => assert.fail("asked");
  for (const name of ["DeepL", "Google"]) assert.equal(await Translation[name].checkkey("cl\u00e9"), "refused");
});

test("a key that is refused, or cannot be checked, leaves the saved one and what was typed", async () => {
  for (const [name, key] of Object.entries(KEYS)) {
    const wrong = name === "DeepL" ? answers(403, {}) : refusal(400, "API key not valid.");
    for (const [answer, why] of [
      [wrong, / refused this key, so it is not saved\. The key saved before is kept\.$/],
      [offline, / could not be reached .* not saved\. Try again later\. The key saved before is kept\.$/],
    ]) {
      saved.set(key, "good");
      globalThis.fetch = answer;
      const { elt, put } = await field(key);
      await put("typed-wrong");
      assert.deepEqual([saved.get(key), elt.value, marked], ["good", "typed-wrong", []], name);
      assert.match(said.at(-1), why);
      assert.doesNotMatch(said.at(-1), /typed-wrong|good/);
    }
  }
});

test("with none saved before, none is said to be kept", async () => {
  globalThis.fetch = offline;
  await (await field(KEYS.DeepL)).put("first");
  assert.match(said[0], /could not be reached/);
  assert.doesNotMatch(said[0], /kept/);
  assert.equal(saved.size, 0);
});

test("a good key is saved, also when its limit is reached, which is said", async () => {
  globalThis.fetch = usage(3);
  await (await field(KEYS.DeepL)).put("good");
  assert.deepEqual([saved.get(KEYS.DeepL), said, marked], ["good", [], [KEYS.DeepL]]);
  globalThis.fetch = answers(456, {});
  await (await field(KEYS.DeepL)).put("full");
  assert.equal(saved.get(KEYS.DeepL), "full");
  assert.match(said[0], /^This key is saved, but its limit at DeepL is reached/);
});

test("emptying the field takes the key out, without asking the service", async () => {
  globalThis.fetch = () => assert.fail("asked");
  for (const key of Object.values(KEYS)) {
    saved.set(key, "good");
    await (await field(key)).put("");
    assert.equal(saved.has(key), false);
  }
  assert.deepEqual(said, []);
});

test("a slow answer does not save a key taken out meanwhile", async () => {
  let answer;
  globalThis.fetch = () => new Promise((resolve) => (answer = resolve));
  const { put } = await field(KEYS.DeepL);
  const slow = put("good");
  await put("");
  answer(await usage(3)());
  await slow;
  assert.deepEqual([saved.size, said], [0, []]);
});

test("the other settings are saved as they are, empty ones too", async () => {
  globalThis.fetch = () => assert.fail("asked");
  await (await field("mcp-port", "text")).put("");
  await (await field("openai-api-key")).put("x");
  const { elt, change } = await field("mcp-enabled", "checkbox");
  elt.checked = true;
  await change();
  assert.deepEqual(Object.fromEntries(saved), { "mcp-port": "", "openai-api-key": "x", "mcp-enabled": true });
  assert.deepEqual([marked, said], [["mcp-port", "openai-api-key", "mcp-enabled"], []]);
});
