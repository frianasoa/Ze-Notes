// The columns of a table for which nothing was chosen, and those of one that has a choice.
//   node --test "src/Core/test/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let stored;
let read;
globalThis.stand = {
  prefs: {
    get: async (id, key, otherwise = null) => stored[key] ?? otherwise,
    set: async (id, key, value) => void (stored[key] = value),
  },
  data: { items: async ({ collection }) => (read.push(collection.id), [row({ key: [HIGHLIGHT] })]) },
};
const stubs = {
  "./TablePrefs": "export default stand.prefs;",
  "./Data": "export default stand.data;",
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Columns.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }));
      },
    },
  ],
});
const { default: Columns } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64")
);

const HIDDEN = ["id", "itemid", "itemtype", "key", "zpaths", "NoTags", "date", "bookTitle", "publisher"];
const HIGHLIGHT = { type: "annotation", text: "Mine" };
const own = (text) => [{ type: "native-field", text }];
const row = (more = {}) => ({
  id: own(1),
  itemtype: "book",
  key: own("ABCD2345"),
  date: own("2021"),
  zpaths: [{ type: "file", key: "BCDE2345" }],
  NoTags: "true",
  Method: [HIGHLIGHT],
  ...more,
});

beforeEach(() => {
  stored = {};
  read = [];
});

test("with nothing chosen, Zotero's own fields are hidden, not the themes; source, title and journal come first", async () => {
  Columns.remember("1", [row()]);
  assert.deepEqual(await Columns.hidden("1"), HIDDEN);
  assert.deepEqual(await Columns.order("1"), ["source", "title", "journal"]);
});

test("a column that holds notes or highlights is not hidden for its name", async () => {
  const mine = {
    date: [...own("2021"), HIGHLIGHT],
    key: [...own("A"), { type: "note", text: "Mine" }],
    itemtype: [...own("book"), { type: "note", text: "Mine" }],
  };
  Columns.remember("2", [row(), row(mine)]);
  assert.deepEqual(
    await Columns.hidden("2"),
    HIDDEN.filter((column) => !Object.keys(mine).includes(column)),
  );
});

test("a stored choice is given as it is, an empty one too; a damaged one hides nothing", async () => {
  Columns.remember("3", [row()]);
  for (const [value, wanted] of [
    ["[]", []],
    ['["Method"]', ["Method"]],
    ["{}", []],
  ]) {
    stored = { "hide-key": value };
    assert.deepEqual(await Columns.hidden("3"), wanted);
    assert.deepEqual(await Columns.order("3"), []);
    stored = { "column-sort-key": value };
    assert.deepEqual(await Columns.order("3"), wanted);
  }
});

test("each table has its own, and one asked for before it was opened is read once", async () => {
  Columns.remember("4", [row()]);
  for (let i = 0; i < 2; i++) assert.equal((await Columns.hidden("55")).includes("key"), false);
  assert.equal((await Columns.hidden("4")).includes("key"), true);
  assert.deepEqual(await Columns.hidden("library-1"), HIDDEN);
  assert.deepEqual(read, [55]);
});

test("once shown, a table keeps its order: a column added goes at the end, wherever its paper is", async () => {
  const before = await Columns.settle("5", [row(), row({ Limits: [HIGHLIGHT] })]);
  assert.deepEqual(
    [before.slice(0, 3), before.slice(-2)],
    [
      ["source", "title", "journal"],
      ["Method", "Limits"],
    ],
  );
  assert.deepEqual(JSON.parse(stored["column-sort-key"]), before);
  const { Method, ...first } = row();
  const added = await Columns.settle("5", [{ ...first, Findings: Method, Limits: Method, Method }, row()]);
  assert.deepEqual(added, [...before, "Findings"]);
});

test("the order chosen stays, a damaged one too", async () => {
  stored = { "column-sort-key": '["Method","source"]' };
  assert.deepEqual((await Columns.settle("6", [row()])).slice(0, 3), ["Method", "source", "id"]);
  for (const damaged of ["{}", '["title"', '[{"value":"Method"}]']) {
    stored = { "column-sort-key": damaged };
    await Columns.settle("6", [row()]);
    assert.equal(stored["column-sort-key"], damaged);
  }
});
