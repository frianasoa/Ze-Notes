// An import touches only what it adds: the PDFs already there, and what is outside its folder, stay as they are.
//   node --test src/Core/test/
// The files are real, in a temporary folder. Zotero is stood in for; it is tried in Zotero itself.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import JSZip from "jszip";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "zenotes-importer-"));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

let temp;
let items;
let selected;
let library;
let deleted;
let yes;
let said;
let asked;
let moved;
let unreadable;
let translated;
let progress;

/** A PDF in Zotero, that the import made or not. */
function pdf(name, fields = {}) {
  const id = items.size + 1;
  const item = {
    id,
    attachmentFilename: name,
    stored: true,
    isAttachment: () => true,
    isRegularItem: () => false,
    isPDFAttachment: () => name.endsWith(".pdf"),
    isStoredFileAttachment: () => item.stored,
    getAttachments() {
      throw new Error("getAttachments() cannot be called on attachment items");
    },
    ...fields,
  };
  items.set(id, item);
  return item;
}
const paper = (attachments) => ({
  isAttachment: () => false,
  isRegularItem: () => true,
  getAttachments: () => attachments.map((a) => a.id),
});
const note = { isAttachment: () => false, isRegularItem: () => false };

const mainWindow = {
  Zotero_File_Interface: {
    Progress: { show: () => void (progress = true), close: () => void (progress = false) },
  },
  alert: (text) => void said.push(text),
  confirm: (text) => (asked.push(text), yes),
};
globalThis.Ci = { nsIFile: { DIRECTORY_TYPE: 1 } };
globalThis.PathUtils = { join: path.join, parent: path.dirname };
globalThis.IOUtils = {
  exists: async (file) => fs.existsSync(file),
  makeDirectory: async (folder) => void fs.mkdirSync(folder, { recursive: true }),
  async write(file, bytes) {
    // As Windows does
    if (/[?*<>|"]/.test(path.basename(file))) throw new Error("The name is not allowed.");
    fs.writeFileSync(file, bytes);
  },
  remove: async (file) => void fs.rmSync(file, { recursive: true }),
};
globalThis.Zotero = {
  getMainWindow: () => mainWindow,
  getActiveZoteroPane: () => ({ getSelectedCollections: () => (selected ? [selected] : []) }),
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
  File: {
    pathToFile: (file) => ({ path: file }),
    putContentsAsync: async (file, blob) => fs.writeFileSync(file, Buffer.from(await blob.arrayBuffer())),
    getBinaryContentsAsync: async (file) => fs.readFileSync(file.path, "latin1"),
  },
  Libraries: { get: () => library },
  Collections: { exists: (id) => !deleted.has(id) },
  Items: { get: (id) => items.get(id) ?? false },
  Notifier: { Queue: class {}, commit: async () => {} },
  PDFWorker: {
    async import(id, _priority, _password, transfer) {
      const { attachmentFilename } = items.get(id);
      if (unreadable.has(attachmentFilename)) throw new Error("No password given");
      if (transfer) moved.push(attachmentFilename);
    },
  },
  Translate: {
    // Its RDF is a list of files, each under a paper of its own, or "alone" at the root of the collection.
    Import: class {
      setLocation = (file) => void (this.location = file.path);
      getTranslators = async () => [{ label: "RDF" }];
      setTranslator() {}
      setHandler = (type, handler) => void (this[type] = handler);
      async translate({ collections, linkFiles }) {
        translated.push({ collections, linkFiles });
        const text = fs.readFileSync(this.location, "utf-8");
        if (text === "damaged") throw new Error("The XML is not well formed.");
        const made = [note];
        for (const line of text.split("\n")) {
          const alone = line.startsWith("alone ");
          const file = line.replace("alone ", "");
          const taken = fs.existsSync(path.join(path.dirname(this.location), file));
          if (!taken) this.attachmentProgress(this, { path: file }, false, new Error("no file"));
          const added = taken ? [pdf(path.basename(file))] : [];
          made.push(...(alone ? added : [paper(added)]));
        }
        return made;
      }
    },
  },
  log: () => {},
  logError: () => {},
};

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Importer.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  platform: "browser",
});
const { default: Importer } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** A zip with these files, and an RDF that lists `listed`. */
async function zipOf(files, listed = files) {
  const zip = new JSZip();
  zip.file("zenotes-export.rdf", listed.join("\n"));
  for (const name of files) zip.file(name.replace("alone ", ""), `%PDF ${name}`);
  return zip.generateAsync({ type: "blob" });
}
/** The name of every file under a folder. */
const under = (folder) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);

beforeEach(() => {
  // Two levels below what is looked at, for the names that go up
  temp = path.join(fs.mkdtempSync(path.join(ROOT, "t")), "a", "Zotero");
  fs.mkdirSync(temp, { recursive: true });
  items = new Map();
  selected = { id: 3, libraryID: 1, name: "Thesis", deleted: false };
  library = { editable: true, filesEditable: true };
  deleted = new Set();
  yes = true;
  said = [];
  asked = [];
  moved = [];
  unreadable = new Set();
  translated = [];
  progress = false;
});

