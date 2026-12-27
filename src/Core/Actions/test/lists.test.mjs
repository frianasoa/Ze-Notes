// The lists of a table (hidden columns, hidden rows, order of the columns): damaged ones, and two changes at once.
//   node --test src/Core/Actions/test/
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let db;
let said;
let yes;
let reloads;
let refusal;

globalThis.__reload = () => void reloads++;
globalThis.__db = {
  async queryAsync(sql, values) {
    await new Promise((r) => setTimeout(r, 1));
    if (refusal && sql.startsWith(refusal)) throw new Error("The disk is full.");
    const query = db.prepare(sql);
    return sql.startsWith("SELECT") ? query.all(...values) : void query.run(...values);
  },
};
globalThis.Zotero = {
  getMainWindow: () => ({ confirm: (text) => (said.push(text), yes), alert: (text) => void said.push(text) }),
  logError: () => {},
};

const stubs = {
  "./Reload": `export default { reload: () => globalThis.__reload() };`,
  "./Database": `export default { DB: globalThis.__db };`,
  "./Data": `export default { items: async () => [] };`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Visibility.ts", import.meta.url))],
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
const { default: Visibility } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const ID = "5";
let pending;
const settled = () => pending;
const store = (key, value) => db.prepare("INSERT OR REPLACE INTO tableoptions VALUES (?, ?, ?)").run(ID, key, value);
const stored = (key) => db.prepare("SELECT value FROM tableoptions WHERE collectionid=? AND key=?").get(ID, key)?.value;

const hidecolumn = (column) => (pending = Visibility.hidecolumn({}, { collectionid: ID, column }));
const COLUMNS = { key: "hide-key", called: "hidden columns" };
const ROWS = { key: "row-hide-key", called: "hidden rows" };
const HIDDEN = ["id", "itemid", "itemtype", "key", "zpaths", "NoTags", "date", "bookTitle", "publisher"];
/** `alone` is what the action stores in place of a damaged list, `fresh` when nothing was chosen yet. */
const ACTIONS = {
  hidecolumn: {
    ...COLUMNS,
    act: () => hidecolumn("b"),
    good: '["a"]',
    changed: '["a","b"]',
    alone: '["b"]',
    fresh: [...HIDDEN, "b"],
  },
  showcolumn: {
    ...COLUMNS,
    act: () => (pending = Visibility.showcolumn({ label: "B", data: { column: "b" } }, { collectionid: ID })),
    good: '["a","b"]',
    changed: '["a"]',
    alone: "[]",
    fresh: HIDDEN,
  },
  hiderow: {
    ...ROWS,
    act: () => (pending = Visibility.hiderow({}, { collectionid: ID, itemid: "12" })),
    good: '["11"]',
    changed: '["11","12"]',
    alone: '["12"]',
    fresh: ["12"],
  },
  showrow: {
    ...ROWS,
    act: () => (pending = Visibility.showrow({ data: { itemid: 12 } }, { collectionid: ID })),
    good: '["11","12"]',
    changed: '["11"]',
    alone: "[]",
    fresh: [],
  },
  movecolumn: {
    key: "column-sort-key",
    called: "order of the columns",
    act: () => (pending = Visibility.movecolumn("a", "c", ID)),
    good: '["a","b","c"]',
    changed: '["c","a","b"]',
    alone: '["c"]',
    fresh: ["source", "title", "journal", "c"],
  },
};

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE tableoptions (collectionid TEXT, key TEXT, value TEXT, PRIMARY KEY (collectionid, key))");
  said = [];
  reloads = 0;
  yes = true;
  refusal = "";
});

