// An open table is told once of what changed in Zotero, and only of what it does not show.
//   node --test "src/Core/test/tablechanges.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const stubs = {
  AiLibrary: "export default { isRecord: (item) => Boolean(item.record) };",
  Data: `export default {
    collectionitems: (id) => (collections[id] ?? []).map((i) => Zotero.Items.get(i)).filter((i) => i && !i.deleted),
    format: async (item) => rowOf(item),
  };`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../TableChanges.ts", import.meta.url))],
  ...{ bundle: true, write: false, format: "esm", target: "es2022" },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\/(AiLibrary|Data)$/ }, ({ path }) => ({ path: path.slice(2), namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: TableChanges } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const pause = () => new Promise((r) => setTimeout(r, 460));
let items, observers, told;
globalThis.rowOf = (item) => ({ id: [{ text: item.id }], notes: item.notes ?? "" });
globalThis.Zotero = {
  Items: { get: (id) => items.get(Number(id)) ?? false },
  logError: (e) => assert.fail(e),
  Notifier: {
    registerObserver: (observer) => (observers.set("a", observer), "a"),
    unregisterObserver: (id) => observers.delete(id),
  },
};
const tell = (event, type, ids) => [...observers.values()].forEach((o) => o.notify(event, type, ids));
/** Papers 1 and 2 in the collection 7, 3 elsewhere; 10 is the PDF of 1, 11 its highlight. */
function start(tableid = "7") {
  const rows = [1, 2].map((id) => rowOf(items.get(id)));
  return TableChanges.watch(tableid, 1, rows, () => told++);
}
beforeEach(() => {
  told = 0;
  observers = new Map();
  globalThis.collections = { 7: [1, 2] };
  items = new Map([1, 2, 3].map((id) => [id, { id, libraryID: 1 }]));
  items.set(10, { id: 10, libraryID: 1, parentItemID: 1 });
  items.set(11, { id: 11, libraryID: 1, parentItemID: 10 });
});

test("a highlight added to a paper is told, once, then nothing listens any more", async () => {
  start();
  items.get(1).notes = "a highlight";
  tell("add", "item", [11]);
  tell("modify", "item", [10]);
  await pause();
  assert.deepEqual([told, observers.size], [1, 0]);
});

test("a PDF only opened, or a paper elsewhere, is not told", async () => {
  start();
  tell("modify", "item", [10]);
  items.get(3).notes = "new";
  tell("modify", "item", [3]);
  tell("redraw", "item", [1]);
  await pause();
  assert.deepEqual([told, observers.size], [0, 1]);
});

test("a highlight erased is told, though Zotero no longer knows whose it was", async () => {
  items.get(1).notes = "a highlight";
  start();
  items.get(1).notes = "";
  items.delete(11);
  tell("delete", "item", [11]);
  await pause();
  assert.equal(told, 1);
});

test("papers added to the collection, or put in the trash, are told", async () => {
  start();
  collections[7].push(3);
  tell("add", "collection-item", ["7-3"]);
  await pause();
  assert.equal(told, 1);
  collections[7].pop();
  start();
  items.get(2).deleted = true;
  tell("trash", "item", [2]);
  await pause();
  assert.equal(told, 2);
});

test("in a table of the whole library, a new paper is told, not a record of Ze-Notes AI nor another library's", async () => {
  start("library-1");
  items.set(4, { id: 4, libraryID: 1, record: true });
  items.set(5, { id: 5, libraryID: 2 });
  tell("add", "item", [4, 5]);
  await pause();
  assert.equal(told, 0);
  items.set(6, { id: 6, libraryID: 1 });
  tell("add", "item", [6]);
  await pause();
  assert.equal(told, 1);
});

test("nothing is told once the table is closed", async () => {
  const stop = start();
  items.get(1).notes = "a highlight";
  tell("modify", "item", [1]);
  stop();
  await pause();
  assert.deepEqual([told, observers.size], [0, 0]);
});
