// A table's page opens whatever is stored for the table.
//   node --test "src/Core/test/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

let stored;
let drawn;
globalThis.stand = {
  prefs: { get: async (id, key, otherwise = null) => stored[key] ?? otherwise },
  root: { createRoot: () => ({ render: (element) => void (drawn = element.props.children.props) }) },
};
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
globalThis.Zotero = {
  log() {},
  logError() {},
  // As Zotero's own: nothing comes first
  localeCompare: (a, b) => (!a || !b ? Number(!!a) - Number(!!b) : collator.compare(a, b)),
};

const stubs = {
  "react-dom/client": "export default stand.root;",
  "./Table": "export default () => null;",
  "./TablePrefs": "export default stand.prefs;",
  "../Core/ZPrefs": "export default { get: (key, otherwise) => otherwise };",
  "../Core/Namespaces": "export default { hidden: async () => [] };",
  "../Core/Sections": "export default { of: async () => null };",
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../../Components/Notes.tsx", import.meta.url))],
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
const { default: Notes } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64")
);

const LISTS = {
  "column-sort-key": "sortkeys",
  "hide-key": "hidekeys",
  "row-hide-key": "rowhidekeys",
};
const newPage = () => {
  const heard = {};
  const document = { body: { style: {} }, getElementById: () => ({}) };
  return { document, heard, addEventListener: (type, act, capture) => void (heard[type] = [act, capture]) };
};
const page = newPage();
const data = [{ title: [{ text: "B" }] }, { title: [{ text: "A" }] }];
const open = async () => {
  const { window, document } = globalThis;
  try {
    await Notes.show(page, data, "7", "Thesis", "1");
  } finally {
    Object.assign(globalThis, { window, document });
  }
};

beforeEach(() => {
  stored = {};
  drawn = null;
});

test("what is stored is given to the table", async () => {
  stored = Object.fromEntries(Object.keys(LISTS).map((key) => [key, JSON.stringify([key])]));
  stored["table-sort-key"] = '[{"value":"title","reversed":false}]';
  await open();
  // The order is completed with the columns of the table
  assert.deepEqual(drawn.sortkeys, ["column-sort-key", "title"]);
  for (const key of ["hide-key", "row-hide-key"]) assert.deepEqual(drawn[LISTS[key]], [key]);
  assert.deepEqual(
    drawn.data.map((row) => row.title[0].text),
    ["A", "B"],
  );
});

for (const damaged of ['["title"', "{}", "null", "3"]) {
  test(`the table opens with ${damaged} stored, and leaves it there`, async () => {
    for (const key of [...Object.keys(LISTS), "table-sort-key"]) {
      stored = { [key]: damaged };
      drawn = null;
      await open();
      assert.equal(drawn?.data.length, 2, key);
      if (LISTS[key]) assert.deepEqual(drawn[LISTS[key]], []);
      assert.equal(stored[key], damaged);
    }
  });
}

const sorted = (texts, reversed = false) =>
  Notes.sortdata(
    texts.map((text, i) => ({ i, title: [{ text }] })),
    [{ value: "title", reversed }],
  );
const textsOf = (rows) => rows.map((row) => row.title[0].text);

test("a table is sorted as Zotero sorts, not by the signs' numbers", () => {
  const titles = ["Zebra", "\u00c9cole", "apple", "<i>Homo</i> sapiens", "Study 10", "", "Study 9"];
  const right = ["", "apple", "\u00c9cole", "<i>Homo</i> sapiens", "Study 9", "Study 10", "Zebra"];
  assert.deepEqual(textsOf(sorted(titles)), right);
  assert.deepEqual(textsOf(sorted(titles, true)), [...right].reverse());
  assert.deepEqual(textsOf(sorted([10, 9, 100])), [9, 10, 100]);
});

test("equal ones keep their order, then the next column decides; one without the column comes first", () => {
  assert.deepEqual(
    sorted(["b", "a", "B", "A"]).map(({ i }) => i),
    [1, 3, 0, 2],
  );
  const rows = [
    { title: [{ text: "same" }], date: [{ text: "2021" }] },
    { title: [{ text: "Same" }], date: [{ text: "2019" }] },
    { date: [{ text: "2030" }] },
  ];
  const keys = [{ value: "title" }, { value: "date" }];
  assert.deepEqual(
    Notes.sortdata(rows, keys).map((row) => row.date[0].text),
    ["2030", "2019", "2021"],
  );
});

test("the table being used is the one the exports find, also once the last one opened is closed", async () => {
  const { window, document } = globalThis;
  const [first, second] = [newPage(), newPage()];
  try {
    for (const win of [first, second]) await Notes.show(win, data, "7", "Thesis", "1");
    assert.equal(globalThis.window, second);
    for (const type of ["pointerdown", "contextmenu", "keydown"]) {
      for (const win of [first, second]) {
        const [act, capture] = win.heard[type];
        assert.equal(capture, true);
        act();
        assert.equal(globalThis.window, win);
        assert.equal(globalThis.document, win.document);
      }
    }
    assert.equal(drawn.win, second);
  } finally {
    Object.assign(globalThis, { window, document });
  }
});
