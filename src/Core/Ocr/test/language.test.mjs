// The language read by Tesseract is the one of the settings, and the one the menus tell.
//   node --test src/Core/Ocr/test/language.test.mjs
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const NOW = "extensions.zenotes.v1.tesseract-language";
const OLD = "extensions.zenotes.tesseract-language";
let prefs;
let used;

globalThis.PathUtils = { join: (...parts) => parts.join("/") };
globalThis.IOUtils = { exists: async (path) => path === "/usr/bin/tesseract" };
globalThis.Zotero = {
  Prefs: { get: (name) => prefs[name], set: (name, value) => void (prefs[name] = value) },
  getTempDirectory: () => ({ path: "temp" }),
  File: { pathToFile: (path) => ({ path }), getContentsAsync: async () => "Some text." },
  Utilities: { Internal: { exec: async (_, params) => void (used = params.at(params.indexOf("-l") + 1)) } },
  Collections: { get: () => ({ libraryID: 1 }) },
  Items: { getIDFromLibraryAndKey: () => 7, get: () => ({ getFilePath: () => "note.png", parentItem: {} }) },
  log: () => {},
  getMainWindow: () => ({ alert: assert.fail }),
};
globalThis.window = { alert: assert.fail };

const stubs = {
  "../Ai": `export default {};`,
  "./AiPrompt": `export const whyfailed = 0;`,
  "./TextDialog": `export default { open() {} };`,
  "../../Core/Actions": `export { default } from "../../Core/Actions/Ocr";`,
  "./Icons": `export default { data: {} };`,
};
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { default as NoteImageMenu } from "./NoteImageMenu";
      export { default as AnnotationImageMenu } from "./AnnotationImageMenu";`,
    resolveDir: fileURLToPath(new URL("../../../Components/MenuItems", import.meta.url)),
    loader: "ts",
  },
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
  plugins: [
    {
      name: "stubs",
      setup(b) {
        const resolveDir = fileURLToPath(new URL("../../../Components/MenuItems", import.meta.url));
        b.onResolve({ filter: /^\.\.?\// }, ({ path }) => (stubs[path] ? { path, namespace: "stub" } : undefined));
        b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path], resolveDir }));
      },
    },
  ],
});
const { NoteImageMenu, AnnotationImageMenu } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

/** What each menu tells, and the language Tesseract is then given. */
async function languages() {
  const main = {};
  const context = { MenuItems: { main }, collectionid: "3" };
  const event = { target: { dataset: { attachmentKey: "K" } } };
  NoteImageMenu.show(event, context, {});
  AnnotationImageMenu.show(event, context, { image: "scan.png" });
  const all = [];
  for (const entry of [main.ocrnoteimage, main.ocrannotationimage]) {
    used = "";
    entry.onClick(entry, {});
    for (const end = Date.now() + 10000; !used && Date.now() < end; ) await new Promise((r) => setTimeout(r, 1));
    all.push([entry.title.replace(/^language used: /i, ""), used]);
  }
  return all;
}

beforeEach(() => {
  prefs = { "extensions.zenotes.v1.tesseract-path": "/usr/bin/tesseract" };
});

test("without a language chosen, English is read, by Tesseract's name for it", async () => {
  for (const unset of [undefined, ""]) {
    prefs[NOW] = unset;
    assert.deepEqual(await languages(), Array(2).fill(["English", "eng"]));
    assert.equal(prefs[NOW], unset);
  }
});

test("the language chosen is read and told, whatever the old setting holds", async () => {
  Object.assign(prefs, { [NOW]: "fra", [OLD]: "jpn" });
  assert.deepEqual(await languages(), Array(2).fill(["French", "fra"]));
  assert.deepEqual([prefs[NOW], prefs[OLD]], ["fra", "jpn"]);
});

test("a language Tesseract may not have is told as it is stored, and not changed", async () => {
  prefs[NOW] = "en";
  assert.deepEqual(await languages(), Array(2).fill(["en", "en"]));
  assert.equal(prefs[NOW], "en");
});
