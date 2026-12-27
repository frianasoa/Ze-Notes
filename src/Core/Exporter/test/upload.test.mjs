// "Upload to dropbox": each upload sends its own collection to its own address, and nothing of another one.
//   node --test "src/Core/Exporter/test/*.test.mjs"
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import JSZip from "jszip";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "zn-upload-test-"));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const RDF = "zenotes-export.rdf";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let temp;
let collections;
let attachments;
let sent;
let said;
let progress;
let broken;
let copytime;
let uncopied;
let uploadtime;
/** The names of the collections written in the last export. */
let exported;

/** Said when all is well: counted apart from the faults. */
let uploaded;
const tell = (name, text) => void (/^Uploaded\. /.test(text) ? (uploaded += 1) : said.push(`${name}: ${text}`));
const page = (name) => ({ closed: false, alert: (text) => tell(name, text) });
const mainWindow = {
  ...page("main"),
  Zotero_File_Exporter: class {},
  Zotero_File_Interface: {
    Progress: { show: (text) => void (progress = text), close: () => void (progress = "") },
  },
};
// That of the last table opened, whichever it is
globalThis.window = page("last table");
globalThis.Ci = { nsIFile: { DIRECTORY_TYPE: 1 } };
globalThis.PathUtils = { join: path.join, filename: path.basename };
globalThis.IOUtils = {
  exists: async (file) => fs.existsSync(file),
  async remove(folder) {
    assert.equal(path.dirname(folder), temp, "only a folder of the temporary folder is erased");
    fs.rmSync(folder, { recursive: true });
  },
};

/** As Zotero's: one copy after the other, and nothing goes on when one is asked for in the meantime. */
let queue = Promise.resolve();
const PDFWorker = {
  _queue: [],
  _enqueue(run) {
    const done = queue.then(run);
    queue = done.catch(() => {});
    return done;
  },
};

/** Copies a file as Zotero does: a PDF in the queue, where it is there before it is complete, a page at its own time. */
function copy({ id, getFilePath }, folder) {
  const source = getFilePath();
  if (!source || !fs.existsSync(source)) return;
  const file = path.join(folder, "files", String(id), path.basename(source));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const isPdf = file.endsWith(".pdf");
  const run = async () => {
    await pause(copytime / 2);
    if (uncopied.has(id)) throw new Error("No password given");
    if (isPdf) fs.writeFileSync(file, "PDF");
    await pause(copytime / 2);
    fs.copyFileSync(source, file);
  };
  (isPdf ? PDFWorker._enqueue(run) : run()).catch(() => {});
}

/** As Zotero's: empties the folder, writes the RDF named after it, and ends before the files are copied. */
class Export {
  getTranslators = async () => [{ translatorID: "14763d24-8ba0-45df-8f52-b8d1108e7ac9" }];
  handlers = [];
  getProgress = () => 0;
  setTranslator() {}
  setDisplayOptions() {}
  setCollection = (collection) => void (this.collection = collection);
  setLocation = (file) => void (this.location = file.path);
  setHandler = (type, handler) => void (type === "done" && this.handlers.push(handler));
  /** The papers and the outer collections, which carry those inside them, as Zotero's reads them. */
  async _prepareTranslation() {
    const inside = (c) => c.getChildCollections().flatMap((child) => [child, ...inside(child)]);
    const nested = (c) => [
      ...c.getChildCollections().map((x) => ({ type: "collection", id: x.id, name: x.getName(), children: nested(x) })),
      ...c.getChildItems().map(({ id }) => ({ type: "item", id })),
    ];
    const left = [this.collection, ...inside(this.collection)].flatMap((c) => c.getChildItems());
    this._itemGetter = {
      _itemsLeft: [...new Set(left)],
      _collectionsLeft: [...this.collection.getChildCollections()],
      nextCollection() {
        const next = this._collectionsLeft.shift();
        return next ? { id: next.id, name: next.getName(), descendents: nested(next) } : false;
      },
    };
  }
  async translate() {
    await this._prepareTranslation();
    const folder = this.location;
    fs.rmSync(folder, { recursive: true, force: true });
    fs.mkdirSync(folder, { recursive: true });
    const lines = [];
    for (const item of this._itemGetter._itemsLeft) {
      lines.push(item.title);
      for (const id of item.isAttachment() ? [item.id] : item.getAttachments()) copy(attachments.get(id), folder);
    }
    exported = [];
    const names = (listed) => listed.filter((o) => o.name).forEach((o) => (exported.push(o.name), names(o.children)));
    for (let next; (next = this._itemGetter.nextCollection()); ) names([{ ...next, children: next.descendents }]);
    if (broken === "export") {
      for (const handler of this.handlers) handler(this, false);
      throw new Error("The disk is full.");
    }
    fs.writeFileSync(path.join(folder, path.basename(folder) + ".rdf"), lines.join("\n"));
    for (const handler of this.handlers) handler(this, true);
  }
}