test("only the PDFs just imported are touched, in the collection selected at the start", async () => {
  const mine = paper([pdf("mine.pdf")]);
  Object.assign(selected, { getChildItems: () => [mine], getChildCollections: () => [] });
  await Importer.start(async () => {
    selected = { ...selected, id: 9, name: "Another" };
    return zipOf(["files/1/one.pdf", "alone files/2/two.pdf", "files/3/page.html"]);
  });
  assert.deepEqual(translated, [{ collections: [3], linkFiles: false }]);
  assert.deepEqual(moved, ["one.pdf", "two.pdf"]);
  assert.equal(asked.length, 1);
  assert.match(asked[0], /"Thesis"/);
  assert.deepEqual(said, ["Import complete!"]);
  // Nothing is left behind
  assert.deepEqual(fs.readdirSync(temp), []);
  assert.equal(progress, false);
});

test("a PDF that is only linked is the user's own file: it is not touched", async () => {
  const linked = pdf("linked.pdf", { stored: false });
  await Importer.activate([paper([linked, pdf("copied.pdf")])], { refused: 0, notAdded: new Set(), notMoved: [] });
  assert.deepEqual(moved, ["copied.pdf"]);
});

test("Cancel does nothing, not even the download", async () => {
  yes = false;
  let downloads = 0;
  await Importer.start(async () => void downloads++);
  await Importer.process(await zipOf(["files/1/one.pdf"]));
  assert.equal(asked.length, 2);
  assert.deepEqual([downloads, translated, moved, said], [0, [], [], []]);
  assert.deepEqual(fs.readdirSync(temp), []);
});

test("without a collection to add to, nothing is downloaded and the user is told", async () => {
  let downloads = 0;
  const start = () => Importer.start(async () => void downloads++);
  library = { editable: true, filesEditable: false };
  await start();
  selected = undefined;
  await start();
  assert.match(said[0], /not allowed to add files to the collection "Thesis"/);
  assert.equal(said[1], "Please select a collection before importing!");
  assert.deepEqual([said.length, asked.length, downloads, translated.length], [2, 0, 0, 0]);
});

test("names that lead outside the folder are refused, the others are taken", async () => {
  const good = ["files/1/paper..v2.pdf", "files/2/Résumé d'été.pdf", "files/3/教育の共創.pdf"];
  const bad = [
    "..\\..\\evil1.pdf",
    "files\\..\\..\\..\\evil2.pdf",
    "../evil3.pdf",
    "/evil4.pdf",
    "\\evil5.pdf",
    "C:evil6.pdf",
    "C:\\evil7.pdf",
    "files/.. \\evil8.pdf",
  ];
  await Importer.process(await zipOf([...bad, ...good], good));
  assert.deepEqual(under(path.dirname(path.dirname(temp))), []);
  assert.deepEqual(
    moved,
    good.map((name) => path.basename(name)),
  );
  assert.equal(said.length, 1);
  assert.match(said[0], /^Import complete!\n\n8 files of the zip refused/);
});

test("a file that fails is named, and does not stop the others", async () => {
  unreadable.add("locked.pdf");
  await Importer.process(await zipOf(["files/1/what?.pdf", "files/2/locked.pdf", "files/3/last.pdf"]));
  assert.deepEqual(moved, ["last.pdf"]);
  assert.equal(said.length, 1);
  assert.match(said[0], /^Import complete!/);
  assert.match(said[0], /could not be added:\n- what\?\.pdf\n\n/);
  assert.match(said[0], /could not all be moved into Zotero:\n- locked\.pdf\n\n/);
  // Zotero has not taken all: the files stay, and the user is told where
  assert.ok(said[0].endsWith(path.join(temp, "zenotes-import")));
  assert.ok(under(temp).includes("last.pdf"));
});

test("each step that fails is told once, and nothing already in the temporary folder is lost", async () => {
  const kept = path.join(temp, "zenotes-import");
  fs.mkdirSync(kept);
  fs.writeFileSync(path.join(kept, "earlier.pdf"), "");

  await Importer.start(async () => {
    throw "File download failed: 409";
  });
  await Importer.process(new Blob(["not a zip"]));
  await Importer.process(await new JSZip().file("readme.txt", "").generateAsync({ type: "blob" }));
  const damaged = await zipOf(["one.pdf"], ["damaged"]);
  await Importer.process(damaged);
  await Importer.start(async () => {
    deleted.add(3);
    return damaged;
  });
  assert.deepEqual(
    said.map((text) => text.split("\n")[0]),
    [
      "The file could not be downloaded.",
      "The downloaded file could not be read. Nothing was imported.",
      "The downloaded file could not be read. Nothing was imported.",
      "The import could not be finished. Some papers may have been added.",
      "Nothing was imported.",
    ],
  );
  assert.match(said[0], /409/);
  assert.match(said[2], /no zenotes-export\.rdf/);
  assert.match(said[4], /"Thesis" was deleted/);
  assert.equal(translated.length, 1);
  assert.deepEqual([moved, progress], [[], false]);
  assert.ok(fs.existsSync(path.join(kept, "earlier.pdf")));
});
