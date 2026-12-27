// When the saved Custom AI cannot be read, only their entries are missing from the menus.
//   node --test src/Components/MenuItems/test/customai.test.mjs
// The menus' own code with the real CustomAI.ts and Prefs.ts; the database, Zotero and the other entries are stood in for.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const stubs = {
  ZPrefs: "export default { get: (_, d = '') => d, haskey: (key) => key === 'openai-api-key' };",
  Crypto: "export default { decrypt: (saved) => saved };",
  Database: "export default { DB: { queryAsync: (...query) => globalThis.__query(...query) } };",
  OpenAI: "export default {};",
  TranslationMenu: "export default { insert: (context) => (context.MenuItems.main.translation = {}) };",
  AiMenu: "export default { insertcellprompts: (context) => (context.MenuItems.main.claude = {}) };",
  // Icons, actions and what is only imported
  other: "module.exports = new Proxy({}, { get: () => undefined });",
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as ReaderMenu } from "../ContextMenu/ReaderMenu";
      export { default as CellMenu } from "./CellMenu";
      export { default as CustomAiMenu } from "./CustomAiMenu";`,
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
        b.onResolve({ filter: /\/(ZPrefs|Crypto|Database|OpenAI|TranslationMenu|AiMenu)$/ }, ({ path }) => ({
          path: path.split("/").at(-1),
          namespace: "stub",
        }));
        b.onResolve({ filter: /^react|^crypto$|\/(Actions|AiPrompt|AiNotes|Comments|Request|Google|DeepL)$/ }, () => ({
          path: "other",
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { ReaderMenu, CellMenu, CustomAiMenu } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const SECRET = "invented-key";
const SAVED = [
  { key: "custom-ai-settings/One", value: JSON.stringify({ name: "One", apikey: SECRET, use: true }) },
  { key: "custom-ai-settings/Damaged", value: `{"apikey":"${SECRET}` },
];
let failing;
let logged;
let listener;
globalThis.__query = async (sql, params) => {
  // As Zotero words it
  if (failing) throw new Error(`database is locked [QUERY: ${sql}] [PARAMS: ${params}]`);
  return SAVED;
};
globalThis.Zotero = {
  log: (text) => void logged.push(String(text)),
  Reader: { registerEventListener: (_, on) => (listener = on) },
};
beforeEach(() => {
  [failing, logged, listener] = [false, [], undefined];
});

/** The labels offered on a highlight in the reader. */
async function reader() {
  await ReaderMenu.init();
  const labels = [];
  const highlight = { key: "ABCD2345", annotationType: "highlight" };
  const append = (...menus) => void labels.push(...menus.map((menu) => menu.label));
  listener({ reader: { _item: { getAnnotations: () => [highlight] } }, params: { ids: ["ABCD2345"] }, append });
  return labels;
}
/** The entries of a table's menu. */
async function table(show) {
  const context = { MenuItems: { main: {}, resetkeys: [], icons: {} } };
  const target = { dataset: { itemtype: "note" }, closest: () => null };
  show(context, { currentTarget: target });
  await new Promise((resolve) => setTimeout(resolve));
  return Object.keys(context.MenuItems.main);
}
const cell = () => table((context, event) => CellMenu.show(context, { itemtype: "note" }, event));
const part = () =>
  table((context, event) => CustomAiMenu.show(context, event, [{ key: "customainote", label: "Note" }]));

test("the reader's menu keeps its other entries", async () => {
  const others = ["Translate with Google (English)", "Open AI"];
  assert.deepEqual(await reader(), [...others, "One"]);
  failing = true;
  assert.deepEqual(await reader(), others);
  assert.equal(logged.length, 1);
});

test("a cell's menu keeps its other entries", async () => {
  const others = ["translation", "exportas", "claude"];
  assert.deepEqual(await cell(), [...others, "aidatasettings", "sepai", "customai00", "sepcustomai"]);
  failing = true;
  assert.deepEqual(await cell(), others);
  assert.equal(logged.length, 1);
});

test("the menu of a note or a highlight opens without them", async () => {
  assert.deepEqual(await part(), ["aidatasettings", "sepai", "customai00"]);
  failing = true;
  assert.deepEqual(await part(), []);
  assert.equal(logged.length, 1);
});

test("the log says what failed, and nothing of what is saved", async () => {
  failing = true;
  await reader();
  assert.match(logged[0], /^Ze-Notes: the saved Custom AI could not be read for a menu: Error: database is locked/);
  assert.doesNotMatch(logged[0], new RegExp(`${SECRET}|One`));
});