globalThis.Zotero = {
  getMainWindow: () => mainWindow,
  getTempDirectory: () => ({
    path: temp,
    append(name) {
      this.path = path.join(this.path, name);
    },
    createUnique() {
      const wanted = this.path;
      for (let n = 1; fs.existsSync(this.path); n++) this.path = `${wanted}-${n}`;
      fs.mkdirSync(this.path);
    },
  }),
  getString: (key) => key,
  alert: (_window, _title, text) => void said.push(`Zotero: ${text}`),
  log: () => {},
  logError: () => {},
  updateZoteroPaneProgressMeter: () => {},
  Libraries: { userLibraryID: 1 },
  Collections: { get: (id) => collections.get(Number(id)) ?? made.get(id) ?? false },
  Items: { get: (id) => attachments.get(id) },
  PDFWorker,
  Translate: { Export },
  File: {
    pathToFile: (file) => ({ path: file }),
    pathToFileURI: (file) => file,
    async zipDirectory(folder, file, observer) {
      if (broken === "zip") throw new Error("The disk is full.");
      const zip = new JSZip();
      for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
        const full = path.join(entry.parentPath, entry.name);
        const name = path.relative(folder, full);
        // A file that cannot be read ends the zip there, and Zotero does not tell
        if (entry.isFile() && !(broken === "half" && name === RDF)) zip.file(name, fs.readFileSync(full));
      }
      fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer" }));
      const zipWriter = { hasEntry: (name) => name in zip.files };
      observer?.onStopRequest?.(null, { zipWriter }, undefined);
      return true;
    },
  },
  HTTP: {
    async request(_method, file) {
      if (broken === "read") throw new Error("The file is locked.");
      return { response: fs.readFileSync(file) };
    },
  },
};
globalThis.__upload = async (target, data) => {
  await pause(uploadtime);
  if (broken === "upload") throw "Dropbox could not be reached.";
  const { files } = await JSZip.loadAsync(data);
  const names = Object.keys(files).filter((name) => !files[name].dir);
  const text = Object.fromEntries(
    await Promise.all(names.map(async (name) => [name.replaceAll("\\", "/"), await files[name].async("string")])),
  );
  sent.push([target, text]);
};

const stubs = {
  react: `export default { createElement: (type, props) => props };`,
  "../Cloud/Dropbox": `export default { upload: (target, data) => globalThis.__upload(target, data) };`,
  "../ZPrefs": `export default { get: (key) => (key === "ai-collection" ? "AICOLLEC" : 1000000) };`,
  "../../Components/Dialog/DropboxUploadDialog": `export default {};`,
  "../../Components/Dialog/DropboxDownloadDialog": `export default {};`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as Cloud } from "./Actions/Cloud";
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
const { Cloud, FileExporter } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const SOURCES = path.join(ROOT, "storage");
fs.mkdirSync(SOURCES);
/** A file of Zotero's. `kept`: whether it is on this computer. */
const file = (id, { name = `${id}.pdf`, kept = true, ...other } = {}) => {
  const source = path.join(SOURCES, name);
  if (kept) fs.writeFileSync(source, `PDF ${id}`);
  const item = {
    id,
    title: `File ${id}`,
    attachmentFilename: name,
    isAttachment: () => true,
    isFileAttachment: () => true,
    isEmbeddedImageAttachment: () => false,
    getFilePath: () => source,
    getFile: () => ({ fileSize: 10 }),
    getAttachments() {
      throw new Error("getAttachments() cannot be called on attachment items");
    },
    ...other,
  };
  attachments.set(id, item);
  return item;
};
const paper = (title, ...ids) => {
  ids.filter((id) => !attachments.has(id)).forEach((id) => file(id));
  return { id: ++lastid, title, isAttachment: () => false, getAttachments: () => ids };
};
let lastid = 1000;
const made = new Map();
/** As in Zotero, each has its own key: here the one given, or one made of its name. */
const collection = (name, items, children = [], key = `KEY-${name}`) => {
  const id = ++lastid;
  for (const child of children) child.parentID = id;
  const one = {
    id,
    key,
    libraryID: 1,
    getName: () => name,
    getChildItems: () => items,
    getChildCollections: () => children,
  };
  made.set(id, one);
  return one;
};

