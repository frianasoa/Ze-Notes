// Where Tesseract, its languages and its text are looked for, as each system and installer puts them.
//   node --test src/Core/Ocr/test/places.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

/** The files of a computer, and its way to write paths. */
let files;
let system;
let ran;
const isthere = (name) => files.some((file) => file === name || file.startsWith(name + system.sep));
const full = (name) => {
  if (!system.isAbsolute(name)) throw new Error("Not a full path: " + name);
  return name;
};
globalThis.PathUtils = {
  join: (...parts) => system.join(...parts),
  filename: (name) => system.basename(name),
  parent: (name) => (system.dirname(full(name)) === name ? null : system.dirname(name)),
};
globalThis.IOUtils = {
  exists: async (name) => isthere(full(name)),
  async getChildren(folder) {
    if (!isthere(full(folder))) throw new Error("Not found: " + folder);
    const inside = files.filter((file) => file.startsWith(folder + system.sep));
    return [...new Set(inside.map((file) => system.join(folder, file.slice(folder.length + 1).split(system.sep)[0])))];
  },
};
globalThis.Zotero = {
  log() {},
  getTempDirectory: () => ({ path: system.join(system === path.win32 ? "C:\\Temp" : "/tmp", "zotero") }),
  File: { pathToFile: (name) => ({ path: name }), getContentsAsync: async (name) => ((ran.read = name), "Text.") },
  Utilities: { Internal: { exec: async (exe, params) => void Object.assign(ran, { exe, output: params[1] }) } },
};
globalThis.ChromeUtils = { importESModule: () => ({ OS: { Path: { dirname: (name) => system.dirname(name) } } }) };

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../Tesseract.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^\.\.\/(ZPrefs|Ai)$/ }, ({ path }) => ({ path, namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "export default { get: (_, or) => or, set() {} };",
        }));
      },
    },
  ],
});
const { default: Tesseract } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const PLACES = {
  "Homebrew, Apple Silicon": [path.posix, "/opt/homebrew/bin/tesseract", "/opt/homebrew/share/tessdata"],
  "Homebrew, Intel": [path.posix, "/usr/local/bin/tesseract", "/usr/local/share/tessdata"],
  MacPorts: [path.posix, "/opt/local/bin/tesseract", "/opt/local/share/tessdata"],
  "Linux, a package": [path.posix, "/usr/bin/tesseract", "/usr/share/tesseract-ocr/5/tessdata"],
  "Linux, another": [path.posix, "/usr/bin/tesseract", "/usr/share/tessdata"],
  Windows: [
    path.win32,
    "C:\\Program Files\\Tesseract-OCR\\tesseract.exe",
    "C:\\Program Files\\Tesseract-OCR\\tessdata",
  ],
};
for (const [name, [way, exe, folder]] of Object.entries(PLACES)) {
  test(`${name}: the languages are listed, with those by script or without`, async () => {
    system = way;
    files = [exe, ...["eng", "fra", "osd"].map((language) => way.join(folder, `${language}.traineddata`))];
    assert.equal(await Tesseract.getexe(), exe);
    assert.deepEqual(await Tesseract.languages(), { eng: "English", fra: "French" });
    files.push(way.join(folder, "script", "Latin.traineddata"));
    assert.deepEqual(await Tesseract.languages(), { eng: "English", fra: "French", "script/Latin": "Latin [Script]" });
  });

  test(`${name}: the text read goes to Zotero's temporary folder`, async () => {
    system = way;
    files = [exe];
    ran = {};
    assert.deepEqual(await Tesseract.run("picture.png"), { text: "Text." });
    assert.equal(ran.exe, exe);
    assert.equal(way.dirname(ran.read), Zotero.getTempDirectory().path);
    assert.equal(ran.read, `${ran.output}.txt`);
  });
}

test("without Tesseract, or without its languages, no list is given", async () => {
  system = path.posix;
  files = [];
  await assert.rejects(Tesseract.languages());
  files = ["/usr/bin/tesseract"];
  await assert.rejects(Tesseract.languages());
});
