// "Columns" and "Sort": what is changed is stored in the format it always had, and the table is loaded again when the
// window is closed, only if something was changed, and only once it is stored.
//   node --test src/Components/Dialog/test/arranging.test.mjs
// React draws for real, on a page made for the tests. The same is tried in Zotero by the trial job `arrange`.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { newPage } from "../../../Core/Ocr/test/page.mjs";

const pause = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** What is drawn takes longer on a busy computer. Then a moment more, for what should not come. */
async function until(test) {
  for (const end = Date.now() + 5000; !test() && Date.now() < end; ) await pause(2);
  await pause();
}
const last = (page) => void Object.assign(globalThis, { window: page, document: page.document });
last(newPage());
Object.defineProperty(newPage().root.constructor.prototype, "options", {
  get() {
    return this.all("option").map((e) => Object.assign(e, { value: String(e.attributes.value) }));
  },
});

let stored;
let said;
let yes;
let slow;
let refusal;
let hiddennamespaces;
globalThis.stand = {
  prefs: {
    get: async (id, key, otherwise = null) => stored[key] ?? otherwise,
    async set(id, key, value) {
      await slow;
      if (refusal) throw new Error(refusal);
      stored[key] = value;
    },
    remove: async (id, key) => void delete stored[key],
  },
  namespaces: {
    hidden: async () => hiddennamespaces,
    arrange: (columns, hidden) => columns.filter((c) => !hidden.some((name) => c.startsWith(`${name}:`))),
  },
};
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
globalThis.Zotero = {
  logError() {},
  getMainWindow: () => ({
    alert: (text) => void said.push(text),
    confirm: (text) => (said.push(text), yes),
  }),
  localeCompare: (a, b) => collator.compare(a, b),
};

