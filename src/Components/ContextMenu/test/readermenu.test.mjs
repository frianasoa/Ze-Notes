// The entries on a highlight in the reader: as the settings are when the menu opens; what fails is told, and an answer
// that cannot be saved in the comment is not lost.
//   node --test "src/Components/ContextMenu/test/*.test.mjs"
// The menu's own code, with the real settings, keys, comments and notes; Zotero, its database and the services are stood
// in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const MINE = 1;
const PREFIX = "custom-ai-settings/";
const settings = new Map();
const saved = new Map();
const items = new Map();
let said;
let copied;
let asked;
let answer;
let refused;
let listeners;

/** The table of the settings, as Ze Notes asks for it. */
globalThis.__query = async (sql, [key, value]) => {
  await new Promise((r) => setTimeout(r, 1));
  if (sql.startsWith("INSERT")) return void saved.set(key, value);
  if (sql.startsWith("DELETE")) return void saved.delete(key);
  const rows = [...saved].map(([key, value]) => ({ key, value }));
  return rows.filter((row) => (sql.includes("LIKE") ? row.key.includes(key.slice(1, -1)) : row.key === key));
};

/** An item. Those of the types in `refused` cannot be saved. */
class Item {
  constructor(type, fields = {}) {
    Object.assign(this, { itemType: type, libraryID: MINE, editable: true }, fields);
  }
  isEditable = () => this.editable;
  setNote = (html) => void (this.html = html);
  async saveTx() {
    await new Promise((r) => setTimeout(r, 1));
    if (refused.includes(this.itemType)) throw new Error("The disk is full.");
    this.id ??= 100 + items.size;
    this.comment = this.annotationComment;
    items.set(this.id, this);
  }
}

// The library that cleans a comment asks for modules of node.
globalThis.require = createRequire(import.meta.url);
globalThis.fetch = async (url, options) => {
  asked.push([new URL(url).host, options?.body ?? ""]);
  return answer(url);
};
globalThis.Zotero = {
  Item,
  Prefs: { get: (key) => settings.get(key), set: (key, value) => void settings.set(key, value) },
  DB: { valueQueryAsync: async (_, [id]) => items.get(id).comment ?? false },
  Items: { get: (id) => items.get(id) ?? false },
  Collections: { get: () => false },
  Libraries: { userLibraryID: MINE, get: () => ({ name: "My Library" }) },
  Reader: { registerEventListener: (type, handler, pluginID) => void listeners.push({ type, handler, pluginID }) },
  Translate: {
    SandboxManager: class {
      sandbox = {};
      eval = (code) => void new Function(code).call(this);
    },
  },
  Utilities: {
    text2html: (text) => `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br/>")}</p>`,
    Internal: { copyTextToClipboard: (text) => void copied.push(text) },
  },
  getMainWindow: () => ({ alert: (text) => void said.push(text), confirm: (text) => (said.push(text), true) }),
  log: () => {},
  logError: () => {},
};

