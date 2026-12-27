// Each table keeps its settings under its own ID, also when another one is loading at the same moment.
//   node --test src/Core/test/
// The page's own script (notes.xhtml) is run here, with Zotero's items stood in for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  "./AiLibrary": `export default { collection: () => null, holds: () => false };`,
  // As slow as the item says.
  "./Format": `export default { date: () => "", source: () => "", zpaths: () => [],
    tagged: (item) => new Promise((done) => setTimeout(done, item.id, {})) };`,
  "./Utils": `export default { toxhtml: (text) => text };`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Data.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: Data } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const item = (id) => ({ id, getID: () => id, getField: () => "" });
const folder = (id, items, children = []) => ({ id, getChildItems: () => items, getChildCollections: () => children });
const folders = new Map([
  [7, folder(7, [item(30)], [8])],
  [8, folder(8, [])],
  [9, folder(9, [item(1)])],
]);
globalThis.Zotero = {
  Collections: { get: (id) => folders.get(id), getByLibrary: () => [folders.get(9)] },
  Items: { getAll: async () => [], getAsync: async () => [] },
  Libraries: { get: () => ({ waitForDataLoad: async () => {} }) },
  Prefs: { get: () => undefined },
  Groups: { getLibraryIDFromGroupID: (id) => (id === 55 ? 4 : false) },
  ItemTypes: { getName: () => "book" },
};

/** What `Page.data` gives for the three kinds of table. */
const collection = (id) => ({ collection: { id }, group: {}, library: { id: 1, name: "" }, title: `C${id}` });
const group = (id) => ({ collection: {}, group: { id }, library: { id: 4, name: "" }, title: "Group" });
const library = { collection: {}, group: {}, library: { id: 1, name: "My Library" }, title: "My Library" };

const page = readFileSync(new URL("../../../app/chrome/content/xhtml/notes.xhtml", import.meta.url), "utf-8");
const script = /<script>([^]*?)<\/script>/.exec(page)[1];

/** Loads the pages at the same moment, and gives the ID each table got, by title. */
async function open(...infos) {
  const shown = [];
  const Engine = {
    Core: { Data },
    Components: {
      FindBar: { init() {} },
      Notes: { show: (win, data, id, title) => shown.push([win.name, title, id]) },
    },
  };
  const loads = infos.map((info) => {
    let listener;
    const win = { name: info.title, document: {}, addEventListener: (_, fn) => (listener = fn) };
    const window = {
      frameElement: { contentWindow: win, dataset: { info: JSON.stringify(info) } },
      parent: { Zotero: { AppBase: { Engine, Config: { name: "Ze-Notes" } } } },
    };
    new Function("window", "document", script)(window, { getElementById: () => ({}) });
    return () => {
      const event = { currentTarget: win };
      listener(event);
      // As a browser does once the listener is done
      event.currentTarget = null;
    };
  });
  for (const load of loads) load();
  await new Promise((done) => setTimeout(done, 80));
  assert.ok(shown.every(([win, title]) => win === title));
  return Object.fromEntries(shown.map(([, title, id]) => [title, id]));
}

test("two tables loading at once each get their own ID, the slower one too", async () => {
  assert.deepEqual(await open(collection(7), collection(9)), { C7: 7, C9: 9 });
  assert.deepEqual(await open(collection(7), library, group(55)), {
    C7: 7,
    "My Library": "library-1",
    Group: "group-4",
  });
});

test("the IDs are those the settings are stored under already", () => {
  assert.strictEqual(Data.idOf(collection(7)), 7);
  assert.equal(Data.idOf(group(55)), "group-4");
  assert.equal(Data.idOf(library), "library-1");
  // Nothing that can be opened: not another table's
  assert.equal(Data.idOf(group(56)), "");
});