const nothing = "export default {};";
const stubs = {
  "./TablePrefs": "export default stand.prefs;",
  "../TablePrefs": "export default stand.prefs;",
  "../../Core/TablePrefs": "export default stand.prefs;",
  "../../Core/Namespaces": "export default stand.namespaces;",
  "../Core/Namespaces": nothing,
  "../Core/Sections": nothing,
  "../Core/ZPrefs": nothing,
  "./Table": "export default () => null;",
  "./Data": "export default { items: async () => [] };",
  "./Reload": nothing,
  "../Exporter": nothing,
  "../Prefs": nothing,
  "./TableSettings": nothing,
  "./DataSettings": nothing,
  "../../Components/EventEmitter": "export const emitter = {};",
  "../../Components/Dialog/ExportSettingDialog": nothing,
  "../../Components/Dialog/DataSettingDialog": nothing,
  "./Chat.module.css": nothing,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      import React, { useState } from "react";
      import { createRoot } from "react-dom/client";
      import DataContext from "../DataContext";
      import Dialogs from "../../Core/Actions/Dialogs";
      export { sortedby } from "./sorting";
      export { default as Notes } from "../Notes";
      // As Table.tsx and Dialog.tsx do: what is in the dialog is there only while it is open.
      const Table = ({ win, ready }) => {
        const [dialog, setDialog] = useState({ isOpen: false });
        ready(dialog, setDialog);
        return <DataContext.Provider value={{ win }}>{dialog.isOpen ? dialog.children : null}</DataContext.Provider>;
      };
      export const draw = (win, ready) => createRoot(win.root).render(<Table win={win} ready={ready} />);
      export const show = (name, label, headers, callback, more) =>
        Dialogs[name]({ label, data: { headers, callback, ...more } }, { collectionid: "7" });`,
    resolveDir: fileURLToPath(new URL("..", import.meta.url)),
    loader: "tsx",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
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
const { draw, show, sortedby, Notes } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const HEADERS = ["id", "itemid", "title", "date", "source", "Method", "Findings"];

/** Opens one of the two windows on a table with these columns. */
async function open(name, label = "...", headers = HEADERS, more = {}) {
  const page = newPage();
  last(page);
  let dialog;
  let setDialog;
  draw(page, (now, set) => ([dialog, setDialog] = [now, set]));
  await until(() => setDialog);
  await show(name, label, headers, setDialog, more);
  const texts = () => page.root.textContent;
  await until(() => texts().includes("Close"));
  const buttons = () => page.root.all("button");
  const titled = (title) => buttons().filter((e) => e.attributes.title === title);
  const press = async (button) => {
    page.does("click", button);
    await pause();
  };
  return {
    page,
    texts,
    titled,
    press,
    title: () => dialog.title,
    button: (label) => buttons().find((e) => e.textContent === label),
    /** Those with words: an icon has only its title. */
    labels: () => buttons().flatMap((e) => (e.all("svg").length ? [] : [e.textContent])),
    selects: () => page.root.all("select"),
    // The \u00d7, Esc or a click beside the window: Table.tsx puts something else in its place
    leave: async () => {
      setDialog({ title: "", children: null, isOpen: false });
      await pause();
    },
    choose: async (select, value) => {
      select.value = value;
      page.does("change", select);
      await pause();
    },
  };
}
const columnswindow = (...more) => open("showcolumnsortdialog", ...more);
const sortwindow = (...more) => open("showtablesortdialog", ...more);
const list = (key) => JSON.parse(stored[key]);

beforeEach(() => {
  stored = { "hide-key": '["id","itemid","date"]', "column-sort-key": '["source","title"]' };
  said = [];
  yes = true;
  slow = null;
  refusal = "";
  hiddennamespaces = [];
});

// ---- Columns ----

/** The eye of a column. */
const eye = (window, column) => {
  const line = window.page.root.all("span").find((e) => e.textContent === column);
  return line.nextSibling.all("button")[0];
};

test("the window is called Columns, or says what to do when it opens by itself", async () => {
  assert.equal((await columnswindow("Columns ...")).title(), "Columns");
  assert.equal((await columnswindow("Hide unnecessary columns")).title(), "Hide unnecessary columns");
});

test("no Reload to press, and Hide all is apart from the others", async () => {
  const window = await columnswindow();
  assert.deepEqual(window.labels(), ["Hide all", "Show all", "Default columns", "Close"]);
  assert.equal(window.button("Hide all").style.marginRight, "auto");
  assert.ok(!window.button("Show all").style.marginRight);
});

for (const way of ["Close", "leave"]) {
  test(`a column hidden is applied when the window is closed (${way}), not before`, async () => {
    const window = await columnswindow();
    await window.press(eye(window, "Method"));
    assert.deepEqual(list("hide-key").sort(), ["Method", "date", "id", "itemid"]);
    assert.equal(window.page.reloads, 0);
    await (way === "Close" ? window.press(window.button("Close")) : window.leave());
    await until(() => window.page.reloads);
    assert.deepEqual([window.page.reloads, window.texts()], [1, ""]);
  });
}

test("the table waits for what is being stored", async () => {
  const window = await columnswindow();
  let finish;
  slow = new Promise((r) => (finish = r));
  await window.press(eye(window, "Method"));
  await window.leave();
  assert.deepEqual([window.page.reloads, stored["hide-key"]], [0, '["id","itemid","date"]']);
  finish();
  await until(() => window.page.reloads);
  assert.ok(list("hide-key").includes("Method"));
  assert.equal(window.page.reloads, 1);
});

test("closed without a change, the table stays as it is", async () => {
  const before = { ...stored };
  for (const act of [() => {}, (window) => window.press(window.button("Show all"))]) {
    yes = false;
    const window = await columnswindow();
    await act(window);
    await window.leave();
    assert.deepEqual([window.page.reloads, stored], [0, before]);
  }
});

test("moving, showing all and hiding all are applied too", async () => {
  for (const act of [
    (window) => window.press(window.titled("Move to end")[0]),
    (window) => window.press(window.button("Show all")),
    (window) => window.press(window.button("Hide all")),
    (window) => window.press(window.button("Default columns")),
  ]) {
    stored = { "hide-key": '["id"]', "column-sort-key": '["source","title"]' };
    const window = await columnswindow();
    await act(window);
    await window.leave();
    await until(() => window.page.reloads);
    assert.equal(window.page.reloads, 1);
  }
});

test("a change that cannot be stored is told, and the window shows what is stored", async () => {
  const window = await columnswindow();
  refusal = "The disk is full.";
  await window.press(eye(window, "Method"));
  assert.deepEqual(said, ["The columns could not be changed.\n\nThe disk is full."]);
  await until(() => eye(window, "Method").textContent === "Click to hide column");
  assert.equal(eye(window, "Method").textContent, "Click to hide column");
  await window.leave();
  assert.equal(window.page.reloads, 0);
});

test("opened by itself with the columns shown only, those hidden stay hidden", async () => {
  delete stored["hide-key"];
  const window = await columnswindow("Hide unnecessary columns", ["source", "title", "Method", "Findings"]);
  await window.press(eye(window, "Method"));
  for (const column of ["id", "itemid", "date", "Method"]) assert.ok(list("hide-key").includes(column), column);
});

/** As the table says it. */
const NAMED = { nameof: (column) => (column === "date" ? "Date" : column), twins: ["itemid"] };

test("readable names are shown, the columns' own are stored, and a hidden twin is left out but stays hidden", async () => {
  stored["column-sort-key"] = '["source","itemid","title"]';
  const window = await columnswindow("Columns ...", HEADERS, NAMED);
  const names = window.page.root.all("span").map((e) => e.textContent);
  assert.deepEqual([names.includes("Date"), names.includes("date"), names.includes("itemid")], [true, false, false]);
  await window.press(eye(window, "Date"));
  assert.deepEqual(list("hide-key").sort(), ["id", "itemid"]);
  assert.ok(list("column-sort-key").includes("date"));
});

test("a tag that no paper has any more is not in the window, and keeps being stored", async () => {
  stored = { "hide-key": '["id","Gone"]', "column-sort-key": '["source","Finding","title","Gone"]' };
  const window = await columnswindow("Columns ...", HEADERS, NAMED);
  const names = window.page.root.all("span").map((e) => e.textContent);
  assert.deepEqual([names.includes("Finding"), names.includes("Gone"), names.includes("title")], [false, false, true]);
  await window.press(eye(window, "Method"));
  assert.deepEqual(list("hide-key").sort(), ["Gone", "Method", "id"]);
  assert.deepEqual(list("column-sort-key").slice(-2), ["Finding", "Gone"]);
});

test("a twin that is shown can be hidden", async () => {
  stored["hide-key"] = "[]";
  const window = await columnswindow("Columns ...", HEADERS, NAMED);
  await window.press(eye(window, "itemid"));
  assert.deepEqual(list("hide-key"), ["itemid"]);
});

test("Hide all hides the twin too", async () => {
  const window = await columnswindow("Columns ...", HEADERS, NAMED);
  await window.press(window.button("Hide all"));
  assert.deepEqual(list("hide-key").sort(), [...HEADERS].sort());
});

// ---- Sort ----

const optionsof = (select) => select.options.map((e) => e.textContent);
/** The columns the window shows, with their order. */
const lines = (window) => {
  const chosen = window.selects().map((select) => select.options.find((e) => e.selected)?.value ?? "");
  return Array.from({ length: Math.floor(chosen.length / 2) }, (_, i) => `${chosen[2 * i]} ${chosen[2 * i + 1]}`);
};

/** Offered too, after the columns shown. */
const HIDDEN = ["date (not shown)", "id (not shown)", "itemid (not shown)"];

test("no sort: one line, with the columns shown, in their order, then the hidden ones", async () => {
  const window = await sortwindow("Sort ...");
  assert.equal(window.title(), "Sort");
  assert.equal(window.selects().length, 1);
  assert.match(window.texts(), /^Sort by/);
  assert.deepEqual(optionsof(window.selects()[0]), ["No sort", "source", "title", "Method", "Findings", ...HIDDEN]);
  assert.ok(window.button("No sort").disabled);
  await window.leave();
  assert.deepEqual([window.page.reloads, stored["table-sort-key"]], [0, undefined]);
});

test("columns of a hidden namespace are said not to be shown", async () => {
  hiddennamespaces = ["K"];
  const window = await sortwindow("Sort ...", ["title", "K:gap"]);
  assert.deepEqual(optionsof(window.selects()[0]), ["No sort", "title", "K:gap (not shown)"]);
});

test("a column, then another, descending: stored as ever, applied when closed", async () => {
  const window = await sortwindow();
  await window.choose(window.selects()[0], "source");
  assert.equal(stored["table-sort-key"], '[{"value":"source","reversed":false}]');
  assert.match(window.texts(), /Sort by.*Then by/);
  // The column used is not offered again
  assert.deepEqual(optionsof(window.selects()[2]), ["Choose a column", "title", "Method", "Findings", ...HIDDEN]);
  await window.choose(window.selects()[2], "title");
  await window.choose(window.selects()[3], "descending");
  const sorted = [
    { value: "source", reversed: false },
    { value: "title", reversed: true },
  ];
  assert.deepEqual(list("table-sort-key"), sorted);
  await window.press(window.titled("Move up")[1]);
  assert.deepEqual(list("table-sort-key"), [...sorted].reverse());
  await window.press(window.titled("Remove")[0]);
  assert.deepEqual(list("table-sort-key"), [sorted[0]]);
  assert.equal(window.page.reloads, 0);
  await window.press(window.button("Close"));
  await until(() => window.page.reloads);
  assert.equal(window.page.reloads, 1);
});

test("readable names in the lists, and the twin only when it is what sorts", async () => {
  const window = await sortwindow("Sort ...", HEADERS, NAMED);
  const offered = ["No sort", "source", "title", "Method", "Findings", "Date (not shown)", "id (not shown)"];
  assert.deepEqual(optionsof(window.selects()[0]), offered);
  await window.choose(window.selects()[0], "date");
  assert.deepEqual(list("table-sort-key"), [{ value: "date", reversed: false }]);
  stored["table-sort-key"] = '[{"value":"itemid","reversed":false}]';
  const sorted = await sortwindow("Sort ...", HEADERS, NAMED);
  assert.ok(optionsof(sorted.selects()[0]).includes("itemid (not shown)"));
});

test("No sort empties the list", async () => {
  stored["table-sort-key"] = '[{"value":"title","reversed":true}]';
  const window = await sortwindow();
  await window.press(window.button("No sort"));
  assert.equal(stored["table-sort-key"], "[]");
  assert.equal(window.selects().length, 1);
});

/** As the former window stored it: every column of the table, the first ones only being chosen. */
const FORMER = JSON.stringify(
  ["date", "title", "id", "itemid", "source", "Method", "Findings"].map((value) => ({
    value,
    reversed: value === "date",
  })),
);

test("a list of the former window shows the columns that count, and stays as it is", async () => {
  stored["table-sort-key"] = FORMER;
  const window = await sortwindow();
  assert.deepEqual(lines(window), ["date descending", "title ascending", "id ascending"]);
  // Not those of the other lines
  const offered = ["source", "Method", "Findings", "date (not shown)", "itemid (not shown)"];
  assert.deepEqual(optionsof(window.selects()[0]), offered);
  await window.leave();
  assert.deepEqual([window.page.reloads, stored["table-sort-key"]], [0, FORMER]);
  // Once changed, it is offered still
  const other = await sortwindow();
  await other.choose(other.selects()[0], "source");
  assert.ok(optionsof(other.selects()[0]).includes("date (not shown)"));
  assert.deepEqual(
    list("table-sort-key").map(({ value }) => value),
    ["source", "title", "id"],
  );
});

test("the columns left out change nothing in the order of the table", () => {
  const cell = (text) => [{ text }];
  const rows = Array.from({ length: 60 }, (_, i) => ({
    id: cell((i * 37) % 60),
    itemid: cell((i * 37) % 60),
    title: cell(`Title ${i % 4}`),
    date: cell(i % 5 ? String(2000 + (i % 3)) : ""),
    source: cell(`Author ${i % 7}`),
  }));
  const order = (keys) => Notes.sortdata(rows, keys).map((row) => row.id[0].text);
  const former = JSON.parse(FORMER);
  assert.ok(sortedby(former).length < former.length);
  assert.deepEqual(order(sortedby(former)), order(former));
  const odd = [{ value: "title" }, { value: "gone" }, { value: "title", reversed: true }, { value: "source" }];
  assert.deepEqual(order(sortedby(odd)), order(odd));
});

test("odd entries stop nothing", () => {
  assert.deepEqual(sortedby([null, 3, "title", {}, { value: 5 }, { value: "title" }]), [{ value: "title" }]);
});

test("damaged data opens the window, and is replaced only after a yes", async () => {
  stored["table-sort-key"] = "{";
  yes = false;
  const window = await sortwindow();
  await window.choose(window.selects()[0], "title");
  assert.deepEqual([said.length, stored["table-sort-key"], window.selects().length], [1, "{", 1]);
  yes = true;
  await window.choose(window.selects()[0], "title");
  await window.choose(window.selects()[1], "descending");
  assert.deepEqual([said.length, list("table-sort-key")], [2, [{ value: "title", reversed: true }]]);
});

test("a sorting that cannot be stored is told, and the window shows what is stored", async () => {
  stored["table-sort-key"] = '[{"value":"title","reversed":false}]';
  const window = await sortwindow();
  refusal = "The disk is full.";
  await window.choose(window.selects()[1], "descending");
  assert.deepEqual(said, ["The sorting could not be changed.\n\nThe disk is full."]);
  await until(() => window.selects()[1].options[0].selected);
  await window.leave();
  assert.equal(window.page.reloads, 0);
});