const stubs = {
  Database: "export default { DB: { queryAsync: (...query) => globalThis.__query(...query) } };",
  // Only for the menus of a table
  other: "module.exports = new Proxy({}, { get: () => undefined });",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as ReaderMenu } from "./ReaderMenu";
      export { default as CustomAI } from "../../Core/Ai/CustomAI";
      export { default as ZPrefs } from "../../Core/ZPrefs";`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /\/Database$/ }, () => ({ path: "Database", namespace: "stub" }));
        b.onResolve({ filter: /^react|\/(NoteActions|PromptFormat|Reload)$/ }, () => ({
          path: "other",
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { ReaderMenu, CustomAI, ZPrefs } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const GOOGLE = "Translate with Google (English)";
const gives =
  (body, status = 200) =>
  async () =>
    new Response(JSON.stringify(body), { status });
const settle = () => new Promise((r) => setTimeout(r, 150));

/** A highlight, in Zotero. */
function highlight(key, fields = {}) {
  const item = new Item("annotation", {
    key,
    annotationType: "highlight",
    annotationText: `Text of ${key}`,
    ...fields,
  });
  item.id = items.size + 1;
  item.comment = item.annotationComment;
  items.set(item.id, item);
  return item;
}
/** The entries of a highlight's menu, opened as Zotero does: what is added later is refused. */
function open(annotation) {
  const entries = [];
  let finished = false;
  const append = (...menus) => {
    if (finished) throw new Error("Append must be called directly and synchronously in the event");
    entries.push(...menus);
  };
  const event = {
    reader: { _item: { getAnnotations: () => [annotation] } },
    params: { ids: [annotation.key] },
    append,
  };
  for (const { type, handler } of listeners) if (type === "createAnnotationContextMenu") handler(event);
  finished = true;
  return entries;
}
const labels = (annotation) => open(annotation).map(({ label }) => label);
async function choose(entries, label) {
  entries.find((entry) => entry.label === label).onCommand();
  await settle();
}
/** Saves a Custom AI as the settings do. */
async function save(name, use) {
  ZPrefs.set("custom-ai-options", '{"method": "POST", "body": {"data": "${data}"}}');
  ZPrefs.set("custom-ai-format", "(data) => [data.text]");
  const url = ZPrefs.get("custom-ai-url");
  ZPrefs.set("custom-ai-url", "https://custom.invalid/");
  const done = CustomAI.savesettings(name);
  ZPrefs.set("custom-ai-url", url);
  await done;
  if (use) await CustomAI.setuse(PREFIX + name, true);
  await settle();
}

beforeEach(async () => {
  for (const kept of [settings, saved, items]) kept.clear();
  [said, copied, asked, refused, listeners] = [[], [], [], [], []];
  answer = async () => assert.fail("nothing should be asked");
  await ReaderMenu.init();
});

test("a Custom AI saved, ticked, renamed or deleted is so in the next menu", async () => {
  const one = highlight("ONE");
  assert.deepEqual(labels(one), [GOOGLE]);
  await save("Summary", false);
  assert.deepEqual(labels(one), [GOOGLE]);
  await CustomAI.setuse(PREFIX + "Summary", true);
  await settle();
  assert.deepEqual(labels(one), [GOOGLE, "Summary"]);
  await save("Brief", true);
  await CustomAI.deletesetting(PREFIX + "Summary");
  await settle();
  assert.deepEqual(labels(one), [GOOGLE, "Brief"]);
  await CustomAI.setuse(PREFIX + "Brief", false);
  await settle();
  assert.deepEqual(labels(one), [GOOGLE]);
});

test("a key, a language and an address changed are so in the next menu, without any request", async () => {
  const one = highlight("ONE");
  ZPrefs.set("translation-language", "fr");
  await ZPrefs.setb("deepl-api-key", "invented");
  await ZPrefs.setb("openai-api-key", "invented");
  ZPrefs.set("custom-ai-url", "https://custom.invalid/");
  const french = ["Translate with Google (French)", "Translate with DeepL (French)", "Open AI", "Custom AI [default]"];
  assert.deepEqual(labels(one), french);
  // As the settings save a key that was emptied
  await ZPrefs.setb("openai-api-key", "");
  await ZPrefs.setb("deepl-api-key", "");
  ZPrefs.set("custom-ai-url", "");
  assert.deepEqual(labels(one), french.slice(0, 1));
  assert.deepEqual(asked, []);
});

test("each entry says that it is not greyed, for Zotero 11", async () => {
  await ZPrefs.setb("deepl-api-key", "invented");
  await ZPrefs.setb("openai-api-key", "invented");
  ZPrefs.set("custom-ai-url", "https://custom.invalid/");
  await save("Summary", true);
  const entries = open(highlight("ONE"));
  assert.equal(entries.length, 5);
  for (const { label, disabled, groups } of entries) assert.deepEqual([disabled, groups], [false, undefined], label);
});

test("a slow OpenAI holds up neither the start nor the other entries", async () => {
  await ZPrefs.setb("openai-api-key", "invented");
  await save("Summary", true);
  answer = () => new Promise(() => {});
  listeners = [];
  assert.equal(await Promise.race([ReaderMenu.init().then(() => "started"), settle()]), "started");
  assert.deepEqual(labels(highlight("ONE")), [GOOGLE, "Open AI", "Summary"]);
});

test("Zotero can take the entries away with the plugin", () => {
  assert.deepEqual(
    listeners.map(({ pluginID }) => pluginID),
    ["zenotes@alefa.net"],
  );
});

test("each answer goes to the highlight its menu was opened on", async () => {
  await save("Summary", true);
  const [one, two] = [highlight("ONE"), highlight("TWO", { annotationComment: "Mine" })];
  // Both open before either is used, as in two tabs
  const [first, second] = [open(one), open(two)];
  answer = gives({ text: "Yes." });
  await choose(first, "Summary");
  await choose(second, "Summary");
  assert.deepEqual([one.comment, two.comment], ["[[Summary]]\nYes.", "Mine\n\n[[Summary]]\nYes."]);
  assert.deepEqual(
    asked.map(([, body]) => /Text of \w+/.exec(body)[0]),
    ["Text of ONE", "Text of TWO"],
  );
  assert.deepEqual(said, []);
});

test("two answers at once are both in the comment", async () => {
  await save("Summary", true);
  const one = highlight("ONE");
  answer = async (url) => gives(url.includes("custom") ? { text: "Yes." } : [[["Oui."]]])();
  open(one).forEach((entry) => entry.onCommand());
  await settle();
  assert.deepEqual(one.comment.split("\n\n").sort(), ["[[Summary]]\nYes.", "[[Translation]]\nOui."]);
});

test("a service that fails is named, without its key, and nothing is written", async () => {
  const keys = ["google-translate-api-key", "deepl-api-key", "openai-api-key", "custom-ai-api-key"];
  for (const key of keys) await ZPrefs.setb(key, "invented-key");
  await save("Summary", true);
  ZPrefs.set("custom-ai-url", "https://custom.invalid/");
  const one = highlight("ONE");
  answer = gives({ error: { message: "Wrong key: invented-key" } }, 400);
  for (const { label } of open(one)) await choose(open(one), label);
  assert.deepEqual(
    said,
    ["Google Translate", "DeepL", "OpenAI", "Custom AI", "Summary"].map(
      (service) => `${service} gave no answer:\n\nWrong key: (key hidden)`,
    ),
  );
  assert.equal(one.comment, undefined);
});

test("a service that cannot be reached, or answers nothing, is told", async () => {
  await save("Summary", true);
  const one = highlight("ONE");
  answer = async () => {
    throw new TypeError("NetworkError when attempting to fetch resource.");
  };
  await choose(open(one), GOOGLE);
  answer = gives({ text: "" });
  await choose(open(one), "Summary");
  assert.deepEqual(said, [
    "Google Translate could not be reached. Check the connection, then try again.",
    "Summary gave no answer, and no reason.",
  ]);
  assert.equal(one.comment, undefined);
});

test("a reply that holds no translation is told once, and not written in the comment", async () => {
  await ZPrefs.setb("deepl-api-key", "invented-key");
  const one = highlight("ONE", { annotationComment: "Mine" });
  answer = gives({ message: "Something went wrong" });
  for (const label of [GOOGLE, "Translate with DeepL (English)"]) await choose(open(one), label);
  assert.deepEqual(
    said,
    ["Google Translate", "DeepL"].map((service) => `${service} gave no answer:\n\nThe reply holds no translation.`),
  );
  assert.equal(one.comment, "Mine");
});

test("an answer that cannot be saved in the comment is kept as a note", async () => {
  await save("Summary", true);
  const one = highlight("ONE", { annotationComment: "Mine" });
  refused = ["annotation"];
  answer = gives({ text: "a < b\nYes." });
  await choose(open(one), "Summary");
  const notes = [...items.values()].filter(({ itemType }) => itemType === "note");
  assert.deepEqual(
    notes.map(({ html, libraryID }) => [html, libraryID]),
    [["<p>[[Summary]]<br/>a &lt; b<br/>Yes.</p>", MINE]],
  );
  assert.deepEqual(said, [
    "The answer could not be saved where it belongs. It is kept as a note by itself in “My Library”.\n\nThe disk is full.",
  ]);
  assert.deepEqual([one.annotationComment, copied], ["Mine", []]);
});

test("when nothing can be saved, the answer can be copied as it was", async () => {
  await save("Summary", true);
  refused = ["annotation", "note"];
  answer = gives({ text: "a < b\nYes." });
  await choose(open(highlight("ONE")), "Summary");
  assert.deepEqual(said, [
    "The answer could not be saved in Zotero. Copy it, to paste it somewhere else?\n\nThe disk is full.",
  ]);
  assert.deepEqual(copied, ["[[Summary]]\na < b\nYes."]);
});

test("nothing is asked on a highlight that cannot be changed", async () => {
  await choose(open(highlight("ONE", { editable: false })), GOOGLE);
  assert.deepEqual(asked, []);
  assert.deepEqual(said, [
    "This highlight cannot be changed in Zotero, so an answer could not be saved in its comment. Nothing was asked.",
  ]);
});