test("a column dragged for the first time lands on the one it was dropped on, and the others stay", async () => {
  const shown = ["source", "title", "Untagged", "Method", "Findings", "Limits"];
  pending = Visibility.movecolumn("Findings", "Limits", ID, shown);
  await settled();
  // The journal is hidden: it keeps its place
  const order = ["source", "title", "journal", "Untagged", "Method", "Limits", "Findings"];
  assert.deepEqual(JSON.parse(stored("column-sort-key")), order);
  // Onto the next one seen, with a hidden one between them: after it
  pending = Visibility.movecolumn(
    "Untagged",
    "title",
    ID,
    order.filter((c) => c !== "journal"),
  );
  await settled();
  const after = ["source", "journal", "Untagged", "title", "Method", "Limits", "Findings"];
  assert.deepEqual(JSON.parse(stored("column-sort-key")), after);
});

for (const [name, { act, key, called, good, changed, alone, fresh }] of Object.entries(ACTIONS)) {
  test(`${name}: a good list, or none, is changed without a word`, async () => {
    store(key, good);
    act();
    await settled();
    assert.deepEqual([stored(key), reloads, said], [changed, 1, []]);
    db.exec("DELETE FROM tableoptions");
    act();
    await settled();
    assert.deepEqual([JSON.parse(stored(key)), reloads, said], [fresh, 2, []]);
  });

  test(`${name}: a damaged list is replaced only after a yes`, async () => {
    const question = `The ${called} stored for this table cannot be read.\n\nStart a new list? It replaces the old one.`;
    for (const damaged of ["", '["a"', "null", '{"a":1}', '"a"']) {
      store(key, damaged);
      said = [];
      reloads = 0;
      yes = false;
      act();
      await settled();
      assert.deepEqual([stored(key), reloads, said], [damaged, 0, [question]]);
      yes = true;
      act();
      await settled();
      assert.deepEqual([stored(key), reloads, said], [alone, 1, [question, question]]);
    }
  });

  test(`${name}: a failed read or save is told`, async () => {
    store(key, good);
    for (refusal of ["SELECT", "INSERT"]) {
      said = [];
      act();
      await settled();
      assert.deepEqual([reloads, said], [0, [`The ${called} could not be changed.\n\nThe disk is full.`]]);
    }
    assert.equal(stored(key), good);
  });
}

test("two changes one right after the other are both kept", async () => {
  store("hide-key", "[]");
  hidecolumn("a");
  hidecolumn("b");
  await settled();
  assert.deepEqual([stored("hide-key"), reloads], ['["a","b"]', 2]);
});

test("a change that fails does not hold up the next one", async () => {
  refusal = "SELECT";
  hidecolumn("a");
  await settled();
  refusal = "";
  hidecolumn("b");
  await settled();
  assert.deepEqual(JSON.parse(stored("hide-key")), [...HIDDEN, "b"]);
});

test("the first choice of columns keeps the order they were seen in, and a chosen order stays", async () => {
  hidecolumn("a");
  await settled();
  assert.equal(stored("column-sort-key"), '["source","title","journal"]');
  store("column-sort-key", '["title"]');
  db.exec("DELETE FROM tableoptions WHERE key='hide-key'");
  hidecolumn("a");
  await settled();
  assert.equal(stored("column-sort-key"), '["title"]');
});

test("a table with hidden columns chosen, but no order, is not put in another order", async () => {
  store("hide-key", '["a"]');
  hidecolumn("b");
  await settled();
  assert.equal(stored("column-sort-key"), undefined);
});

test("back to the default columns: only after a yes, and only when there is a choice", async () => {
  await Visibility.defaultcolumns(ID);
  assert.deepEqual([stored("hide-key"), said], [undefined, []]);
  const question = "Go back to the default columns?\n\nThis replaces your choice of hidden columns.";
  for (const choice of ["[]", '["a"]', "{}"]) {
    store("hide-key", choice);
    said = [];
    yes = false;
    await Visibility.defaultcolumns(ID);
    assert.deepEqual([stored("hide-key"), said], [choice, [question]]);
    yes = true;
    await Visibility.defaultcolumns(ID);
    assert.equal(stored("hide-key"), undefined);
  }
});