const THESIS = [
  "/ann@x.org/Thesis (KEY-Thesis).zip",
  { [RDF]: "One\nTwo", "files/11/11.pdf": "PDF 11", "files/12/12.pdf": "PDF 12" },
];
const PRIVATE = ["/bob@x.org/Private (KEY-Private).zip", { [RDF]: "Secret", "files/21/21.pdf": "PDF 21" }];

beforeEach(() => {
  temp = fs.mkdtempSync(path.join(ROOT, "Zotero"));
  attachments = new Map();
  collections = new Map([
    [1, collection("Thesis", [paper("One", 11)], [collection("Part", [paper("Two", 12)])])],
    [2, collection("Private", [paper("Secret", 21)])],
  ]);
  sent = [];
  said = [];
  uploaded = 0;
  progress = "";
  broken = "";
  copytime = 0;
  uncopied = new Set();
  uploadtime = 0;
  Object.assign(FileExporter, { waits: { look: 5, ended: 60, stuck: 300 } });
});

/** Opens the dialog of a table. `closed` tells whether an upload has closed it. */
function open(collectionid, view = page(`table ${collectionid}`)) {
  const table = { closed: false, view };
  const callback = (shown) => (shown.isOpen ? (table.upload = shown.children.upload) : (table.closed = true));
  const target = { ownerDocument: { defaultView: view } };
  Cloud.dropboxupload({ data: { callback } }, { collectionid: String(collectionid), target });
  return table;
}
/** Waits for `done`, then a little more: what would be told or sent twice shows too. */
async function settle(done) {
  for (let i = 0; i < 200 && !done(); i++) await pause(10);
  await pause(40);
}
async function upload(table, email) {
  table.closed = false;
  const before = said.length;
  table.upload(email);
  await settle(() => table.closed || said.length > before);
}

test("each upload sends its own collection to its own address, and leaves nothing", async () => {
  const [thesis, secret] = [open(1), open(2)];
  await upload(secret, "bob@x.org");
  await upload(thesis, "ann@x.org");
  await upload(secret, "bob@x.org");
  assert.deepEqual(sent, [PRIVATE, THESIS, PRIVATE]);
  assert.deepEqual([said, progress, fs.readdirSync(temp)], [[], "", []]);
  assert.equal(uploaded, 3, "each is told once");
  assert.equal(mainWindow.Zotero_File_Exporter.prototype.autosave, undefined);
});

test("what an upload cut short has left is neither sent nor erased", async () => {
  const old = ["zenotes-export", "zn-upload/zenotes-export", "zn-upload-1/zenotes-export"];
  for (const folder of old) {
    fs.mkdirSync(path.join(temp, folder, "files/21"), { recursive: true });
    fs.writeFileSync(path.join(temp, folder, "files/21/21.pdf"), "PDF 21");
    fs.writeFileSync(path.join(temp, folder, RDF), "Secret");
  }
  fs.writeFileSync(path.join(temp, "zenotes-export.zip"), "old");
  const before = fs.readdirSync(temp, { recursive: true }).sort();
  await upload(open(1), "ann@x.org");
  assert.deepEqual([sent, said], [[THESIS], []]);
  assert.deepEqual(fs.readdirSync(temp, { recursive: true }).sort(), before);
});

