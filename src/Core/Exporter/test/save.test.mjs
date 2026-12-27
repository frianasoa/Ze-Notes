// Saving an export: Cancel does nothing, a failed save is told and leaves the older file as it was.
//   node --test src/Core/Exporter/test/
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "zn-save-"));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

let folder;
let picked;
let answer;
let locked;
let made;
let images;
/** The save windows, the last one at the end. */
const windows = [];

class FilePicker {
  modeSave = 1;
  returnOK = 0;
  returnCancel = 1;
  returnReplace = 2;
  init() {
    windows.push(this);
  }
  filters = [];
  appendFilter(name, pattern) {
    this.filters.push(pattern);
  }
  show = async () => answer;
  /** As Zotero's: it reads the path of a file that Cancel leaves null. */
  get file() {
    return (answer === this.returnCancel ? null : { path: picked }).path;
  }
}
const OS = { Path: { basename: path.basename, join: path.join } };
globalThis.ChromeUtils = { importESModule: () => ({ OS, FilePicker }) };
globalThis.window = { alert: (text) => assert.fail(text) };
/** As Mozilla's: written at `tmpPath`, then moved. `locked` is a file that another program holds. */
const store = async (file, data, { tmpPath }) => {
  fs.writeFileSync(tmpPath, data);
  if (file === locked) throw new Error("NS_ERROR_FILE_ACCESS_DENIED");
  fs.renameSync(tmpPath, file);
  return data.length;
};
globalThis.IOUtils = {
  write: store,
  writeUTF8: store,
  remove: async (file, { ignoreAbsent }) => fs.rmSync(file, { force: ignoreAbsent }),
  makeDirectory: async (dir) => void fs.mkdirSync(dir, { recursive: true }),
};
globalThis.Zotero = { logError: () => {}, Utilities: { randomString: () => "abcd1234" } };

const TEXT = "é — 質的 😀\r\n<table>";
const BYTES = Uint8Array.from({ length: 256 }, (_, i) => i);
globalThis.__text = () => (made++, TEXT);
globalThis.__blob = () => (made++, new Blob([BYTES]));
globalThis.__images = () => images;
const text = `export default { start: () => globalThis.__text() };`;
const blob = `export default { start: async () => globalThis.__blob() };`;
const stubs = {
  "./Html": `export default { start: async () => ({ htmldata: globalThis.__text(), files: globalThis.__images() }) };`,
  "./Xls": text,
  "./Markdown": text,
  "./Xlsx": blob,
  "./Docx": blob,
  "./YDocx": blob,
  "../Namespaces/exports": `export const flatten = (table) => table;`,
  "../Sections/exports": `
    export const arrange = (table) => (globalThis.__text(), table);
    export const isByTab = () => false;
    export const split = () => null;`,
};
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../index.ts", import.meta.url))],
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
const { default: Exporter } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const WANTED = {
  html: Buffer.from(TEXT),
  xhtml: Buffer.from(TEXT),
  md: Buffer.from(TEXT),
  xls: Buffer.from(TEXT),
  xlsx: Buffer.from(BYTES),
  docx: Buffer.from(BYTES),
  zip: Buffer.from(BYTES),
};
const start = (settings = {}) => Exporter.start({}, "A", settings);
const failure = (file) =>
  `This could not be saved:\n${file}\n\n` +
  "Close it if it is open in another program. Else check that the disk is not full, or choose another folder.";

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(ROOT, "t-"));
  answer = 0;
  locked = "";
  made = 0;
  images = new Map();
});

test("Cancel ends quietly in each format, before any work", async () => {
  answer = 1;
  for (const ending of Object.keys(WANTED)) {
    picked = path.join(folder, `A.${ending}`);
    assert.equal(await start(), null);
  }
  assert.deepEqual([made, fs.readdirSync(folder)], [0, []]);
});

test("the save window opens on the kind of file chosen, with the others after it", async () => {
  answer = 1;
  for (const [filetype, ending] of [
    ["xlsx", "xlsx"],
    ["zip", "zip"],
    [undefined, "docx"],
    ["odd", "docx"],
  ]) {
    await start({ filetype });
    const asked = windows.at(-1);
    assert.deepEqual([asked.defaultString, asked.defaultExtension], [`A.${ending}`, ending]);
    assert.equal(asked.filters[0], `*.${ending}`);
    assert.equal(new Set(asked.filters).size, 6);
  }
});

test("on a Mac only the kind chosen is offered: another would not change the ending of the name", async () => {
  answer = 1;
  try {
    Zotero.isMac = true;
    await start({ filetype: "xlsx" });
  } finally {
    delete Zotero.isMac;
  }
  assert.deepEqual([windows.at(-1).defaultString, windows.at(-1).filters], ["A.xlsx", ["*.xlsx"]]);
});

test("OK and Replace save each format, byte for byte, and leave nothing else", async () => {
  for (const [ending, wanted] of Object.entries(WANTED)) {
    picked = path.join(folder, `A#1 100%.${ending}`);
    for (answer of [0, 2]) {
      assert.equal(await start(), picked);
      assert.ok(fs.readFileSync(picked).equals(wanted), ending);
      fs.writeFileSync(picked, "older");
    }
  }
  assert.equal(fs.readdirSync(folder).length, Object.keys(WANTED).length);
});

test("a failed save names the file, and the older one is as it was", async () => {
  answer = 2;
  for (const ending of Object.keys(WANTED)) {
    locked = picked = path.join(folder, `A.${ending}`);
    fs.writeFileSync(picked, "older");
    await assert.rejects(start(), { message: failure(picked) });
    assert.equal(fs.readFileSync(picked, "utf8"), "older");
  }
  assert.equal(fs.readdirSync(folder).length, Object.keys(WANTED).length);
});

test("with a save folder, it is made and has the images before the file is opened", async () => {
  images = new Map([["image-1.png", new Blob([BYTES])]]);
  picked = path.join(folder, "A.html");
  const inside = path.join(folder, "A");
  assert.equal(await start({ createfolder: "true" }), path.join(inside, "A.html"));
  assert.deepEqual(fs.readdirSync(inside).sort(), ["A.html", "image-1.png"]);
  assert.ok(fs.readFileSync(path.join(inside, "image-1.png")).equals(Buffer.from(BYTES)));
  locked = path.join(inside, "image-1.png");
  await assert.rejects(start({ createfolder: "true" }), { message: failure(locked) });
});
