// "Show all" and "Hide all" ask before replacing a choice, "Reset default widths" keeps to its own table, and an
// exported file is opened by its path.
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
let opened;
let requested;
let refusal;
let exported;

const mainwindow = {
  confirm: (text) => (said.push(text), yes),
  alert: (text) => void said.push(text),
  Zotero_File_Interface: { Progress: { show() {}, close() {} } },
};
globalThis.window = { alert: (text) => void said.push(text) };
globalThis.__exported = () => exported;
globalThis.__reload = () => void reloads++;
globalThis.__db = {
  async queryAsync(sql, values) {
    if (refusal) throw new Error(refusal);
    const query = db.prepare(sql);
    return /^SELECT/.test(sql) ? query.all(...values) : void query.run(...values);
  },
};
globalThis.Ci = { nsIFile: { DIRECTORY_TYPE: 1 } };
globalThis.PathUtils = { join: (...parts) => parts.join("\\") };
globalThis.IOUtils = { remove: async () => {} };
globalThis.Zotero = {
  getMainWindow: () => mainwindow,
  logError: () => {},
  log: () => {},
  getString: (key) => key,
  getTempDirectory: () => ({
    path: "C:\\Temp #1",
    append(name) {
      this.path += "\\" + name;
    },
    createUnique() {},
  }),
  updateZoteroPaneProgressMeter: () => {},
  launchURL: (url) => void opened.push(`URL ${url}`),
  launchFile: (path) => {
    if (refusal) throw new Error(refusal);
    opened.push(path);
  },
  File: {
    pathToFile: (path) => ({ path }),
    pathToFileURI: (path) => "file:///" + encodeURI(path.replace(/\\/g, "/")).replace(/#/g, "%23"),
    zipDirectory: async () => {},
  },
  HTTP: { request: async (method, url) => (requested.push(url), { response: "zip" }) },
  Translate: {
    Export: class {
      getTranslators = async () => [{ translatorID: "14763d24-8ba0-45df-8f52-b8d1108e7ac9" }];
      setCollection() {}
      setLocation() {}
      setTranslator() {}
      setDisplayOptions() {}
      setHandler() {}
      async translate() {}
    },
  },
};

const component = `export default {};`;
const stubs = {
  react: `export default { createElement: (type, props) => props };`,
  "./Reload": `export default { reload: () => globalThis.__reload() };`,
  "./Database": `export default { DB: globalThis.__db };`,
  "../Exporter": `export default { start: async () => globalThis.__exported() };`,
  "./TableSettings": `export default { generate: () => ({}) };`,
  "./DataSettings": `export default { generate: () => ({}) };`,
  "../ZPrefs": `export default { get: (key, other) => other };`,
  "../Cloud/Dropbox": `export default { upload: async () => {} };`,
  "../../Components/EventEmitter": `export const emitter = {};`,
  "../../Components/Dialog/TableSortContents": component,
  "../../Components/Dialog/ColumnSortContents": component,
  "../../Components/Dialog/ExportSettingDialog": component,
  "../../Components/Dialog/DataSettingDialog": component,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Dialogs } from "./Actions/Dialogs";
      export { default as Visibility } from "./Actions/Visibility";
      export { default as FileExporter } from "./Exporter/FileExporter";`,
    resolveDir: fileURLToPath(new URL("../..", import.meta.url)),
  },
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
const { Dialogs, Visibility, FileExporter } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const HEADERS = ["title", "Method", "Findings"];
const hiddenin = (id) =>
  db.prepare("SELECT value FROM tableoptions WHERE collectionid=? AND key='hide-key'").get(id)?.value;
const store = (id, value) => db.prepare("INSERT INTO tableoptions VALUES (?, 'hide-key', ?)").run(id, value);

/** Presses a button of the columns window of the table "5". */
async function press(label) {
  let shown;
  const callback = (dialog) => (shown = dialog);
  await Dialogs.showcolumnsortdialog({ data: { headers: HEADERS, callback } }, { collectionid: "5" });
  await shown.children.buttons.find((button) => button.label === label).action();
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE tableoptions (collectionid TEXT, key TEXT, value TEXT, PRIMARY KEY (collectionid, key))");
  db.exec("CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT)");
  said = [];
  opened = [];
  requested = [];
  reloads = 0;
  yes = true;
  refusal = "";
});

const SHOW = "Show all columns?\n\nThis replaces your choice of hidden columns.";
const HIDE = "Hide all columns?\n\nThis replaces your choice of hidden columns.";

test("without a stored choice, nothing is asked", async () => {
  await press("Hide all");
  assert.deepEqual([JSON.parse(hiddenin("5")), said], [HEADERS, []]);
  db.exec("DELETE FROM tableoptions");
  await press("Show all");
  assert.deepEqual([hiddenin("5"), said], ["[]", []]);
});

test("a stored choice is replaced after a yes, in its own table only", async () => {
  store("5", '["Method"]');
  store("55", '["Method"]');
  await press("Show all");
  assert.deepEqual([hiddenin("5"), hiddenin("55"), said], ["[]", '["Method"]', [SHOW]]);
  await press("Hide all");
  assert.deepEqual([JSON.parse(hiddenin("5")), hiddenin("55"), said], [HEADERS, '["Method"]', [SHOW, HIDE]]);
});

test("cancelling keeps the choice, also when it is to show all", async () => {
  yes = false;
  store("5", '["Method"]');
  await press("Show all");
  await press("Hide all");
  assert.deepEqual([hiddenin("5"), said], ['["Method"]', [SHOW, HIDE]]);
  db.exec("UPDATE tableoptions SET value = '[]'");
  await press("Hide all");
  assert.deepEqual([hiddenin("5"), said.length], ["[]", 3]);
});

test("nothing is asked or written when it is so already", async () => {
  store("5", "[ ]");
  await press("Show all");
  assert.deepEqual([hiddenin("5"), said], ["[ ]", []]);
  const all = JSON.stringify(["no longer there", ...HEADERS]);
  db.prepare("UPDATE tableoptions SET value = ?").run(all);
  await press("Hide all");
  assert.deepEqual([hiddenin("5"), said], [all, []]);
});

test("damaged data is replaced after a yes, and stops nothing", async () => {
  for (const damaged of ["", "[not json", "null", "{}"]) {
    db.exec("DELETE FROM tableoptions");
    store("5", damaged);
    said = [];
    yes = false;
    await press("Show all");
    assert.equal(hiddenin("5"), damaged);
    yes = true;
    await press("Show all");
    assert.deepEqual([hiddenin("5"), said], ["[]", [SHOW, SHOW]]);
  }
});

test("a choice that cannot be saved is told", async () => {
  refusal = "The disk is full.";
  await press("Hide all");
  assert.deepEqual(said, ["The columns could not be changed.\n\nThe disk is full."]);
});

const widths = () =>
  db
    .prepare("SELECT key FROM preferences ORDER BY key")
    .all()
    .map(({ key }) => key);
const OWN = ["column-width/library-1/-all-columns-", "column-width/library-1/a/b", "column-width/library-1/Method"];
// Found by the same loose match, or close to it.
const OTHERS = [
  "Column-Width/library-1/Method",
  "column-width/library-11/Method",
  "column-width/5/column-width/library-1/x",
  "column-width/undefined/Method",
  "scroll-x/library-1",
];
const reset = () => Visibility.resetwidths({ label: "Reset default widths", data: {} }, { collectionid: "library-1" });

test("the widths of the table are reset after one question, and of no other", async () => {
  for (const key of [...OWN, ...OTHERS]) db.prepare("INSERT INTO preferences VALUES (?, '300')").run(key);
  const before = widths();
  yes = false;
  await reset();
  assert.deepEqual([widths(), reloads], [before, 0]);
  yes = true;
  await reset();
  assert.deepEqual([widths(), reloads], [[...OTHERS].sort(), 1]);
  assert.deepEqual(said, Array(2).fill("Reset the column widths of this table?"));
});

test("without widths nothing is asked, and a failure is told", async () => {
  await reset();
  assert.deepEqual([said, reloads], [[], 1]);
  refusal = "The disk is full.";
  await reset();
  assert.deepEqual([said, reloads], [["The column widths could not be reset.\n\nThe disk is full."], 1]);
});

/** Exports as the dialog's Export button does. */
async function save() {
  let shown;
  const callback = (dialog) => (shown = dialog);
  const table = { dataset: { collectionname: "A#1 100%" } };
  await Dialogs.exportas({ data: { callback, table } }, { collectionid: "5" });
  shown.children.onUpdate({});
  shown.buttons.find((button) => button.label === "Export").action();
  await new Promise((r) => setTimeout(r, 1));
}

test("an exported file is opened by its path, whatever its name", async () => {
  for (exported of ["C:\\Papers\\A#1 100%.html", "/home/me/A#1 100%.html"]) await save();
  assert.deepEqual([opened, said], [["C:\\Papers\\A#1 100%.html", "/home/me/A#1 100%.html"], []]);
  exported = null;
  await save();
  assert.equal(opened.length, 2);
});

test("an export that fails is told, and nothing is opened", async () => {
  exported = Promise.reject(new Error("This could not be saved: A.html"));
  await save();
  assert.deepEqual([opened, said], [[], ["The table could not be exported.\n\nThis could not be saved: A.html"]]);
});

test("a file that cannot be opened is said to be saved, and where", async () => {
  refusal = "no program for it";
  exported = "C:\\Papers\\A#1 100%.html";
  await save();
  assert.deepEqual(said, ["The file is saved, but it could not be opened.\n\nC:\\Papers\\A#1 100%.html"]);
});

test("the zip for Dropbox is read by its address, also in a folder with a #", async () => {
  await FileExporter.exportdata(
    { getName: () => "A", getChildItems: () => [], getChildCollections: () => [] },
    "a@b.c",
  );
  assert.deepEqual([requested, said], [["file:///C:/Temp%20%231/zn-upload/zenotes-export.zip"], []]);
});