for (const [step, message] of [
  ["export", "The collection could not be exported. Nothing was uploaded.\n\nThe disk is full."],
  ["zip", "The zip file could not be made. Nothing was uploaded.\n\nThe disk is full."],
  ["half", "The zip file could not be made. Nothing was uploaded.\n\nIt is not complete."],
  ["read", "The zip file could not be read. Nothing was uploaded.\n\nThe file is locked."],
  ["upload", "Dropbox could not be reached."],
]) {
  test(`a failure (${step}) is told once, sends nothing and leaves nothing for the next upload`, async () => {
    broken = step;
    copytime = 20;
    const secret = open(2);
    await upload(secret, "bob@x.org");
    assert.deepEqual([said, sent], [[`table 2: Dropbox upload failed: ${message}`], []]);
    // Still open, to try again
    assert.deepEqual([secret.closed, progress, fs.readdirSync(temp)], [false, "", []]);
    broken = "";
    await upload(open(1), "ann@x.org");
    assert.deepEqual([sent, said.length, fs.readdirSync(temp)], [[THESIS], 1, []]);
  });
}

test("a second upload is refused while one runs, which goes on as it was", async () => {
  uploadtime = 150;
  const [thesis, secret] = [open(1), open(2)];
  thesis.upload("ann@x.org");
  secret.upload("bob@x.org");
  await settle(() => progress.startsWith("Uploading"));
  thesis.upload("ann@x.org");
  // What another table's dialog does when it opens
  assert.equal(FileExporter.processingtime(collections.get(2), 1).count, 1);
  await pause(10);
  assert.match(progress, /^Uploading/);
  await settle(() => thesis.closed);
  const busy = "Dropbox upload failed: Another upload is still running. Wait until it has finished, then try again.";
  assert.deepEqual([sent, said], [[THESIS], [`table 2: ${busy}`, `table 1: ${busy}`]]);
  assert.deepEqual([secret.closed, progress, fs.readdirSync(temp)], [false, "", []]);
  await upload(secret, "bob@x.org");
  assert.deepEqual(sent, [THESIS, PRIVATE]);
});

const LATE = [
  "/ann@x.org/Late (KEY-Late).zip",
  { [RDF]: "Long", "files/41/41.pdf": "PDF 41", "files/42/page.html": "PDF 42" },
];

test("the zip waits for the files that Zotero copies late, however short the time set", async () => {
  file(42, { name: "page.html" });
  collections.set(4, collection("Late", [paper("Long", 41, 42)]));
  copytime = 100;
  await upload(open(4), "ann@x.org");
  assert.deepEqual([sent, said], [[LATE], []]);
});

test("the files that are missing are told by name, once, and the others are sent", async () => {
  file(43, { name: "protected.pdf" });
  file(44, { name: "elsewhere.pdf", kept: false });
  file(45, { name: "nowhere.pdf", getFilePath: () => false });
  file(46, { name: "lost.html" });
  // These have no file to send: a link to a page, and an image of a note
  file(47, { name: "link", isFileAttachment: () => false, getFilePath: () => false });
  file(48, { name: "image.png", isEmbeddedImageAttachment: () => true, getFilePath: () => false });
  file(42, { name: "page.html" });
  uncopied = new Set([43, 46]);
  collections.set(4, collection("Late", [paper("Long", 41, 42, 43, 44, 45, 46, 47, 48)]));
  const table = open(4);
  await upload(table, "ann@x.org");
  await settle(() => said.length);
  assert.deepEqual([sent, table.closed, fs.readdirSync(temp)], [[LATE], true, []]);
  const told =
    "table 4: The collection was uploaded without these files, which are not on this computer or could not be copied:";
  assert.deepEqual(said, [`${told}\n\n- elsewhere.pdf\n- nowhere.pdf\n- protected.pdf\n- lost.html`]);
});

test("a copy that never ends stops the upload, which is told", async () => {
  let release;
  PDFWorker._enqueue(() => new Promise((resolve) => (release = resolve)));
  await upload(open(1), "ann@x.org");
  release();
  const reason =
    "The collection could not be exported. Nothing was uploaded.\n\nZotero does not finish copying the files.";
  assert.deepEqual([sent, said], [[], [`table 1: Dropbox upload failed: ${reason}`]]);
  assert.deepEqual([progress, fs.readdirSync(temp)], ["", []]);
  await queue;
  await upload(open(1), "ann@x.org");
  assert.deepEqual([sent, said.length], [[THESIS], 1]);
});

test("Ze-Notes AI is not sent with a collection it was moved into, however deep, but can be sent itself", async () => {
  const both = paper("Two", 12);
  const answers = collection("Answers", [paper("Chat", 52)]);
  const ai = collection("Ze-Notes AI", [paper("Correction", 51), both], [answers], "AICOLLEC");
  collections.set(1, collection("Thesis", [paper("One", 11)], [collection("Part", [both], [ai])]));
  await upload(open(1), "ann@x.org");
  assert.deepEqual([sent, said, exported], [[THESIS], [], ["Part"]]);
  collections.set(5, collection("Thesis", [paper("One", 11), both], [ai]));
  await upload(open(5), "ann@x.org");
  assert.deepEqual([sent, said, exported], [[THESIS, THESIS], [], []]);
  collections.set(6, ai);
  await upload(open(6), "ann@x.org");
  assert.deepEqual([Object.keys(sent[2][1]).length, exported], [4, ["Answers"]]);
});

test("a file that has no paper is sent too", async () => {
  collections.set(3, collection("Loose", [file(31)]));
  await upload(open(3), "ann@x.org");
  assert.deepEqual(
    [said, sent],
    [[], [["/ann@x.org/Loose (KEY-Loose).zip", { [RDF]: "File 31", "files/31/31.pdf": "PDF 31" }]]],
  );
});

test("a failure is told in Zotero's window when the table has been closed", async () => {
  broken = "upload";
  uploadtime = 40;
  const table = open(1);
  table.upload("ann@x.org");
  table.view.closed = true;
  await settle(() => said.length);
  assert.deepEqual(said, ["main: Dropbox upload failed: Dropbox could not be reached."]);
});

test("papers that are only in the collections inside are sent", async () => {
  const part = collection("Part", [], [collection("Deeper", [paper("Two", 12)])]);
  collections.set(3, collection("Outer", [], [part]));
  await upload(open(3), "ann@x.org");
  assert.deepEqual(
    [said, sent],
    [[], [["/ann@x.org/Outer (KEY-Outer).zip", { [RDF]: "Two", "files/12/12.pdf": "PDF 12" }]]],
  );
});

test("a collection without any paper is refused, also when Ze-Notes AI is all it holds", async () => {
  const ai = collection("Ze-Notes AI", [paper("Correction", 51)], [], "AICOLLEC");
  collections.set(3, collection("Empty", [], [collection("Part", [])]));
  collections.set(4, collection("Empty", [], [ai]));
  await upload(open(3), "ann@x.org");
  await upload(open(4), "ann@x.org");
  const refusal = "Dropbox upload failed: You cannot export an empty collection!";
  assert.deepEqual([sent, said], [[], [`table 3: ${refusal}`, `table 4: ${refusal}`]]);
});

test("a whole library is refused in plain words, and no dialog opens", () => {
  const refusal =
    "A whole library cannot be uploaded to Dropbox. Open the table of one of its collections, and upload that one.";
  for (const id of ["library-1", "group-4"]) {
    said = [];
    assert.equal(open(id).upload, undefined);
    assert.deepEqual(said, [`table ${id}: ${refusal}`]);
  }
});

test("a collection's name makes one file in the folder of the address, and changes only where it must", async () => {
  for (const [name, file] of [
    ["Law/History", "Law_History (ABCD1234).zip"],
    ["../bob@x.org\\Thesis", ".._bob@x.org_Thesis (ABCD1234).zip"],
    ["One\ntwo", "One_two (ABCD1234).zip"],
    ['Why: "教育"? 😀 *', 'Why: "教育"? 😀 * (ABCD1234).zip'],
  ]) {
    sent = [];
    collections.set(3, collection(name, [paper("One", 11)], [], "ABCD1234"));
    await upload(open(3), "ann@x.org");
    assert.deepEqual([said, sent.map(([target]) => target)], [[], [`/ann@x.org/${file}`]]);
  }
});

test("two collections of the same name make two files, and one sent again takes the place of its own", async () => {
  collections.set(3, collection("Data", [paper("One", 11)], [], "ABCD1234"));
  collections.set(4, collection("Data", [paper("Two", 12)], [], "EFGH5678"));
  for (const id of [3, 4, 3]) await upload(open(id), "ann@x.org");
  const [one, two] = ["/ann@x.org/Data (ABCD1234).zip", "/ann@x.org/Data (EFGH5678).zip"];
  assert.deepEqual([said, sent.map(([target]) => target)], [[], [one, two, one]]);
});
